// CRM Companies server functions. Zwracamy dane w formie JSON string, aby
// uniknąć problemów z serializacją Supabase (jsonb) — analogicznie do
// crm.functions.ts. Wszystkie fetche jadą przez `requireCrmStaff`, więc RLS
// (tenant_id = current_tenant_id()) obowiązuje automatycznie.
import { createServerFn } from "@tanstack/react-start";
import { requireCrmStaff } from "@/integrations/supabase/require-staff";
import { z } from "zod";
import { looseClient, looseTable, rowsOf, type LooseQuery } from "@/lib/supabase/looseQuery";
import { nullIfBlank } from "@/lib/crm/text";
import { resolveCallerTenantId } from "@/lib/crm/callerTenant";
import { isEventActivityAction } from "@/lib/crm/eventActivity";
import { POSTGREST_MAX_ROWS, readAllByKey } from "@/lib/crm/keysetPages";
import { chunked } from "@/lib/crm/leadAvatars";
import { searchOrFilters } from "@/lib/crm/textSearch";

const j = (v: unknown): string => JSON.stringify(v ?? null);

/** Wiersz agregatu z `crm_companies_aggregates` - liczby bywają napisami. */
interface CompanyAggregate {
  readonly company_id: string;
  readonly leads_count: number | string;
  readonly last_lead_activity_at: string | null;
  readonly contacts_count: number | string;
}

function isCompanyAggregate(row: unknown): row is CompanyAggregate {
  return (
    row !== null &&
    typeof row === "object" &&
    typeof (row as { company_id?: unknown }).company_id === "string"
  );
}

/** Wiersz z identyfikatorem - minimum, jakiego potrzebuje agregacja po firmach. */
function hasId(row: unknown): row is { id: string } {
  return (
    row !== null && typeof row === "object" && typeof (row as { id?: unknown }).id === "string"
  );
}

/** Lead w feedzie aktywności firmy - pola czytane niżej przy budowie etykiet. */
interface CompanyLeadRow {
  readonly id: string;
  readonly email: string;
  readonly first_name: string | null;
  readonly last_name: string | null;
  readonly created_at: string;
  readonly last_activity_at: string | null;
  readonly stage: string;
}

function isCompanyLead(row: unknown): row is CompanyLeadRow {
  if (row === null || typeof row !== "object") return false;
  const r = row as Record<string, unknown>;
  return typeof r.id === "string" && typeof r.email === "string";
}

/** Kolumny przeszukiwane frazą z listy firm. */
const COMPANY_SEARCH_COLUMNS = ["name", "domain", "city", "country"] as const;

const ListInput = z.object({
  search: z.string().trim().max(200).optional(),
  country: z.string().trim().max(120).optional(),
  branch: z.string().trim().max(200).optional(),
  updated_from: z.string().datetime().optional(),
  updated_to: z.string().datetime().optional(),
});

