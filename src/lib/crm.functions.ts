// CRM server functions. To avoid TanStack Start's strict structural serializer
// rejecting Supabase `unknown` (inet/jsonb) columns, deep results are returned
// as a JSON string in `json` and parsed on the client (see lib/crm.client.ts).
import { createServerFn } from "@tanstack/react-start";
import { requireCrmStaff } from "@/integrations/supabase/require-staff";
import type { Database } from "@/integrations/supabase/types";
import { withCommandIdempotency, type RpcClient } from "@/lib/http/idempotency";
import { DEFAULT_SCORING_WEIGHTS } from "@/lib/crm/scoring";
import { csvDocument } from "@/lib/crm/csv";
import { CONSENT_LOG_TIMELINE_SELECT, type ConsentLogTimelineRow } from "@/lib/crm/consentLog";
import {
  leadTimelineEventFromAudit,
  leadTimelineEventsFromJourneys,
  type LeadTimelineAuditRow,
  type LeadTimelineEvent,
} from "@/lib/crm/leadTimeline";
import type { JourneyLeadEnrollment } from "@/lib/journeys/dto";
import { parseLeadEnrollments } from "@/lib/journeys/parse";
import { z } from "zod";
import {
  looseClient,
  looseTable,
  rowsOf,
  fetchRows,
  type LooseResult,
} from "@/lib/supabase/looseQuery";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";
import { CRM_TAG_MAX, type STAGE_HISTORY_DIMENSIONS } from "@/lib/crm/lifecycle";
import { isMigrationPending } from "@/lib/supabase/migrationPending";
import {
  avatarLookupChunks,
  avatarLookupKeys,
  chunked,
  contactFilter,
  leadAvatarsByKey,
  matchChunkAvatars,
  type LeadAvatar,
  type LeadEmailRow,
  type ProfileAvatarRow,
} from "@/lib/crm/leadAvatars";
import { whereEmail } from "@/lib/crm/emailMatch";
import { readAllByKey } from "@/lib/crm/keysetPages";
import { nullIfBlank } from "@/lib/crm/text";
import { resolveCallerTenantId } from "@/lib/crm/callerTenant";
import { resolveLeadAccount, type LeadAccountRow } from "@/lib/crm/leadAccount";
import { postgrestQuotedList } from "@/lib/supabase/postgrestFilterValue";
import {
  LeadListFilterSchema,
  ManualLifecycleStageSchema,
  LeadSortDirSchema,
  LeadSortKeySchema,
  LeadStageSchema,
  applyLeadFilterSpec,
  applyLeadSortSpec,
  buildLeadFilterSpec,
  sortLeadRows,
  type LeadFilterQuery,
} from "@/lib/crm/leadListSpec";

const STAGE_ENUM = LeadStageSchema;

// Rola systemowa prosto z wygenerowanego enuma `public.app_role` - literał
// spoza niego PostgREST odbija jako 22P02, a nie jako pusty wynik.
type AppRole = Database["public"]["Enums"]["app_role"];

// Wejście listy = WSPÓLNY opis filtra (lib/crm/leadListSpec.ts) + paginacja
// i zakres tenanta, które są sprawą wyłącznie serwera. Filtry stały tu
// wcześniej jako druga, niezależna lista pól - obok predykatów klientowych
// w leadViews.ts; rozjazd między nimi był kwestią czasu, nie ryzykiem.
const ListInput = LeadListFilterSchema.extend({
  // Paginacja serwerowa: limit = rozmiar strony, page liczona od 1. Odpowiedź
  // niesie total z count:"exact", więc admin zawsze widzi pełny rozmiar zbioru.
  limit: z.number().int().min(1).max(500).default(200),
  page: z.number().int().min(1).max(10_000).default(1),
  // Sortowanie serwerowe: przy paginacji porządek MUSI liczyć się w SQL (strona
  // posortowana klientem kłamałaby o kolejności globalnej).
  sort: LeadSortKeySchema.default("activity"),
  sort_dir: LeadSortDirSchema.default("desc"),
});
type ListParams = z.infer<typeof ListInput>;

const j = (v: unknown): string => JSON.stringify(v ?? null);

// Filtry listy leadów - jedno źródło prawdy dla listy (paginowanej), eksportu
// CSV oraz predykatów klientowych w leadViews.ts. Cała reguła („co znaczy
// źródło = import", jak escapujemy frazę, gdzie lądują NULL-e) mieszka
// w lib/crm/leadListSpec.ts; tutaj zostaje wyłącznie wykonanie opisu na
// zapytaniu PostgREST. Bramka parytetu (leadListParity.test.ts) pilnuje, że
// oba wykonania dają ten sam zbiór i tę samą kolejność.
export function applyLeadListFilters<Q extends LeadFilterQuery<Q>>(q: Q, data: ListParams): Q {
  return applyLeadFilterSpec(q, buildLeadFilterSpec(data));
}

export function applyLeadListSort<Q extends LeadFilterQuery<Q>>(q: Q, data: ListParams): Q {
  // nullsFirst: false trzyma puste follow-upy/firmy na końcu niezależnie od
  // kierunku; id jako tiebreaker daje deterministyczne okna paginacji.
  return applyLeadSortSpec(q, data.sort, data.sort_dir);
}

export const listCrmLeads = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => ListInput.parse(d))
  .handler(async ({ data, context }) => {
    const from = (data.page - 1) * data.limit;
    let q = looseTable(context, "crm_leads").select("*", { count: "exact" });
    q = applyLeadListFilters(q, data);
    q = applyLeadListSort(q, data).range(from, from + data.limit - 1);
    const { data: leads, error, count } = await q;
    if (error) throw new Error(error.message);
    return {
      json: j(leads ?? []),
      total: count ?? 0,
      page: data.page,
      pageSize: data.limit,
    };
  });

const IdInput = z.object({ id: z.guid() });

export const getCrmLead = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: lead, error } = await looseTable(context, "crm_leads")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!lead) throw new Error("Lead not found");
    const L = lead as { email: string; tenant_id: string; id: string };

    const [messages, subs, consents, notes] = await Promise.all([
      fetchRows(
        whereEmail(
          looseTable(context, "contact_messages").select(
            // `form_id` + `custom` niosą warstwę rekrutacyjną (rola, dział,
            // poziom, termin, LinkedIn, CV), a osadzone `career_applications`
            // dokłada etap procesu - bez nich moduł „Rekrutacja" na karcie
            // kontaktu nie ma z czego się zrenderować.
            "id, form_type, form_id, form_name, subject, message, lang, source, page_url, referer, ip, consents, newsletter_opt_in, consent, custom, created_at, career_applications(id, stage, stage_changed_at, stage_note, rating, rejection_reason, next_step_at, owner_id)",
          ),
          L.email,
        )
          .eq("tenant_id", L.tenant_id)
          .order("created_at", { ascending: false })
          .limit(100),
      ),
      fetchRows(
        whereEmail(
          looseTable(context, "newsletter_subscribers").select(
            "id, status, source, source_form_id, source_form_name, language, ip, consents, confirmed_at, created_at, updated_at",
          ),
          L.email,
        )
          .eq("tenant_id", L.tenant_id)
          .order("created_at", { ascending: false })
          .limit(50),
      ),
      fetchRows(
        whereEmail(looseTable(context, "crm_consent_log").select("*"), L.email)
          .eq("tenant_id", L.tenant_id)
          .order("created_at", { ascending: false })
          .limit(200),
      ),
      fetchRows(
        looseTable(context, "crm_lead_notes")
          .select("id, body, author_id, created_at")
          .eq("lead_id", L.id)
          .order("created_at", { ascending: false }),
      ),
    ]);

    const profile_avatar_url = await leadCardAvatar(context, lead as LeadCardRow);

    return {
      json: j({ lead, messages, subscriptions: subs, consents, notes, profile_avatar_url }),
    };
  });

