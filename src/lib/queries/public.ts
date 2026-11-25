// Public-content query options. Centralized so loaders + components share
// identical keys/fetchers (single source of truth for cache invalidation).
import { normalizePostChangelog, type PostChangelogEntry } from "@/lib/queries/postChangelog";
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SEO_FIELDS_SELECT } from "@/lib/seo/fields";
import type { PageTreeRow } from "@/lib/seo/pageTree";
import { fetchPageBreadcrumbs, type BreadcrumbRow } from "@/lib/breadcrumbs";
import { EMPTY_BODY, type BodyParts } from "@/lib/access/gating";
import { GUEST_ACCESS_CONTEXT, stripInaccessibleNodes } from "@/lib/builder/accessControl";
import type { ContentAccessRule } from "@/hooks/useContentAccess";
import type { LayoutOverrides, PostFormat } from "@/lib/postLayouts";
import { edgeTtlCache } from "@/lib/ssrCache";
import {
  PUBLIC_AUTHOR_PROFILE_TTL_MS,
  fetchPublicAuthorOverlay,
  fetchPublicAuthorProfiles,
} from "@/lib/authors/publicAuthorProfiles";
import { canBeStoredSlug } from "@/lib/routing/resolvePublicPath";
import { SPONSORED_LIST_COLS } from "@/lib/content/sponsored";
import { postHref, type PostParentPage } from "@/lib/routing/postHref";
import { readPostsWithParentPage } from "@/lib/routing/postParentPageRead";

// Non-sensitive columns of the access rule. Safe to ship to anonymous SSR so the
// paywall teaser renders server-side (good for SEO); the body itself stays gated
// behind get_entity_content.
const ACCESS_RULE_COLS =
  "id, entity_type, entity_id, mode, plan_ids, one_time_price_cents, one_time_currency, teaser_pl, teaser_en, metering_policy";

/**
 * Kolumny sekcji "dowiesz się, że..." - WSPÓLNE dla wpisów i stron.
 *
 * Wyciągnięte do nazwanej stałej, bo to najcieńsze ogniwo tej funkcji: gdy
 * wypadnie z selectu STRON, sekcja przestaje się renderować na stronach i nikt
 * tego nie zauważy (żaden test nie patrzył na listę kolumn, a audyty 07-30 i
 * 08-01 zapisały wprost nieprawdę, że dla stron ta gałąź jest martwa).
 * Kontrakt pilnuje `lib/keyTakeaways/__tests__/selectContract.test.ts`.
 */
export const TAKEAWAYS_SELECT_COLS = "takeaways_pl, takeaways_en, takeaways_variant";

/** Wspólny prefiks kolumn każdej encji treści (tożsamość + prezentacja + daty). */
const ENTITY_BASE_COLS =
  "id, slug, title_pl, title_en, excerpt_pl, excerpt_en, editor, cover_image_url, published_at, updated_at";

/**
 * Migawka organizacji przypisanej do wpisu. Czytamy KOPIĘ z wiersza wpisu, a nie
 * `crm_companies` przez join - tamta tabela jest czytelna wyłącznie dla stafu CRM
 * (crm_companies_staff_read), więc dla anonimowego czytelnika join zwracałby NULL.
 * Uzasadnienie i konsekwencje: migracja 20260817090000.
 */
const ORGANIZATION_SELECT_COLS =
  "organization_id, organization_name, organization_logo_url, organization_website";

/**
 * Ujawnienie komercyjne. `sponsored_order_ref`, `sponsored_marked_by` i
 * `sponsored_marked_at` są tu CELOWO NIEOBECNE: to ślad rozliczalności dla
 * redakcji, a nie treść dla czytelnika - nie mają czego szukać w publicznym
 * bundlu (ani w grancie kolumnowym, patrz ta sama migracja).
 */
const SPONSORED_SELECT_COLS =
  "is_sponsored, sponsored_kind, sponsored_advertiser_name, sponsored_advertiser_url, sponsored_payer_name, sponsored_note_pl, sponsored_note_en, sponsored_affiliate, sponsored_political, sponsored_political_process, sponsored_sponsor_controller";

/**
 * Kolumny encji treści dla renderu publicznego (bez body - to gated RPC).
 *
 * UWAGA: każdy wpis MUSI być jednym literałem szablonowym. Klient Supabase
 * typuje wynik `.select()` z literalnego typu argumentu - konkatenacja przez
 * `+` rozszerza typ do `string` i wynik degraduje do `GenericStringError`,
 * czyli tracimy całe typowanie wierszy (i wracamy do rzutowań przez `unknown`).
 */
export const ENTITY_SELECT_COLS = {
  post: `${ENTITY_BASE_COLS}, read_minutes, post_format, layout_overrides, ${TAKEAWAYS_SELECT_COLS}, toc_override, custom_meta, related_override, author_id, audio_url_pl, audio_url_en, ${SEO_FIELDS_SELECT}, ${ORGANIZATION_SELECT_COLS}, ${SPONSORED_SELECT_COLS}`,
  page: `${ENTITY_BASE_COLS}, template_type, header_override, ${TAKEAWAYS_SELECT_COLS}, ${SEO_FIELDS_SELECT}`,
  /**
   * Strona główna w trybie statycznej strony: bez pól postowych i bez pól
   * stron (szablon/nagłówek rozstrzyga trasa `/`), ale Z takeaways - sekcja
   * działa też na stronie głównej.
   */
  homepage: `${ENTITY_BASE_COLS}, ${TAKEAWAYS_SELECT_COLS}, ${SEO_FIELDS_SELECT}`,
} as const;

