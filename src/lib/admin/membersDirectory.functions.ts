// Katalog członków (panel admina, /admin/members).
//
// WARSTWA Z JEDNEGO ŹRÓDŁA. Warstwa członka, filtr warstwy, licznik stron
// i wpłaty liczy RPC `admin_members_directory` - tą samą funkcją
// `_membership_tier_for_user`, której używają bramki treści. Wcześniej ten plik
// rozstrzygał warstwę po swojemu (subskrypcja `pending` jako aktywna, miejsca
// w organizacji pominięte), a filtr działał tylko na wczytanej stronie.
//
// NIEZALEŻNOŚĆ OD OPERATORA. Ręczna zmiana planu zapisuje nadanie w
// `membership_grants`. Nadanie ma wyższy priorytet niż subskrypcja, więc dostęp
// działa nawet wtedy, gdy Stripe jest niedostępny albo płatność przyszła poza
// platformą (przelew, faktura, wymiana barterowa).
//
// GRANICA NAJEMCY. Klient serwisowy omija RLS, więc każde zapytanie jest jawnie
// zawężone do tenanta wywołującego admina - nigdy do tenanta wiersza docelowego.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAdmin } from "@/integrations/supabase/require-staff";
import { runMemberSyncBatch, type MemberSyncBatchResult } from "@/lib/crm/memberSyncBatch";
import { syncMemberToCrm } from "@/lib/crm/memberSync.server";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";
import { compareTierRank } from "@/lib/billing/tierRanks";

export interface MemberDirectoryRow {
  userId: string;
  email: string;
  displayName: string | null;
  jobTitle: string | null;
  company: string | null;
  createdAt: string;
  /** Warstwa z `_membership_tier_for_user`: nadanie, subskrypcja, miejsce w organizacji albo próg domyślny. */
  tierKey: string;
  tierName: string;
  tierSource: "grant" | "subscription" | "organization" | "default";
  /** Nadanie, jeżeli to ono decyduje o warstwie. */
  grantId: string | null;
  grantExpiresAt: string | null;
  subscriptionStatus: string | null;
  subscriptionPeriodEnd: string | null;
  /** Wpłaty netto (bez testowych, po zwrotach) w walucie `currency` - waluta OSTATNIEJ wpłaty. */
  paidCents: number;
  currency: string;
  /**
   * Wpłaty w POZOSTAŁYCH walutach, każda waluta osobno. Kwot w różnych
   * walutach nie wolno dodawać: wcześniej 100 PLN + 50 EUR dawało w tabeli
   * „150,00 zł".
   */
  paidOther: { cents: number; currency: string }[];
  lastPaymentAt: string | null;
  paymentsCount: number;
  /** Odbicie osoby w CRM - kontakt i firma. */
  crmLeadId: string | null;
  crmStage: string | null;
  crmCompanyId: string | null;
  crmCompanyName: string | null;
}

export interface MemberDirectoryResult {
  rows: MemberDirectoryRow[];
  total: number;
  page: number;
  pageSize: number;
  tiers: { key: string; name: string; rank: number }[];
}

export interface MemberPaymentRow {
  id: string;
  kind: string;
  status: string;
  amountCents: number;
  currency: string;
  date: string;
  provider: string | null;
  invoiceUrl: string | null;
  environment: string | null;
}