export const listCrmCompanies = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => ListInput.parse(d))
  .handler(async ({ data, context }) => {
    // CAŁA kartoteka, strona po stronie: kafelki, widoki i eksport CSV liczą
    // z tej listy, więc limit 200 pokazywał „200 firm" i eksportował 200.
    const pages = await readAllByKey<Record<string, unknown>>(
      (row) => String(row.id),
      (after, limit) => {
        let q = looseTable(context, "crm_companies").select(
          "id, name, domain, country, branch, city, website, phone, address, postal_code, created_at, updated_at",
        );
        if (data.country) q = q.eq("country", data.country);
        if (data.branch) q = q.eq("branch", data.branch);
        if (data.updated_from) q = q.gte("updated_at", data.updated_from);
        if (data.updated_to) q = q.lte("updated_at", data.updated_to);
        for (const filter of searchOrFilters(data.search ?? "", COMPANY_SEARCH_COLUMNS)) {
          q = q.or(filter);
        }
        if (after !== null) q = q.gt("id", after);
        return q.order("id", { ascending: true }).limit(limit).returns<Record<string, unknown>>();
      },
    );
    const list = pages
      .filter((r): r is Record<string, unknown> & { id: string } => hasId(r))
      .sort((a, b) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")));
    const ids = list.map((r) => r.id);

    // Jedno wywołanie RPC agreguje leady + kontakty po stronie bazy
    // (zamiast pobierania do 5000 wierszy z crm_leads i profiles).
    //
    // KLIENTEM WOŁAJĄCEGO, NIE SPOD SERVICE-ROLE. Do 17.11.2026 funkcja była
    // SECURITY INVOKER i czytała `profiles.current_company_id` bez grantu dla
    // `authenticated` (20260724090100) - 42501 przy każdej niepustej liście.
    // Od migracji 20261117014500 jest SECURITY DEFINER z bramką staffu CRM
    // i najemcą WYŁĄCZNIE z sesji (`current_tenant_id()`), a leady i profile
    // liczy tylko z najemcy firmy. Service-role nie wchodził w grę: ciało nie
    // zna najemcy, a `company_id` / `current_company_id` nie są sparowane
    // z `tenant_id`, więc liczyłoby obce wiersze wskazujące na firmę.
    // Identyfikatory to wyłącznie firmy z listy pod RLS, nie z ładunku; firma
    // spoza najemcy nie ma wiersza agregatu i dostaje zera niżej.
    const leadsAgg: Record<string, { total: number; lastActivity: string | null }> = {};
    const contactsAgg: Record<string, number> = {};
    // Odpowiedź RPC ma ten sam sufit wierszy co tabela, stąd porcje.
    for (const part of chunked(ids, POSTGREST_MAX_ROWS)) {
      const { data: aggRows, error: aggError } = await looseClient(context).rpc(
        "crm_companies_aggregates",
        { _company_ids: part },
      );
      if (aggError) throw new Error(aggError.message);
      for (const r of (Array.isArray(aggRows) ? aggRows : []).filter(isCompanyAggregate)) {
        leadsAgg[r.company_id] = {
          total: Number(r.leads_count) || 0,
          lastActivity: r.last_lead_activity_at ?? null,
        };
        contactsAgg[r.company_id] = Number(r.contacts_count) || 0;
      }
    }

    const enriched = list.map((r) => ({
      ...r,
      leads_count: leadsAgg[r.id]?.total ?? 0,
      last_lead_activity_at: leadsAgg[r.id]?.lastActivity ?? null,
      contacts_count: contactsAgg[r.id] ?? 0,
    }));
    return { json: j(enriched) };
  });

const IdInput = z.object({ id: z.guid() });

export const getCrmCompany = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: company, error } = await looseTable(context, "crm_companies")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!company) throw new Error("not_found");

    const fetchAll = async (query: LooseQuery): Promise<unknown[]> => rowsOf(await query);

    const [profiles, leads] = await Promise.all([
      companyMembers(context, company as { id: string; tenant_id: string }),
      fetchAll(
        looseTable(context, "crm_leads")
          .select(
            "id, email, first_name, last_name, phone, position, stage, tags, score, score_band, last_activity_at, created_at",
          )
          .eq("company_id", data.id)
          .order("last_activity_at", { ascending: false })
          .limit(200),
      ),
    ]);

    return { json: j({ company, profiles, leads }) };
  });