const UpdateInput = z.object({
  id: z.guid(),
  stage: STAGE_ENUM.optional(),
  owner_id: z.guid().nullable().optional(),
  tags: z.array(z.string().max(CRM_TAG_MAX)).max(40).optional(),
  follow_up_at: z.string().datetime().nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  company: z.string().max(200).nullable().optional(),
  company_id: z.guid().nullable().optional(),
  first_name: z.string().max(100).nullable().optional(),
  last_name: z.string().max(100).nullable().optional(),
  position: z.string().max(200).nullable().optional(),
  country: z.string().max(120).nullable().optional(),
  linkedin_url: z
    .string()
    .max(400)
    .nullable()
    .optional()
    .refine((v) => v == null || v === "" || /^https?:\/\//i.test(v), {
      message: "linkedin_url must start with http(s)://",
    }),
});

export const updateCrmLead = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => UpdateInput.parse(d))
  .handler(async ({ data, context }) => {
    const { id, ...patch } = data;

    // Tenant isolation: read the lead first, then restrict the update to that
    // tenant. Also validate any company_id change belongs to the same tenant.
    const { data: lead } = (await looseTable(context, "crm_leads")
      .select("id, tenant_id, company, company_id")
      .eq("id", id)
      .maybeSingle()) as {
      data: {
        id: string;
        tenant_id: string;
        company: string | null;
        company_id: string | null;
      } | null;
    };
    if (!lead) throw new Error("lead_not_found");

    // Inna nazwa to inna firma: stare powiązanie znika, a baza łączy na nowo,
    // gdy nazwa wskazuje jednoznacznie. Inaczej karta pokazywałaby nową nazwę
    // z odnośnikiem do poprzedniej firmy.
    if (
      lead.company_id &&
      patch.company !== undefined &&
      patch.company_id === undefined &&
      nullIfBlank(patch.company) !== nullIfBlank(lead.company)
    ) {
      patch.company_id = null;
    }

    if (patch.company_id) {
      const { data: company } = (await looseTable(context, "crm_companies")
        .select("id, tenant_id")
        .eq("id", patch.company_id)
        .maybeSingle()) as { data: { id: string; tenant_id: string } | null };
      if (!company || company.tenant_id !== lead.tenant_id) {
        throw new Error("company_tenant_mismatch");
      }
    }

    const res = await looseTable(context, "crm_leads")
      .update({ ...patch, tenant_id: lead.tenant_id })
      .eq("id", id)
      .eq("tenant_id", lead.tenant_id);
    if (res.error) throw new Error(res.error.message);
    return { ok: true };
  });

// ── Cykl życia kontaktu (hub S4) ────────────────────────────────────────────
//
// Etap cyklu życia NIE idzie przez `updateCrmLead`: strażnik kolumn huba
// (Z-06, 20261020130000) odrzuca zmianę `lifecycle_stage` z PostgREST, bo
// zapis musi przejść przez pierwszeństwo pisarzy (billing > ręcznie >
// ścieżka = przepis) i zostawić wpis historii. Panel woła RPC
// `admin_crm_set_lifecycle_stage` - najemca i autor zmiany z sesji, źródło
// `manual`. Etapów klienta panel nie nadaje (należą do billingu).

const LifecycleInput = z.object({
  id: z.guid(),
  // Etapy klienta odrzucone już tu (należą do billingu) - wspólny słownik
  // z listą wyboru karty kontaktu (`leadListSpec.MANUAL_LIFECYCLE_STAGES`).
  stage: ManualLifecycleStageSchema,
});

/** Wynik `crm_set_lifecycle_stage` (jsonb) - co się stało i dlaczego nie. */
export interface LeadLifecycleChange {
  changed: boolean;
  from: string | null;
  to: string;
  /** `billing_owned` | `unchanged` | `precedence` | `backward` albo `null`. */
  skipped: string | null;
}

export const setLeadLifecycleStage = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => LifecycleInput.parse(d))
  .handler(async ({ data, context }): Promise<LeadLifecycleChange> => {
    const { data: raw, error } = await (context.supabase as unknown as RpcCallable).rpc(
      "admin_crm_set_lifecycle_stage",
      { p_lead_id: data.id, p_stage: data.stage },
    );
    if (error) {
      // Kody z RPC mają czytelne znaczenie dla panelu - nie „błąd serwera".
      if (error.code === "P0002") throw new Error("lead_not_found");
      if (error.code === "42501") throw new Error("forbidden");
      throw new Error(error.message);
    }
    const r = (raw ?? {}) as Record<string, unknown>;
    return {
      changed: r.changed === true,
      from: typeof r.from === "string" ? r.from : null,
      to: typeof r.to === "string" ? r.to : data.stage,
      skipped: typeof r.skipped === "string" ? r.skipped : null,
    };
  });

/** Wiersz historii etapów (`crm_lead_stage_history`) dla karty leada. */
export interface LeadStageHistoryRow {
  id: number;
  dimension: (typeof STAGE_HISTORY_DIMENSIONS)[number];
  from_value: string | null;
  to_value: string;
  source: string;
  actor_id: string | null;
  journey_id: string | null;
  changed_at: string;
}

const StageHistoryInput = z.object({
  id: z.guid(),
  limit: z.number().int().min(1).max(500).default(100),
});