/**
 * Select wiersza wpisu W REZOLUCJI ADRESU: kolumny encji PLUS taksonomie
 * osadzone przez tabele pivot (`post_tags(tags(...))`, `post_categories(
 * categories(...))`) ORAZ współautorzy (`post_authors(user_id, sort_order)`)
 * w JEDNYM round-tripie.
 *
 * Do 2026-09-20 tagi i kategorie jechały DWOMA osobnymi zapytaniami w fali
 * głównej wpisu, która miała przez to SIEDEM odnóg przy limicie 6 równoległych
 * połączeń runtime Workers - siódma czekała w kolejce na zwolnienie slotu
 * (audyt CWV, F06). Osadzenie zdejmuje dwie odnogi i nie zmienia projekcji:
 * PostgREST stosuje RLS każdej tabeli po drodze tak samo, jak przy osobnym
 * zapytaniu, więc ukryty przez RLS tag daje `tags: null` w wierszu pivotu -
 * dokładnie tak, jak wcześniej - i jest odsiewany tą samą filtracją.
 *
 * WSPÓŁAUTORZY (2026-11-14, roadmapa ładowania B2). `post_authors` było
 * ostatnim osobnym odczytem tej fali kluczowanym SAMYM id wpisu - czyli
 * trzecim zapytaniem o ten sam wpis. Zimny render wpisu to 20 round-tripów
 * w kolejce do sześciu połączeń Workera, więc każdy zdjęty odczyt skraca
 * kolejkę wszystkim pozostałym. Osadzenie idzie po kluczu obcym
 * `post_authors_post_id_fkey` i przechodzi WŁASNĄ politykę RLS tabeli, tak jak
 * przy osobnym zapytaniu; kolejność `sort_order` adresuje zasób osadzony
 * (`referencedTable`) w miejscu wywołania (`resolveContentForSegments`).
 *
 * HISTORIA ZMIAN (2026-11, moduł przejrzystości). `post_changelog` jechał
 * zwykłym `useQuery` w komponencie, który na serwerze nie startuje fetcha:
 * SSR nie zawierał historii, a `head()` nie mógł wystawić korekt w JSON-LD
 * (`correction`). Osadzenie po kluczu `post_changelog_post_id_fkey` dowozi ją
 * w TYM SAMYM round-tripie i przez własną politykę RLS tabeli (tylko wpisy
 * opublikowane, tenant hosta). Gwiazdka zamiast listy kolumn ŚWIADOMIE:
 * kolumna `kind` dochodzi migracją 20261125120000, a nieznana kolumna w
 * liście wywróciłaby rezolucję KAŻDEGO wpisu, gdyby front wyszedł przed
 * migracją. Pola techniczne odsiewa `normalizePostChangelog` przed złożeniem
 * wyniku, więc nie trafiają do dehydratowanego stanu.
 *
 * Osobna stała (nie rozszerzenie `ENTITY_SELECT_COLS.post`), bo osadzenia
 * mają sens tylko tu; jeden literał szablonowy z tego samego powodu, co wyżej.
 */
export const POST_RESOLVE_SELECT =
  `${ENTITY_SELECT_COLS.post}, post_tags(tags(slug, name)), post_categories(categories(slug, name_pl, name_en, color)), post_authors(user_id, sort_order), post_changelog(*)` as const;

async function fetchAccessRule(
  entityType: "post" | "page",
  entityId: string,
): Promise<ContentAccessRule | null> {
  const { data, error: dataError } = await supabase
    .from("content_access_public")
    .select(ACCESS_RULE_COLS)
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .maybeSingle();
  if (dataError) throw dataError;
  return (data as ContentAccessRule | null) ?? null;
}

/**
 * Enforces builder `advanced.access` gates (widget/column/section visibility)
 * on the SERVER, before the document leaves for the client.
 *
 * The renderer evaluates the same rules, but doing it only there left the gated
 * markup in the page source of every guest - the rule decided what was painted,
 * not what was shipped.
 *
 * The projection is ALWAYS the guest one, and that is not a simplification: the
 * public Supabase client keeps its session in localStorage, so a server render
 * has no identity to strip against (this is the same invariant that makes
 * `get_entity_content` return a null body to anonymous SSR). It is also the only
 * safe projection - the result lands in `edgeTtlCache` and in a shared CDN entry
 * (see `contentCacheControl` on the public routes), both keyed without identity,
 * so an identity-dependent strip would serve one visitor's nodes to the next.
 * In the browser the same fetcher runs with the visitor's real session, so the
 * body is left intact and the renderer gates it against the real context.
 *
 * BUNDEL PRZEGLĄDARKI: sam test `typeof window` rozstrzyga się dopiero w czasie
 * działania, więc `stripInaccessibleNodes` i `accessRuleOf` jechały w chunku
 * startowym klienta, choć nigdy się tam nie wykonują. Stała niżej jest
 * w PRODUKCYJNYM bundlu klienta literałem `true`, więc wszystko za wyjściem
 * znika. Ten sam zapis i to samo uzasadnienie co `IN_BROWSER_BUNDLE`
 * w `lib/ssrCache.ts`: pod vitestem i w dev kliencie stała jest fałszem
 * i o gałęzi decyduje jak dotąd `typeof window`; na serwerze produkcyjnym
 * `SSR` jest prawdą, więc stała też jest fałszem.
 */
const IN_BROWSER_BUNDLE = import.meta.env.PROD && !import.meta.env.SSR;

function stripBuilderAccessForAnonymousRender(builderData: unknown): unknown {
  if (IN_BROWSER_BUNDLE || typeof window !== "undefined") return builderData;
  return stripInaccessibleNodes(builderData, GUEST_ACCESS_CONTEXT);
}

/**
 * Fetches the gated body (content_pl/en, builder_data, blocks_data) of a
 * post/page through the SECURITY DEFINER `get_entity_content` RPC. The server
 * returns the body only when the current caller satisfies `has_content_access`;
 * unentitled callers (including anonymous SSR) get an all-null body, so premium
 * content never reaches an unauthorized client. Single source of truth shared by
 * the SSR resolver and the client-side unlock hook.
 */
export async function fetchGatedBody(
  entityType: "post" | "page",
  entityId: string,
): Promise<BodyParts> {
  const { data, error } = await supabase.rpc("get_entity_content", {
    _entity_type: entityType,
    _entity_id: entityId,
  });
  if (error) throw error;
  const row = (data ?? [])[0];
  if (!row) return EMPTY_BODY;
  return {
    content_pl: row.content_pl,
    content_en: row.content_en,
    builder_data: stripBuilderAccessForAnonymousRender(row.builder_data),
    blocks_data: row.blocks_data,
  };
}

export interface BlogListItem {
  id: string;
  slug: string;
  title_pl: string;
  title_en: string;
  excerpt_pl: string | null;
  excerpt_en: string | null;
  cover_image_url: string | null;
  published_at: string | null;
  parent_page_id: string;
  href: string;
  // Wymagane, nie opcjonalne - patrz uzasadnienie przy `PostCardData`
  // w components/molecules/PostListCard: opcjonalność pozwalała zapytaniu
  // przemilczeć te kolumny i wyrenderować sponsorowany materiał bez oznaczenia.
  is_sponsored: boolean | null;
  sponsored_kind: string | null;
  sponsored_affiliate: boolean | null;
}

export interface PageData {
  id: string;
  slug: string;
  title_pl: string;
  title_en: string;
  content_pl: string | null;
  content_en: string | null;
  // Pages carry excerpts too - the pages editor writes them as the meta
  // description (SeoDescriptionField), so the public head() must receive them.
  excerpt_pl: string | null;
  excerpt_en: string | null;
  editor: "blocks" | "richtext" | "markdown" | "builder";
  blocks_data?: unknown;
  builder_data: unknown;
  cover_image_url: string | null;
  published_at: string | null;
  updated_at: string | null;
  template_type?: string | null;
  header_override?: string | null;
  // Per-entity SEO overrides (see @/lib/seo/fields).
  seo_title_pl: string | null;
  seo_title_en: string | null;
  seo_description_pl: string | null;
  seo_description_en: string | null;
  seo_canonical_url: string | null;
  seo_noindex: boolean;
  seo_og_image_url: string | null;
  og_image_generated_url: string | null;
  /** „Z tego materiału dowiesz się, że..." - dostępne również dla stron (max 7). */
  takeaways_pl: string[];
  takeaways_en: string[];
  /** Per-wpis nadpisanie wariantu wizualnego sekcji (`null` = użyj globalnego). */
  takeaways_variant: "card" | "heading" | "ghost" | null;
}