/**
 * Członkowie platformy przypięci do firmy (`profiles.current_company_id`) -
 * lista „Kontakty" na karcie firmy.
 *
 * Do 2026-11-16 karta czytała to klientem wołającego i pytała o `location`,
 * `contact_email` oraz filtrowała po `current_company_id`. Żadna z tych kolumn
 * nie ma grantu dla `authenticated` (20260724090100, pgTAP
 * `profiles_pii_grant_test`), więc PostgREST odrzucał całe zapytanie (42501),
 * a `rowsOf` bez sprawdzenia `error` dawał pustą listę - na KAŻDEJ karcie.
 *
 * Grantu nie otwieramy. Ścieżka jak awatary leadów (crm.functions.ts): tenant
 * z sesji (`resolveCallerTenantId`), odczyt spod service-role z jawnym
 * `.eq("tenant_id", tenantId)` - jedyną granicą najemcy, bo RLS jest tam
 * wyłączone - i `current_company_id` wyłącznie jako filtr po stronie serwera.
 * Kolumny: dokładnie to, co karta renderuje (id, nazwy, `avatar_url`,
 * `job_title`, `slug`), i wyłącznie kolumny z grantem SELECT dla
 * `authenticated` - bez `contact_email` i `location` (PII bez grantu).
 * `current_company_id` i `updated_at` służą tylko do filtra i kolejności po
 * stronie serwera, w odpowiedzi ich nie ma.
 *
 * To NIE jest zakres, który wołający przeczytałby sam pod RLS. Polityka
 * `Profiles authenticated read` wpuszcza do cudzych profili wyłącznie
 * `is_staff()` (admin/editor/author) w tym samym najemcy, a `requireCrmStaff`
 * przepuszcza także `super_admin`: wołający, którego JEDYNĄ rolą jest
 * `super_admin`, pod RLS widzi tylko własny profil, a tu dostaje członków
 * firmy. Dokładne zachowanie dla każdej roli z bramki: wiersze profili
 * najemcy WOŁAJĄCEGO (z jego profilu, nie z firmy ani z ładunku) przypiętych
 * do tej firmy, najwyżej 200, wyłącznie z kolumnami wyżej - nigdy PII bez
 * grantu i nigdy profil innego najemcy. Firma innego najemcy niż wołający
 * (zakres super admina „wszystkie tenanty"): lista pusta, bez lookupu.
 *
 * Awaria lookupu nie wywraca karty firmy (inaczej strona pokazałaby „Firma
 * nieznaleziona"), ale nie znika już po cichu: trafia do logu serwera.
 */
async function companyMembers(
  context: { readonly supabase: unknown; readonly userId: string },
  company: { readonly id: string; readonly tenant_id: string },
): Promise<unknown[]> {
  try {
    const tenantId = await resolveCallerTenantId(context);
    if (company.tenant_id !== tenantId) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const res = await looseClient({ supabase: supabaseAdmin })
      .from("profiles")
      .select("id, display_name, first_name, last_name, avatar_url, job_title, slug")
      .eq("tenant_id", tenantId)
      .eq("current_company_id", company.id)
      .order("updated_at", { ascending: false })
      .limit(200);
    if (res.error) throw new Error(res.error.message);
    return rowsOf(res);
  } catch (err) {
    console.error("[crm] company members lookup failed", {
      companyId: company.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}

/**
 * Linki społecznościowe (kolumna `social_links`, te same sieci co karta encji
 * inline). Pusty string = usunięcie wpisu, reszta musi być adresem http(s).
 * Zapisujemy obiekt bez pustych kluczy - kolumna ma CHECK `jsonb_typeof = 'object'`.
 */
const socialUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^https?:\/\/\S+\.\S+/i.test(v), "invalid_url")
  .optional();

const SocialLinksInput = z
  .object({
    linkedin: socialUrl,
    x: socialUrl,
    facebook: socialUrl,
    instagram: socialUrl,
    youtube: socialUrl,
  })
  .strict()
  .transform((links) => {
    const out: Record<string, string> = {};
    for (const [network, url] of Object.entries(links)) if (url) out[network] = url;
    return out;
  });

const UpdateInput = z.object({
  id: z.guid(),
  name: z.string().trim().min(1).max(200).optional(),
  domain: z.string().trim().max(200).nullable().optional(),
  country: z.string().trim().max(120).nullable().optional(),
  branch: z.string().trim().max(200).nullable().optional(),
  city: z.string().trim().max(120).nullable().optional(),
  address: z.string().trim().max(300).nullable().optional(),
  postal_code: z.string().trim().max(20).nullable().optional(),
  website: z.string().trim().max(300).nullable().optional(),
  phone: z.string().trim().max(60).nullable().optional(),
  logo_url: z.string().trim().url().max(1000).nullable().optional(),
  specialization: z.string().trim().max(200).nullable().optional(),
  social_links: SocialLinksInput.optional(),
});

export const updateCrmCompany = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => UpdateInput.parse(d))
  .handler(async ({ data, context }) => {
    const { id, ...patch } = data;
    const { error } = await looseTable(context, "crm_companies").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
    try {
      await looseTable(context, "audit_log").insert({
        actor_id: (context as { userId: string }).userId,
        action: "crm.company.update",
        entity_type: "crm_company",
        entity_id: id,
        metadata: { fields: Object.keys(patch) },
      });
    } catch {
      /* noop - audyt nie może blokować sukcesu mutacji */
    }
    // Nazwa firmy jest kopiowana na profile członków i kontakty CRM - po
    // edycji odbijamy ją od razu, żeby katalog członków nie pokazywał starej.
    const sync = await syncCompanyMembersById(context, id);
    return { ok: true, sync };
  });

/** Wspólna ścieżka: kartoteka -> członkowie (profil + kontakt CRM). */
async function syncCompanyMembersById(
  context: { readonly supabase: unknown },
  companyId: string,
): Promise<{ profiles: number; leads: number; linked: number }> {
  const empty = { profiles: 0, leads: 0, linked: 0 };
  try {
    const { data: company } = await looseTable(context, "crm_companies")
      .select("tenant_id, name")
      .eq("id", companyId)
      .maybeSingle();
    const row = company as { tenant_id?: string; name?: string } | null;
    if (!row?.tenant_id || !row.name) return empty;
    const [{ supabaseAdmin }, { syncCompanyToMembers }] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("@/lib/crm/companySync.server"),
    ]);
    return await syncCompanyToMembers(supabaseAdmin, {
      tenantId: row.tenant_id,
      companyId,
      name: row.name,
    });
  } catch {
    return empty;
  }
}