// Odczyt pod RLS (`crm_lead_stage_history_staff_read`: najemca z sesji
// + admin/editor) - klient użytkownika, bez roli serwisowej.
export const getCrmLeadStageHistory = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => StageHistoryInput.parse(d))
  .handler(async ({ data, context }) => {
    const result = await looseTable(context, "crm_lead_stage_history")
      .select("id, dimension, from_value, to_value, source, actor_id, journey_id, changed_at")
      .eq("lead_id", data.id)
      .order("changed_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(data.limit);
    if (result.error) throw new Error(result.error.message);
    return { json: j(rowsOf(result)) };
  });

// Konto członka leada dla kart czytanych rolą serwisową: lead pod RLS sesji,
// powiązanie wyłącznie z systemowego `crm_leads.user_id`, profil w najemcy
// leada (lib/crm/leadAccount.ts). Nigdy po edytowalnym e-mailu leada.
async function leadAccountFor(context: { readonly supabase: unknown }, leadId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = looseClient({ supabase: supabaseAdmin });
  return resolveLeadAccount(
    {
      readLead: async (id) => {
        const res = await looseTable(context, "crm_leads")
          .select("user_id, tenant_id")
          .eq("id", id)
          .returns<LeadAccountRow>()
          .maybeSingle();
        if (res.error) throw new Error(res.error.message);
        return res.data;
      },
      profileInTenant: async (userId, tenantId) => {
        const res = await admin
          .from("profiles")
          .select("id")
          .eq("id", userId)
          .eq("tenant_id", tenantId)
          .returns<{ id: string }>()
          .maybeSingle();
        if (res.error) throw new Error(res.error.message);
        return res.data !== null;
      },
    },
    leadId,
  );
}

// Metering: ile bezpłatnych artykułów zużył użytkownik powiązany z leadem
// w bieżącym miesiącu kalendarzowym. Konto z systemowego powiązania leada
// (leadAccountFor) w obrębie tenanta. Widoczne wyłącznie dla staff (requireCrmStaff).
export const getCrmLeadMonthlyMetering = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = looseClient({ supabase: supabaseAdmin });
    const account = await leadAccountFor(context, data.id);
    if (!account) return { json: j(null) };
    const { userId } = account;
    const lead = { tenant_id: account.tenantId };

    const period = new Date();
    period.setUTCDate(1);
    period.setUTCHours(0, 0, 0, 0);
    const periodStr = period.toISOString().slice(0, 10);

    const [msRes, mvRes] = await Promise.all([
      admin
        .from("metering_settings")
        .select("member_monthly_limit, enabled")
        .eq("tenant_id", lead.tenant_id)
        .returns<{ member_monthly_limit: number | null; enabled: boolean | null }>()
        .maybeSingle(),
      admin
        .from("metered_views")
        .select("id")
        .eq("tenant_id", lead.tenant_id)
        .eq("user_id", userId)
        .eq("period_month", periodStr)
        .limit(1000),
    ]);
    const ms = msRes.data;
    const monthly_limit = ms?.member_monthly_limit ?? 5;
    const used = rowsOf(mvRes).length;
    return {
      json: j({
        used,
        monthly_limit,
        remaining: Math.max(monthly_limit - used, 0),
        period_month: periodStr,
        enabled: ms?.enabled ?? true,
        user_id: userId,
      }),
    };
  });

// Członkostwo leada: konto z systemowego powiązania leada (leadAccountFor)
// w obrębie tenanta, potem te same źródła co RPC current_membership_tier
// (aktywne subskrypcje płatne, nadania poza planem, miejsca w organizacjach),
// rozstrzygnięte czystą funkcją resolveLeadMembership (lib/crm/membershipSummary).
// Sprzedaż widzi przy leadzie realny status członkowski - jedno źródło prawdy
// z /pricing i profilem, bez osobnej kolumny do desynchronizacji.
export const getCrmLeadMembership = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = looseClient({ supabase: supabaseAdmin });
    const account = await leadAccountFor(context, data.id);
    if (!account) return { json: j(null) };
    const { userId } = account;
    const lead = { tenant_id: account.tenantId };

    const { resolveLeadMembership } = await import("@/lib/crm/membershipSummary");
    const [tiersRes, subsRes, grantsRes, seatsRes] = await Promise.all([
      admin
        .from("membership_tiers")
        .select("key, rank, name_pl, name_en, is_default")
        .eq("tenant_id", lead.tenant_id)
        .eq("active", true)
        .returns<{
          key: string;
          rank: number;
          name_pl: string;
          name_en: string;
          is_default: boolean;
        }>(),
      admin
        .from("user_subscriptions")
        .select(
          "id, status, started_at, current_period_end, canceled_at, plan:access_plans(id, name_pl, name_en, interval, tier_key)",
        )
        .eq("tenant_id", lead.tenant_id)
        .eq("user_id", userId)
        .eq("status", "active")
        .order("started_at", { ascending: false })
        .limit(20)
        .returns<{
          id: string;
          status: string;
          started_at: string;
          current_period_end: string | null;
          canceled_at: string | null;
          plan: {
            id: string;
            name_pl: string;
            name_en: string;
            interval: string;
            tier_key: string | null;
          } | null;
        }>(),
      admin
        .from("membership_grants")
        .select("tier_key, source, starts_at, expires_at, revoked_at")
        .eq("tenant_id", lead.tenant_id)
        .eq("user_id", userId)
        .limit(50)
        .returns<{
          tier_key: string;
          source: string;
          starts_at: string;
          expires_at: string | null;
          revoked_at: string | null;
        }>(),
      admin
        .from("organization_seats")
        .select(
          "claimed_at, org:member_organizations(id, name, tier_key, status, starts_at, expires_at)",
        )
        .eq("tenant_id", lead.tenant_id)
        .eq("user_id", userId)
        .limit(20)
        .returns<{
          claimed_at: string | null;
          org: {
            id: string;
            name: string;
            tier_key: string;
            status: string;
            starts_at: string;
            expires_at: string | null;
          } | null;
        }>(),
    ]);

    const summary = resolveLeadMembership({
      now: new Date(),
      userId,
      tiers: tiersRes.data ?? [],
      subscriptions: subsRes.data ?? [],
      grants: grantsRes.data ?? [],
      orgSeats: seatsRes.data ?? [],
    });
    return { json: j(summary) };
  });

// Profile sync: lead → profil przez systemowe powiązanie `crm_leads.user_id`
// (leadAccountFor; nigdy po edytowalnym e-mailu leada), zwraca podstawowe dane profilu + doświadczenie, umiejętności, aktualne CV,
// nagrody i wykształcenie. RLS experiences/skills jest owner-only, więc staff
// (po requireCrmStaff) używa admina.
//
// RODO: wyniki testu osobowości (Big5) CELOWO NIE są tu zwracane. Migracja
// 20260711120000 usunęła je z widoczności nawet dla adminów tenanta jako dane
// psychometryczne; odczyt service-rolem w CRM obchodziłby tę decyzję bez zgody
// i bez celu przetwarzania (audyt RODO). Do CRM nie są potrzebne.
const ProfileSyncInput = z.object({ lead_id: z.guid() });
export const getCrmLeadProfileSync = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => ProfileSyncInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = looseClient({ supabase: supabaseAdmin });
    const account = await leadAccountFor(context, data.lead_id);
    if (!account) return { json: j({ matched: false }) };

    const profileRes = (await admin
      .from("profiles")
      .select(
        "id, tenant_id, display_name, first_name, last_name, avatar_url, cover_url, job_title, current_company, current_company_id, location, phone, slug, bio_pl, bio_en, linkedin_url, twitter_url, website_url, discoverable, verified_at, contact_email, email",
      )
      .eq("id", account.userId)
      .eq("tenant_id", account.tenantId)
      .limit(1)) as { data: Array<Record<string, unknown>> | null };
    const profile = profileRes.data?.[0] ?? null;
    if (!profile) return { json: j({ matched: false }) };

    const userId = profile.id as string;
    const tenantId = profile.tenant_id as string;

    const [expRes, skillsRes, cvRes, awardsRes, eduRes] = await Promise.all([
      admin
        .from("profile_experiences")
        .select(
          "id, role_title, company, location, start_date, end_date, is_current, description, logo_url",
        )
        .eq("user_id", userId)
        .eq("tenant_id", tenantId)
        .order("sort_order", { ascending: true })
        .limit(50),
      // Kolumny z bazy, aliasy dla karty CRM: tabela ma `label` (nie `name`)
      // i nie ma licznika rekomendacji - dawne `name, endorsements_count`
      // kończyło się 42703, a pusty wynik udawał profil bez umiejętności
      // (znalezisko kontraktu TS <-> SQL).
      admin
        .from("profile_skills")
        .select("id, name:label, level")
        .eq("user_id", userId)
        .eq("tenant_id", tenantId)
        .order("sort_order", { ascending: true })
        .limit(100),
      admin
        .from("profile_cv_files")
        .select("id, file_url, file_name, mime_type, size_bytes, version, uploaded_at")
        .eq("user_id", userId)
        .eq("is_current", true)
        .maybeSingle(),
      // `awarded_at` w bazie, `issued_on` w karcie CRM - ten sam rozjazd 42703.
      admin
        .from("profile_awards")
        .select("id, title, issuer, issued_on:awarded_at, description")
        .eq("user_id", userId)
        .order("awarded_at", { ascending: false })
        .limit(20),
      admin
        .from("profile_education")
        .select("id, school, degree, field, start_date, end_date, description")
        .eq("user_id", userId)
        .order("start_date", { ascending: false })
        .limit(20),
    ]);

    return {
      json: j({
        matched: true,
        profile,
        experiences: (expRes as { data: unknown }).data ?? [],
        skills: (skillsRes as { data: unknown }).data ?? [],
        cv: (cvRes as { data: unknown }).data ?? null,
        awards: (awardsRes as { data: unknown }).data ?? [],
        education: (eduRes as { data: unknown }).data ?? [],
      }),
    };
  });