export interface PostData extends PageData {
  read_minutes: number | null;
  post_format: PostFormat;
  layout_overrides: LayoutOverrides | null;
  custom_meta: Record<string, string> | null;
  related_override: Record<string, unknown> | null;
  author_id: string | null;
  toc_override: Record<string, unknown> | null;
  audio_url_pl: string | null;
  audio_url_en: string | null;
  /** Migawka organizacji (patrz ORGANIZATION_SELECT_COLS). */
  organization_id: string | null;
  organization_name: string | null;
  organization_logo_url: string | null;
  organization_website: string | null;
  /** Ujawnienie komercyjne (patrz SPONSORED_SELECT_COLS + lib/content/sponsored.ts). */
  is_sponsored: boolean;
  sponsored_kind: string | null;
  sponsored_advertiser_name: string | null;
  sponsored_advertiser_url: string | null;
  sponsored_payer_name: string | null;
  sponsored_note_pl: string | null;
  sponsored_note_en: string | null;
  sponsored_affiliate: boolean;
  sponsored_political: boolean;
  sponsored_political_process: string | null;
  sponsored_sponsor_controller: string | null;
}

interface AuthorProfileOverlay {
  avatar_url: string | null;
  job_title: string | null;
  company: string | null;
  bio_pl: string | null;
  bio_en: string | null;
  website_url: string | null;
  x_url: string | null;
  linkedin_url: string | null;
  facebook_url: string | null;
  instagram_url: string | null;
  spotify_url: string | null;
  custom_socials: Array<{ label: string; url: string; iconUrl?: string }>;
}

interface PostAuthor {
  id: string;
  slug: string | null;
  display_name: string | null;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  /** Kanoniczne bio z profiles (author_profiles.bio_* to tylko legacy fallback). */
  bio_pl: string | null;
  bio_en: string | null;
  author_profile?: AuthorProfileOverlay | null;
}

export interface PostCategory {
  slug: string;
  name_pl: string;
  name_en: string;
  color: string | null;
}

/** Lekka referencja autora do cytowań i meta citation_* (bez bio/socials). */
export interface PostAuthorRef {
  id: string;
  slug: string | null;
  display_name: string | null;
  first_name: string | null;
  last_name: string | null;
}

/**
 * Wiersz profiles_public pobierany jednym selectem .in() dla wszystkich
 * autorów wpisu - nadzbiór PostAuthorRef o avatar/bio, z którego budujemy
 * zarówno pełny profil autora głównego, jak i lekkie referencje pozostałych.
 */
export type FullAuthorRow = PostAuthorRef & {
  avatar_url: string | null;
  bio_pl: string | null;
  bio_en: string | null;
};

/** Surowy wiersz author_profiles: jak overlay, ale custom_socials to Json. */
export type RawAuthorOverlay = Omit<AuthorProfileOverlay, "custom_socials"> & {
  custom_socials: unknown;
};

/**
 * Kanoniczna kolejność autorów wpisu: główny (author_id) zawsze pierwszy,
 * potem współautorzy z post_authors wg sort_order, z deduplikacją. Czysta
 * funkcja - kolejność musi być policzona PRZED pojedynczym selectem .in(),
 * więc żyje osobno od kształtowania profili.
 */
export function orderAuthorIds(
  mainAuthorId: string | null,
  coAuthorUserIds: readonly string[],
): string[] {
  const ordered: string[] = [];
  if (mainAuthorId) ordered.push(mainAuthorId);
  for (const uid of coAuthorUserIds) {
    if (uid && !ordered.includes(uid)) ordered.push(uid);
  }
  return ordered;
}

/**
 * Buduje pełny profil autora głównego (avatar/bio + nakładka author_profiles)
 * oraz uporządkowane, lekkie referencje WSZYSTKICH autorów z jednego zestawu
 * wierszy profiles_public. Czysta transformacja bez I/O - cały ruch do bazy
 * dzieje się u wołającego jednym round-tripem, tu tylko kształtujemy dane, co
 * czyni logikę kolejności/scalania testowalną w izolacji.
 */
export function buildPostAuthors(input: {
  orderedAuthorIds: readonly string[];
  profileRows: readonly FullAuthorRow[];
  mainAuthorId: string | null;
  overlay: RawAuthorOverlay | null;
}): { author: PostAuthor | null; authors: PostAuthorRef[] } {
  const byId = new Map(input.profileRows.map((p) => [p.id, p] as const));
  const authors: PostAuthorRef[] = input.orderedAuthorIds
    .map((id) => byId.get(id))
    .filter((p): p is FullAuthorRow => !!p)
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      display_name: p.display_name,
      first_name: p.first_name,
      last_name: p.last_name,
    }));
  let author: PostAuthor | null = null;
  const mainRow = input.mainAuthorId ? byId.get(input.mainAuthorId) : undefined;
  if (mainRow) {
    const overlay = input.overlay;
    const cs = Array.isArray(overlay?.custom_socials)
      ? (overlay!.custom_socials as unknown as Array<{
          label: string;
          url: string;
          iconUrl?: string;
        }>)
      : [];
    author = {
      id: mainRow.id,
      slug: mainRow.slug,
      display_name: mainRow.display_name,
      first_name: mainRow.first_name,
      last_name: mainRow.last_name,
      avatar_url: mainRow.avatar_url,
      bio_pl: mainRow.bio_pl,
      bio_en: mainRow.bio_en,
      author_profile: overlay
        ? { ...(overlay as unknown as AuthorProfileOverlay), custom_socials: cs }
        : null,
    };
  }
  return { author, authors };
}

export type ResolvedContent =
  | {
      kind: "post";
      item: PostData;
      crumbs: BreadcrumbRow[];
      parentPageId: string;
      tags: Array<{ slug: string; name: string }>;
      categories: PostCategory[];
      author: PostAuthor | null;
      /**
       * Kanoniczna, uporządkowana lista WSZYSTKICH autorów: autor główny
       * (author_id) zawsze pierwszy, potem współautorzy z post_authors wg
       * sort_order. Zasila box cytowań i tagi citation_author w <head>.
       */
      authors: PostAuthorRef[];
      /**
       * Historia zmian wpisu (aktualizacje, korekty, sprostowania), najnowsze
       * pierwsze. Opcjonalna w kształcie: dokumenty z cache'u sprzed tej
       * zmiany i atrapy w testach jej nie niosą - brak = pusta historia.
       */
      changelog?: PostChangelogEntry[];
      access: ContentAccessRule | null;
    }
  | {
      kind: "page";
      item: PageData;
      crumbs: BreadcrumbRow[];
      parentPageId: string;
      access: ContentAccessRule | null;
    };

