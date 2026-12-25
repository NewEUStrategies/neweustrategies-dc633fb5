// Server functions for all CMS content mutations (posts, pages, categories,
// tags + post terms). Every call:
//   - runs under `requireStaff` (uwierzytelnienie + serwerowy check roli staff,
//     druga warstwa obok RLS; RLS dalej scope'uje dane po tenancie usera)
//   - validates with Zod (no `any`, no client-trusted tenant_id)
//   - resolves tenant_id from `profiles` server-side
//   - autogenerates a unique slug per tenant on collision
//   - writes an `audit_log` entry
//   - is rate-limited per user
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { patchSchema } from "@/lib/validation/patchSchema";
import type { SupabaseClient } from "@supabase/supabase-js";
import { postDocumentPaths } from "@/lib/http/documentCache";
import { mapWithConcurrency } from "@/lib/async/pool";
import { SEO_BULK_BATCH } from "@/lib/seo/limits";
import { requireStaff } from "@/integrations/supabase/require-staff";
import type { Database, Json } from "@/integrations/supabase/types";
import { recordAudit, type AuditAction } from "./server/audit.server";
import { rateLimit } from "./server/rate-limit.server";
import { POST_STATUSES, evaluateTransition, isFirstPublish } from "./content/workflow";
import { editConflictError, isEditConflict } from "./content/saveConflict";
import { DISCLOSURE_ERROR_PREFIX, SPONSORED_KINDS, disclosureGaps } from "./content/sponsored";
import { captureAutoRedirect } from "./content/autoRedirect.server";
import { replaceStrokeLetters } from "./text/strokeLetters";
import { isAllowedTtsVoiceId } from "./audio/ttsCanonical";
import {
  REVISION_KEEP_LIMIT,
  pickRevisionSnapshot,
  revisionTouches,
  shouldSnapshot,
} from "./content/revisions";
import { KEY_TAKEAWAYS_MAX_ITEMS, KEY_TAKEAWAYS_MAX_ITEM_LENGTH } from "./keyTakeaways/limits";
import { MAX_POST_AUTHORS, splitAuthors } from "./content/postAuthors";
import { noindexTestPages, testPageForcesNoindex } from "./content/testPages";

// ---------- shared helpers ----------

/**
 * Punkty "dowiesz się, że..." - identyczny kontrakt dla wpisów i stron.
 * Limity z JEDNEJ stałej (`lib/keyTakeaways/limits.ts`), która odpowiada
 * triggerom `posts_validate_takeaways` / `pages_validate_takeaways`. Wcześniej
 * schemat twardo kodował `.max(6)`, gdy baza dopuszczała 7 - siódmy punkt,
 * obiecywany przez panel, nie dawał się zapisać.
 */
const TakeawaysField = z
  .array(z.string().max(KEY_TAKEAWAYS_MAX_ITEM_LENGTH))
  .max(KEY_TAKEAWAYS_MAX_ITEMS)
  .optional();

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,118}[a-z0-9])?$/;

function slugify(input: string): string {
  // „ł", „ø", „ß" nie mają rozkładu NFD, więc bez podmiany stawały się dywizem
  // („Złota łódź" -> `z-ota-odz`).
  return replaceStrokeLetters(input.toLowerCase())
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

async function resolveTenant(supabase: SupabaseClient, userId: string): Promise<string> {
  const { data, error } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data?.tenant_id) throw new Error("No tenant for current user");
  return data.tenant_id as string;
}