const NoteInput = z.object({
  lead_id: z.guid(),
  body: z.string().trim().min(1).max(4000),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
});

export const addCrmNote = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => NoteInput.parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as { userId: string }).userId;
    const insertNote = async () => {
      const { error } = await looseTable(context, "crm_lead_notes").insert({
        lead_id: data.lead_id,
        body: data.body,
        author_id: userId,
      });
      if (error) throw new Error(error.message);
      return { ok: true };
    };
    // Idempotencja end-to-end (command_idempotency): retry HTTP / podwójne
    // wysłanie z tym samym kluczem dostaje zapamiętany wynik zamiast
    // zdublowanej notatki.
    if (data.idempotency_key) {
      const outcome = await withCommandIdempotency(context.supabase as unknown as RpcClient, {
        key: data.idempotency_key,
        command: "crm.add_note",
        run: insertNote,
      });
      return outcome.result;
    }
    return insertNote();
  });

export const deleteCrmNote = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const res = await looseTable(context, "crm_lead_notes").delete().eq("id", data.id);
    if (res.error) throw new Error(res.error.message);
    return { ok: true };
  });

export const exportCrmLeadsCsv = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => ListInput.parse(d))
  .handler(async ({ data, context }) => {
    // Eksport = dokładnie ten sam zestaw filtrów i porządek co lista, ale CAŁY
    // zbiór: `.limit(5000)` oddawał po cichu 1000 wierszy (sufit PostgREST).
    // Strony idą po `id`, a porządek listy nakłada wspólny opis sortu - porcje
    // po `last_activity_at` gubiłyby leady dotknięte w trakcie eksportu.
    // Wiersz opisujemy jako słownik: nie znamy pełnego kształtu widoku, a i tak
    // bierzemy z niego tylko kolumny z `cols`.
    const all = await readAllByKey<Record<string, unknown>>(
      (row) => String(row.id),
      (after, limit) => {
        const page = applyLeadListFilters(looseTable(context, "crm_leads").select("*"), data);
        return (after === null ? page : page.or(`id.gt.${after}`))
          .order("id", { ascending: true })
          .limit(limit)
          .returns<Record<string, unknown>>();
      },
    );
    const rows = sortLeadRows(all, data.sort, data.sort_dir);
    const cols = [
      "email",
      "first_name",
      "last_name",
      "phone",
      "company",
      "stage",
      "score",
      "score_band",
      "tags",
      "newsletter_status",
      "marketing_consent",
      "source_count",
      "follow_up_at",
      "last_activity_at",
      "created_at",
    ];
    // Ucieczka i neutralizacja formuł: `lib/crm/csv`. Escaper stał tu wklejony
    // (i drugi raz w eksporcie kroniki niżej), a trzeci eksport CRM - lista firm
    // - miał własną wersję BEZ neutralizacji. Jedna reguła bezpieczeństwa
    // w trzech kopiach o trzech różnych poziomach ochrony; teraz jedna, testowana.
    return {
      csv: csvDocument(
        cols,
        rows.map((r) => cols.map((c) => r[c])),
      ),
      count: rows.length,
    };
  });

// ============ Integrations: partnerzy CRM (multi-endpoint) ============
//
// Konfiguracja partnerów żyje w integration_endpoints (transport + sekret w
// Vault) i crm_webhook_endpoints (profil CRM: auth_kind, forward_stages,
// consent_mapping) - migracja 20260802131000. CRUD idzie klientem pod RLS
// (jak /admin/integrations); tutaj tylko ręczny push leada, który zamiast
// synchronicznego fetch-a ląduje w outboxie integration_deliveries (retry +
// backoff + status dead), a potem opportunistycznie budzi dispatcher.

const PushInput = z.object({
  lead_id: z.guid(),
  endpoint_id: z.guid().optional(),
});

export type PushLeadResult = {
  ok: boolean;
  enqueued: number;
  delivered: number;
  failed: number;
  error?: string;
};

export const pushLeadToPartners = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => PushInput.parse(d))
  .handler(async ({ data, context }): Promise<PushLeadResult> => {
    const { data: enqueued, error } = await looseClient(context).rpc("crm_enqueue_lead_push", {
      p_lead_id: data.lead_id,
      p_endpoint_id: data.endpoint_id ?? null,
    });
    if (error) throw new Error(error.message);
    const queued = Number(enqueued ?? 0);
    if (queued === 0) {
      return { ok: false, enqueued: 0, delivered: 0, failed: 0, error: "no_active_endpoints" };
    }
    // Natychmiastowy tick dispatchera, żeby ręczny push miał efekt od ręki;
    // gdy tick padnie, dostawa i tak zostaje w outboxie i pójdzie retry-em.
    const { runIntegrationDispatch } = await import("@/lib/integrations/dispatch.functions");
    try {
      const summary = await runIntegrationDispatch(Math.min(Math.max(queued * 2, 5), 20));
      return { ok: true, enqueued: queued, delivered: summary.delivered, failed: summary.failed };
    } catch {
      return { ok: true, enqueued: queued, delivered: 0, failed: 0 };
    }
  });

// ============ Timeline & exports ============

// Jeden typ z `leadTimeline.ts` - unia typów wpisów nie ma drugiej kopii.
export type TimelineEvent = LeadTimelineEvent;

/**
 * Zapisy kontaktu do ścieżek komunikacji (typ „journey" na osi, SPEC §2.7).
 * RPC S5 bierze najemcę i rolę z sesji (admin|redaktor), więc payload niesie
 * tylko identyfikator leada. Ścieżki są DODATKIEM osi, nie jej warunkiem:
 * odmowa roli (42501 - personel CRM bez roli huba), funkcja niewdrożona
 * (42883) albo kształt spoza kontraktu (`parseLeadEnrollments` rzuca) dają
 * oś bez tych wpisów, a nie błąd całej karty.
 */
async function leadJourneyEnrollments(
  context: { supabase: unknown },
  leadId: string,
): Promise<JourneyLeadEnrollment[]> {
  const { data, error } = await (context.supabase as RpcCallable).rpc(
    "admin_journey_lead_enrollments",
    { p_lead_id: leadId },
  );
  if (error) return [];
  try {
    return parseLeadEnrollments(data);
  } catch {
    return [];
  }
}