export interface MemberGrantRow {
  id: string;
  tierKey: string;
  source: string;
  note: string | null;
  startsAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface MemberBillingResult {
  payments: MemberPaymentRow[];
  grants: MemberGrantRow[];
}

const PAGE_SIZE = 25;

const ListSchema = z.object({
  search: z.string().trim().max(160).nullable().default(null),
  tierKey: z.string().trim().max(64).nullable().default(null),
  page: z.number().int().min(1).max(400).default(1),
});

const TargetSchema = z.object({ userId: z.guid() });

const GrantSchema = z.object({
  userId: z.guid(),
  tierKey: z.string().trim().min(1).max(64),
  /** `null` = bezterminowo. */
  months: z.number().int().min(1).max(120).nullable().default(null),
  note: z.string().trim().max(500).nullable().default(null),
});

/** Tenant wywołującego - jedyna dopuszczalna granica danych dla klienta serwisowego. */
async function callerTenant(context: {
  supabase: { from: (t: string) => never } | unknown;
  userId: string;
}): Promise<string> {
  const ctx = context as {
    supabase: {
      from: (table: "profiles") => {
        select: (cols: string) => {
          eq: (
            col: string,
            value: string,
          ) => { maybeSingle: () => Promise<{ data: { tenant_id: string | null } | null }> };
        };
      };
    };
    userId: string;
  };
  const { data } = await ctx.supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", ctx.userId)
    .maybeSingle();
  const tenantId = data?.tenant_id ?? null;
  if (!tenantId) throw new Error("Forbidden: missing tenant");
  return tenantId;
}

/**
 * Odczyt, którego awaria NIE MOŻE wyglądać jak pustka. Każde zapytanie tego
 * pliku zasila kolumnę, na podstawie której operator podejmuje decyzję
 * („nie zapłacił", „nie ma nadania", „plan domyślny") - a pusty wynik z awarii
 * wyglądał dokładnie jak prawdziwy brak danych.
 */
function must<T>(
  res: { data: T | null; error: { message: string } | null },
  what: string,
): T | null {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

/**
 * `from` + `months` miesięcy kalendarzowych, z dniem PRZYCIĘTYM do ostatniego
 * dnia miesiąca docelowego. `Date.UTC(r, m + n, 31)` przelewa się na kolejny
 * miesiąc: nadanie „na 1 miesiąc" wystawione 31 stycznia wygasało 3 marca.
 */
export function addCalendarMonthsUtc(from: Date, months: number): Date {
  const targetMonth = from.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(from.getUTCFullYear(), targetMonth + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      from.getUTCFullYear(),
      targetMonth,
      Math.min(from.getUTCDate(), lastDay),
      from.getUTCHours(),
      from.getUTCMinutes(),
      from.getUTCSeconds(),
    ),
  );
}

/** Wiersz `admin_members_directory` (kształt ustala migracja 20261224103400). */
interface DirectoryRpcRow {
  user_id: string;
  email: string | null;
  display_name: string | null;
  job_title: string | null;
  company: string | null;
  created_at: string;
  tier_key: string;
  tier_source: MemberDirectoryRow["tierSource"];
  grant_id: string | null;
  grant_expires_at: string | null;
  subscription_status: string | null;
  subscription_period_end: string | null;
  payments: { currency: string; net_minor: number }[];
  payments_count: number;
  last_payment_at: string | null;
}

export const listMembers = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator((input: unknown) => ListSchema.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<MemberDirectoryResult> => {
    const tenantId = await callerTenant(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const tierRows = must(
      await supabaseAdmin
        .from("membership_tiers")
        .select("key, name_pl, name_en, rank")
        .eq("tenant_id", tenantId),
      "membership_tiers",
    );
    const tiers = (tierRows ?? []).map((t) => ({
      key: t.key,
      name: t.name_pl || t.name_en || t.key,
      rank: t.rank ?? 0,
    }));
    const tierByKey = new Map(tiers.map((t) => [t.key, t]));
    // Jedna kolejność katalogu warstw dla OBU wyjść (pusta strona i pełna) -
    // wcześniej pusta strona oddawała kolejność z bazy, a pełna po randze, więc
    // droplista filtra przestawiała się przy przejściu na stronę bez wyników.
    const tierCatalog = tiers
      .slice()
      .sort(compareTierRank)
      .map((t) => ({ key: t.key, name: t.name, rank: t.rank }));

    // Klientem ZALOGOWANEGO administratora: RPC bierze najemcę i rolę z sesji.
    const page = must(
      await (context.supabase as unknown as RpcCallable).rpc("admin_members_directory", {
        p_search: data.search?.trim() || null,
        p_tier_key: data.tierKey?.trim() || null,
        p_limit: PAGE_SIZE,
        p_offset: (data.page - 1) * PAGE_SIZE,
      }),
      "admin_members_directory",
    ) as { total?: number; rows?: DirectoryRpcRow[] } | null;
    if (!Array.isArray(page?.rows)) {
      throw new Error("admin_members_directory: unexpected_shape");
    }
    const members = page.rows;

    const emails = members
      .map((member) => member.email?.trim().toLowerCase())
      .filter((email): email is string => Boolean(email));
    const leads = emails.length
      ? (must(
          await supabaseAdmin
            .from("crm_leads")
            .select("id, email_norm, stage, company_id, company")
            .eq("tenant_id", tenantId)
            .in("email_norm", emails),
          "crm_leads",
        ) ?? [])
      : [];

    const companyIds = Array.from(
      new Set(
        leads.map((lead) => lead.company_id).filter((value): value is string => Boolean(value)),
      ),
    );
    const companyNames = new Map<string, string>();
    if (companyIds.length > 0) {
      const companies = must(
        await supabaseAdmin
          .from("crm_companies")
          .select("id, name")
          .eq("tenant_id", tenantId)
          .in("id", companyIds),
        "crm_companies",
      );
      for (const company of companies ?? []) companyNames.set(company.id, company.name);
    }
    const leadByEmail = new Map(leads.map((lead) => [lead.email_norm, lead]));

    const rows = members.map((member): MemberDirectoryRow => {
      const lead = leadByEmail.get(member.email?.trim().toLowerCase() ?? "") ?? null;
      const [mainPayment, ...otherPayments] = member.payments;
      return {
        userId: member.user_id,
        email: member.email ?? "",
        displayName: member.display_name,
        jobTitle: member.job_title,
        company: member.company,
        createdAt: member.created_at,
        tierKey: member.tier_key,
        tierName: tierByKey.get(member.tier_key)?.name ?? member.tier_key,
        tierSource: member.tier_source,
        grantId: member.grant_id,
        grantExpiresAt: member.grant_expires_at,
        subscriptionStatus: member.subscription_status,
        subscriptionPeriodEnd: member.subscription_period_end,
        paidCents: mainPayment?.net_minor ?? 0,
        currency: mainPayment?.currency ?? "PLN",
        paidOther: otherPayments.map(({ net_minor, currency }) => ({ cents: net_minor, currency })),
        lastPaymentAt: member.last_payment_at,
        paymentsCount: member.payments_count,
        crmLeadId: lead?.id ?? null,
        crmStage: lead?.stage ?? null,
        crmCompanyId: lead?.company_id ?? null,
        crmCompanyName: lead?.company_id
          ? (companyNames.get(lead.company_id) ?? lead.company)
          : (lead?.company ?? null),
      };
    });

    return {
      rows,
      total: page.total ?? rows.length,
      page: data.page,
      pageSize: PAGE_SIZE,
      tiers: tierCatalog,
    };
  });

export const getMemberBilling = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator((input: unknown) => TargetSchema.parse(input))
  .handler(async ({ data, context }): Promise<MemberBillingResult> => {
    const tenantId = await callerTenant(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [ordersRes, grantsRes] = await Promise.all([
      supabaseAdmin
        .from("payment_orders")
        .select(
          "id, kind, status, amount_cents, currency, paid_at, created_at, provider, invoice_url, environment",
        )
        .eq("tenant_id", tenantId)
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabaseAdmin
        .from("membership_grants")
        .select("id, tier_key, source, note, starts_at, expires_at, revoked_at, created_at")
        .eq("tenant_id", tenantId)
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

    const orders = must(ordersRes, "payment_orders") ?? [];
    const grants = must(grantsRes, "membership_grants") ?? [];

    return {
      payments: orders.map((order) => ({
        id: order.id,
        kind: order.kind,
        status: order.status,
        amountCents: order.amount_cents ?? 0,
        currency: order.currency ?? "PLN",
        date: order.paid_at ?? order.created_at,
        provider: order.provider,
        invoiceUrl: order.invoice_url,
        environment: order.environment,
      })),
      grants: grants.map((grant) => ({
        id: grant.id,
        tierKey: grant.tier_key,
        source: grant.source,
        note: grant.note,
        startsAt: grant.starts_at,
        expiresAt: grant.expires_at,
        revokedAt: grant.revoked_at,
        createdAt: grant.created_at,
      })),
    };
  });

/**
 * Błąd RPC nadania z zachowanym kodem SQL. Komunikat jest kodem maszynowym
 * (`user_not_in_tenant`, `tier_inactive`, `grant_not_found`, `expires_in_past`)
 * - ekran tłumaczy go po kodzie, więc nie wolno go „upiększać" po drodze.
 */
function grantRpcError(error: { message: string; code?: string }): Error {
  return Object.assign(new Error(error.message), error.code ? { code: error.code } : {});
}

/**
 * Natychmiastowa synchronizacja osoby do CRM - best-effort. Dostarczenie
 * GWARANTUJE outbox w SQL (trigger `membership_crm_sync_outbox` na nadaniu
 * ręcznym, ta sama transakcja co nadanie); ta ścieżka tylko skraca czas, po
 * którym karta leada pokaże nową warstwę. Awaria CRM nie cofa nadania - jest
 * raportowana flagą `crmSynced`.
 */
async function syncGrantToCrm(
  context: { supabase: unknown; userId: string },
  input: { userId: string; tierKey: string | null; reason: "manual_grant" | "manual_revoke" },
): Promise<boolean> {
  try {
    const tenantId = await callerTenant(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const crm = await syncMemberToCrm(supabaseAdmin, {
      userId: input.userId,
      tenantId,
      tierKey: input.tierKey,
      actorId: context.userId,
      reason: input.reason,
    });
    return crm !== null;
  } catch {
    return false;
  }
}

/**
 * Ręczna zmiana planu - nadanie warstwy niezależne od operatora płatności.
 *
 * JEDNA ŚCIEŻKA (S1 def. 6). Zapis idzie RPC `admin_membership_grant_set`
 * klientem SESJI (rola i najemca sprawdzane w SQL, `assert_admin_tenant()`),
 * nie klientem serwisowym: dawne ciało wygaszało WSZYSTKIE nadania osoby -
 * także darowizny, eksperckie i z domen organizacji - poza transakcją, a audyt
 * pisało osobnym zapytaniem, którego błąd był ignorowany. RPC wygasza
 * wyłącznie nadania ręczne tej osoby, pisze audyt i outbox CRM w jednej
 * transakcji. Wejście i wyjście bez zmian (konsument: `MemberTierDialog`).
 */
export const setMemberTier = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator((input: unknown) => GrantSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ grantId: string; crmSynced: boolean }> => {
    const expiresAt =
      data.months === null ? null : addCalendarMonthsUtc(new Date(), data.months).toISOString();
    const { data: grantId, error } = await (context.supabase as unknown as RpcCallable).rpc(
      "admin_membership_grant_set",
      {
        p_user_id: data.userId,
        p_tier_key: data.tierKey,
        p_expires_at: expiresAt,
        p_note: data.note,
      },
    );
    if (error) throw grantRpcError(error);
    if (typeof grantId !== "string") {
      throw new Error("invalid_rpc_shape:admin_membership_grant_set");
    }
    const crmSynced = await syncGrantToCrm(context, {
      userId: data.userId,
      tierKey: data.tierKey,
      reason: "manual_grant",
    });
    return { grantId, crmSynced };
  });

/**
 * Cofnięcie ręcznego nadania - warstwa wraca do wyniku subskrypcji/progu
 * domyślnego. RPC `admin_membership_grant_revoke` (klient sesji): nadanie
 * cudze, cofnięte albo nieistniejące → P0002 `grant_not_found` (dawniej
 * funkcja bywała „udana" bez cofnięcia), audyt w tej samej transakcji.
 */
export const revokeMemberTier = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator((input: unknown) => z.object({ grantId: z.guid() }).parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true; crmSynced: boolean }> => {
    const { error } = await (context.supabase as unknown as RpcCallable).rpc(
      "admin_membership_grant_revoke",
      { p_grant_id: data.grantId, p_reason: null },
    );
    if (error) throw grantRpcError(error);

    // Osoba nadania do synchronizacji CRM - ODCZYT, nie zapis: nadanie jest
    // już cofnięte w SQL, tu tylko ustalamy, czyją kartę odświeżyć.
    const { data: grant } = await (
      context.supabase as unknown as {
        from: (t: "membership_grants") => {
          select: (c: "user_id") => {
            eq: (
              c: "id",
              v: string,
            ) => { maybeSingle: () => PromiseLike<{ data: { user_id: string | null } | null }> };
          };
        };
      }
    )
      .from("membership_grants")
      .select("user_id")
      .eq("id", data.grantId)
      .maybeSingle();
    const crmSynced = grant?.user_id
      ? await syncGrantToCrm(context, {
          userId: grant.user_id,
          tierKey: null,
          reason: "manual_revoke",
        })
      : true;
    return { ok: true, crmSynced };
  });

/**
 * Pełna synchronizacja katalogu członków z CRM - osoby i firmy.
 *
 * Uzupełnia braki narosłe zanim istniała synchronizacja przyrostowa: dla
 * każdego profilu w tenancie tworzy lub odświeża kontakt, a nazwę firmy
 * z profilu podnosi do katalogu firm i podpina do kontaktu.
 */
export const syncMembersWithCrm = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator((input: unknown) =>
    z
      .object({
        cursor: z.guid().nullable().default(null),
        batchSize: z.number().int().min(1).max(100).default(25),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<MemberSyncBatchResult> => {
    const tenantId = await callerTenant(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const actorId = context.userId;
    return runMemberSyncBatch({
      cursor: data.cursor,
      limit: data.batchSize,
      readPage: async (cursor, limit) => {
        let query = supabaseAdmin
          .from("profiles")
          .select("id, email")
          .eq("tenant_id", tenantId)
          .order("id", { ascending: true })
          .limit(limit);
        if (cursor) query = query.gt("id", cursor);
        const { data: profiles, error } = await query;
        if (error) throw error;
        return profiles ?? [];
      },
      sync: (userId) =>
        syncMemberToCrm(supabaseAdmin, {
          userId,
          tenantId,
          tierKey: null,
          actorId,
          reason: "backfill",
        }),
    });
  });