/** Ręczne wymuszenie synchronizacji kartoteki firmy z członkami. */
export const syncCrmCompanyMembers = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const sync = await syncCompanyMembersById(context, data.id);
    return { ok: true, ...sync };
  });

// ---- Tworzenie firmy ----------------------------------------------------
// `crm_companies.tenant_id` jest NOT NULL bez defaultu, a polityka INSERT
// wymaga `tenant_id = current_tenant_id() AND created_by = auth.uid()`, więc
// oba pola rozwiązujemy SERWEROWO (tenant z profilu staffu, autor z sesji) -
// klient nie ustawia tenanta. Puste stringi z formularza normalizujemy do NULL.
const CreateCompanyInput = z.object({
  name: z.string().trim().min(1).max(200),
  domain: z.string().trim().max(200).optional(),
  country: z.string().trim().max(120).optional(),
  branch: z.string().trim().max(200).optional(),
  city: z.string().trim().max(120).optional(),
  address: z.string().trim().max(300).optional(),
  postal_code: z.string().trim().max(20).optional(),
  website: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(60).optional(),
});

export const createCrmCompany = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => CreateCompanyInput.parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as { userId: string }).userId;
    // Tenant z profilu bieżącego staffu (requireCrmStaff nie przekazuje go dalej).
    const { data: profile, error: profileError } = await looseTable(context, "profiles")
      .select("tenant_id")
      .eq("id", userId)
      .maybeSingle();
    if (profileError) throw new Error(profileError.message);
    const tenantId = (profile as { tenant_id?: string } | null)?.tenant_id;
    if (!tenantId) throw new Error("tenant_unresolved");

    const { data: row, error } = await looseTable(context, "crm_companies")
      .insert({
        tenant_id: tenantId,
        created_by: userId,
        name: data.name,
        domain: nullIfBlank(data.domain),
        country: nullIfBlank(data.country),
        branch: nullIfBlank(data.branch),
        city: nullIfBlank(data.city),
        address: nullIfBlank(data.address),
        postal_code: nullIfBlank(data.postal_code),
        website: nullIfBlank(data.website),
        phone: nullIfBlank(data.phone),
      })
      .select("id")
      .single();
    if (error) {
      // Unikat (tenant_id, name_norm) - firma o tej nazwie już istnieje.
      if (error.code === "23505") throw new Error("duplicate_name");
      throw new Error(error.message);
    }
    try {
      await looseTable(context, "audit_log").insert({
        actor_id: userId,
        action: "crm.company.create",
        entity_type: "crm_company",
        entity_id: hasId(row) ? row.id : null,
        metadata: { name: data.name },
      });
    } catch {
      /* noop - audyt nie może blokować sukcesu mutacji */
    }
    const newId = hasId(row) ? row.id : null;
    // Nowa kartoteka od razu przejmuje członków, którzy mają tę samą nazwę
    // firmy wpisaną ręcznie w profilu.
    if (newId) await syncCompanyMembersById(context, newId);
    return { ok: true, id: newId };
  });