async function buildLeadTimeline(
  context: { supabase: unknown },
  leadId: string,
): Promise<{ lead: Record<string, unknown>; events: TimelineEvent[] }> {
  const { data: lead, error } = await looseTable(context, "crm_leads")
    .select("*")
    .eq("id", leadId)
    .maybeSingle();
  if (error || !lead) throw new Error(error?.message ?? "Lead not found");
  const L = lead as { id: string; tenant_id: string; email: string };

  const [messages, subs, consents, notes, audits, journeys] = await Promise.all([
    fetchRows(
      whereEmail(
        looseTable(context, "contact_messages").select(
          "id, form_name, form_type, subject, message, page_url, lang, created_at",
        ),
        L.email,
      )
        .eq("tenant_id", L.tenant_id)
        .order("created_at", { ascending: false })
        .limit(200)
        .returns<{
          id: string;
          form_name: string | null;
          form_type: string | null;
          subject: string | null;
          message: string;
          created_at: string;
          page_url: string | null;
          lang: string;
        }>(),
    ),
    fetchRows(
      whereEmail(
        looseTable(context, "newsletter_subscribers").select(
          "id, status, source_form_name, confirmed_at, created_at",
        ),
        L.email,
      )
        .eq("tenant_id", L.tenant_id)
        .order("created_at", { ascending: false })
        .limit(50)
        .returns<{
          id: string;
          status: string;
          source_form_name: string | null;
          confirmed_at: string | null;
          created_at: string;
        }>(),
    ),
    fetchRows(
      whereEmail(
        looseTable(context, "crm_consent_log").select(CONSENT_LOG_TIMELINE_SELECT),
        L.email,
      )
        .eq("tenant_id", L.tenant_id)
        .order("created_at", { ascending: false })
        .limit(500)
        .returns<ConsentLogTimelineRow>(),
    ),
    fetchRows(
      looseTable(context, "crm_lead_notes")
        .select("id, body, author_id, created_at")
        .eq("lead_id", L.id)
        .order("created_at", { ascending: false })
        .returns<{ id: string; body: string; author_id: string | null; created_at: string }>(),
    ),
    fetchRows(
      looseTable(context, "audit_log")
        .select("id, action, actor_id, metadata, created_at")
        .eq("entity_type", "crm_lead")
        .eq("entity_id", L.id)
        .order("created_at", { ascending: false })
        .limit(500)
        .returns<LeadTimelineAuditRow>(),
    ),
    leadJourneyEnrollments(context, L.id),
  ]);

  const ev: TimelineEvent[] = [];
  for (const m of messages)
    ev.push({
      id: `msg:${m.id}`,
      type: "submit",
      at: m.created_at,
      title: m.form_name ?? m.form_type ?? "contact form",
      detail: (m.subject ? `${m.subject}\n\n` : "") + m.message,
      meta: { lang: m.lang, page_url: m.page_url ?? null },
    });
  for (const s of subs) {
    ev.push({
      id: `sub:${s.id}`,
      type: "newsletter",
      at: s.created_at,
      title: `Newsletter: ${s.status}`,
      detail: s.source_form_name ?? null,
      meta: { status: s.status },
    });
    if (s.confirmed_at)
      ev.push({
        id: `sub-doi:${s.id}`,
        type: "newsletter",
        at: s.confirmed_at,
        title: "Newsletter: confirmed (DOI)",
        detail: s.source_form_name ?? null,
        meta: { status: "confirmed" },
      });
  }
  for (const c of consents)
    ev.push({
      id: `cns:${c.id}`,
      type: "consent",
      at: c.created_at,
      title: `${c.consent_key}: ${c.given ? "granted" : "revoked"}`,
      detail: c.consent_text,
      meta: { form: c.form_name, version: c.consent_version, given: c.given },
    });
  for (const n of notes)
    ev.push({
      id: `nt:${n.id}`,
      type: "note",
      at: n.created_at,
      title: "Note",
      detail: n.body,
      meta: { author_id: n.author_id },
    });
  // Aktywność z Wydarzeń (`event.*`) dostaje własny typ i zdanie z metadanych.
  for (const a of audits) ev.push(leadTimelineEventFromAudit(a));
  // Ścieżki komunikacji: wejście i koniec każdego zapisu (zdanie PL/EN w `meta`).
  ev.push(...leadTimelineEventsFromJourneys(journeys));
  ev.sort((a, b) => (a.at < b.at ? 1 : -1));
  return { lead: lead as Record<string, unknown>, events: ev };
}

export const getCrmLeadTimeline = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const r = await buildLeadTimeline(context, data.id);
    return { json: j(r) };
  });

export const exportCrmLeadTimelineCsv = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { lead, events } = await buildLeadTimeline(context, data.id);
    // Ta sama wspólna serializacja, co w eksporcie listy leadów wyżej.
    const cols = ["at", "type", "title", "detail", "meta"];
    return {
      csv: csvDocument(
        cols,
        events.map((e) => [e.at, e.type, e.title, e.detail ?? "", e.meta ?? ""]),
      ),
      email: (lead as { email: string }).email,
      count: events.length,
    };
  });

// ============ Lead scoring ============
//
// Liczenie żyje w bazie (compute_crm_lead_score, migracja 20260718130000);
// poniżej tylko cienkie mostki: odczyt/zapis ustawień per tenant i wywołanie
// przeliczeń przez SECURITY DEFINER RPC (guardy ról w funkcjach SQL).

const ScoringWeightInput = z.object({
  points: z.number().int().min(0).max(1000).optional(),
  cap: z.number().int().min(0).max(1000).optional(),
});

const ScoringSettingsInput = z
  .object({
    enabled: z.boolean(),
    half_life_days: z.number().int().min(1).max(365),
    horizon_days: z.number().int().min(7).max(1095),
    hot_threshold: z.number().int().min(1).max(10000),
    warm_threshold: z.number().int().min(1).max(10000),
    cool_threshold: z.number().int().min(1).max(10000),
    weights: z.record(z.string().max(60), ScoringWeightInput).default({}),
  })
  .refine((s) => s.hot_threshold > s.warm_threshold && s.warm_threshold > s.cool_threshold, {
    message: "thresholds_must_descend",
  });

// Scoring to konfiguracja/akcje sztabowe - wymuszamy requireCrmStaff (rola +
// step-up MFA) obok backstopu w RPC/RLS (dwie niezależne warstwy, doktryna repo).
export const getCrmScoringSettings = createServerFn({ method: "GET" })
  .middleware([requireCrmStaff])
  .handler(async ({ context }) => {
    // RLS: staff czyta wiersz swojego tenanta; brak wiersza = domyślne.
    const { data: row, error } = await looseTable(context, "crm_scoring_settings")
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { json: j(row ?? null) };
  });