const PAGE_PATH_TTL = 10 * 60_000;

/** Kształt ustawień czytania konsumowany przez trasę główną. */
interface ReadingSettingsValue {
  homepage_mode?: string;
  homepage_page_id?: string;
  homepage_page_slug?: string;
}

/**
 * Ustawienia czytania (`site_settings["reading"]`) bez dedykowanego
 * round-tripu na serwerze: root loader grzeje bulk mapę wszystkich ustawień
 * (edgeTtlCache per tenant host), więc odczyt jednego klucza jest darmowy.
 * Wcześniej home-mode i home-page czytały ten sam jednowierszowy zapis dwoma
 * osobnymi selectami na każdą rewalidację strony głównej. Przeglądarka
 * (nawigacje SPA) zostaje przy tanim selekcie pojedynczego wiersza - bulk
 * payload nie ma tam sensu.
 */
async function fetchReadingSettings(): Promise<ReadingSettingsValue> {
  if (typeof window === "undefined" && import.meta.env.SSR) {
    // Failure is not an editorial decision to use the legacy static homepage.
    // Let the resilient route loader seed an explicitly stale fallback instead
    // of caching a fabricated mode for 60 seconds in edgeTtlCache.
    const { fetchAllSiteSettings } = await import("@/lib/useSiteSetting");
    const map = await fetchAllSiteSettings();
    const reading = map["reading"];
    return typeof reading === "object" && reading !== null ? (reading as ReadingSettingsValue) : {};
  }
  const { data, error } = await supabase
    .from("site_settings")
    .select("value")
    .eq("key", "reading")
    .maybeSingle();
  if (error) throw error;
  return (data?.value ?? {}) as ReadingSettingsValue;
}

/** Tryb strony głównej z ustawień czytania. Pusta wartość = brak decyzji
 *  (zachowanie historyczne: rezolucja strony statycznej z fallbackiem "home"). */
export type HomepageMode = "latest_posts" | "static_page" | "";

/** Normalizacja surowej wartości ustawienia do zamkniętej unii - nieznane albo
 *  uszkodzone wpisy (stare zapisy, literówki) spadają do "", czyli ścieżki
 *  strony statycznej. Czysta funkcja, dzielona przez loader, komponent i
 *  rezolucję strony głównej - jedna definicja tego, czym jest tryb. */
export function normalizeHomepageMode(value: unknown): HomepageMode {
  return value === "latest_posts" || value === "static_page" ? value : "";
}

/**
 * Homepage mode from reading settings ("static_page" | "latest_posts" | unset).
 * The settings UI offers "latest posts" but the route never honoured it - this
 * lets index.tsx render the post list instead of always resolving a page.
 * Tiny, cached read; the full homepage query reads the same setting for the
 * static-page path.
 */
export const homepageModeQueryOptions = () =>
  queryOptions({
    queryKey: ["public", "home-mode"] as const,
    queryFn: async (): Promise<HomepageMode> => {
      return edgeTtlCache("public:home-mode", 60_000, async () => {
        const reading = await fetchReadingSettings();
        return normalizeHomepageMode(reading.homepage_mode);
      });
    },
    staleTime: PAGE_PATH_TTL,
  });

// Fetches the page used as the public homepage (`/`).
// Resolution order:
//   0. homepage_mode === "latest_posts" → null (strona główna renderuje
//      paginowaną listę wpisów - żadna strona statyczna nie jest rozwiązywana).
//   1. site_settings.reading.homepage_mode === "static_page" → page by
//      homepage_page_id or homepage_page_slug.
//   2. fallback: top-level page with slug = "home".
// Returns null if neither is found / published.
export const homePageQueryOptions = () =>
  queryOptions({
    queryKey: ["public", "home-page"] as const,
    queryFn: async (): Promise<PageData | null> => {
      return edgeTtlCache("public:home-page", 60_000, async () => {
        // 1. Read reading-settings to find the designated homepage.
        const reading = await fetchReadingSettings();

        // Tryb "najnowsze wpisy": nie rezolwujemy fallbacku slug="home".
        // Dotąd ta gałąź biegła także w trybie latest_posts, co kosztowało
        // 2 zbędne round-tripy (select strony + gated RPC), a head() trasy
        // brał SEO ukrytej strony (title/canonical/robots/og:image) - metadane
        // opisywały treść, której nie ma na ekranie; seo_noindex takiej strony
        // potrafił zdeindeksować stronę główną w trybie wpisów.
        if (normalizeHomepageMode(reading.homepage_mode) === "latest_posts") {
          return null;
        }

        // Non-gated display + SEO columns only; the body (content_*/builder_data)
        // is fetched via the gated get_entity_content RPC below, so the homepage
        // is never read through direct body-column selects. Excerpts + SEO
        // overrides are included so the homepage head() (src/routes/index.tsx)
        // resolves the static page's own SEO fields like any other page.
        const cols = ENTITY_SELECT_COLS.homepage;

        let row: Record<string, unknown> | null = null;
        if (reading.homepage_mode === "static_page") {
          if (reading.homepage_page_id) {
            const { data, error: dataError } = await supabase
              .from("pages")
              .select(cols)
              .eq("id", reading.homepage_page_id)
              .is("deleted_at", null)
              .eq("status", "published")
              .maybeSingle();
            if (dataError) throw dataError;
            if (data) row = data;
          }
          if (!row && reading.homepage_page_slug) {
            const { data, error: dataError } = await supabase
              .from("pages")
              .select(cols)
              .eq("slug", reading.homepage_page_slug)
              .is("parent_id", null)
              .is("deleted_at", null)
              .eq("status", "published")
              .maybeSingle();
            if (dataError) throw dataError;
            if (data) row = data;
          }
        }

        // 2. Fallback: conventional slug = "home".
        if (!row) {
          const { data, error } = await supabase
            .from("pages")
            .select(cols)
            .eq("slug", "home")
            .is("parent_id", null)
            .is("deleted_at", null)
            .eq("status", "published")
            .maybeSingle();
          if (error) throw error;
          row = data ?? null;
        }

        if (!row) return null;
        // Body via the gated RPC (public homepage → has_content_access = true).
        const body = await fetchGatedBody("page", row.id as string);
        return { ...row, ...body } as PageData;
      });
    },
    staleTime: PAGE_PATH_TTL,
  });

// "Load more" page size for the public blog list. The default limit equals one
// page, so SSR loaders (called without an argument) keep prefetching exactly
// the first, cheap page; bigger limits are requested client-side only.
export const BLOG_PAGE_SIZE = 50;

/**
 * Rozmiar strony list wpisów z ustawień czytania (admin: Ustawienia ->
 * Czytanie -> "Wpisów na stronę"). Twarde widełki 1..100 jak w formularzu;
 * brak/uszkodzony wpis = dotychczasowy default (BLOG_PAGE_SIZE), więc serwisy,
 * które nigdy nie zapisały ustawienia, nie zmieniają zachowania.
 */