// ---- Dodawanie kontaktu (lead) powiązanego z firmą ----------------------
const CreateContactInput = z.object({
  company_id: z.guid(),
  email: z.string().trim().toLowerCase().email().max(200),
  first_name: z.string().trim().max(100).optional().nullable(),
  last_name: z.string().trim().max(100).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  position: z.string().trim().max(200).optional().nullable(),
});

export const createCrmContactForCompany = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => CreateContactInput.parse(d))
  .handler(async ({ data, context }) => {
    // Resolve the company's tenant so the lead lands in the same tenant as the
    // parent company (the crm_leads RLS requires tenant_id = current_tenant_id()).
    const { data: company } = await looseTable(context, "crm_companies")
      .select("tenant_id")
      .eq("id", data.company_id)
      .maybeSingle();
    const companyTenantId = (company as { tenant_id?: string } | null)?.tenant_id;
    if (!companyTenantId) throw new Error("company_not_found");

    const { data: row, error } = await looseTable(context, "crm_leads")
      .insert({
        tenant_id: companyTenantId,
        company_id: data.company_id,
        email: data.email,
        email_norm: data.email,
        first_name: data.first_name ?? null,
        last_name: data.last_name ?? null,
        phone: data.phone ?? null,
        position: data.position ?? null,
        stage: "new",
        source_type: "manual",
      })
      .select("id")
      .single();
    if (error) {
      if (error.code === "23505") throw new Error("duplicate_email");
      throw new Error(error.message);
    }
    try {
      await looseTable(context, "audit_log").insert({
        actor_id: (context as { userId: string }).userId,
        action: "crm.contact.create",
        entity_type: "crm_lead",
        entity_id: hasId(row) ? row.id : null,
        metadata: { company_id: data.company_id, email: data.email },
      });
    } catch {
      /* noop */
    }
    return { ok: true, id: hasId(row) ? row.id : null };
  });

// ---- Notatka na poziomie firmy (przez audit_log, brak dedykowanej tabeli) ---
const NoteInput = z.object({
  company_id: z.guid(),
  body: z.string().trim().min(1).max(4000),
});