export const upsertCrmScoringSettings = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => ScoringSettingsInput.parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as { userId: string }).userId;
    const client = looseClient(context);
    const { data: isAdmin } = await client.rpc("has_role", { _user_id: userId, _role: "admin" });
    const { data: isSuper } = await client.rpc("is_super_admin");
    if (!isAdmin && !isSuper) throw new Error("Forbidden");
    const { data: tenantRow } = await looseTable(context, "profiles")
      .select("tenant_id")
      .eq("id", userId)
      .maybeSingle();
    const tenantId = (tenantRow as { tenant_id: string } | null)?.tenant_id;
    if (!tenantId) throw new Error("no_tenant");

    // Normalizacja nadpisań wag do PEŁNYCH obiektów {points, cap}: SQL scala
    // wagi płytkim `jsonb ||`, więc częściowy override (np. samo `points`)
    // wyzerowałby `cap` do NULL → sygnał bez sufitu. Domykamy inwariant na
    // zapisie, niezależnie od klienta.
    const weights: Record<string, { points: number; cap: number }> = {};
    for (const [key, w] of Object.entries(data.weights)) {
      const base = DEFAULT_SCORING_WEIGHTS[key as keyof typeof DEFAULT_SCORING_WEIGHTS];
      weights[key] = {
        points: w?.points ?? base?.points ?? 0,
        cap: w?.cap ?? base?.cap ?? 0,
      };
    }
    const payload = { ...data, weights };

    const { data: existing } = await looseTable(context, "crm_scoring_settings")
      .select("tenant_id")
      .maybeSingle();
    const res = existing
      ? await looseTable(context, "crm_scoring_settings").update(payload).eq("tenant_id", tenantId)
      : await looseTable(context, "crm_scoring_settings").insert({
          ...payload,
          tenant_id: tenantId,
        });
    if (res.error) throw new Error(res.error.message);
    return { ok: true };
  });

export const recomputeLeadScore = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: result, error } = await looseClient(context).rpc("recompute_crm_lead_score", {
      p_lead_id: data.id,
    });
    if (error) throw new Error(error.message);
    return { json: j(result) };
  });

const RecomputeAllInput = z.object({
  // Rozmiar porcji; klient pętli po kursorze `after_id` aż done=true.
  limit: z.number().int().min(1).max(1000).default(500),
  after_id: z.guid().nullable().optional(),
});

export const recomputeAllLeadScores = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => RecomputeAllInput.parse(d))
  .handler(
    async ({
      data,
      context,
    }): Promise<{ processed: number; lastId: string | null; done: boolean }> => {
      const { data: result, error } = await looseClient(context).rpc("recompute_crm_lead_scores", {
        p_limit: data.limit,
        p_after_id: data.after_id ?? null,
      });
      if (error) throw new Error(error.message);
      const r = (result ?? {}) as { processed?: number; last_id?: string | null; done?: boolean };
      return {
        processed: Number(r.processed ?? 0),
        lastId: r.last_id ?? null,
        done: r.done ?? true,
      };
    },
  );

// ============ Bulk operations & staff picker ============

const BulkUpdateInput = z.object({
  ids: z.array(z.guid()).min(1).max(500),
  stage: STAGE_ENUM.optional(),
  owner_id: z.guid().nullable().optional(),
  add_tags: z.array(z.string().trim().min(1).max(CRM_TAG_MAX)).max(20).optional(),
  remove_tags: z.array(z.string().trim().min(1).max(CRM_TAG_MAX)).max(20).optional(),
  marketing_consent: z.boolean().optional(),
});

// Zbiorcza edycja leadów. RLS + tenant scoping robi Postgres (policies na
// crm_leads); tutaj tylko przygotowujemy patch pól poza tagami i - jeśli są -
// operujemy na tagach per rekord (add_tags/remove_tags). Wartości poza
// tagami idą jednym UPDATE ... IN (...) dla wydajności.
//
// ODZNACZENIE ZGODY MARKETINGOWEJ to nie zwykła kolumna (przegląd R12,
// ustalenie 6). Gołe `marketing_consent = false` nie zostawiało śladu
// w `crm_consent_log`, więc most wydarzeń (`_event_person_crm_sync`) przy
// następnym wywołaniu widział dowód z księgi zgód i włączał zgodę z powrotem.
// Dlatego `false` idzie przez RPC `crm_leads_marketing_consent_withdraw`:
// UPDATE i wiersz given=false (źródło: personel) w JEDNEJ transakcji, najemca
// z profilu wołającego. Przy starej bazie (42883/PGRST202 - kod przed
// migracją) wracamy do dotychczasowego UPDATE.
export const bulkUpdateCrmLeads = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => BulkUpdateInput.parse(d))
  .handler(async ({ data, context }) => {
    const {
      ids,
      add_tags: addTags,
      remove_tags: removeTags,
      owner_id: ownerId,
      marketing_consent: marketingConsent,
      ...rest
    } = data;

    const flatPatch: Record<string, unknown> = { ...rest };
    if (typeof ownerId !== "undefined") flatPatch.owner_id = ownerId;
    let touched = 0;

    if (typeof marketingConsent === "boolean") {
      const { error: consentError } = marketingConsent
        ? await looseClient(context).rpc("crm_leads_marketing_consent_grant", { p_lead_ids: ids })
        : await context.supabase.rpc("crm_leads_marketing_consent_withdraw", { p_lead_ids: ids });
      if (consentError) {
        if (!isMigrationPending(consentError)) throw new Error(consentError.message);
        flatPatch.marketing_consent = marketingConsent;
      } else {
        touched = ids.length;
      }
    }

    if (Object.keys(flatPatch).length > 0) {
      const res = await looseTable(context, "crm_leads").update(flatPatch).in("id", ids);
      if (res.error) throw new Error(res.error.message);
      touched = ids.length;
    }

    if ((addTags?.length ?? 0) > 0 || (removeTags?.length ?? 0) > 0) {
      // Tagi to text[] - potrzebujemy per-rekord read-modify-write (Postgrest
      // nie udostępnia array_append/remove w PATCH bulk). Robimy w porcjach.
      const { data: rows } = await looseTable(context, "crm_leads")
        .select("id, tags")
        .in("id", ids)
        .returns<{ id: string; tags: string[] | null }>();
      for (const row of rows ?? []) {
        const current = new Set((row.tags ?? []).map((t) => t.trim()).filter(Boolean));
        for (const t of addTags ?? []) current.add(t);
        for (const t of removeTags ?? []) current.delete(t);
        const next = Array.from(current);
        const res = await looseTable(context, "crm_leads").update({ tags: next }).eq("id", row.id);
        if (res.error) throw new Error(res.error.message);
      }
      touched = Math.max(touched, (rows ?? []).length);
    }

    try {
      await looseTable(context, "audit_log").insert({
        actor_id: (context as { userId: string }).userId,
        action: "crm.lead.bulk_update",
        entity_type: "crm_lead",
        entity_id: null,
        metadata: {
          count: touched,
          // Zgoda idzie RPC, nie łatką - pole i tak trafia do śladu.
          fields:
            typeof marketingConsent === "boolean" && !("marketing_consent" in flatPatch)
              ? [...Object.keys(flatPatch), "marketing_consent"]
              : Object.keys(flatPatch),
          add_tags: addTags ?? [],
          remove_tags: removeTags ?? [],
        },
      });
    } catch {
      /* audyt best-effort */
    }
    return { ok: true, updated: touched };
  });

const BulkDeleteInput = z.object({ ids: z.array(z.guid()).min(1).max(200) });