export function resolvePostsPerPage(settings: Record<string, unknown> | undefined): number {
  const reading = settings?.["reading"];
  if (typeof reading !== "object" || reading === null) return BLOG_PAGE_SIZE;
  const n = Number((reading as { posts_per_page?: unknown }).posts_per_page);
  return Number.isFinite(n) && n >= 1 ? Math.min(100, Math.round(n)) : BLOG_PAGE_SIZE;
}

/**
 * Kolumny pozycji listy bloga - jedyny literał kolumn obu zapytań (lista
 * i archiwum) i zarazem odczyt zapasowy. Wariant z osadzeniem strony-rodzica
 * dokleja `readPostsWithParentPage` (`lib/routing/postParentPageRead.ts`).
 */
const BLOG_LIST_COLUMNS = `id, slug, title_pl, title_en, excerpt_pl, excerpt_en, cover_image_url, published_at, parent_page_id, ${SPONSORED_LIST_COLS}`;

/** Wiersz odczytu listy bloga: pozycja bez adresu, z rodzicem z osadzenia (gdy odczyt go niesie). */
type BlogListRow = Omit<BlogListItem, "href"> & { parent_page?: PostParentPage | null };

/**
 * Wiersz -> pozycja listy z adresem wpisu. Adres liczy `postHref` z rodzica
 * osadzonego w TYM SAMYM odczycie: kanoniczny `/<rodzic>/<slug>`, a gdy
 * wiersz go nie niesie (odczyt zapasowy, rodzic zagnieżdżony albo niewidoczny)
 * - `/post/<slug>`, który trasa `/post/$slug` rozwiąże w bazie i odpowie 301.
 * Zero N+1: żadnego `page_full_path` na pozycję.
 *
 * `parent_page` NIE trafia do pozycji: adres jest już policzony, a każde pole
 * wiersza jedzie w stanie odwodnionym dokumentu `/blog` (do 100 pozycji).
 */
function blogListItem({ parent_page, ...row }: BlogListRow): BlogListItem {
  return { ...row, href: postHref({ slug: row.slug, parent_page }) };
}

export const blogListQueryOptions = (limit: number = BLOG_PAGE_SIZE) =>
  queryOptions({
    queryKey: ["public", "blog", "list", { limit }] as const,
    queryFn: async (): Promise<{ posts: BlogListItem[] }> =>
      // Per-isolate TTL: /blog nie ustawiał dotąd nagłówka cache, więc to
      // zapytanie biegło na każde żądanie SSR. Klucz zawiera limit (rozmiar
      // strony z ustawień czytania rozdziela wpisy cache).
      edgeTtlCache(`public:blog-list:${limit}`, 60_000, async () => {
        // Dwa warianty kolumn jednego zapytania: z osadzeniem strony-rodzica
        // i - tylko gdy tamto odda błąd - bez niego (lista z adresami
        // zapasowymi zamiast błędu po rozjeździe schematu `pages`). Błąd
        // odczytu zapasowego rzuca jak dotąd. `columns: string` - powód
        // w `lib/builder/postListQuery.ts` (parser typów `select`).
        const { data, error } = await readPostsWithParentPage(
          (columns: string) =>
            supabase
              .from("posts")
              .select(columns)
              .eq("status", "published")
              .is("deleted_at", null)
              .order("published_at", { ascending: false })
              .limit(limit),
          BLOG_LIST_COLUMNS,
        );
        if (error) throw error;
        return { posts: ((data ?? []) as unknown as BlogListRow[]).map(blogListItem) };
      }),
    staleTime: 2 * 60_000,
  });

/** Parametry paginowanego archiwum bloga (/blog?page=N). */
export interface BlogArchiveParams {
  page?: number;
  pageSize?: number;
}