export const addCrmCompanyNote = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => NoteInput.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await looseTable(context, "audit_log").insert({
      actor_id: (context as { userId: string }).userId,
      action: "crm.company.note",
      entity_type: "crm_company",
      entity_id: data.company_id,
      metadata: { body: data.body },
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---- Feed aktywności firmy (audit_log + notatki + leady) ----------------
export const getCrmCompanyActivity = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const leadRows = await looseTable(context, "crm_leads")
      .select("id, email, first_name, last_name, created_at, last_activity_at, stage")
      .eq("company_id", data.id)
      .order("last_activity_at", { ascending: false })
      .limit(200);
    const leads = rowsOf(leadRows).filter(isCompanyLead);
    const leadIds = leads.map((l) => l.id);
    const leadLabel: Record<string, string> = {};
    for (const l of leads) {
      leadLabel[l.id] =
        [l.first_name, l.last_name].filter(Boolean).join(" ") || l.email || l.id.slice(0, 6);
    }

    const auditCompanyP = looseTable(context, "audit_log")
      .select("id, action, entity_type, entity_id, metadata, actor_id, created_at")
      .eq("entity_type", "crm_company")
      .eq("entity_id", data.id)
      .order("created_at", { ascending: false })
      .limit(50);
    const auditLeadsP =
      leadIds.length > 0
        ? looseTable(context, "audit_log")
            .select("id, action, entity_type, entity_id, metadata, actor_id, created_at")
            .in("entity_id", leadIds)
            .order("created_at", { ascending: false })
            .limit(100)
        : Promise.resolve({ data: [] as unknown[] });
    const notesP =
      leadIds.length > 0
        ? looseTable(context, "crm_lead_notes")
            .select("id, body, lead_id, author_id, created_at")
            .in("lead_id", leadIds)
            .order("created_at", { ascending: false })
            .limit(50)
        : Promise.resolve({ data: [] as unknown[] });

    const [a1, a2, notes] = await Promise.all([auditCompanyP, auditLeadsP, notesP]);
    const audit = [
      ...((a1.data as Array<Record<string, unknown>>) ?? []),
      ...((a2.data as Array<Record<string, unknown>>) ?? []),
    ];

    type Event = {
      id: string;
      kind: "audit" | "note" | "lead_created" | "event";
      action: string;
      created_at: string;
      actor_id: string | null;
      lead_id: string | null;
      lead_label: string | null;
      body?: string | null;
      metadata?: Record<string, unknown> | null;
    };
    const events: Event[] = [];
    for (const a of audit) {
      const entityType = String(a.entity_type ?? "");
      const entityId = (a.entity_id as string | null) ?? null;
      const action = String(a.action ?? "unknown");
      const meta = (a.metadata as Record<string, unknown> | null) ?? null;
      const isCompanyNote = action === "crm.company.note";
      // Aktywność z modułu Wydarzeń (`event.*`, kontrakt w `crm/eventActivity`)
      // - zarówno wpisy firmy (sponsoring, faktura zbiorcza), jak i jej ludzi.
      const kind = isCompanyNote ? "note" : isEventActivityAction(action) ? "event" : "audit";
      events.push({
        id: `a:${a.id as string}`,
        kind,
        action,
        created_at: String(a.created_at ?? ""),
        actor_id: (a.actor_id as string | null) ?? null,
        lead_id: entityType === "crm_lead" ? entityId : null,
        lead_label: entityType === "crm_lead" && entityId ? (leadLabel[entityId] ?? null) : null,
        body: isCompanyNote ? ((meta?.body as string | null) ?? null) : undefined,
        metadata: meta,
      });
    }
    for (const n of (notes.data as Array<Record<string, unknown>>) ?? []) {
      const leadId = (n.lead_id as string) ?? null;
      events.push({
        id: `n:${n.id as string}`,
        kind: "note",
        action: "crm.note.add",
        created_at: String(n.created_at ?? ""),
        actor_id: (n.author_id as string | null) ?? null,
        lead_id: leadId,
        lead_label: leadId ? (leadLabel[leadId] ?? null) : null,
        body: (n.body as string | null) ?? null,
      });
    }
    for (const l of leads) {
      events.push({
        id: `lc:${l.id}`,
        kind: "lead_created",
        action: "crm.lead.created",
        created_at: l.created_at,
        actor_id: null,
        lead_id: l.id,
        lead_label: leadLabel[l.id] ?? null,
      });
    }
    events.sort((x, y) => (x.created_at < y.created_at ? 1 : -1));
    return { json: j(events.slice(0, 100)) };
  });

// ============ Bulk operations ============

const BulkUpdateInput = z.object({
  ids: z.array(z.guid()).min(1).max(500),
  country: z.string().trim().max(120).nullable().optional(),
  branch: z.string().trim().max(200).nullable().optional(),
});