export const bulkDeleteCrmLeads = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => BulkDeleteInput.parse(d))
  .handler(async ({ data, context }) => {
    // Delete zarezerwowane dla adminów - staff bez roli admin/super_admin
    // dostaje odmowę. RLS może i tak zablokować, ale sprawdzamy jawnie.
    const client = looseClient(context);
    const userId = (context as { userId: string }).userId;
    const [{ data: isAdmin }, { data: isSuper }] = await Promise.all([
      client.rpc("has_role", { _user_id: userId, _role: "admin" }),
      client.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
    ]);
    if (!isAdmin && !isSuper) throw new Error("forbidden");

    const res = await looseTable(context, "crm_leads").delete().in("id", data.ids);
    if (res.error) throw new Error(res.error.message);
    try {
      await looseTable(context, "audit_log").insert({
        actor_id: userId,
        action: "crm.lead.bulk_delete",
        entity_type: "crm_lead",
        entity_id: null,
        metadata: { count: data.ids.length, ids: data.ids },
      });
    } catch {
      /* audyt best-effort */
    }
    return { ok: true, deleted: data.ids.length };
  });

// Tenant wołającego dla zapytań spod service-role (`resolveCallerTenantId`,
// lib/crm/callerTenant.ts): z jego profilu pod RLS, NIE z tokenu (powód niżej,
// przy listStaffUsers). Wspólny dla listStaffUsers, getCrmLeadAvatars i karty
// leada - wszystkie stawiają na nim jedyną granicę najemcy.

// Lista staffu do pickera "właściciela" - profile użytkowników z rolami
// CRM (admin/editor/super_admin) W TENANCIE WOŁAJĄCEGO.
//
// Tenanta bierzemy z profilu wołającego pod RLS, NIE z tokenu. Claimy Supabase
// nie niosą `tenant_id`: w repo nie ma custom access token hooka, a
// auth-middleware wkłada do kontekstu surowy wynik getClaims(). Poprzednia
// wersja czytała `claims.tenant_id`, czyli zawsze `undefined`, i schodziła na
// gałąź bez filtru - listując staff WSZYSTKICH najemców spod service-role.
//
// supabaseAdmin jest tu świadomy: RLS na user_roles pokazuje adminowi role
// tylko we własnym tenancie, a picker potrzebuje WSZYSTKICH ról w TYM tenancie.
// Skoro RLS jest wyłączone, `.eq("tenant_id", tenantId)` na OBU zapytaniach
// jest jedyną granicą najemcy - nie wolno jej uwarunkować.
export const listStaffUsers = createServerFn({ method: "GET" })
  .middleware([requireCrmStaff])
  .handler(async ({ context }) => {
    const tenantId = await resolveCallerTenantId(context);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = looseClient({ supabase: supabaseAdmin });

    // Ten sam zestaw co CRM_STAFF_ROLES w require-staff.ts: picker nie może
    // proponować kogoś, kogo bramka CRM i tak odbije - dlatego nie ma tu
    // 'author'. Wypadł też 'moderator': to rola KLUBOWA (kolumna text
    // z CHECK-iem), spoza enuma public.app_role, więc filtr z nią kończył się
    // 22P02 i - przy połykanym błędzie - cichą pustą listą.
    const staffRoles: readonly AppRole[] = ["admin", "editor", "super_admin"];

    const rolesRes = await admin
      .from("user_roles")
      .select("user_id, role")
      .eq("tenant_id", tenantId)
      .in("role", [...staffRoles])
      .returns<{ user_id: string; role: string }>();
    // Błąd odczytu musi wyjść na zewnątrz: `?? []` zamieniał go w pustą listę
    // i dlatego defekt enuma przeżył w repo bez jednego sygnału.
    if (rolesRes.error) throw new Error(rolesRes.error.message);

    const userIds = Array.from(new Set((rolesRes.data ?? []).map((r) => r.user_id)));
    if (userIds.length === 0) return { json: j([]) };

    const cols = "id, first_name, last_name, display_name, avatar_url, tenant_id";
    const profRes = await admin
      .from("profiles")
      .select(cols)
      .eq("tenant_id", tenantId)
      .in("id", userIds);
    if (profRes.error) throw new Error(profRes.error.message);

    const rows = (profRes.data as Array<Record<string, unknown>>) ?? [];
    return { json: j(rows) };
  });

// Zdjęcia profilowe leadów na liście CRM (`/admin/crm`).
//
// Przeglądarka nie może tego zrobić sama: dopasowanie idzie po `profiles.email`
// i `profiles.contact_email`, które celowo nie mają grantu SELECT dla
// `authenticated` (20260801120000_restore_min_profile_grants.sql). Zapytanie
// klientem kończyło się 42501 i - przy ignorowanym `error` - listą bez zdjęć.
// Reguła dopasowania mieszka w lib/crm/leadAvatars.ts.
//
// WEJŚCIEM SĄ ID LEADÓW, NIE ADRESY. Endpoint przyjmujący dowolne adresy byłby
// dla każdego staffu CRM wyrocznią „czy ten e-mail należy do członka" - czyli
// obejściem tego samego grantu kolumnowego. Adresy czytamy więc sami, pod RLS
// i z filtrem tenanta: lookup dotyczy wyłącznie leadów, które wołający i tak
// widzi na liście.
//
// GRANICA NAJEMCY. Tenant z profilu wołającego (jak w listStaffUsers), a
// `.eq("tenant_id", tenantId)` stoi na OBU zapytaniach - na leadach obok RLS,
// na profilach spod service-role jako jedyna granica; nie wolno jej uwarunkować.
// Leady innych najemców (zakres super admina „wszystkie tenanty") zostają bez
// zdjęcia: inicjały zamiast lookupu poza tenantem wołającego.
//
// Błąd odczytu wychodzi na zewnątrz - klient pokazuje go zamiast cichego braku
// zdjęć.
const LeadAvatarsInput = z.object({
  // Górna granica = maksymalny rozmiar strony listy (ListInput.limit).
  lead_ids: z.array(z.guid()).max(500),
});
// Lista w `.in()` jedzie w adresie URL zapytania PostgREST - porcje trzymają go
// w bezpiecznej długości także przy stronie 200-500 leadów.
const LEAD_AVATAR_CHUNK = 100;
// Filtr `contact_email` (`or=(...)` z liśćmi `ilike`) po kodowaniu URL. Domyślny
// limit linii żądania popularnych proxy to 8 KB (nginx
// `large_client_header_buffers 4 8k`); reszta adresu (ścieżka, `select`,
// tenant, `not`, `order`) to ~200 znaków.
//
// Schemat NIE ogranicza długości `crm_leads.email` ani `profiles.contact_email`
// (tylko CHECK formatu kontaktu). Granice dają walidatory aplikacji - formularze
// 254 znaki, import leadów 320 (`LEAD_IMPORT_VALUE_MAX.email`) - a nie każda
// ścieżka zapisu leada przez nie przechodzi. Budżet przekracza adres długi
// I pełen znaków, które liść mnoży - nie sama długość: `\` po ucieczce LIKE,
// cytowaniu PostgREST i kodowaniu URL to 12 znaków (`%`, `_`, `"` też po
// kilka), zwykła litera - 1. Adres 320 znaków z samych `\` to ~3,8 tys.
// w jednym liściu. Drugi liść `ilike` adres dostaje tylko wtedy, gdy zapis
// leada i jego klucz (`normalizeEmail`) leżą w różnych klasach `pgCaseFold`:
// `İ`, `Σ` na końcu słowa, wielkie litery spoza zaufanych zakresów - nie `Ł`
// czy `Ż` (postaci z `*` idą tańszą listą dokładną `in`). Wtedy już 254 znaki
// (limit formularzy aplikacji, nie RFC 5321 - tam lokalna część ma najwyżej
// 64 oktety, więc adres zgodny z RFC zostaje poniżej ok. 3 tys.) z `İ` i 248 `\`
// to ponad 6 tys. Klucz droższy niż budżet
// `avatarLookupChunks` więc pomija (lead bez zdjęcia), zamiast wysłać
// zapytanie, które proxy odrzuci razem z lookupem całej strony.
const LEAD_AVATAR_FILTER_URL_BUDGET = 6000;