/** Jedna strona archiwum bloga + metadane paginacji (dla UI i head()). */
export interface BlogArchiveResult {
  posts: BlogListItem[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * Paginowane archiwum bloga - SSR ładuje DOKŁADNIE jedną stronę wyników
 * (range + count), ten sam model co archiwa taksonomii (lib/queries/archives).
 * Zastępuje dawne "load more" (rosnący limit bez `?page`), przez które wpisy
 * poza pierwszą stroną nie miały żadnego indeksowalnego URL-a. Klucz cache
 * odzwierciedla pełną parametryzację strony; edgeTtlCache jest per tenant host,
 * więc izolacja tenantów zachodzi z konstrukcji. Widełki pageSize jak w
 * resolvePostsPerPage (1..100); strona spoza zakresu zwraca pustą listę z
 * poprawnym total - bez błędu 416 (offset/limit, nie nagłówek Range).
 */
export const blogArchiveQueryOptions = (params: BlogArchiveParams = {}) => {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const pageSize = Math.max(1, Math.min(100, Math.floor(params.pageSize ?? BLOG_PAGE_SIZE)));
  return queryOptions({
    queryKey: ["public", "blog", "archive", { page, pageSize }] as const,
    queryFn: async (): Promise<BlogArchiveResult> =>
      edgeTtlCache(`public:blog-archive:${page}:${pageSize}`, 60_000, async () => {
        const from = (page - 1) * pageSize;
        // Osadzenie strony-rodzica i odczyt zapasowy - jak w `blogListQueryOptions`.
        // Licznik (`count: "exact"`) wraca z tego wariantu, którego wynik został
        // oddany; osadzenie rodzica (jeden do jednego) nie zmienia liczby wierszy.
        const { data, count, error } = await readPostsWithParentPage(
          (columns: string) =>
            supabase
              .from("posts")
              .select(columns, { count: "exact" })
              .eq("status", "published")
              .is("deleted_at", null)
              .order("published_at", { ascending: false })
              .range(from, from + pageSize - 1),
          BLOG_LIST_COLUMNS,
        );
        if (error) throw error;
        const posts = ((data ?? []) as unknown as BlogListRow[]).map(blogListItem);
        return { posts, total: count ?? 0, page, pageSize };
      }),
    staleTime: 2 * 60_000,
  });
};

// Published, indexable pages for the public HTML site map (/sitemap). The
// noindex exclusion mirrors sitemap.xml: a URL hidden from crawlers must not
// be advertised by the visible site map either.
export const publicPagesTreeQueryOptions = () =>
  queryOptions({
    queryKey: ["public", "pages-tree"] as const,
    queryFn: async (): Promise<PageTreeRow[]> =>
      edgeTtlCache("public:pages-tree", 5 * 60_000, async () => {
        const { data, error } = await supabase
          .from("pages")
          .select("id, slug, title_pl, title_en, parent_id, menu_order")
          .eq("status", "published")
          .eq("seo_noindex", false)
          .is("deleted_at", null)
          .limit(500);
        if (error) throw error;
        return data ?? [];
      }),
    staleTime: 5 * 60_000,
  });

// Public category list (site map + navigation surfaces).
/** Kategoria w mapie HTML (/sitemap) - z rodzajem terminu i informacją o treści. */
export interface PublicSiteMapCategory {
  slug: string;
  name_pl: string;
  name_en: string;
  /** `organization` ma kanoniczny profil `/organization/<slug>`, nie archiwum. */
  kind: string | null;
  /** Czy archiwum ma choć jeden widoczny (opublikowany) wpis. */
  has_posts: boolean;
}

// Mapa HTML linkowała WSZYSTKIE archiwa kategorii (audyt 2026-10: 44 linki,
// każdy na „Brak opublikowanych wpisów.", bo wpisy z importu WordPressa nie
// mają `post_categories`) i organizacje pod `/category/<slug>`, którego
// kanoniczny adres to profil. Osadzenie `posts!inner` liczy wyłącznie wpisy
// widoczne dla czytelnika (RLS `posts`), więc archiwum z samymi szkicami jest
// puste - tak jak jego strona. Ta sama zasada co sekcja `taxonomy` mapy XML.
export const publicCategoriesQueryOptions = () =>
  queryOptions({
    queryKey: ["public", "categories"] as const,
    queryFn: async (): Promise<PublicSiteMapCategory[]> =>
      edgeTtlCache("public:categories", 5 * 60_000, async () => {
        const { data, error } = await supabase
          .from("categories")
          .select("slug, name_pl, name_en, kind, post_categories(posts!inner(id))")
          .order("name_pl");
        if (error) throw error;
        return (data ?? []).map((row) => ({
          slug: row.slug,
          name_pl: row.name_pl,
          name_en: row.name_en,
          kind: row.kind ?? null,
          has_posts: Array.isArray(row.post_categories) && row.post_categories.length > 0,
        }));
      }),
    staleTime: 5 * 60_000,
  });

/**
 * Wiersz wpisu po ID - odczyt KANONICZNY rezolucji (i zapas dla odczytu
 * spekulacyjnego niżej). Builder, nie obietnica: PostgREST wysyła żądanie
 * dopiero przy `await`.
 */
function postRowById(postId: string) {
  return (
    supabase
      .from("posts")
      .select(POST_RESOLVE_SELECT)
      .eq("id", postId)
      // Kolejność współautorów jest KONTRAKTEM (cytowania, `citation_author`):
      // `referencedTable` adresuje zasób osadzony - bez niego `.order()`
      // sortowałby wiersze wpisu, a współautorzy wróciliby w kolejności
      // fizycznej (ten sam wzorzec co `menu_items` w `menu.functions.ts`).
      .order("sort_order", { referencedTable: "post_authors", ascending: true })
      .maybeSingle()
  );
}

/** Wiersz wpisu w kształcie `POST_RESOLVE_SELECT` (kolumny encji + osadzenia). */
type PostResolveRow = NonNullable<Awaited<ReturnType<typeof postRowById>>["data"]>;

/**
 * SPEKULACYJNY odczyt wiersza wpisu PO SLUGU - startuje RÓWNOLEGLE z
 * `resolve_path`, zanim znane jest id wpisu (roadmapa ładowania 2026-11-14, B2).
 *
 * PO CO. Rezolucja wpisu miała trzy SZEREGOWE fale: `resolve_path` -> wiersz
 * wpisu (po id) -> profile autorów (po `author_id` z wiersza). Każda fala to
 * pełny round-trip z izolatu do bazy (zmierzone na produkcji: 110-360 ms),
 * a pierwszy bajt dokumentu czeka na ostatnią. Adres wpisu to
 * `<ścieżka strony>/<slug wpisu>`, a `resolve_path` szuka wpisu DOKŁADNIE po
 * ostatnim segmencie (`slug = _segments[n]`), więc ten sam wiersz da się
 * poprosić od razu - i profile autorów ruszają falę wcześniej, razem z treścią,
 * okruszkami i regułą dostępu. Trzy fale robią się dwiema, liczba zapytań
 * wpisu zostaje ta sama (odczyt po slugu ZASTĘPUJE odczyt po id).
 *
 * DLACZEGO TO JEST DOKŁADNE, A NIE PRZYBLIŻONE. Wiersz ze spekulacji jest
 * używany WYŁĄCZNIE wtedy, gdy jego `id` równa się `post_id` z `resolve_path`:
 * to ten sam wiersz, ten sam select, ten sam klient i ta sama polityka RLS,
 * co przy odczycie po id. O tym, CZY adres jest wpisem (i czy rodzic się
 * zgadza), nadal rozstrzyga wyłącznie `resolve_path`. Każdy inny wynik
 * spekulacji - brak wiersza, inny wpis o tym slugu u innego rodzica, błąd -
 * kończy się dotychczasowym odczytem po id, czyli zachowaniem sprzed zmiany.
 *
 * NIGDY NIE ODRZUCA: błąd spekulacji to brak podpowiedzi, nie awaria treści
 * (i obietnica bywa porzucana, gdy adres okazuje się stroną).
 *
 * KOSZT. Adres jednosegmentowy nie może być wpisem (`resolve_path` wymaga
 * strony-rodzica), więc nie spekuluje; nie spekuluje też adres, którego ostatni
 * segment nie może być slugiem (skanery). Strona zagnieżdżona i nieistniejący
 * adres wielosegmentowy o poprawnym slugu płacą jedno zapytanie po indeksie
 * `(tenant_id, slug)` więcej - RÓWNOLEGŁE do `resolve_path` i zgłoszone PO nim,
 * więc bez wpływu na liczbę fal i bez zajmowania mu miejsca w kolejce połączeń.
 */
function speculativePostRows(slug: string): Promise<PostResolveRow[]> {
  return Promise.resolve(
    supabase
      .from("posts")
      .select(POST_RESOLVE_SELECT)
      .eq("slug", slug)
      .order("sort_order", { referencedTable: "post_authors", ascending: true }),
  ).then(
    // `Array.isArray`, nie `?? []`: odpowiedź w innym kształcie niż lista
    // (atrapa backendu, pośrednik) to też „brak podpowiedzi", nie wyjątek.
    ({ data, error }) => (!error && Array.isArray(data) ? data : []),
    () => [],
  );
}

/**
 * Profile WSZYSTKICH autorów wpisu (główny + współautorzy) JEDNYM selectem
 * .in() po profiles_public - wcześniej były to dwie sekwencyjne rundy (osobny
 * profil autora głównego, a potem drugi .in() na współautorów), co dokładało
 * 1-2 round-tripy na krytycznej ścieżce TTFB wpisu. Nakładka author_profiles
 * (tylko dla autora głównego) leci równolegle w tym samym Promise.all, więc
 * nie dokłada opóźnienia. Ten sam klient anon i te same widoki - izolacja
 * tenanta/RLS bez zmian. Kolejność i scalanie są czystymi funkcjami
 * (orderAuthorIds / buildPostAuthors), przetestowanymi w izolacji.
 */
async function fetchPostAuthorship(
  mainAuthorId: string | null,
  coAuthorUserIds: readonly string[],
): Promise<{ author: PostAuthor | null; authors: PostAuthorRef[] }> {
  const orderedAuthorIds = orderAuthorIds(mainAuthorId, coAuthorUserIds);
  if (orderedAuthorIds.length === 0) return { author: null, authors: [] };
  // Profile i nakładka autora ze WSPÓLNEGO cache izolatu per autor
  // (`lib/authors/publicAuthorProfiles.ts`): ten sam autor podpisuje większość
  // wpisów, więc kolejne artykuły renderowane przez izolat nie pytają o niego
  // bazy. Nakładka pochodzi z author_profiles_public - publicznej projekcji BEZ
  // kolumn kontaktowych (contact_email/phone/media_contact_* są PII); widok
  // filtruje is_public = true oraz tenant = public_tenant_id() po stronie bazy.
  // Oba odczyty biegną równolegle, a błąd któregokolwiek RZUCA jak dotąd -
  // przy obu odmowach zgłaszamy odmowę profili (deterministycznie, niezależnie
  // od tego, która odpowiedź przyszła pierwsza).
  const [profilesResult, overlayResult] = await Promise.allSettled([
    fetchPublicAuthorProfiles(orderedAuthorIds),
    mainAuthorId ? fetchPublicAuthorOverlay(mainAuthorId) : Promise.resolve(null),
  ]);
  if (profilesResult.status === "rejected") throw profilesResult.reason;
  if (overlayResult.status === "rejected") throw overlayResult.reason;
  const profileRows = profilesResult.value;
  const overlay = overlayResult.value;
  return buildPostAuthors({
    orderedAuthorIds,
    profileRows,
    mainAuthorId,
    overlay: overlay as RawAuthorOverlay | null,
  });
}

/**
 * Okruszki strony-rodzica w cache izolatu (60 s, bez serve-stale - patrz
 * `publicAuthorProfiles.ts`). Wszystkie wpisy jednej sekcji (np. bloga) mają
 * tego samego rodzica, więc bez tego każdy artykuł płacił ten sam odczyt
 * `page_breadcrumbs`. Projekcja anonimowa (tytuły i ścieżki opublikowanych
 * stron), więc współdzielenie między żądaniami jest bezpieczne.
 */
function cachedPageBreadcrumbs(pageId: string): ReturnType<typeof fetchPageBreadcrumbs> {
  return edgeTtlCache(
    `public:page-breadcrumbs:v1:${pageId}`,
    PUBLIC_AUTHOR_PROFILE_TTL_MS,
    () => fetchPageBreadcrumbs(pageId),
    { serveStale: false },
  );
}

/** Co `resolve_path` rozstrzygnął o adresie: rodzaj treści i jej id. */
export interface ResolvedPathHit {
  kind: "post" | "page";
  /** Id wpisu albo strony - to samo, które niesie `item.id` rozstrzygniętej treści. */
  id: string;
}

type ResolvedPathHitListener = (hit: ResolvedPathHit) => void;

/**
 * Słuchacze trafienia ścieżki, po jednym na `QueryClient` - czyli na żądanie
 * SSR (klient zapytań jest tam tworzony per żądanie). `WeakMap`, więc wpis
 * znika razem z klientem żądania i nie wymaga sprzątania.
 */
const pathHitListeners = new WeakMap<QueryClient, ResolvedPathHitListener>();

/**
 * Zgłoszenie „adres jest treścią" ZARAZ PO `resolve_path`, zanim treść się
 * rozstrzygnie (roadmapa ładowania 2026-11-14, B2).
 *
 * PO CO. Loader trasy treści ma pracę, która potrzebuje wyłącznie RODZAJU
 * i ID treści (rozgrzewka slotów reklamowych), a nie samej treści. Dopóki
 * czekała na cały wynik rezolucji, jej round-trip stał SZEREGOWO za ostatnią
 * falą treści. Słuchacz dostaje te dwie wartości falę wcześniej.
 *
 * KONTRAKT. Słuchacz jest wołany najwyżej raz na rezolucję, PO wystartowaniu
 * odnóg treści (więc jego praca staje w kolejce połączeń ZA nimi), i nigdy,
 * gdy adres nie jest treścią. Nie jest wołany, gdy wynik przyszedł z cache'u
 * izolatu albo z lotu innego żądania - wołający MUSI mieć drogę zapasową.
 * Wyjątek słuchacza nie przerywa rezolucji. Zwraca funkcję wyrejestrowującą.
 */
export function onResolvedPathHit(
  client: QueryClient,
  listener: ResolvedPathHitListener,
): () => void {
  pathHitListeners.set(client, listener);
  return () => {
    if (pathHitListeners.get(client) === listener) pathHitListeners.delete(client);
  };
}

function notifyPathHit(onPathHit: ResolvedPathHitListener | undefined, hit: ResolvedPathHit): void {
  if (!onPathHit) return;
  try {
    onPathHit(hit);
  } catch {
    /* praca słuchacza jest dodatkiem - nigdy nie przerywa rezolucji treści */
  }
}

/**
 * Rdzeń rezolucji treści po segmentach ścieżki (wydzielony z queryFn, żeby
 * objąć go edgeTtlCache bez zmiany logiki).
 *
 * WPIS - DWIE fale round-tripów: [resolve_path + spekulacyjny wiersz wpisu po
 * slugu] -> [body + okruszki + access + profile autorów + nakładka autora;
 * 5 odnóg]. Gdy spekulacja nie trafi (patrz `speculativePostRows`), wiersz
 * idzie po id w fali drugiej, a profile autorów w trzeciej - jak przed zmianą.
 * STRONA - bez zmian: resolve_path -> [wiersz + body + okruszki + access].
 */
async function resolveContentForSegments(
  segments: string[],
  onPathHit?: ResolvedPathHitListener,
): Promise<ResolvedContent | null> {
  // `resolve_path` IDZIE NA DRUT PIERWSZE (przegląd B2, 2026-11-15). Zimny
  // izolat startuje w tym oknie 8 podżądań (4 korzenia, 2 trasy, rezolucja
  // i podpowiedź) przy sześciu połączeniach Workera, a kolejka obsługuje je
  // w kolejności zgłoszenia. Rezolucja bramkuje całą resztę treści, podpowiedź
  // niczego - gdyby szła pierwsza, to ona zajmowałaby wcześniejszy slot.
  // `.then` wprost, nie `await` niżej: budowniczy PostgREST wysyła żądanie
  // dopiero przy pierwszym `.then`.
  const resolving = supabase.rpc("resolve_path", { _segments: segments }).then((r) => r);
  // Podpowiedź tylko dla segmentu, który MOŻE być slugiem wpisu. Adresy
  // skanerów (`/wp-admin/setup-config.php`, `/.git/config`) nie trafią w żaden
  // wpis, a gałąź „treści nie ma" właśnie dla nich przestała pytać bazę
  // (`canBeStoredSlug` w `lib/routing/resolvePublicPath.ts`); slug spoza
  // alfabetu wpisany ręcznie do bazy obsłuży odczyt po id, jak dotąd.
  const lastSegment = segments[segments.length - 1];
  const speculativeRows =
    segments.length >= 2 && canBeStoredSlug(lastSegment) ? speculativePostRows(lastSegment) : null;
  const { data: resolved, error: rErr } = await resolving;
  if (rErr) throw rErr;
  const hit = (resolved ?? [])[0] as { page_id: string | null; post_id: string | null } | undefined;
  if (!hit?.page_id) return null;

  if (hit.post_id) {
    const postId = hit.post_id;
    // Wiersz wpisu i - zaraz po nim - profile autorów jako JEDNA odnoga fali
    // drugiej. Przy trafionej spekulacji wiersz jest już na miejscu, więc
    // profile startują razem z pozostałymi odnogami, a nie falę później.
    const rowAndAuthors = (async () => {
      let data = speculativeRows
        ? ((await speculativeRows).find((candidate) => candidate.id === postId) ?? null)
        : null;
      if (!data) {
        const byId = await postRowById(postId);
        if (byId.error) throw byId.error;
        data = byId.data;
      }
      if (!data) return null;
      // Osadzenia schodzą z wiersza PRZED złożeniem `item`: kształt `PostData`
      // i całego `ResolvedContent` (tagi/kategorie jako osobne listy) jest
      // kontraktem konsumentów i dehydratowanego payloadu - nie może urosnąć
      // o surowe wiersze pivotu.
      const {
        post_tags: tagRows,
        post_categories: catRows,
        post_authors: coAuthorRows,
        post_changelog: changelogRows,
        ...row
      } = data;
      const changelog = normalizePostChangelog(changelogRows);
      const tags = (tagRows ?? [])
        .map((r) => (r as { tags: { slug: string; name: string } | null }).tags)
        .filter((t): t is { slug: string; name: string } => !!t);
      const categories = (catRows ?? [])
        .map((r) => (r as { categories: PostCategory | null }).categories)
        .filter((c): c is PostCategory => !!c);
      const authorship = await fetchPostAuthorship(
        row.author_id ?? null,
        // Jawny, wąski kształt wiersza osadzenia - ten sam zabieg co przy
        // `tagRows`/`catRows` wyżej.
        (coAuthorRows ?? []).map((coAuthor) => (coAuthor as { user_id: string }).user_id),
      );
      return { row, tags, categories, changelog, ...authorship };
    })();
    // Body columns (content_*/builder_data/blocks_data) are fetched via the
    // gated RPC, never selected directly - the row select carries only the
    // non-sensitive display metadata (plus embedded taxonomies and co-authors,
    // see `POST_RESOLVE_SELECT`). Fala ma najwyżej PIĘĆ żądań naraz (body,
    // okruszki, access i - przy trafionej spekulacji - profile z nakładką
    // albo, bez niej, sam wiersz po id), więc mieści się w limicie 6
    // równoległych połączeń Workers.
    const wave = Promise.all([
      rowAndAuthors,
      fetchGatedBody("post", postId),
      cachedPageBreadcrumbs(hit.page_id),
      fetchAccessRule("post", postId),
    ]);
    // PO wystartowaniu odnóg treści - patrz kontrakt `onResolvedPathHit`.
    notifyPathHit(onPathHit, { kind: "post", id: postId });
    const [resolvedRow, body, crumbs, access] = await wave;
    if (!resolvedRow) return null;
    return {
      kind: "post",
      item: { ...resolvedRow.row, ...body } as PostData,
      crumbs,
      parentPageId: hit.page_id,
      tags: resolvedRow.tags,
      categories: resolvedRow.categories,
      author: resolvedRow.author,
      authors: resolvedRow.authors,
      changelog: resolvedRow.changelog,
      access,
    };
  }

  const pageWave = Promise.all([
    supabase.from("pages").select(ENTITY_SELECT_COLS.page).eq("id", hit.page_id).maybeSingle(),
    fetchGatedBody("page", hit.page_id),
    cachedPageBreadcrumbs(hit.page_id),
    fetchAccessRule("page", hit.page_id),
  ]);
  notifyPathHit(onPathHit, { kind: "page", id: hit.page_id });
  const [{ data, error }, body, crumbs, access] = await pageWave;
  if (error) throw error;
  if (!data) return null;
  // Microsites (C4): header_override DZIEDZICZY w dół poddrzewa stron -
  // ustawienie nagłówka raz na stronie-korzeniu microsite'u obowiązuje
  // wszystkie podstrony (najbliższy przodek z ustawieniem wygrywa,
  // własne ustawienie strony ma pierwszeństwo). Jedno tanie zapytanie
  // po id przodków z okruszków, tylko gdy strona sama nie nadpisuje.
  let effectiveHeaderOverride = (data as { header_override: string | null }).header_override;
  if (!effectiveHeaderOverride && crumbs.length > 0) {
    const ancestorIds = crumbs.map((c) => c.id).filter((id) => id !== hit.page_id);
    if (ancestorIds.length > 0) {
      const { data: ancestorRows, error: ancestorRowsError } = await supabase
        .from("pages")
        .select("id, header_override")
        .in("id", ancestorIds);
      if (ancestorRowsError) throw ancestorRowsError;
      const overrideById = new Map(
        (ancestorRows ?? []).map((row) => [row.id, row.header_override] as const),
      );
      for (const crumb of [...crumbs].sort((a, b) => b.depth - a.depth)) {
        const inherited = overrideById.get(crumb.id);
        if (inherited) {
          effectiveHeaderOverride = inherited;
          break;
        }
      }
    }
  }
  return {
    kind: "page",
    item: { ...data, ...body, header_override: effectiveHeaderOverride } as PageData,
    crumbs,
    parentPageId: hit.page_id,
    access,
  };
}

export const resolvedContentQueryOptions = (segments: string[]) =>
  queryOptions({
    queryKey: ["public", "resolved", segments] as const,
    queryFn: async ({ client }): Promise<ResolvedContent | null> => {
      if (segments.length === 0) return null;
      // Per-isolate TTL (per tenant host): każdy MISS cache dokumentów płacił
      // dotąd pełne ~10 round-tripów rezolucji wpisu. Krótkie 60 s pokrywa
      // rewalidacje i rozgrzewa świeże izolaty; publikacje i tak wchodzą w
      // ciągu minuty (spójnie z oknem świeżości dokumentów). Wynik to zawsze
      // ANONIMOWA projekcja (body gated = null z get_entity_content), więc
      // współdzielenie między żądaniami jest bezpieczne z konstrukcji.
      return edgeTtlCache(`public:resolved:${segments.join("/")}`, 60_000, () =>
        // Słuchacz czytany W CHWILI trafienia, nie przy starcie zapytania -
        // loader rejestruje go tuż przed `ensureQueryData`.
        resolveContentForSegments(segments, (hit) => pathHitListeners.get(client)?.(hit)),
      );
    },
    staleTime: PAGE_PATH_TTL,
  });