async function uniqueSlug(
  supabase: SupabaseClient,
  table: "posts" | "pages" | "categories" | "tags",
  tenantId: string,
  desired: string,
  ignoreId?: string,
): Promise<string> {
  const base = slugify(desired) || "item";
  let candidate = base;
  for (let i = 0; i < 50; i++) {
    let q = supabase
      .from(table)
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("slug", candidate)
      .limit(1);
    if (ignoreId) q = q.neq("id", ignoreId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return candidate;
    candidate = `${base}-${i + 2}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

async function guard<T>(
  scope: string,
  userId: string,
  max: number,
  action: () => Promise<T>,
): Promise<T> {
  if (!(await rateLimit({ scope, subjectId: userId, max }))) {
    throw new Error("Rate limit exceeded - please slow down");
  }
  return action();
}

async function audit(
  supabase: SupabaseClient,
  tenantId: string,
  action: AuditAction,
  entityType: string,
  entityId: string | null,
  metadata: Record<string, unknown> = {},
  documentPaths?: readonly string[],
) {
  await recordAudit(supabase, { tenantId, action, entityType, entityId, metadata, documentPaths });
}

/**
 * Kanoniczny adres wpisu (`<pełna-ścieżka-rodzica>/<slug>`) dla purge'a
 * SELEKTYWNEGO NES Edge Cache. Świeży odczyt RPC, nie `resolveLegacyPostPath`:
 * tamta funkcja jest cache'owana 5 min per izolat, a tu liczy się adres
 * obowiązujący W CHWILI zapisu (zmiana rodzica musi unieważnić stary i nowy).
 * `null` = wpis bez rodzica albo RPC bez odpowiedzi - purge dostaje wtedy
 * tylko adresy pewne (`/`, `/blog`, `/post/<slug>`), a resztę dogania okno
 * świeżości; to nadal lepsze niż chłodzenie całej kolonii.
 */
async function postCanonicalPath(
  supabase: SupabaseClient,
  parentPageId: string | null | undefined,
  slug: string,
): Promise<string | null> {
  if (!parentPageId) return null;
  try {
    const { data } = await supabase.rpc("page_full_path", { _page_id: parentPageId });
    return typeof data === "string" && data ? `${data}/${slug}` : null;
  } catch {
    return null;
  }
}

type PostUpdateRow = Database["public"]["Tables"]["posts"]["Update"];
type PostRow = Database["public"]["Tables"]["posts"]["Row"];
type PageUpdateRow = Database["public"]["Tables"]["pages"]["Update"];
/** To, co wstrzykuje `requireStaff`: klient w sesji wywołującego i jego id. */
type SaveContext = { supabase: SupabaseClient<Database>; userId: string };
type ContentStatus = Database["public"]["Enums"]["post_status"];

/**
 * Bulk status change honouring the first-publication rule (isFirstPublish):
 * publishing stamps `published_at` only on rows that never had one, so a bulk
 * action over a mixed selection cannot re-date already-published content and
 * reshuffle the public archive, feeds or sitemaps. The rule is expressed as
 * two complementary filtered UPDATEs because bulk paths have no per-row
 * pre-read; RLS keeps both statements tenant-scoped.
 */
async function applyBulkStatus(
  supabase: SupabaseClient<Database>,
  table: "posts" | "pages",
  ids: string[],
  status: ContentStatus,
): Promise<string[]> {
  if (status !== "published") {
    const { data, error } = await supabase
      .from(table)
      .update({ status })
      .in("id", ids)
      .select("id");
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => r.id);
  }
  const { data: stamped, error: stampError } = await supabase
    .from(table)
    .update({ status, published_at: new Date().toISOString() })
    .in("id", ids)
    .is("published_at", null)
    .select("id");
  if (stampError) throw new Error(stampError.message);
  const { data: kept, error: keepError } = await supabase
    .from(table)
    .update({ status })
    .in("id", ids)
    .not("published_at", "is", null)
    .select("id");
  if (keepError) throw new Error(keepError.message);
  // De-duplicate: the first UPDATE commits before the second runs, so rows it
  // just stamped now satisfy the second filter (`published_at IS NOT NULL`) and
  // come back in `kept` too. Without the Set the same id is counted twice, which
  // inflated the result count and defeated the partial-RLS-failure check that
  // compares the affected count against the requested count.
  return Array.from(new Set([...(stamped ?? []), ...(kept ?? [])].map((r) => r.id)));
}

/**
 * Uczciwy wynik mutacji masowej. PostgREST zwraca 0 wierszy z error=null, gdy
 * RLS odfiltruje cel (cudzy wpis, inny tenant, wiersz już usunięty), więc sama
 * nieobecność błędu nie oznacza sukcesu. Każda mutacja list/kosza raportuje
 * realnie dotknięte wiersze (`count`) obok liczby żądanych (`requested`);
 * klient pokazuje częściowe niepowodzenie zamiast fałszywego "zrobiono N".
 */
export interface BulkResult {
  ok: true;
  /** Liczba wierszy faktycznie zmienionych (po RLS). */
  count: number;
  /** Liczba wierszy, o które prosił klient. */
  requested: number;
}

function bulkResult(affected: readonly string[], requested: readonly string[]): BulkResult {
  return { ok: true, count: affected.length, requested: requested.length };
}

// ---------- SEO: automatic redirects on permalink changes ----------

async function pageFullPath(supabase: SupabaseClient, pageId: string): Promise<string | null> {
  const { data } = await supabase.rpc("page_full_path", { _page_id: pageId });
  return typeof data === "string" && data ? data : null;
}

// ---------- shared schemas ----------

const UUID = z.guid();
// Posts carry the full editorial workflow; pages keep the simple lifecycle.
const PostStatus = z.enum(POST_STATUSES);
const PageStatus = z.enum(["draft", "published", "scheduled", "archived"]);
// Bulk actions exclude `scheduled` - scheduling needs a per-post publish_at.
const BulkPostStatus = z.enum(["draft", "pending_review", "published", "archived"]);
const Editor = z.enum(["blocks", "richtext", "markdown", "builder"]);
const NullableStr = (max: number) => z.string().max(max).nullable().optional();
// Slug przychodzący z edytora bywa surowym tekstem (spacje, wielkie litery,
// polskie znaki). Zamiast twardo odrzucać (kryptyczny błąd "invalid_string"),
// normalizujemy go tym samym slugify, którego używa uniqueSlug, i dopiero
// wynik musi spełnić SLUG_RE. Pusty wynik = czytelny komunikat.
const SlugInput = z
  .string()
  .max(300)
  .transform((v) => slugify(v))
  .refine((v) => SLUG_RE.test(v), {
    message: "Slug musi zawierać co najmniej jedną literę lub cyfrę",
  })
  .optional();

const TitleBlock = {
  title_pl: z.string().max(300).default(""),
  title_en: z.string().max(300).default(""),
};

/**
 * Kanoniczny głos lektora AI: id z allowlisty TTS_VOICES albo null
 * ("dziedzicz głos najemcy"). Pusty string z <select> traktujemy jak null,
 * bo taką wartość niesie opcja "Domyślny głos witryny".
 */
const TtsVoiceId = z
  .string()
  .max(64)
  .nullable()
  .optional()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || v === undefined || isAllowedTtsVoiceId(v), {
    message: "Voice outside the allowlist",
  });

// Yoast-class per-entity SEO fields, shared by posts and pages. Every field is
// optional - the public head() falls back to title/excerpt/site defaults, so
// editors only fill these when they want to override the derived meta.
const SeoBlock = {
  seo_title_pl: NullableStr(160),
  seo_title_en: NullableStr(160),
  seo_description_pl: NullableStr(320),
  seo_description_en: NullableStr(320),
  seo_canonical_url: z.string().url().max(2048).nullable().optional(),
  seo_noindex: z.boolean().optional(),
  seo_og_image_url: z.string().url().max(2048).nullable().optional(),
  og_image_generated_url: z.string().url().max(2048).nullable().optional(),
};

// Atrybucja organizacji przy wpisie. `organization_id` wskazuje firmę w CRM,
// a trzy pozostałe pola są SNAPSHOTEM jej danych prezentacyjnych z chwili
// przypisania - crm_companies jest czytelne tylko dla stafu CRM, więc publiczny
// render nie ma jak dołączyć tej tabeli (pełne uzasadnienie w migracji
// 20260817090000). Snapshot jest przy okazji dowodem, co czytelnik zobaczył.
const OrganizationBlock = {
  organization_id: UUID.nullable().optional(),
  organization_name: NullableStr(200),
  organization_logo_url: z.string().url().max(2048).nullable().optional(),
  organization_website: z.string().url().max(300).nullable().optional(),
};

// Ujawnienie komercyjnego charakteru materiału. Kształt i podstawy prawne:
// src/lib/content/sponsored.ts + migracja 20260817090000.
//
// Kompletności deklaracji NIE da się sprawdzić na poziomie tego schematu:
// `updatePost` przyjmuje patchSchema(PostCore), więc autozapis potrafi przysłać
// samo `is_sponsored: true`, a reklamodawca siedzi już w wierszu. Reguła
// dwuczęściowa (UOKiK) dotyczy STANU PO ZAPISIE, dlatego bramka stoi w
// handlerze `updatePost`, na scaleniu `existing` z patchem (szukaj
// `disclosureGaps`). Baza domyka to samo od dołu CHECK-iem
// `posts_sponsored_disclosure_complete_check` - tam trafia tylko to, co
// przeciekłoby obok serwera.
const SponsoredBlock = {
  is_sponsored: z.boolean().optional(),
  sponsored_kind: z.enum(SPONSORED_KINDS).nullable().optional(),
  sponsored_advertiser_name: NullableStr(200),
  sponsored_advertiser_url: z.string().url().max(2048).nullable().optional(),
  sponsored_payer_name: NullableStr(200),
  sponsored_note_pl: NullableStr(1000),
  sponsored_note_en: NullableStr(1000),
  sponsored_affiliate: z.boolean().optional(),
  sponsored_political: z.boolean().optional(),
  sponsored_political_process: NullableStr(300),
  sponsored_sponsor_controller: NullableStr(200),
  sponsored_order_ref: NullableStr(120),
};

// Recursive JSON value tolerated by the builder payload. `undefined` is not
// valid JSON but UI state frequently leaves keys with `undefined` values
// (e.g. `typography.descriptionFontSize: undefined` from cleared controls).
// We accept it here; JSON.stringify drops such keys at the wire boundary.
const BuilderJsonValue: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.undefined(),
    z.array(BuilderJsonValue),
    z.record(z.string(), BuilderJsonValue),
  ]),
);

// ---------- POSTS ----------

const PostCore = z.object({
  slug: SlugInput,
  status: PostStatus.default("draft"),
  publish_at: z.string().datetime({ offset: true }).nullable().optional(),
  // Hybrid model: posts default to blocks (Gutenberg); pages default to builder.
  editor: Editor.default("blocks"),
  ...TitleBlock,
  excerpt_pl: NullableStr(1000),
  excerpt_en: NullableStr(1000),
  content_pl: NullableStr(200_000),
  content_en: NullableStr(200_000),
  cover_image_url: z.string().url().max(2048).nullable().optional(),
  audio_url_pl: z.string().url().max(2048).nullable().optional(),
  audio_url_en: z.string().url().max(2048).nullable().optional(),
  // Kanoniczny głos lektora AI per język. Walidowany przeciw TEJ SAMEJ
  // allowlistcie, co endpoint publiczny i CHECK-i w bazie (jedno źródło:
  // lib/audio/ttsCanonical.ts) - redakcja nie może zapisać głosu, którego
  // synteza nie zaakceptuje. null = dziedzicz głos najemcy.
  tts_voice_pl: TtsVoiceId,
  tts_voice_en: TtsVoiceId,
  read_minutes: z.number().int().min(0).max(999).nullable().optional(),
  builder_data: BuilderJsonValue.nullable().optional(),
  blocks_data: BuilderJsonValue.nullable().optional(),
  parent_page_id: UUID.optional(),
  template_id: UUID.nullable().optional(),
  post_format: z.enum(["standard", "video", "audio", "gallery"]).optional(),
  layout_overrides: z.record(z.string(), z.unknown()).nullable().optional(),
  takeaways_pl: TakeawaysField,
  takeaways_en: TakeawaysField,
  takeaways_variant: z.enum(["card", "heading", "ghost"]).nullable().optional(),
  toc_override: z.record(z.string(), z.unknown()).nullable().optional(),
  custom_meta: z.record(z.string().max(64), z.string().max(200)).nullable().optional(),
  related_override: z.record(z.string().max(64), z.unknown()).nullable().optional(),
  ...SeoBlock,
  ...OrganizationBlock,
  ...SponsoredBlock,
});

async function resolveDefaultBlogPage(
  supabase: SupabaseClient,
  tenantId: string,
  authorId: string,
): Promise<string> {
  const { data: existing } = await supabase
    .from("pages")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("slug", "blog")
    .is("parent_id", null)
    .maybeSingle();
  if (existing?.id) return existing.id as string;
  const { data: created, error } = await supabase
    .from("pages")
    .insert({
      tenant_id: tenantId,
      author_id: authorId,
      slug: "blog",
      title_pl: "Blog",
      title_en: "Blog",
      status: "published",
      published_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !created) throw new Error(error?.message || "Cannot create default blog page");
  return created.id as string;
}

export const createPost = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) =>
    z
      .object({
        title_pl: z.string().max(300).optional(),
        title_en: z.string().max(300).optional(),
        parent_page_id: UUID.optional(),
        template_id: UUID.optional(),
      })
      .parse(i ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("post.create", userId, 30, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const seed = (data.title_pl || data.title_en || `post-${Date.now().toString(36)}`).trim();
      const slug = await uniqueSlug(supabase, "posts", tenantId, seed);
      const parentPageId =
        data.parent_page_id ?? (await resolveDefaultBlogPage(supabase, tenantId, userId));
      const { data: row, error } = await supabase
        .from("posts")
        .insert({
          tenant_id: tenantId,
          author_id: userId,
          slug,
          title_pl: data.title_pl ?? "",
          title_en: data.title_en ?? "",
          parent_page_id: parentPageId,
          template_id: data.template_id ?? null,
          // Hybrid model: posts default to the Gutenberg-style blocks editor
          // (rendered inside a /admin/post-layouts layout). The builder stays
          // available as an opt-in per post; pages use the builder. See
          // docs/ARCHITECTURE.md §2.
          editor: "blocks",
          blocks_data: { pl: { version: 1, blocks: [] }, en: { version: 1, blocks: [] } },
        })
        .select("id, slug")
        .single();
      if (error) throw new Error(error.message);

      // Nowy szkic zmienia co najwyżej listingi i własne adresy - purge
      // selektywny zamiast bumpu wersji całego hosta (audyt CWV F12).
      await audit(
        supabase,
        tenantId,
        "post.create",
        "post",
        row.id,
        { slug },
        postDocumentPaths([
          { slug, canonicalPath: await postCanonicalPath(supabase, parentPageId, slug) },
        ]),
      );
      return { id: row.id as string, slug: row.slug as string };
    });
  });

async function resolveCanPublish(supabase: SupabaseClient<Database>): Promise<boolean> {
  const { data, error } = await supabase.rpc("can_publish_content");
  if (error) throw new Error("Could not verify publishing permissions");
  return data === true;
}

/**
 * Zmiana terminu wpisu albo strony, które ZOSTAJĄ zaplanowane. To też jest
 * decyzja o publikacji: przesunięcie `publish_at` na wczoraj publikuje od razu,
 * a `evaluateTransition` pyta o prawo publikacji tylko przy zmianie statusu.
 * Porównujemy chwile, nie napisy - edytor odsyła tę samą datę w innym zapisie
 * przy każdym autozapisie, a autor ma móc poprawiać treść bez tego prawa.
 */
function reschedules(
  existing: { status: string; publish_at: string | null },
  nextStatus: string,
  nextPublishAt: string | null,
): boolean {
  if (existing.status !== "scheduled" || nextStatus !== "scheduled") return false;
  const instant = (iso: string | null) => (iso ? Date.parse(iso) : null);
  return instant(existing.publish_at) !== instant(nextPublishAt);
}

/**
 * Best-effort revision snapshot of the pre-update row. Autosaves are
 * throttled (one snapshot per REVISION_MIN_INTERVAL_MS); status transitions
 * and restores always snapshot. History is pruned to REVISION_KEEP_LIMIT for
 * publishers (RLS blocks delete for authors - acceptable, prune catches up).
 */
async function writeRevisionSnapshot(
  supabase: SupabaseClient<Database>,
  params: {
    tenantId: string;
    userId: string;
    entityType: "post" | "page";
    entityId: string;
    row: Record<string, unknown>;
    note: "autosave" | "pre_restore";
    force?: boolean;
  },
): Promise<void> {
  try {
    const { data: last } = await supabase
      .from("content_revisions")
      .select("created_at")
      .eq("tenant_id", params.tenantId)
      .eq("entity_type", params.entityType)
      .eq("entity_id", params.entityId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!shouldSnapshot(last?.created_at ?? null, Date.now(), params.force)) return;

    const { error } = await supabase.from("content_revisions").insert({
      tenant_id: params.tenantId,
      entity_type: params.entityType,
      entity_id: params.entityId,
      author_id: params.userId,
      snapshot: pickRevisionSnapshot(params.row) as NonNullable<Json>,
      note: params.note,
    });
    if (error) {
      console.warn("[revisions] snapshot failed:", error.message);
      return;
    }

    const { data: overflow } = await supabase
      .from("content_revisions")
      .select("id")
      .eq("tenant_id", params.tenantId)
      .eq("entity_type", params.entityType)
      .eq("entity_id", params.entityId)
      .order("created_at", { ascending: false })
      .range(REVISION_KEEP_LIMIT, REVISION_KEEP_LIMIT + 49);
    if (overflow?.length) {
      await supabase
        .from("content_revisions")
        .delete()
        .in(
          "id",
          overflow.map((r) => r.id),
        );
    }
  } catch (e) {
    console.warn("[revisions] snapshot threw:", e);
  }
}

const PostSaveInput = z.object({
  id: UUID,
  fields: patchSchema(PostCore),
  categories: z.array(UUID).max(50).optional(),
  tags: z.array(UUID).max(50).optional(),
  programs: z.array(UUID).max(50).optional(),
  regions: z.array(UUID).max(50).optional(),
  // Optimistic-lock: updated_at, który klient ostatnio widział. Gdy
  // podany, serwer odrzuci zapis, jeśli wiersz zmienił się w międzyczasie.
  baseUpdatedAt: z.string().optional(),
});
// `export`: typ niewyeksportowany trzymałby schemat w paczce przeglądarki.
export type PostSave = z.infer<typeof PostSaveInput>;

/**
 * Zapis wpisu - jedna droga dla edytora (`updatePost`) i edycji zbiorczej
 * tytułów i opisów SEO (`bulkUpdateSeo`), więc obie mają te same blokady,
 * migawki, audyt i unieważnienie dokumentów.
 */
async function savePost({ supabase, userId }: SaveContext, tenantId: string, data: PostSave) {
  // Ownership is still enforced on the UPDATE below by RLS; this pre-read
  // exists for the workflow gate + revision snapshot. It must read the body
  // columns (for the snapshot), which are no longer SELECT-able by the
  // authenticated role, so it goes through service_role - scoped by tenant
  // to preserve cross-tenant isolation.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: existing, error: exErr } = await supabaseAdmin
    .from("posts")
    .select("*")
    .eq("id", data.id)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (exErr) throw new Error(exErr.message);
  if (!existing) throw new Error("Post not found or access denied");

  // Optimistic-lock: odrzuć zapis, jeśli wiersz zmienił się od czasu, gdy
  // klient go załadował. `existing` czytane przez service_role tuż przed
  // UPDATE (poniżej dokładamy atomowy guard .eq("updated_at") na wypadek
  // wyścigu). updated_at bumpuje trigger posts_set_updated na każdym UPDATE.
  if (data.baseUpdatedAt && existing.updated_at) {
    // Postgres may serialize the same timestamptz differently depending on
    // the read path (RPC vs PostgREST). Compare instants, not raw strings;
    // the UPDATE below remains the authoritative atomic lock.
    const existingTime = Date.parse(existing.updated_at);
    const baseTime = Date.parse(data.baseUpdatedAt);
    const timestampsDiffer =
      Number.isNaN(existingTime) || Number.isNaN(baseTime)
        ? existing.updated_at !== data.baseUpdatedAt
        : existingTime !== baseTime;
    if (timestampsDiffer) throw editConflictError("post");
  }
  let savedUpdatedAt: string | null = existing.updated_at ?? null;

  const updates: PostUpdateRow = { ...data.fields } as PostUpdateRow;
  if (typeof updates.slug === "string") {
    updates.slug = await uniqueSlug(supabase, "posts", tenantId, updates.slug, data.id);
  }

  // IZOLACJA NAJEMCY dla przypisanej organizacji.
  //
  // `organization_id` przychodzi OD KLIENTA, a klucz obcy sprawdza tylko, czy
  // taka firma istnieje - NIE czy należy do tego najemcy. Panel podpowiada
  // wyłącznie organizacje z `search_companies_public` (zawężone do najemcy),
  // ale spreparowany POST mógłby wpisać UUID firmy INNEGO najemcy. Publiczny
  // render czyta migawkę, więc dane obcego najemcy nie wyciekłyby, natomiast
  // wpis nosiłby referencję przez granicę najemcy: raporty „co
  // opublikowaliśmy dla tej organizacji" liczyłyby cudze materiały, a
  // inwariant izolacji byłby naruszony w bazie.
  //
  // Czytamy przez service_role ZAWĘŻONE tenantem (ten sam wzorzec co pre-read
  // wyżej), bo RLS na crm_companies zamyka tę tabelę przed rolą `author` -
  // odczyt klientem użytkownika odrzuciłby też poprawne przypisania.
  if (typeof updates.organization_id === "string") {
    const { supabaseAdmin: adminForOrg } = await import("@/integrations/supabase/client.server");
    const { data: org, error: orgErr } = await adminForOrg
      .from("crm_companies")
      .select("id")
      .eq("id", updates.organization_id)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (orgErr) throw new Error(orgErr.message);
    if (!org) throw new Error("Organization not found in this workspace");
  }

  // Ślad rozliczalności: kto i kiedy zadeklarował relację komercyjną.
  // Stemplujemy tylko przy PRZEJŚCIU w stan oznaczony - kolejne autozapisy
  // opublikowanego materiału nie mają przepisywać daty deklaracji.
  if (updates.is_sponsored === true && existing.is_sponsored !== true) {
    updates.sponsored_marked_by = userId;
    updates.sponsored_marked_at = new Date().toISOString();
  }

  // Editorial workflow gate (mirrors the enforce_post_workflow trigger,
  // but fails with a friendly message before touching the row).
  const nextStatus = updates.status ?? existing.status;
  const statusChanges = nextStatus !== existing.status;
  const nextPublishAt = updates.publish_at !== undefined ? updates.publish_at : existing.publish_at;

  // Bramka kompletności ujawnienia komercyjnego - TYLKO dla materiału, który
  // po zapisie jest publicznie czytelny (published / scheduled).
  //
  // DLACZEGO NIE PRZY KAŻDYM ZAPISIE. `updatePost` jest ścieżką autozapisu
  // (debounce 1500 ms). Warunek na polach TEKSTOWYCH - nazwa reklamodawcy,
  // jego adres, proces w reklamie politycznej - byłby przez kilka sekund
  // niespełniony przy każdym normalnym pisaniu, a odrzucenie dotyczy CAŁEGO
  // wiersza: razem z deklaracją nie zapisałyby się niezwiązane zmiany tytułu
  // i treści z tej samej migawki. Wersja robocza z niedokończoną deklaracją
  // nikogo nie wprowadza w błąd - opublikowana wprowadza, i dokładnie tam
  // stoi bramka.
  //
  // Liczy się STAN PO ZAPISIE, nie sam patch: patchSchema(PostCore) pozwala
  // przysłać samo `is_sponsored: true`, gdy reklamodawca jest już w wierszu
  // (i odwrotnie - wyczyszczenie nazwy przy włączonej fladze też musi oblać).
  // Dlatego scalamy `existing` z patchem.
  //
  // Komunikat jest KODEM, nie zdaniem po angielsku: klient tłumaczy go na
  // PL/EN (`adminPostPanes.sponsored.gap.*`). Surowa angielszczyzna z serwera
  // lądowałaby w polskim panelu.
  if (nextStatus === "published" || nextStatus === "scheduled") {
    const merged = <K extends keyof PostRow>(key: K): PostRow[K] =>
      (updates as Partial<PostRow>)[key] !== undefined
        ? ((updates as Partial<PostRow>)[key] as PostRow[K])
        : existing[key];
    const gaps = disclosureGaps({
      is_sponsored: merged("is_sponsored"),
      sponsored_kind: merged("sponsored_kind"),
      sponsored_advertiser_name: merged("sponsored_advertiser_name"),
      sponsored_advertiser_url: merged("sponsored_advertiser_url"),
      sponsored_political: merged("sponsored_political"),
      sponsored_political_process: merged("sponsored_political_process"),
    });
    if (gaps.length > 0) throw new Error(`${DISCLOSURE_ERROR_PREFIX}${gaps.join(",")}`);
  }

  if (statusChanges) {
    const actor = { canPublish: await resolveCanPublish(supabase) };
    const verdict = evaluateTransition(actor, existing.status, nextStatus, nextPublishAt);
    if (!verdict.ok) {
      throw new Error(
        verdict.reason === "requires_publisher"
          ? "Workflow: only an administrator can publish or schedule - submit for review instead"
          : "Workflow: a scheduled post needs a publish date",
      );
    }
  } else if (
    reschedules(existing, nextStatus, nextPublishAt) &&
    !(await resolveCanPublish(supabase))
  ) {
    throw new Error("Workflow: only an administrator can change the publish date");
  }
  // `published_at` is stamped exactly once - on the first transition into
  // `published` (see isFirstPublish). The editor re-sends
  // status: "published" with every save of a live post, so an unguarded
  // stamp here would reorder every published_at-sorted list and feed.
  if (isFirstPublish(existing.status, nextStatus, existing.published_at)) {
    updates.published_at = new Date().toISOString();
  }
  // Leaving `scheduled` (or publishing directly) clears the pending schedule.
  if (statusChanges && nextStatus !== "scheduled" && existing.publish_at) {
    updates.publish_at = null;
  }

  if (revisionTouches(data.fields)) {
    await writeRevisionSnapshot(supabase, {
      tenantId,
      userId,
      entityType: "post",
      entityId: data.id,
      row: existing,
      note: "autosave",
      force: statusChanges,
    });
  }

  if (Object.keys(updates).length) {
    // `.select()` makes an RLS rejection visible: PostgREST returns 0 rows
    // with error=null when the policy filters the target out (e.g. an
    // author "saving" someone else's post). Without this check the client
    // would show "Saved" while nothing was written - silent data loss.
    let q = supabase.from("posts").update(updates).eq("id", data.id);
    // Atomowy guard optimistic-lock: dopasuj tylko wiersz o tym updated_at.
    if (data.baseUpdatedAt) q = q.eq("updated_at", data.baseUpdatedAt);
    const { data: updated, error } = await q.select("id, updated_at");
    if (error) throw new Error(error.message);
    if (!updated?.length) {
      // 0 wierszy: albo konflikt optimistic-lock (wiersz nadal widoczny pod
      // RLS), albo odmowa RLS (wiersz niewidoczny). Rozróżniamy dodatkowym
      // odczytem pod klientem użytkownika.
      if (data.baseUpdatedAt) {
        const { data: still } = await supabase
          .from("posts")
          .select("id")
          .eq("id", data.id)
          .maybeSingle();
        if (still) throw editConflictError("post");
      }
      throw new Error("Save rejected - you do not have permission to edit this post");
    }
    savedUpdatedAt = updated[0].updated_at ?? savedUpdatedAt;
  }

  // A published post whose slug or parent changed leaves its old permalink
  // behind - capture it as a 301 (see captureAutoRedirect).
  const slugChanged = typeof updates.slug === "string" && updates.slug !== existing.slug;
  const parentChanged =
    typeof updates.parent_page_id === "string" &&
    updates.parent_page_id !== existing.parent_page_id;
  if ((slugChanged || parentChanged) && existing.status === "published") {
    const oldBase = await pageFullPath(supabase, existing.parent_page_id);
    const newParentId = updates.parent_page_id ?? existing.parent_page_id;
    const newBase = parentChanged ? await pageFullPath(supabase, newParentId) : oldBase;
    const newSlug = updates.slug ?? existing.slug;
    await captureAutoRedirect({
      userId,
      tenantId,
      oldPath: oldBase ? `/${oldBase}/${existing.slug}` : null,
      newPath: newBase ? `/${newBase}/${newSlug}` : null,
    });
  }

  // A taxonomy-only save (empty `fields`) skips the ownership-guarded UPDATE
  // above, yet the category/tag writes below run under tenant-only RLS -
  // which would let a user rewrite another author's post taxonomy. Force a
  // guarded touch so RLS re-checks edit permission on the post itself.
  if (
    !Object.keys(updates).length &&
    (data.categories || data.tags || data.programs || data.regions)
  ) {
    const { data: touched, error: touchErr } = await supabase
      .from("posts")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .select("id, updated_at");
    if (touchErr) throw new Error(touchErr.message);
    if (!touched?.length) {
      throw new Error("Save rejected - you do not have permission to edit this post");
    }
    savedUpdatedAt = touched[0].updated_at ?? savedUpdatedAt;
  }

  if (data.categories) {
    await supabase.from("post_categories").delete().eq("post_id", data.id);
    if (data.categories.length) {
      const { error } = await supabase
        .from("post_categories")
        .insert(data.categories.map((category_id) => ({ post_id: data.id, category_id })));
      if (error) throw new Error(error.message);
    }
  }
  if (data.tags) {
    await supabase.from("post_tags").delete().eq("post_id", data.id);
    if (data.tags.length) {
      const { error } = await supabase
        .from("post_tags")
        .insert(data.tags.map((tag_id) => ({ post_id: data.id, tag_id })));
      if (error) throw new Error(error.message);
    }
  }
  if (data.programs) {
    await supabase.from("post_programs").delete().eq("post_id", data.id);
    if (data.programs.length) {
      const { error } = await supabase
        .from("post_programs")
        .insert(data.programs.map((program_id) => ({ post_id: data.id, program_id })));
      if (error) throw new Error(error.message);
    }
  }
  if (data.regions) {
    await supabase.from("post_regions").delete().eq("post_id", data.id);
    if (data.regions.length) {
      const { error } = await supabase
        .from("post_regions")
        .insert(data.regions.map((region_id) => ({ post_id: data.id, region_id })));
      if (error) throw new Error(error.message);
    }
  }

  const action: AuditAction = !statusChanges
    ? "post.update"
    : nextStatus === "published"
      ? "post.publish"
      : nextStatus === "scheduled"
        ? "post.schedule"
        : nextStatus === "pending_review"
          ? "post.review.submit"
          : "post.update";
  // PURGE SELEKTYWNY (plan 1.5): publikacja/aktualizacja wpisu unieważnia
  // znany, skończony zbiór dokumentów zamiast chłodzić całą kolonię bumpem
  // wersji hosta. Przy zmianie sluga lub rodzica na liście są OBA adresy -
  // stary dokument w cache'u serwowałby inaczej nieaktualną treść pod
  // adresem, który już przekierowuje.
  const nextSlug = typeof updates.slug === "string" ? updates.slug : existing.slug;
  const nextParent =
    updates.parent_page_id !== undefined ? updates.parent_page_id : existing.parent_page_id;
  const addressChanged = nextSlug !== existing.slug || nextParent !== existing.parent_page_id;
  const purgeTargets = [
    {
      slug: existing.slug,
      canonicalPath: await postCanonicalPath(supabase, existing.parent_page_id, existing.slug),
    },
    ...(addressChanged
      ? [
          {
            slug: nextSlug,
            canonicalPath: await postCanonicalPath(supabase, nextParent, nextSlug),
          },
        ]
      : []),
  ];
  await audit(
    supabase,
    tenantId,
    action,
    "post",
    data.id,
    {
      fields: Object.keys(updates),
      ...(statusChanges ? { from: existing.status, to: nextStatus } : {}),
      ...(nextStatus === "scheduled" && nextPublishAt ? { publish_at: nextPublishAt } : {}),
    },
    // Wpis zdjęty z publikacji ma zniknąć WSZĘDZIE od razu, a selektywny
    // purge nie zna archiwów i migawek kolonii - tu wchodzi pełny.
    statusChanges && existing.status === "published" ? undefined : postDocumentPaths(purgeTargets),
  );
  // Kanoniczny slug wraca do klienta: uniqueSlug mógł dopisać sufiks
  // (kolizja), a edytor musi nawigować na slug faktycznie zapisany,
  // nie na ten wpisany w formularzu - inaczej ładuje CUDZY wpis o tym
  // slugu i edycja wygląda na "podmienioną".
  // updatedAt wraca do klienta, by przesunął bazę optimistic-locka na
  // następny zapis (bez tego kolejny zapis fałszywie zgłaszałby konflikt).
  return { ok: true as const, slug: updates.slug ?? existing.slug, updatedAt: savedUpdatedAt };
}

export const updatePost = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => PostSaveInput.parse(i))
  .handler(async ({ data, context }) =>
    guard("post.update", context.userId, 120, async () =>
      savePost(context, await resolveTenant(context.supabase, context.userId), data),
    ),
  );

// Soft-delete: move to trash
export const deletePost = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ id: UUID }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const tenantId = await resolveTenant(supabase, userId);
    // Ten sam guard co w updatePost: 0 wierszy z error=null oznacza, ze RLS
    // odrzuciło operację - bez .select() klient widziałby "Usunięto" przy
    // nietkniętym wierszu.
    const { data: deleted, error } = await supabase
      .from("posts")
      .update({ deleted_at: new Date().toISOString() } as PostUpdateRow)
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!deleted?.length) {
      throw new Error("Delete rejected - you do not have permission to delete this post");
    }
    await audit(supabase, tenantId, "post.delete", "post", data.id, { soft: true });
    return { ok: true as const };
  });

/**
 * Duplikuje wpis jako szkic-kopię: pełna treść (wszystkie silniki edytorów),
 * SEO, layout, taksonomie i współautorzy. Świadomie NIE kopiuje:
 *   - statusu i dat publikacji (kopia zawsze startuje jako draft),
 *   - seo_canonical_url (wskazywałby oryginał - kopia to nowy byt),
 *   - og_image_generated_url (karta OG niesie stary tytuł - wygeneruje się nowa),
 *   - audio_url_* (lektor czyta konkretną treść; po edycji byłby mylący),
 *   - sponsored_order_ref (numer zlecenia dotyczy JEDNEJ publikacji - przepisany
 *     zaśmieciłby ślad rozliczalności dwoma wpisami na to samo zlecenie).
 *
 * ŚWIADOMIE KOPIUJE ujawnienie sponsoringu (is_sponsored, rodzaj relacji,
 * reklamodawca). Wybór jest asymetryczny z rozmysłem: kopia z NADMIAROWĄ
 * etykietą to pomyłka redakcyjna, którą widać w karcie i którą redakcja zdejmie
 * jednym kliknięciem, a kopia BEZ etykiety to advertorial opublikowany bez
 * oznaczenia - czyli kryptoreklama (UZNK art. 16 ust. 1 pkt 4). Domyślamy się
 * w stronę ujawnienia.
 *
 * Autorem kopii zostaje duplikujący (jak w WordPressie); współautorzy 1:1.
 */
/** `custom_meta` bez tożsamości importu WordPressa (`wp_id`, `wp_site`). */
function withoutWpIdentity(meta: Json | null): Json | null {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return meta;
  const { wp_id: _wpId, wp_site: _wpSite, ...rest } = meta as Record<string, Json | undefined>;
  return rest as Json;
}

export const duplicatePost = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ id: UUID }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("post.duplicate", userId, 20, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const { data: meta, error: metaErr } = await supabase
        .from("posts")
        .select("id, slug")
        .eq("id", data.id)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .maybeSingle();
      if (metaErr) throw new Error(metaErr.message);
      if (!meta) throw new Error("Post not found");

      // Pełny wiersz (z treścią) przez SECURITY DEFINER get_post_for_edit -
      // kolumny body są odcięte grantami SELECT dla roli authenticated
      // (migracja 20260702200000_gate_content_body_columns.sql).
      const { data: srcRows, error: srcErr } = await supabase.rpc("get_post_for_edit", {
        _slug: meta.slug,
      });
      if (srcErr) throw new Error(srcErr.message);
      const src = (Array.isArray(srcRows) ? srcRows[0] : srcRows) as
        Database["public"]["Tables"]["posts"]["Row"] | undefined;
      if (!src) throw new Error("Post not found");

      const slug = await uniqueSlug(supabase, "posts", tenantId, `${src.slug}-kopia`);
      const { data: created, error: insErr } = await supabase
        .from("posts")
        .insert({
          tenant_id: tenantId,
          author_id: userId,
          slug,
          status: "draft",
          editor: src.editor,
          title_pl: src.title_pl ? `${src.title_pl} (kopia)` : "",
          title_en: src.title_en ? `${src.title_en} (copy)` : "",
          excerpt_pl: src.excerpt_pl,
          excerpt_en: src.excerpt_en,
          content_pl: src.content_pl,
          content_en: src.content_en,
          builder_data: src.builder_data,
          blocks_data: src.blocks_data,
          cover_image_url: src.cover_image_url,
          read_minutes: src.read_minutes,
          parent_page_id: src.parent_page_id,
          template_id: src.template_id,
          sidebar_layout_id: src.sidebar_layout_id,
          post_format: src.post_format,
          layout_overrides: src.layout_overrides,
          takeaways_pl: src.takeaways_pl,
          takeaways_en: src.takeaways_en,
          takeaways_variant: src.takeaways_variant,
          toc_override: src.toc_override,
          related_override: src.related_override,
          // Kopia NIE jest tym samym wpisem WordPressa: bez zdjęcia `wp_id`/
          // `wp_site` kolejny import mógłby dopasować oryginał do kopii.
          custom_meta: withoutWpIdentity(src.custom_meta) ?? undefined,
          seo_title_pl: src.seo_title_pl,
          seo_title_en: src.seo_title_en,
          seo_description_pl: src.seo_description_pl,
          seo_description_en: src.seo_description_en,
          seo_noindex: src.seo_noindex,
          seo_og_image_url: src.seo_og_image_url,
          organization_id: src.organization_id,
          organization_name: src.organization_name,
          organization_logo_url: src.organization_logo_url,
          organization_website: src.organization_website,
          is_sponsored: src.is_sponsored,
          sponsored_kind: src.sponsored_kind,
          sponsored_advertiser_name: src.sponsored_advertiser_name,
          sponsored_advertiser_url: src.sponsored_advertiser_url,
          sponsored_payer_name: src.sponsored_payer_name,
          sponsored_note_pl: src.sponsored_note_pl,
          sponsored_note_en: src.sponsored_note_en,
          sponsored_affiliate: src.sponsored_affiliate,
          sponsored_political: src.sponsored_political,
          sponsored_political_process: src.sponsored_political_process,
          sponsored_sponsor_controller: src.sponsored_sponsor_controller,
          // Deklarację przepisuje TEN, kto duplikuje - ślad rozliczalności
          // dotyczy nowego wiersza, nie oryginału.
          sponsored_marked_by: src.is_sponsored ? userId : null,
          sponsored_marked_at: src.is_sponsored ? new Date().toISOString() : null,
        })
        .select("id, slug")
        .single();
      if (insErr) throw new Error(insErr.message);
      const newId = created.id as string;

      // Taksonomie i współautorzy 1:1. Awaria kopiowania relacji nie może
      // zostawić "cichej" połowicznej kopii - zgłaszamy błąd (wpis-szkic
      // zostaje, redaktor widzi komunikat i może uzupełnić ręcznie).
      const [cats, tags, programs, regions, coAuthors] = await Promise.all([
        supabase.from("post_categories").select("category_id").eq("post_id", data.id),
        supabase.from("post_tags").select("tag_id").eq("post_id", data.id),
        supabase.from("post_programs").select("program_id").eq("post_id", data.id),
        supabase.from("post_regions").select("region_id").eq("post_id", data.id),
        supabase.from("post_authors").select("user_id, sort_order").eq("post_id", data.id),
      ]);
      const inserts: Array<PromiseLike<{ error: { message: string } | null }>> = [];
      if (cats.data?.length) {
        inserts.push(
          supabase
            .from("post_categories")
            .insert(cats.data.map((r) => ({ post_id: newId, category_id: r.category_id }))),
        );
      }
      if (tags.data?.length) {
        inserts.push(
          supabase
            .from("post_tags")
            .insert(tags.data.map((r) => ({ post_id: newId, tag_id: r.tag_id }))),
        );
      }
      if (programs.data?.length) {
        inserts.push(
          supabase
            .from("post_programs")
            .insert(programs.data.map((r) => ({ post_id: newId, program_id: r.program_id }))),
        );
      }
      if (regions.data?.length) {
        inserts.push(
          supabase
            .from("post_regions")
            .insert(regions.data.map((r) => ({ post_id: newId, region_id: r.region_id }))),
        );
      }
      if (coAuthors.data?.length) {
        inserts.push(
          supabase.from("post_authors").insert(
            coAuthors.data.map((r) => ({
              post_id: newId,
              user_id: r.user_id,
              sort_order: r.sort_order,
            })),
          ),
        );
      }
      const results = await Promise.all(inserts);
      const failed = results.find((r) => r.error);
      if (failed?.error) throw new Error(failed.error.message);

      await audit(supabase, tenantId, "post.duplicate", "post", newId, {
        from: data.id,
        slug,
      });
      return { id: newId, slug: created.slug as string };
    });
  });

export const bulkDeletePosts = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ ids: z.array(UUID).min(1).max(200) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("post.bulkDelete", userId, 20, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const { data: deleted, error } = await supabase
        .from("posts")
        .update({ deleted_at: new Date().toISOString() } as PostUpdateRow)
        .in("id", data.ids)
        .select("id");
      if (error) throw new Error(error.message);
      const affected = (deleted ?? []).map((r) => r.id);
      if (affected.length) {
        await audit(supabase, tenantId, "post.delete", "post", null, {
          ids: affected,
          count: affected.length,
          requested: data.ids.length,
          soft: true,
        });
      }
      return bulkResult(affected, data.ids);
    });
  });

export const restorePosts = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ ids: z.array(UUID).min(1).max(200) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("post.restore", userId, 20, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const { data: restored, error } = await supabase
        .from("posts")
        .update({ deleted_at: null } as PostUpdateRow)
        .in("id", data.ids)
        .select("id");
      if (error) throw new Error(error.message);
      const affected = (restored ?? []).map((r) => r.id);
      if (affected.length) {
        await audit(supabase, tenantId, "post.update", "post", null, {
          ids: affected,
          restored: true,
        });
      }
      return bulkResult(affected, data.ids);
    });
  });

export const purgePosts = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ ids: z.array(UUID).min(1).max(200) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("post.purge", userId, 20, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const { data: purged, error } = await supabase
        .from("posts")
        .delete()
        .in("id", data.ids)
        .select("id");
      if (error) throw new Error(error.message);
      const affected = (purged ?? []).map((r) => r.id);
      if (affected.length) {
        await audit(supabase, tenantId, "post.delete", "post", null, {
          ids: affected,
          purged: true,
        });
      }
      return bulkResult(affected, data.ids);
    });
  });

export const bulkUpdatePosts = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) =>
    z
      .object({
        ids: z.array(UUID).min(1).max(200),
        status: BulkPostStatus,
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("post.bulkUpdate", userId, 20, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      if (data.status === "published" && !(await resolveCanPublish(supabase))) {
        throw new Error("Workflow: only an administrator can publish - submit for review instead");
      }
      // Bramka ujawnienia komercyjnego obowiązuje TAKŻE hurt.
      //
      // `updatePost` odrzuca publikację niekompletnej deklaracji, ale masowa
      // zmiana statusu szła wcześniej prosto do `applyBulkStatus` - czyli
      // zaznaczenie dwudziestu szkiców i wybranie „Opublikuj" wypuszczało
      // materiał sponsorowany bez reklamodawcy, mimo że ta sama treść zapisana
      // pojedynczo zostałaby odrzucona. Obowiązek oznaczenia nie zależy od tego,
      // którym przyciskiem redakcja publikuje.
      //
      // Odrzucamy CAŁĄ operację, nie „pomijamy złe wiersze": ciche opublikowanie
      // 18 z 20 wpisów zostawiłoby redakcję w przekonaniu, że poszły wszystkie.
      // Czytamy przez service_role zawężone tenantem (RLS na body-kolumnach nie
      // dotyczy tych pól, ale trzymamy ten sam wzorzec co pre-read w updatePost).
      if (data.status === "published") {
        const { supabaseAdmin: adminForBulk } =
          await import("@/integrations/supabase/client.server");
        const { data: rows, error: rowsErr } = await adminForBulk
          .from("posts")
          .select(
            "id, slug, is_sponsored, sponsored_kind, sponsored_advertiser_name, sponsored_advertiser_url, sponsored_political, sponsored_political_process",
          )
          .in("id", data.ids)
          .eq("tenant_id", tenantId);
        if (rowsErr) throw new Error(rowsErr.message);
        const blocked = (rows ?? [])
          .filter((row) => disclosureGaps(row).length > 0)
          .map((row) => row.slug);
        if (blocked.length > 0) {
          throw new Error(`${DISCLOSURE_ERROR_PREFIX}bulk:${blocked.join(",")}`);
        }
      }
      const affected = await applyBulkStatus(supabase, "posts", data.ids, data.status);
      if (affected.length) {
        await audit(
          supabase,
          tenantId,
          data.status === "published" ? "post.publish" : "post.update",
          "post",
          null,
          { ids: affected, status: data.status, requested: data.ids.length },
        );
      }
      return bulkResult(affected, data.ids);
    });
  });

// ---------- PAGES ----------

const PageCore = z.object({
  slug: SlugInput,
  status: PageStatus.default("draft"),
  publish_at: z.string().datetime({ offset: true }).nullable().optional(),
  editor: Editor.default("builder"),
  ...TitleBlock,
  excerpt_pl: NullableStr(1000),
  excerpt_en: NullableStr(1000),
  content_pl: NullableStr(200_000),
  content_en: NullableStr(200_000),
  cover_image_url: z
    .string()
    .max(2048)
    .nullable()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  builder_data: BuilderJsonValue.nullable().optional(),
  parent_id: UUID.nullable().optional(),
  template_id: UUID.nullable().optional(),
  menu_order: z.number().int().min(0).max(99999).optional(),
  template_type: z
    .enum(["default", "full_width", "landing", "archive_listing", "contact"])
    .optional(),
  header_override: z.string().max(64).nullable().optional(),
  toc_override: z.record(z.string(), z.unknown()).nullable().optional(),
  takeaways_pl: TakeawaysField,
  takeaways_en: TakeawaysField,
  takeaways_variant: z.enum(["card", "heading", "ghost"]).nullable().optional(),
  ...SeoBlock,
});

export const createPage = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) =>
    z
      .object({
        title_pl: z.string().max(300).optional(),
        title_en: z.string().max(300).optional(),
        parent_id: UUID.nullable().optional(),
        template_id: UUID.optional(),
        builder_data: BuilderJsonValue.nullable().optional(),
      })
      .parse(i ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("page.create", userId, 30, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const seed = (data.title_pl || data.title_en || `page-${Date.now().toString(36)}`).trim();
      const slug = await uniqueSlug(supabase, "pages", tenantId, seed);
      const { data: row, error } = await supabase
        .from("pages")
        .insert({
          tenant_id: tenantId,
          author_id: userId,
          slug,
          title_pl: data.title_pl ?? "",
          title_en: data.title_en ?? "",
          parent_id: data.parent_id ?? null,
          template_id: data.template_id ?? null,
          builder_data: (data.builder_data ?? null) as Json | null,
        })
        .select("id, slug")
        .single();
      if (error) throw new Error(error.message);
      await audit(supabase, tenantId, "page.create", "page", row.id, { slug });
      return { id: row.id as string, slug: row.slug as string };
    });
  });

const PageSaveInput = z.object({
  id: UUID,
  fields: patchSchema(PageCore),
  baseUpdatedAt: z.string().optional(),
});
export type PageSave = z.infer<typeof PageSaveInput>;

/**
 * Zapis strony - wspólny dla edytora i edycji zbiorczej SEO, jak `savePost`.
 * `documentPaths` zawęża unieważnienie dokumentów (patrz `recordAudit`);
 * edytor go nie podaje i czyści całą witrynę.
 */
async function savePage(
  { supabase, userId }: SaveContext,
  tenantId: string,
  data: PageSave,
  documentPaths?: readonly string[],
) {
  // Full pre-update row for the revision snapshot. Body columns (builder_data
  // etc.) are no longer SELECT-able by the authenticated role, so read via
  // service_role scoped by tenant - same pattern as updatePost.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: existing, error: exErr } = await supabaseAdmin
    .from("pages")
    .select("*")
    .eq("id", data.id)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (exErr) throw new Error(exErr.message);
  if (!existing) throw new Error("Page not found or access denied");

  // Optimistic-lock (jak w updatePost): odrzuć zapis, jeśli strona zmieniła
  // się od czasu załadowania. updated_at bumpuje trigger pages_set_updated_at.
  if (data.baseUpdatedAt && existing.updated_at) {
    // `get_page_for_edit` and PostgREST can return equivalent timestamptz
    // values in different textual forms. A raw string comparison produced
    // false EDIT_CONFLICT errors before the atomic UPDATE was attempted.
    const existingTime = Date.parse(existing.updated_at);
    const baseTime = Date.parse(data.baseUpdatedAt);
    const timestampsDiffer =
      Number.isNaN(existingTime) || Number.isNaN(baseTime)
        ? existing.updated_at !== data.baseUpdatedAt
        : existingTime !== baseTime;
    if (timestampsDiffer) throw editConflictError("page");
  }
  let savedUpdatedAt: string | null = existing.updated_at ?? null;

  const updates: PageUpdateRow = { ...data.fields } as PageUpdateRow;
  if (typeof updates.slug === "string") {
    updates.slug = await uniqueSlug(supabase, "pages", tenantId, updates.slug, data.id);
  }
  // Same first-publication rule as posts (see isFirstPublish): a re-save
  // of a live page must not re-date it - sitemaps and feeds order by
  // `published_at`, and the editor re-sends status: "published" every time.
  const nextStatus = updates.status ?? existing.status;
  const statusChanges = nextStatus !== existing.status;
  // Bramka workflow jak we wpisach (statusy stron są podzbiorem statusów
  // wpisów, więc evaluateTransition działa 1:1); DB dubluje to triggerem
  // pages_workflow_guard - tu tylko przyjazny komunikat przed zapisem.
  const nextPublishAt = updates.publish_at !== undefined ? updates.publish_at : existing.publish_at;
  if (statusChanges) {
    const actor = { canPublish: await resolveCanPublish(supabase) };
    const verdict = evaluateTransition(actor, existing.status, nextStatus, nextPublishAt);
    if (!verdict.ok) {
      throw new Error(
        verdict.reason === "requires_publisher"
          ? "Workflow: only an administrator can publish or schedule a page"
          : "Workflow: a scheduled page needs a publish date",
      );
    }
  } else if (
    reschedules(existing, nextStatus, nextPublishAt) &&
    !(await resolveCanPublish(supabase))
  ) {
    throw new Error("Workflow: only an administrator can change the publish date");
  }
  if (isFirstPublish(existing.status, nextStatus, existing.published_at)) {
    updates.published_at = new Date().toISOString();
  }
  // Zejście z harmonogramu (lub publikacja natychmiastowa) czyści datę.
  if (statusChanges && nextStatus !== "scheduled" && existing.publish_at) {
    updates.publish_at = null;
  }

  // Permalink move detection needs the pre-update path (page_full_path
  // resolves the CURRENT hierarchy, so read it before writing).
  const slugChanged = typeof updates.slug === "string" && updates.slug !== existing.slug;
  const parentChanged = updates.parent_id !== undefined && updates.parent_id !== existing.parent_id;
  const willMove = (slugChanged || parentChanged) && existing.status === "published";
  const oldPath = willMove ? await pageFullPath(supabase, data.id) : null;

  // Strona TESTOWA (slug `test-*`/`e2e-*` własny albo przodka) publiczna
  // tylko z noindex - 2026-10 audyt: `/test-e2e-zakup` w pages.xml.
  // Niezmiennik, nie odmowa: patrz `lib/content/testPages.ts`.
  const noindexForced = await testPageForcesNoindex(supabase, {
    status: nextStatus,
    seoNoindex: updates.seo_noindex ?? existing.seo_noindex,
    slug: updates.slug ?? existing.slug,
    parentId: updates.parent_id !== undefined ? updates.parent_id : existing.parent_id,
    checkAncestors: statusChanges || parentChanged,
  });
  if (noindexForced) updates.seo_noindex = true;

  // Snapshot the pre-update page into content_revisions (same throttle/force
  // rules as posts). Pages previously had NO revision history despite the
  // builder holding the heaviest documents - a single bad save was
  // unrecoverable.
  if (revisionTouches(data.fields)) {
    await writeRevisionSnapshot(supabase, {
      tenantId,
      userId,
      entityType: "page",
      entityId: data.id,
      row: existing as Record<string, unknown>,
      note: "autosave",
      force: nextStatus !== existing.status,
    });
  }

  if (Object.keys(updates).length) {
    // Same silent-RLS-rejection guard as updatePost: 0 updated rows with
    // error=null means the policy filtered the page out - surface it.
    let q = supabase.from("pages").update(updates).eq("id", data.id);
    if (data.baseUpdatedAt) q = q.eq("updated_at", data.baseUpdatedAt);
    const { data: updated, error } = await q.select("id, updated_at");
    if (error) throw new Error(error.message);
    if (!updated?.length) {
      // Rozróżnij konflikt optimistic-lock (wiersz widoczny) od odmowy RLS.
      if (data.baseUpdatedAt) {
        const { data: still } = await supabase
          .from("pages")
          .select("id")
          .eq("id", data.id)
          .maybeSingle();
        if (still) throw editConflictError("page");
      }
      throw new Error("Save rejected - you do not have permission to edit this page");
    }
    savedUpdatedAt = updated[0].updated_at ?? savedUpdatedAt;
  }

  if (willMove && oldPath) {
    const newPath = await pageFullPath(supabase, data.id);
    // Wildcard covers the whole moved subtree: child pages and posts under
    // this page redirect via "/old-base/* -> /new-base/*".
    await captureAutoRedirect({
      userId,
      tenantId,
      oldPath: `/${oldPath}`,
      newPath: newPath ? `/${newPath}` : null,
      wildcard: true,
    });
  }

  const publish = nextStatus === "published" && existing.status !== "published";
  await audit(
    supabase,
    tenantId,
    publish ? "page.publish" : "page.update",
    "page",
    data.id,
    { fields: Object.keys(updates) },
    documentPaths,
  );
  // Kanoniczny slug wraca do klienta: uniqueSlug mógł dopisać sufiks
  // (kolizja), a edytor musi nawigować na slug faktycznie zapisany,
  // nie na ten wpisany w formularzu.
  return {
    ok: true as const,
    slug: updates.slug ?? existing.slug,
    updatedAt: savedUpdatedAt,
    ...(noindexForced ? { noindexForced: true as const } : {}),
  };
}

export const updatePage = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => PageSaveInput.parse(i))
  .handler(async ({ data, context }) =>
    guard("page.update", context.userId, 120, async () =>
      savePage(context, await resolveTenant(context.supabase, context.userId), data),
    ),
  );

// Soft-delete: move to trash
export const deletePage = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ id: UUID }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const tenantId = await resolveTenant(supabase, userId);
    // Ten sam guard co w updatePage: 0 wierszy z error=null oznacza, ze RLS
    // odrzuciło operację - bez .select() klient widziałby "Usunięto" przy
    // nietkniętym wierszu.
    const { data: deleted, error } = await supabase
      .from("pages")
      .update({ deleted_at: new Date().toISOString() } as PageUpdateRow)
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!deleted?.length) {
      throw new Error("Delete rejected - you do not have permission to delete this page");
    }
    await audit(supabase, tenantId, "page.delete", "page", data.id, { soft: true });
    return { ok: true as const };
  });

export const bulkDeletePages = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ ids: z.array(UUID).min(1).max(200) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("page.bulkDelete", userId, 20, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const { data: deleted, error } = await supabase
        .from("pages")
        .update({ deleted_at: new Date().toISOString() } as PageUpdateRow)
        .in("id", data.ids)
        .select("id");
      if (error) throw new Error(error.message);
      const affected = (deleted ?? []).map((r) => r.id);
      if (affected.length) {
        await audit(supabase, tenantId, "page.delete", "page", null, {
          ids: affected,
          count: affected.length,
          requested: data.ids.length,
          soft: true,
        });
      }
      return bulkResult(affected, data.ids);
    });
  });

export const restorePages = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ ids: z.array(UUID).min(1).max(200) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("page.restore", userId, 20, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const { data: restored, error } = await supabase
        .from("pages")
        .update({ deleted_at: null } as PageUpdateRow)
        .in("id", data.ids)
        .select("id");
      if (error) throw new Error(error.message);
      const affected = (restored ?? []).map((r) => r.id);
      if (affected.length) {
        await audit(supabase, tenantId, "page.update", "page", null, {
          ids: affected,
          restored: true,
        });
      }
      return bulkResult(affected, data.ids);
    });
  });

export const purgePages = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ ids: z.array(UUID).min(1).max(200) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("page.purge", userId, 20, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const { data: purged, error } = await supabase
        .from("pages")
        .delete()
        .in("id", data.ids)
        .select("id");
      if (error) throw new Error(error.message);
      const affected = (purged ?? []).map((r) => r.id);
      if (affected.length) {
        await audit(supabase, tenantId, "page.delete", "page", null, {
          ids: affected,
          purged: true,
        });
      }
      return bulkResult(affected, data.ids);
    });
  });

export const bulkUpdatePages = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) =>
    z
      .object({
        ids: z.array(UUID).min(1).max(200),
        status: PageStatus,
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("page.bulkUpdate", userId, 20, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      // Strony testowe dostają noindex PRZED publikacją, żeby ani chwili nie
      // były publiczne i indeksowalne (`lib/content/testPages.ts`).
      const goesPublic = data.status === "published" || data.status === "scheduled";
      const noindexed = goesPublic ? await noindexTestPages(supabase, data.ids) : [];
      const affected = await applyBulkStatus(supabase, "pages", data.ids, data.status);
      if (affected.length) {
        await audit(
          supabase,
          tenantId,
          data.status === "published" ? "page.publish" : "page.update",
          "page",
          null,
          {
            ids: affected,
            status: data.status,
            requested: data.ids.length,
            ...(noindexed.length ? { noindexForced: noindexed } : {}),
          },
        );
      }
      return {
        ...bulkResult(affected, data.ids),
        ...(noindexed.length ? { noindexForced: noindexed.length } : {}),
      };
    });
  });

// ---------- EDYCJA ZBIORCZA SEO ----------

const SeoBulkItem = z.object({
  kind: z.enum(["post", "page"]),
  id: UUID,
  fields: z
    .object({
      seo_title_pl: SeoBlock.seo_title_pl,
      seo_title_en: SeoBlock.seo_title_en,
      seo_description_pl: SeoBlock.seo_description_pl,
      seo_description_en: SeoBlock.seo_description_en,
    })
    .refine((fields) => Object.keys(fields).length > 0),
  baseUpdatedAt: z.string().min(1).max(64),
});

export type SeoBulkFailure = "conflict" | "forbidden" | "disclosure" | "error";
export type SeoBulkResult = { kind: "post" | "page"; id: string } & (
  { status: "saved"; updatedAt: string | null } | { status: SeoBulkFailure }
);

/** Powód odmowy z wyjątków `savePost`/`savePage` - reszta trafia do logu. */
function seoBulkFailure(error: unknown): SeoBulkFailure {
  if (isEditConflict(error)) return "conflict";
  const message = error instanceof Error ? error.message : "";
  if (message.startsWith(DISCLOSURE_ERROR_PREFIX)) return "disclosure";
  // Cudzy obszar roboczy, brak prawa edycji albo treść usunięta w międzyczasie.
  if (/access denied|do not have permission/.test(message)) return "forbidden";
  console.error("[bulkUpdateSeo]", error);
  return "error";
}

/** Równoległe zapisy jednej porcji - tyle, żeby nie zająć całej puli połączeń. */
const SEO_BULK_CONCURRENCY = 5;

/**
 * Tytuły i opisy SEO wielu treści naraz (`/admin/seo/content`). Każda pozycja
 * idzie tą samą drogą, co zapis w edytorze, i ma własny wynik: odmowa jednej
 * nie zatrzymuje pozostałych.
 */
export const bulkUpdateSeo = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) =>
    z.object({ items: z.array(SeoBulkItem).min(1).max(SEO_BULK_BATCH) }).parse(i),
  )
  .handler(async ({ data, context }) =>
    guard("content.bulkUpdateSeo", context.userId, 120, async () => {
      const tenantId = await resolveTenant(context.supabase, context.userId);
      const results = await mapWithConcurrency(
        data.items,
        SEO_BULK_CONCURRENCY,
        async ({ kind, ...input }): Promise<SeoBulkResult> => {
          try {
            const { updatedAt } =
              kind === "post"
                ? await savePost(context, tenantId, input)
                : await savePage(context, tenantId, input, []);
            return { kind, id: input.id, status: "saved", updatedAt };
          } catch (error) {
            return { kind, id: input.id, status: seoBulkFailure(error) };
          }
        },
      );
      // Strona unieważnia całą witrynę, więc robimy to raz, po ostatnim zapisie.
      if (results.some((r) => r.kind === "page" && r.status === "saved")) {
        const { purgeDocumentCacheForCurrentHost } =
          await import("@/lib/http/documentCache.server");
        await purgeDocumentCacheForCurrentHost();
      }
      return { results };
    }),
  );

// ---------- CATEGORIES ----------

const NonEmptyTrimmed = (field: "PL" | "EN") =>
  z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length >= 1, {
      message: `Brakuje tłumaczenia ${field} - nazwa nie może być pusta`,
    })
    .refine((v) => v.length <= 200, {
      message: `Nazwa ${field} przekracza 200 znaków`,
    });

const CategoryColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "color must be #rrggbb")
  .nullable();

const CategoryCore = z.object({
  name_pl: NonEmptyTrimmed("PL"),
  name_en: NonEmptyTrimmed("EN"),
  slug: SlugInput,
  description_pl: NullableStr(2000),
  description_en: NullableStr(2000),
  color: CategoryColor.optional(),
  logo_url: z
    .string()
    .nullable()
    .optional()
    .transform((v) => {
      if (v === undefined || v === null || v.trim() === "") return null;
      return v.trim();
    })
    .refine((v) => v === null || z.string().url().safeParse(v).success, {
      message: "logo_url must be a valid URL",
    }),
  // Wymiar fasetowy (categories.kind) i hierarchia (region → państwo).
  kind: z
    .enum(["category", "pub_type", "region", "topic", "project", "series", "organization"])
    .optional(),
  parent_id: UUID.nullable().optional(),
});

async function assertSlugAvailable(
  supabase: SupabaseClient,
  tenantId: string,
  slug: string,
  ignoreId?: string,
): Promise<void> {
  let q = supabase
    .from("categories")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("slug", slug)
    .limit(1);
  if (ignoreId) q = q.neq("id", ignoreId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  if (data && data.length > 0) {
    throw new Error(`Slug "${slug}" jest już używany przez inną kategorię`);
  }
}

export const upsertCategory = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ id: UUID.optional(), fields: CategoryCore }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("category.upsert", userId, 60, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      if (data.id && data.fields.parent_id === data.id) {
        throw new Error("Kategoria nie może być własnym rodzicem");
      }
      // Slug jawny -> walidacja unikalności (twardy błąd).
      // Slug pusty -> auto-generacja z sufiksem numerycznym w razie kolizji.
      let slug: string;
      if (data.fields.slug && data.fields.slug.trim().length > 0) {
        slug = data.fields.slug.trim();
        await assertSlugAvailable(supabase, tenantId, slug, data.id);
      } else {
        slug = await uniqueSlug(
          supabase,
          "categories",
          tenantId,
          data.fields.name_pl || data.fields.name_en,
          data.id,
        );
      }
      // undefined znika przy serializacji JSON, więc INSERT korzysta z domyślnej
      // wartości kind ('category'); panel edycji zawsze wysyła kind jawnie.
      const payload = { ...data.fields, slug, tenant_id: tenantId };

      if (data.id) {
        // Slug PRZED zapisem: zmiana adresu archiwum zostawia 301, tak jak przy
        // stronach i wpisach (2026-10 audyt: `/category/ekonomia` w menu dawało
        // 404). Pozycje menu przepisuje wyzwalacz `categories_sync_menu_items`
        // w tej samej transakcji co UPDATE (migracja 20261011090000).
        const { data: before } = await supabase
          .from("categories")
          .select("slug, kind")
          .eq("id", data.id)
          .eq("tenant_id", tenantId)
          .maybeSingle();
        const { data: updated, error } = await supabase
          .from("categories")
          .update(payload)
          .eq("id", data.id)
          .select("id");
        if (error) throw new Error(error.message);
        // 0 wierszy bez błędu = odmowa RLS (jak w `updatePost`).
        if (!updated?.length) {
          throw new Error("Save rejected - you do not have permission to edit this category");
        }
        const previousSlug = typeof before?.slug === "string" ? before.slug : null;
        const slugChanged = previousSlug !== null && previousSlug !== slug;
        if (slugChanged) {
          await captureAutoRedirect({
            userId,
            tenantId,
            oldPath: `/category/${previousSlug}`,
            newPath: `/category/${slug}`,
          });
          // Organizacja ma kanoniczny profil pod własnym prefiksem - stary
          // adres profilu też musi prowadzić dalej.
          if (before?.kind === "organization" || data.fields.kind === "organization") {
            await captureAutoRedirect({
              userId,
              tenantId,
              oldPath: `/organization/${previousSlug}`,
              newPath: `/organization/${slug}`,
            });
          }
        }
        await audit(supabase, tenantId, "category.update", "category", data.id, {
          slug,
          ...(slugChanged ? { previousSlug } : {}),
        });
        return { id: data.id, slug };
      }
      const { data: row, error } = await supabase
        .from("categories")
        .insert(payload)
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      await audit(supabase, tenantId, "category.create", "category", row.id, { slug });
      return { id: row.id as string, slug };
    });
  });

/**
 * Wąska ścieżka zapisu SAMEGO koloru pigułki (ekran /admin/category-colors).
 * `upsertCategory` robi UPDATE całego wiersza z przesłanego payloadu, a ekran
 * kolorów nie zna opisów PL/EN ani logo - przepuszczony przez tamtą ścieżkę
 * kasowałby je NULL-ami (opisy idą m.in. do meta description archiwów).
 */
export const updateCategoryColor = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ id: UUID, color: CategoryColor }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("category.color", userId, 120, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const { data: updated, error } = await supabase
        .from("categories")
        .update({ color: data.color })
        .eq("id", data.id)
        .select("id");
      if (error) throw new Error(error.message);
      if (!updated?.length) {
        throw new Error("Save rejected - you do not have permission to edit this category");
      }
      await audit(supabase, tenantId, "category.update", "category", data.id, {
        color: data.color,
      });
      return { id: data.id, color: data.color };
    });
  });

export const deleteCategory = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ id: UUID }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const tenantId = await resolveTenant(supabase, userId);
    // Pozycje menu wskazujące kategorię (po `ref_id` albo adresie
    // `/category/<slug>`) usuwa - albo, gdy mają dzieci, zamienia w nagłówek bez
    // linku - wyzwalacz `categories_sync_menu_items` w tej samej transakcji,
    // wyłącznie w menu najemcy kategorii (migracja 20261011090000).
    const { data: deleted, error } = await supabase
      .from("categories")
      .delete()
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!deleted?.length) {
      throw new Error("Delete rejected - you do not have permission to delete this category");
    }
    await audit(supabase, tenantId, "category.delete", "category", data.id);
    return { ok: true as const };
  });

// ---------- TAGS ----------

export const createTag = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ name: z.string().min(1).max(100) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("tag.create", userId, 120, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const slug = await uniqueSlug(supabase, "tags", tenantId, data.name);
      const { data: row, error } = await supabase
        .from("tags")
        .insert({ name: data.name.trim(), slug, tenant_id: tenantId })
        .select("id, slug, name")
        .single();
      if (error) throw new Error(error.message);
      await audit(supabase, tenantId, "tag.create", "tag", row.id, { slug });
      return { id: row.id as string, slug: row.slug as string, name: row.name as string };
    });
  });

export const deleteTag = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ id: UUID }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const tenantId = await resolveTenant(supabase, userId);
    const { data: deleted, error } = await supabase
      .from("tags")
      .delete()
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!deleted?.length) {
      throw new Error("Delete rejected - you do not have permission to delete this tag");
    }
    await audit(supabase, tenantId, "tag.delete", "tag", data.id);
    return { ok: true as const };
  });

/**
 * Autorzy wpisu (autor główny + współautorzy) jako JEDNA uporządkowana lista.
 * Kontrakt: element [0] to autor główny (posts.author_id) - "pierwszy
 * wymieniony jest najważniejszy" - a kolejni trafiają do post_authors z
 * sort_order 1..n, dokładnie w podanej kolejności. Publiczna warstwa odczytu
 * (orderAuthorIds/buildPostAuthors) czyta tę samą kolejność, więc byline,
 * cytowania i tagi citation_author są spójne.
 *
 * Zmiana AUTORA GŁÓWNEGO jest zastrzeżona dla ról publikujących: dla zwykłego
 * autora oznaczałaby oddanie sobie samemu praw do wpisu (RLS ownership) i
 * ciche wypadnięcie wpisu z jego warsztatu.
 */
export const setPostAuthors = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) =>
    z.object({ id: UUID, authorIds: z.array(UUID).min(1).max(MAX_POST_AUTHORS) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("post.authors", userId, 60, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const { main, coAuthors } = splitAuthors(data.authorIds);
      if (!main) throw new Error("A post needs at least one author");

      const { data: existing, error: exErr } = await supabase
        .from("posts")
        .select("id, author_id")
        .eq("id", data.id)
        .eq("tenant_id", tenantId)
        .maybeSingle();
      if (exErr) throw new Error(exErr.message);
      if (!existing) throw new Error("Post not found or access denied");

      // Wszyscy autorzy muszą należeć do tego samego obszaru roboczego -
      // inaczej dałoby się przypisać wpis do profilu z innego tenanta.
      const ordered = [main, ...coAuthors];
      const { data: profileRows, error: profErr } = await supabase
        .from("profiles")
        .select("id")
        .eq("tenant_id", tenantId)
        .in("id", ordered);
      if (profErr) throw new Error(profErr.message);
      const known = new Set((profileRows ?? []).map((r) => r.id as string));
      if (ordered.some((id) => !known.has(id))) {
        throw new Error("Author not found in this workspace");
      }

      if (main !== existing.author_id) {
        if (!(await resolveCanPublish(supabase))) {
          throw new Error(
            "Only an administrator can change the main author - reorder co-authors instead",
          );
        }
      }

      const { data: touched, error: upErr } = await supabase
        .from("posts")
        .update({ author_id: main, updated_at: new Date().toISOString() } as PostUpdateRow)
        .eq("id", data.id)
        .select("id, updated_at");
      if (upErr) throw new Error(upErr.message);
      if (!touched?.length) {
        throw new Error("Save rejected - you do not have permission to edit this post");
      }

      const { error: delErr } = await supabase.from("post_authors").delete().eq("post_id", data.id);
      if (delErr) throw new Error(delErr.message);
      if (coAuthors.length) {
        const { error: insErr } = await supabase.from("post_authors").insert(
          coAuthors.map((user_id, i) => ({
            post_id: data.id,
            user_id,
            sort_order: i + 1,
          })),
        );
        if (insErr) throw new Error(insErr.message);
      }

      await audit(supabase, tenantId, "post.update", "post", data.id, {
        authors: ordered,
        mainAuthorChanged: main !== existing.author_id,
      });
      return { ok: true as const, updatedAt: touched[0].updated_at ?? null };
    });
  });
