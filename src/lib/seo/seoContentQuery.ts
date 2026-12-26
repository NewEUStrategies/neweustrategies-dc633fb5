// ODCZYT TREŚCI DLA KOKPITU SEO - jedno źródło dla `/admin/seo/` (kafelki
// kokpitu) i `/admin/seo/content` (tabela).
//
// PO CO WSPÓLNY MODUŁ. Oba ekrany miały własną kopię zapytania: te same klucze
// cache (`["admin-seo-posts", tenantId]`), ale RÓŻNE ciała - tabela sortowała
// wpisy po dacie publikacji, kokpit nie sortował wcale. Przy tym samym kluczu
// wygrywało to zapytanie, które pobiegło pierwsze, więc zawartość cache
// zależała od kolejności wejść na zakładki.
//
// LISTA JEST PEŁNA. PostgREST oddaje najwyżej 1000 wierszy na zapytanie, więc
// czytamy strona po stronie po `id` (`readAllByKey`) - kafelki, edycja zbiorcza
// i eksport obejmują każdy wpis i każdą stronę. `count: "exact"` z pierwszej
// strony zostaje jako kontrola: gdyby baza oddała mniej, niż sama policzyła
// (np. niższy `max-rows` projektu), `seoContentCoverage` powie to ekranom,
// zamiast udawać komplet.
//
// DLACZEGO NIE `head: true` I LICZENIE W SQL. Każdy licznik kokpitu poza
// „łącznie" (bez opisu, domyślna karta, gotowe) wynika z oceny WIERSZA
// (`seoContentStatus`). Policzenie ich w bazie wymagałoby drugiej kopii tej
// reguły w SQL - dokładnie ten rozjazd, przed którym chroni nagłówek
// `admin.seo.index.tsx`. Wiersze są więc potrzebne i tak, a kokpit oraz tabela
// dzielą ten sam wpis cache: przejście z kokpitu do tabeli nie pobiera ich
// drugi raz.
import { supabase } from "@/integrations/supabase/client";
import { readAllByKey } from "@/lib/crm/keysetPages";
import type { SeoStatusInput } from "@/lib/seo/contentStatus";
import { SEO_FIELDS_SELECT } from "@/lib/seo/fields";

// Pełna lista w każdej stałej: kontrakt bazy nie czyta stałych złożonych ze stałych.
const POSTS_SELECT = `id, slug, status, updated_at, title_pl, title_en, excerpt_pl, excerpt_en, cover_image_url, parent_page_id, published_at, ${SEO_FIELDS_SELECT}`;
const PAGES_SELECT = `id, slug, status, updated_at, title_pl, title_en, excerpt_pl, excerpt_en, cover_image_url, parent_id, menu_order, ${SEO_FIELDS_SELECT}`;

export type SeoContentTable = "posts" | "pages";

/** Wiersz treści w kształcie, w jakim czytają go oba ekrany. */
export interface SeoContentRow extends SeoStatusInput {
  id: string;
  slug: string;
  status: string;
  /** Wersja wiersza - baza blokady przed nadpisaniem cudzego zapisu. */
  updated_at: string;
  /** Strona nadrzędna strony. */
  parent_id?: string | null;
  /** Strona, pod którą leży wpis. */
  parent_page_id?: string | null;
}

/** Wiersze tabeli + liczba pasujących wierszy podana przez bazę. */
export interface SeoContentPage {
  rows: SeoContentRow[];
  /** `null` = baza nie podała liczności (nieznane - NIE „komplet"). */
  total: number | null;
}

/**
 * Klucz cache. Prefiks `admin-seo-posts` / `admin-seo-pages` jest kontraktem
 * z `src/lib/seo/invalidate.ts` - zapis wpisu unieważnia oba ekrany naraz.
 */
export function seoContentQueryKey(table: SeoContentTable, tenantId: string) {
  return [table === "posts" ? "admin-seo-posts" : "admin-seo-pages", tenantId] as const;
}

async function fetchPosts(tenantId: string): Promise<SeoContentPage> {
  let total: number | null = null;
  const rows = await readAllByKey<SeoContentRow & { published_at: string | null }>(
    (row) => row.id,
    async (after, limit) => {
      const query = supabase
        .from("posts")
        .select(POSTS_SELECT, { count: "exact" })
        .eq("tenant_id", tenantId)
        .is("deleted_at", null);
      const page = await (after === null ? query : query.gt("id", after)).order("id").limit(limit);
      if (after === null) total = page.count ?? null;
      return page;
    },
  );
  // Najświeższe pierwsze, szkice bez daty na końcu.
  rows.sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
  return { rows, total };
}

async function fetchPages(tenantId: string): Promise<SeoContentPage> {
  let total: number | null = null;
  const rows = await readAllByKey<SeoContentRow & { menu_order: number }>(
    (row) => row.id,
    async (after, limit) => {
      const query = supabase
        .from("pages")
        .select(PAGES_SELECT, { count: "exact" })
        .eq("tenant_id", tenantId)
        .is("deleted_at", null);
      const page = await (after === null ? query : query.gt("id", after)).order("id").limit(limit);
      if (after === null) total = page.count ?? null;
      return page;
    },
  );
  rows.sort((a, b) => a.menu_order - b.menu_order);
  return { rows, total };
}

/** Wszystkie treści tabeli w kolejności ekranu, bez kosza. */
export function fetchSeoContentPage(
  table: SeoContentTable,
  tenantId: string,
): Promise<SeoContentPage> {
  return table === "posts" ? fetchPosts(tenantId) : fetchPages(tenantId);
}

/** Opcje `useQuery` - jedna definicja, więc kokpit i tabela dzielą cache. */
export function seoContentQueryOptions(table: SeoContentTable, tenantId: string) {
  return {
    queryKey: seoContentQueryKey(table, tenantId),
    enabled: !!tenantId,
    queryFn: () => fetchSeoContentPage(table, tenantId),
  };
}

/**
 * Kompletność listy, z której ekran liczy kafelki.
 *
 *   * `complete`  - pobrano wszystko, liczby są pełne;
 *   * `truncated` - baza policzyła więcej wierszy, niż oddała: liczby dotyczą części;
 *   * `unknown`   - któraś tabela nie podała liczności albo nie dojechała:
 *                   nie wiemy, więc NIE twierdzimy, że lista jest pełna.
 */
export type SeoContentCoverage =
  | { readonly state: "complete"; readonly shown: number; readonly total: number }
  | { readonly state: "truncated"; readonly shown: number; readonly total: number }
  | { readonly state: "unknown"; readonly shown: number; readonly total: null };

export function seoContentCoverage(
  pages: readonly (SeoContentPage | undefined)[],
): SeoContentCoverage {
  let shown = 0;
  let total = 0;
  let unknown = false;
  for (const page of pages) {
    if (!page) {
      unknown = true;
      continue;
    }
    shown += page.rows.length;
    if (page.total === null) {
      unknown = true;
      continue;
    }
    // Liczność mniejsza od liczby pobranych wierszy to wyścig (wiersz dodany
    // między zliczeniem a odczytem) - pobrane wiersze są faktem, więc łącznie
    // nie może być ich mniej.
    total += Math.max(page.total, page.rows.length);
  }
  if (unknown) return { state: "unknown", shown, total: null };
  return { state: total > shown ? "truncated" : "complete", shown, total };
}