export const getCrmLeadAvatars = createServerFn({ method: "POST" })
  .middleware([requireCrmStaff])
  .validator((d) => LeadAvatarsInput.parse(d))
  .handler(async ({ data, context }) => {
    const ids = [...new Set(data.lead_ids)];
    if (ids.length === 0) return { avatars: [] };
    const tenantId = await resolveCallerTenantId(context);

    const leads: LeadEmailRow[] = [];
    for (const part of chunked(ids, LEAD_AVATAR_CHUNK)) {
      const res = await looseTable(context, "crm_leads")
        .select("id, email, email_norm")
        .eq("tenant_id", tenantId)
        .in("id", part)
        .returns<LeadEmailRow>();
      if (res.error) throw new Error(res.error.message);
      leads.push(...rowsOf(res));
    }
    return { avatars: await lookupLeadAvatars(tenantId, leads) };
  });

/**
 * Awatary członków dla leadów JUŻ odczytanych pod RLS - jedna ścieżka dla
 * listy (`getCrmLeadAvatars`) i karty kontaktu (`getCrmLead`), więc oba
 * widoki pokazują to samo zdjęcie według tej samej reguły dopasowania
 * (lib/crm/leadAvatars.ts).
 *
 * `tenantId` MUSI pochodzić z `resolveCallerTenantId`: spod service-role
 * `.eq("tenant_id", tenantId)` jest jedyną granicą najemcy. Adresy biorą się
 * z leadów, nie z wejścia; z profili wychodzi wyłącznie `avatar_url` (adresy
 * zostają na serwerze - wynik niesie id leada, nie adres profilu).
 *
 * Porównanie: `profiles.email` dokładnie (z auth, małymi literami),
 * `profiles.contact_email` BEZ wielkości liter - członek wpisuje go ręcznie,
 * a `Anna.Kowalska@Firma.pl` to ten sam adres co lead `anna.kowalska@firma.pl`.
 * Do 2026-11-16 oba szły dokładnym `.in()`, więc kontakt zapisany inną
 * wielkością liter nie dawał zdjęcia ani na liście, ani na karcie. Wielkość
 * liter rozstrzyga `lower()` bazy (`ILIKE`), a przypisanie wiersza do leada
 * - `pgCaseFold` z lib/crm/leadAvatars.ts, nigdy JS `toLowerCase`.
 */
async function lookupLeadAvatars(
  tenantId: string,
  leads: readonly LeadEmailRow[],
): Promise<LeadAvatar[]> {
  const keys = avatarLookupKeys(leads);
  if (keys.length === 0) return [];

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = looseClient({ supabase: supabaseAdmin });
  const rowsOrThrow = (res: LooseResult<ProfileAvatarRow[] | null>): ProfileAvatarRow[] => {
    if (res.error) throw new Error(res.error.message);
    return rowsOf(res);
  };

  const avatarByKey = new Map<string, string>();
  const chunks = avatarLookupChunks(keys, {
    maxItems: LEAD_AVATAR_CHUNK,
    maxEncodedLength: LEAD_AVATAR_FILTER_URL_BUDGET,
  });
  for (const part of chunks) {
    const [primary, contact] = await Promise.all([
      // Adres logowania: z auth, małymi literami - DOKŁADNE `in` na kluczu.
      // Lista jedzie liściem `.or()`, nie `.in()`: postgrest-js `.in()` ujmuje
      // w cudzysłów wartości z `,()`, ale nie escapuje w nich `"` ani `\`.
      // Adres `o"neil,(pr)@x.pl` ucinał wtedy listę w połowie (PostgREST
      // ignoruje resztę parametru), a pozostałe leady strony traciły trafienie
      // po logowaniu - i dostawały zdjęcie z dopasowania kontaktowego.
      admin
        .from("profiles")
        .select("email, contact_email, avatar_url")
        .eq("tenant_id", tenantId)
        .or(`email.in.(${postgrestQuotedList([...new Set(part.map((k) => k.key))])})`)
        .not("avatar_url", "is", null)
        .order("id", { ascending: true })
        .returns<ProfileAvatarRow>(),
      // Adres kontaktowy: wpisany ręcznie, dowolną wielkością liter - JEDNO
      // zapytanie na porcję: `ilike` z wzorcem bez wieloznaczników na każdą
      // zapisaną postać adresu (klucz i adres z leada - baza porównuje swoim
      // `lower()`, nie JS-owym) albo (postać z `*`) dokładne `in`. Operandy
      // są już zacytowane (lib/crm/leadAvatars.ts `contactFilter`).
      admin
        .from("profiles")
        .select("email, contact_email, avatar_url")
        .eq("tenant_id", tenantId)
        .or(contactFilter(part))
        .not("avatar_url", "is", null)
        .order("id", { ascending: true })
        .returns<ProfileAvatarRow>(),
    ]);
    // Dopasowanie W OBRĘBIE porcji: wiersz z cudzej porcji nie zmienia
    // wyboru (karta = jeden lead = jedna porcja, ten sam wynik co lista).
    const matched = matchChunkAvatars(part, rowsOrThrow(primary), rowsOrThrow(contact));
    for (const [key, avatar] of matched) avatarByKey.set(key, avatar);
  }
  return leadAvatarsByKey(leads, avatarByKey);
}

/** Lead karty kontaktu w zakresie potrzebnym do lookupu awatara. */
type LeadCardRow = LeadEmailRow & { readonly tenant_id: string };

/**
 * Zdjęcie profilu członka na karcie kontaktu (`getCrmLead`).
 *
 * Do 2026-11-16 karta pytała `profiles` o `email`/`contact_email` klientem
 * wołającego. Te kolumny celowo nie mają grantu dla `authenticated`
 * (20260724090100, pgTAP `profiles_pii_grant_test`), więc PostgREST odrzucał
 * całe zapytanie kodem 42501, a pusty `catch` zamieniał to w brak zdjęcia -
 * na KAŻDEJ karcie. Teraz ta sama ścieżka co lista: tenant z sesji, lookup
 * spod service-role zawężony do tego tenanta. Lead innego najemcy (zakres
 * super admina) zostaje z inicjałami - bez lookupu poza tenantem wołającego.
 *
 * Zdjęcie jest ozdobą karty, więc awaria lookupu nie wywraca karty - ale nie
 * znika już po cichu: trafia do logu serwera z id leada (bez adresu).
 */
async function leadCardAvatar(
  context: { readonly supabase: unknown; readonly userId: string },
  lead: LeadCardRow,
): Promise<string | null> {
  try {
    const tenantId = await resolveCallerTenantId(context);
    if (lead.tenant_id !== tenantId) return null;
    const [match] = await lookupLeadAvatars(tenantId, [lead]);
    return match?.avatar_url ?? null;
  } catch (err) {
    console.error("[crm] lead avatar lookup failed", {
      leadId: lead.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