export const bulkUpdateCrmCompanies = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => BulkUpdateInput.parse(d))
  .handler(async ({ data, context }) => {
    const { ids, ...patch } = data;
    if (Object.keys(patch).length === 0) return { ok: true, updated: 0 };
    const res = await looseTable(context, "crm_companies").update(patch).in("id", ids);
    if (res.error) throw new Error(res.error.message);
    try {
      await looseTable(context, "audit_log").insert({
        actor_id: (context as { userId: string }).userId,
        action: "crm.company.bulk_update",
        entity_type: "crm_company",
        entity_id: null,
        metadata: { count: ids.length, fields: Object.keys(patch) },
      });
    } catch {
      /* audyt best-effort */
    }
    return { ok: true, updated: ids.length };
  });

const BulkDeleteInput = z.object({ ids: z.array(z.guid()).min(1).max(200) });

export const bulkDeleteCrmCompanies = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => BulkDeleteInput.parse(d))
  .handler(async ({ data, context }) => {
    const client = looseClient(context);
    const userId = (context as { userId: string }).userId;
    const [{ data: isAdmin }, { data: isSuper }] = await Promise.all([
      client.rpc("has_role", { _user_id: userId, _role: "admin" }),
      client.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
    ]);
    if (!isAdmin && !isSuper) throw new Error("forbidden");

    const detached = await detachCompaniesFromMembers(context, data.ids);

    const res = await looseTable(context, "crm_companies").delete().in("id", data.ids);
    if (res.error) throw new Error(res.error.message);
    try {
      await looseTable(context, "audit_log").insert({
        actor_id: userId,
        action: "crm.company.bulk_delete",
        entity_type: "crm_company",
        entity_id: null,
        metadata: { count: data.ids.length, ids: data.ids },
      });
    } catch {
      /* audyt best-effort */
    }
    return { ok: true, deleted: data.ids.length, detached };
  });

/**
 * Odpina członków i kontakty od kartotek, które za chwilę znikną. Bez tego w
 * katalogu członków zostawałyby wskazania na nieistniejące firmy.
 */
async function detachCompaniesFromMembers(
  context: { readonly supabase: unknown },
  ids: readonly string[],
): Promise<{ profiles: number; leads: number }> {
  const empty = { profiles: 0, leads: 0 };
  try {
    const { data: rows } = await looseTable(context, "crm_companies")
      .select("id, tenant_id")
      .in("id", [...ids]);
    const byTenant = new Map<string, string[]>();
    for (const row of rowsOf({ data: rows, error: null })) {
      const r = row as { id?: string; tenant_id?: string };
      if (!r.id || !r.tenant_id) continue;
      byTenant.set(r.tenant_id, [...(byTenant.get(r.tenant_id) ?? []), r.id]);
    }
    if (byTenant.size === 0) return empty;
    const [{ supabaseAdmin }, { detachCompanyFromMembers }] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("@/lib/crm/companySync.server"),
    ]);
    const totals = { ...empty };
    for (const [tenantId, companyIds] of byTenant) {
      const res = await detachCompanyFromMembers(supabaseAdmin, { tenantId, companyIds });
      totals.profiles += res.profiles;
      totals.leads += res.leads;
    }
    return totals;
  } catch {
    return empty;
  }
}

/** Usunięcie pojedynczej kartoteki firmy (z odpięciem członków). */
export const deleteCrmCompany = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const client = looseClient(context);
    const userId = (context as { userId: string }).userId;
    const [{ data: isAdmin }, { data: isSuper }] = await Promise.all([
      client.rpc("has_role", { _user_id: userId, _role: "admin" }),
      client.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
    ]);
    if (!isAdmin && !isSuper) throw new Error("forbidden");

    const detached = await detachCompaniesFromMembers(context, [data.id]);
    const res = await looseTable(context, "crm_companies").delete().eq("id", data.id);
    if (res.error) throw new Error(res.error.message);
    try {
      await looseTable(context, "audit_log").insert({
        actor_id: userId,
        action: "crm.company.delete",
        entity_type: "crm_company",
        entity_id: data.id,
        metadata: { detached },
      });
    } catch {
      /* audyt best-effort */
    }
    return { ok: true, detached };
  });
