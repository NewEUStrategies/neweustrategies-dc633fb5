// Zbieranie adresów sitemapy per SEKCJA. Wydzielone z trasy /sitemap.xml, która
// wcześniej trzymała cały odczyt (kilkanaście zapytań) w jednym handlerze i
// emitowała jeden plik <urlset>.
//
// Podział na sekcje daje trzy rzeczy naraz:
//   * shard nie przekroczy limitu 50 000 adresów protokołu sitemap,
//   * shard czyta TYLKO swoją sekcję (dossier trackera nie kosztuje zapytań o
//     podcasty), więc crawl jednej sekcji nie budzi całej bazy,
//   * raport "Sitemapy" w GSC pokazuje pokrycie per typ treści.
//
// Wszystkie odczyty idą service rolem (omijają RLS), więc KAŻDY musi być
// zescope'owany do tenanta hosta - tak jak w oryginalnej trasie.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { SeoEntityType } from "@/lib/seo/entitySeo";
import type { SitemapSection } from "@/lib/seo/sitemapIndex";
import type { SitemapEntry } from "@/lib/seo/sitemapXml";

import { BUDGET_LAPSED, settleWithinBudget } from "@/lib/asyncBudget";
import { configuredHomepagePageId, type HomepageReadingSettings } from "@/lib/seo/homepagePage";
import { eventSlugExcludedFromIndex, pagePathExcludedFromIndex } from "@/lib/seo/indexability";
import { readPublishedPagePaths as buildPagePaths } from "./publishedPagePaths.server";
import { readPagedRows } from "./pagedRows.server";

type DbClient = SupabaseClient<Database>;

export type { SitemapEntry };

/**
 * Budżet czasu odczytu JEDNEJ sekcji (ściana zegara, nie CPU).
 *
 * PRZYCZYNA. Odczyty sekcji nie miały terminu: `try/catch` broni przed
 * BŁĘDEM, nie przed POWOLNOŚCIĄ - zawieszone połączenie PostgREST nie rzuca,
 * tylko czeka. Crawler czekał razem z nim, aż zrywał połączenie, a Search
 * Console zapisywał to jako „Ogólny błąd HTTP" (tak wyglądał raport
 * `sitemaps/core.xml`). Z budżetem odpowiedź ma górną granicę: sekcja, która
 * nie zdążyła, jest AWARIĄ (shard -> 503 + Retry-After, indeks -> TTL
 * zdegradowany), a nie wiszącym żądaniem. Spóźniony odczyt biegnie dalej
 * i jest pochłaniany przez `settleWithinBudget`.
 */
export const SITEMAP_SECTION_BUDGET_MS = 6_000;

/** Wynik odczytu sekcji: adresy + czy odczyt się NIE powiódł (awaria ≠ pustka). */
export interface SitemapSectionResult {
  entries: SitemapEntry[];
  /** `true` = odczyt rzucił albo nie zmieścił się w budżecie - `entries` jest wtedy puste. */
  failed: boolean;
}

/** YYYY-MM-DD z pierwszej niepustej daty (albo undefined). */
function day(...candidates: Array<string | null | undefined>): string | undefined {
  for (const candidate of candidates) {
    const value = (candidate ?? "").slice(0, 10);
    if (value) return value;
  }
  return undefined;
}

/**
 * Termin odczytu ustawień czytania w sekcji `pages` - połowa budżetu sekcji,
 * żeby zawieszony odczyt kończył się awarią sekcji (503 + `Retry-After`)
 * szybko, a nie dopiero na terminie całego shardu.
 */
const READING_SETTINGS_BUDGET_MS = SITEMAP_SECTION_BUDGET_MS / 2;

/**
 * Ustawienia czytania najemcy (`site_settings["reading"]`) w zakresie, którego
 * potrzebuje `configuredHomepagePageId`. Odczyt jak w `tts.server.ts`
 * (service role, jawny `tenant_id`). Wartość w niespodziewanym kształcie to
 * `{}` (reguła zastana), ale AWARIA, odmowa i przekroczenie terminu RZUCAJĄ.
 *
 * PO CO RZUCAĆ (przegląd 2026-10). Reguła zastana szuka strony `home`, której
 * produkcja nie ma - przy awarii odczytu `/main` i `/en/main` (dziś 301 na
 * `/`) wracały do `pages.xml`, a shard szedł z pełnym TTL jak zdrowy. Awaria
 * sekcji daje 503 z `Retry-After`: Google zostawia ostatnią dobrą wersję
 * pliku i wraca za chwilę, zamiast dostać adresy z przekierowaniem.
 */
export async function readHomepageReading(
  admin: DbClient,
  tenantId: string,
): Promise<HomepageReadingSettings> {
  // Błąd łapany PRZED budżetem - z tego samego powodu co w `runCollector`
  // (log ma nieść oryginalny `PostgrestError`, nie „[object Object]").
  const work = (async (): Promise<HomepageReadingSettings> => {
    const { data, error } = await admin
      .from("site_settings")
      .select("value")
      .eq("tenant_id", tenantId)
      .eq("key", "reading")
      .maybeSingle();
    if (error) throw error;
    const value = data?.value;
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    return {
      homepage_mode: value.homepage_mode,
      homepage_page_id: value.homepage_page_id,
      homepage_page_slug: value.homepage_page_slug,
    };
  })().then(
    (reading) => ({ ok: true as const, reading }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  const settled = await settleWithinBudget(work, READING_SETTINGS_BUDGET_MS);
  if (settled === BUDGET_LAPSED) {
    throw new Error(`sitemap reading settings timed out after ${READING_SETTINGS_BUDGET_MS}ms`);
  }
  if (!settled.ok) throw settled.error;
  return settled.reading;
}

/** Postgres i PostgREST: tabeli jeszcze nie ma, bo kod wyprzedza migrację. */
const MISSING_TABLE: ReadonlySet<string> = new Set(["42P01", "PGRST205"]);

/**
 * Encje, którym redakcja zakazała indeksowania (`entity_seo`): ich strona ma
 * `noindex`, więc mapa nie może jej zgłaszać. Inna awaria niż brak tabeli
 * RZUCA - sekcja daje 503, zamiast po cichu reklamować ukryty adres.
 */
async function hiddenEntityIds(
  admin: DbClient,
  tenantId: string,
  type: SeoEntityType,
): Promise<ReadonlySet<string>> {
  const { data } = await readPagedRows(async (from, to) => {
    const page = await admin
      .from("entity_seo")
      .select("entity_id", { count: "exact" })
      .eq("tenant_id", tenantId)
      .eq("entity_type", type)
      .eq("seo_noindex", true)
      .order("entity_id", { ascending: true })
      .range(from, to);
    return page.error && MISSING_TABLE.has(page.error.code) ? { data: [], error: null } : page;
  });
  return new Set(data.map((row) => row.entity_id));
}

/** Termin taksonomii z najnowszą datą wpisu (`undefined` = wpisy bez dat). */
type TermActivity = Map<string, string | undefined>;

function noteActivity(activity: TermActivity, termId: string, date: string | undefined): void {
  const previous = activity.get(termId);
  if (
    !activity.has(termId) ||
    (date !== undefined && (previous === undefined || date > previous))
  ) {
    activity.set(termId, date);
  }
}

/**
 * Statyczne huby serwisu - sekcja "core". Nie zależą od bazy, więc ta sekcja
 * działa też w trybie degradacji (host podglądowy, nieosiągalny katalog domen).
 */
export function coreSitemapEntries(origin: string): SitemapEntry[] {
  return [
    { loc: `${origin}/`, changefreq: "daily", priority: "1.0" },
    { loc: `${origin}/blog`, changefreq: "daily", priority: "0.8" },
    { loc: `${origin}/podcasts`, changefreq: "weekly", priority: "0.6" },
    { loc: `${origin}/web-stories`, changefreq: "weekly", priority: "0.6" },
    { loc: `${origin}/live`, changefreq: "daily", priority: "0.6" },
    // Community surfaces - indexable, previously absent from the sitemap.
    { loc: `${origin}/events`, changefreq: "daily", priority: "0.7" },
    { loc: `${origin}/qa`, changefreq: "weekly", priority: "0.6" },
    { loc: `${origin}/polls`, changefreq: "weekly", priority: "0.5" },
    { loc: `${origin}/tracker`, changefreq: "daily", priority: "0.7" },
    { loc: `${origin}/programs`, changefreq: "weekly", priority: "0.7" },
    { loc: `${origin}/experts`, changefreq: "weekly", priority: "0.7" },
    { loc: `${origin}/contribute`, changefreq: "monthly", priority: "0.4" },
    { loc: `${origin}/sitemap`, changefreq: "weekly", priority: "0.3" },
    // Pakiet zgodności 2026-09. Te dokumenty są trasami REACT, a nie wierszami
    // w tabeli `pages`, więc kolektor `pages` ich nie widzi - bez wpisu tutaj
    // nie istniałyby dla crawlera. Sekcja `core` jest właściwym miejscem także
    // dlatego, że nie zależy od bazy: dokument prawny musi być odnajdywalny
    // również wtedy, gdy warstwa danych jest niedostępna.
    //
    // `monthly`, mimo że dokumenty prawne zmieniają się rzadziej: `changefreq`
    // w `SitemapEntry` dopuszcza wyłącznie daily/weekly/monthly, a `monthly`
    // jest najrzadszą wartością z tego zbioru. To podpowiedź dla crawlera,
    // nie deklaracja - crawler i tak rozstrzyga po `lastmod` i własnej
    // historii pobrań.
    { loc: `${origin}/rodo`, changefreq: "monthly", priority: "0.4" },
    { loc: `${origin}/zarzadzanie-polityka-prywatnosci`, changefreq: "monthly", priority: "0.3" },
    { loc: `${origin}/polityka-przetwarzania-danych`, changefreq: "monthly", priority: "0.4" },
    { loc: `${origin}/komunikacja-i-marketing`, changefreq: "monthly", priority: "0.3" },
    { loc: `${origin}/regulamin-klubow-dyskusyjnych`, changefreq: "monthly", priority: "0.3" },
    { loc: `${origin}/moderacja-komentarzy`, changefreq: "monthly", priority: "0.4" },
    { loc: `${origin}/regulamin-wydarzen-i-biletow`, changefreq: "monthly", priority: "0.4" },
    { loc: `${origin}/regulamin-subskrypcji-i-zakupow`, changefreq: "monthly", priority: "0.4" },
    { loc: `${origin}/przejrzystosc-ai`, changefreq: "monthly", priority: "0.3" },
    { loc: `${origin}/statut`, changefreq: "monthly", priority: "0.4" },
    // Moduł przejrzystości instytucjonalnej 2026-11 - trasy REACT, ta sama
    // przyczyna co wyżej (kolektor `pages` ich nie widzi). Wyłącznie strony
    // ZAWSZE publiczne: finansowanie, raporty roczne, polityka korekt i zasady
    // wydawnicze są domyślnie prywatne (404 do czasu przełączenia przez
    // administratora, `lib/transparency/visibilityModel.ts`), a sekcja `core` nie
    // czyta bazy, więc nie zna przełącznika. Po upublicznieniu prowadzą do
    // nich hub /przejrzystosc, przełącznik dokumentów i mapa /sitemap.
    { loc: `${origin}/przejrzystosc`, changefreq: "monthly", priority: "0.4" },
    { loc: `${origin}/rada-programowa`, changefreq: "monthly", priority: "0.4" },
  ];
}

/** Kolektory sekcji. Każdy dostaje leniwie zbudowaną mapę ścieżek stron. */
type SectionCollector = (ctx: {
  admin: DbClient;
  tenantId: string;
  origin: string;
  pagePaths: () => Promise<PagePaths>;
}) => Promise<SitemapEntry[]>;

type PagePaths = Awaited<ReturnType<typeof buildPagePaths>>;

const COLLECTORS: Record<Exclude<SitemapSection, "core">, SectionCollector> = {
  async pages({ admin, tenantId, origin, pagePaths }) {
    const [{ paths, noindex, updatedAt, pages }, reading] = await Promise.all([
      pagePaths(),
      readHomepageReading(admin, tenantId),
    ]);
    // STRONA GŁÓWNA NIE MA DRUGIEGO ADRESU (2026-10 audyt GSC). Strona wskazana
    // w ustawieniach czytania (na produkcji `main`) jest serwowana pod `/`,
    // który stoi już w sekcji `core` - a ta sekcja wypisywała ją DRUGI raz jako
    // `/main` i `/en/main`, czyli duplikat strony głównej z własnym canonicalem.
    // Wpisy pod tą stroną zostają w sekcji `posts` ze swoimi adresami.
    const homepageId = configuredHomepagePageId(reading, pages);
    const out: SitemapEntry[] = [];
    for (const [id, path] of paths) {
      if (id === homepageId) continue;
      // Strony oznaczone noindex są wykluczone - sitemapa nie może reklamować
      // adresów, które meta robots każe crawlerowi pominąć.
      if (noindex.has(id)) continue;
      // Ta sama zasada dla strony z `noindex` nadanym przez KOD
      // (`lib/seo/indexability.ts`): strony PRZESŁONIĘTEJ trasą kodową
      // (`/login`, `/club` - GSC: „Przesłany URL oznaczony tagiem noindex")
      // i strony TECHNICZNEJ (konto, koszyk, personalizacja zainteresowań).
      if (pagePathExcludedFromIndex(path)) continue;
      // `lastmod` stron: bez niego plik sekcji `pages` i jego pozycja
      // w indeksie nie miały ŻADNEJ daty, więc crawler nie odróżniał strony
      // zmienionej wczoraj od nietkniętej od roku.
      const lastmod = day(updatedAt.get(id));
      out.push({
        loc: `${origin}/${path}`,
        ...(lastmod ? { lastmod } : {}),
        changefreq: "weekly",
        priority: "0.6",
      });
    }
    return out;
  },

  async posts({ admin, tenantId, origin, pagePaths }) {
    const { paths } = await pagePaths();
    const { data } = await readPagedRows((from, to) =>
      admin
        .from("posts")
        .select("slug, parent_page_id, updated_at, published_at", { count: "exact" })
        .eq("tenant_id", tenantId)
        .eq("status", "published")
        .is("deleted_at", null)
        .eq("seo_noindex", false)
        .order("id", { ascending: true })
        .range(from, to),
    );
    const out: SitemapEntry[] = [];
    for (const row of data) {
      const p = row as {
        slug: string;
        parent_page_id: string;
        updated_at: string | null;
        published_at: string | null;
      };
      // Rodzic bez ścieżki = strona nieosiągalna publicznie (szkic, kosz albo
      // nieopublikowany przodek) - `resolve_path` nie złoży tego adresu, więc
      // wpis wypada razem z nią, zamiast wyjechać do mapy jako 404.
      const path = paths.get(p.parent_page_id);
      if (!path) continue;
      out.push({
        loc: `${origin}/${path}/${p.slug}`,
        lastmod: day(p.updated_at, p.published_at),
        changefreq: "monthly",
        priority: "0.7",
      });
    }
    return out;
  },

  // Archiwa kategorii i tagów są samodzielnie indeksowalne i mają własne
  // zlokalizowane metadane, breadcrumbs i schema CollectionPage.
  //
  // PUSTE ARCHIWUM NIE IDZIE DO MAPY (2026-10 audyt GSC). Sekcja wypisywała
  // każdy term najemcy, a 18 wpisów z importu WordPressa nie ma ani jednego
  // wiersza w `post_categories` - więc wszystkie 39 archiwów kategorii (i ich
  // feedy) renderowały „Brak opublikowanych wpisów.". Dla Google to soft 404
  // / thin content wysłany na własne życzenie. Archiwum kategorii i tagu jedzie
  // do mapy dopiero wtedy, gdy ma choć jeden wpis opublikowany, nieusunięty
  // i z `seo_noindex = false`; `lastmod` to data najnowszego z nich (archiwum
  // zmienia się, gdy zmienia się jego lista, a nie gdy powstał term).
  async taxonomy({ admin, tenantId, origin }) {
    const [{ data: categories }, { data: tags }, { data: posts }, hidden] = await Promise.all([
      readPagedRows((from, to) =>
        admin
          .from("categories")
          .select("id, slug, kind, created_at", { count: "exact" })
          .eq("tenant_id", tenantId)
          .order("id", { ascending: true })
          .range(from, to),
      ),
      readPagedRows((from, to) =>
        admin
          .from("tags")
          .select("id, slug, created_at", { count: "exact" })
          .eq("tenant_id", tenantId)
          .order("id", { ascending: true })
          .range(from, to),
      ),
      // Tabele łączące nie mają `tenant_id`, więc zakres stawia tabela `posts`
      // (jawny filtr najemcy), a powiązania przychodzą osadzone przy wpisie -
      // jeden stronicowany odczyt zamiast dwóch tabel łączących bez filtra.
      readPagedRows((from, to) =>
        admin
          .from("posts")
          .select("id, updated_at, published_at, post_categories(category_id), post_tags(tag_id)", {
            count: "exact",
          })
          .eq("tenant_id", tenantId)
          .eq("status", "published")
          .is("deleted_at", null)
          .eq("seo_noindex", false)
          .order("id", { ascending: true })
          .range(from, to),
      ),
      hiddenEntityIds(admin, tenantId, "category"),
    ]);
    const categoryActivity: TermActivity = new Map();
    const tagActivity: TermActivity = new Map();
    for (const row of posts) {
      const post = row as {
        updated_at: string | null;
        published_at: string | null;
        post_categories: Array<{ category_id: string }> | null;
        post_tags: Array<{ tag_id: string }> | null;
      };
      const date = day(post.updated_at, post.published_at);
      for (const link of post.post_categories ?? []) {
        noteActivity(categoryActivity, link.category_id, date);
      }
      for (const link of post.post_tags ?? []) noteActivity(tagActivity, link.tag_id, date);
    }
    const out: SitemapEntry[] = [];
    for (const row of categories) {
      const category = row as {
        id: string;
        slug: string;
        kind: string | null;
        created_at: string | null;
      };
      // ORGANIZACJA NIE JEST ARCHIWUM. Term `kind = 'organization'` ma własną,
      // kanoniczną stronę profilu; `/category/<slug>` dalej działa, ale wskazuje
      // ją znacznikiem `canonical`. Sitemapa reklamująca oba adresy kazałaby
      // crawlerowi pobrać stronę tylko po to, żeby dowiedzieć się, że kanoniczny
      // jest inny - czyli wypalałaby budżet indeksowania na duplikat.
      //
      // Profil organizacji zostaje w mapie także bez wpisów - to strona bytu
      // (opis, logo), a nie lista wpisów, więc pusta lista nie robi z niej
      // pustej strony.
      const isOrganization = category.kind === "organization";
      // Profil organizacji ma własną trasę, która pól SEO kategorii nie czyta.
      if (!isOrganization && (!categoryActivity.has(category.id) || hidden.has(category.id))) {
        continue;
      }
      out.push({
        loc: isOrganization
          ? `${origin}/organization/${category.slug}`
          : `${origin}/category/${category.slug}`,
        lastmod: categoryActivity.get(category.id) ?? day(category.created_at),
        changefreq: "weekly",
        priority: "0.6",
      });
    }
    for (const row of tags) {
      const tag = row as { id: string; slug: string; created_at: string | null };
      if (!tagActivity.has(tag.id)) continue;
      out.push({
        loc: `${origin}/tag/${tag.slug}`,
        lastmod: tagActivity.get(tag.id) ?? day(tag.created_at),
        changefreq: "weekly",
        priority: "0.5",
      });
    }
    return out;
  },

  // Programy podcastowe (serie) + odcinki - jedna sekcja, bo razem tworzą
  // katalog audio serwisu.
  async podcasts({ admin, tenantId, origin }) {
    const [{ data: shows }, { data: episodes }] = await Promise.all([
      readPagedRows((from, to) =>
        admin
          .from("podcast_shows")
          .select("slug, updated_at", { count: "exact" })
          .eq("tenant_id", tenantId)
          .eq("status", "published")
          .is("deleted_at", null)
          .order("id", { ascending: true })
          .range(from, to),
      ),
      readPagedRows((from, to) =>
        admin
          .from("podcasts")
          .select("slug, updated_at, published_at", { count: "exact" })
          .eq("tenant_id", tenantId)
          .eq("status", "published")
          .is("deleted_at", null)
          .order("id", { ascending: true })
          .range(from, to),
      ),
    ]);
    const out: SitemapEntry[] = [];
    for (const row of shows) {
      const sh = row as { slug: string; updated_at: string | null };
      out.push({
        loc: `${origin}/podcasts/${sh.slug}`,
        lastmod: day(sh.updated_at),
        changefreq: "weekly",
        priority: "0.6",
      });
    }
    for (const row of episodes) {
      const ep = row as { slug: string; updated_at: string | null; published_at: string | null };
      out.push({
        loc: `${origin}/podcast/${ep.slug}`,
        lastmod: day(ep.updated_at, ep.published_at),
        changefreq: "monthly",
        priority: "0.6",
      });
    }
    return out;
  },

  /** Opublikowane programy badawcze (landing page specjalizacji). */
  async programs({ admin, tenantId, origin }) {
    const [{ data }, hidden] = await Promise.all([
      readPagedRows((from, to) =>
        admin
          .from("research_programs")
          .select("id, slug, updated_at, created_at", { count: "exact" })
          .eq("tenant_id", tenantId)
          .eq("status", "published")
          .order("id", { ascending: true })
          .range(from, to),
      ),
      hiddenEntityIds(admin, tenantId, "program"),
    ]);
    const out: SitemapEntry[] = [];
    for (const row of data) {
      const pr = row as {
        id: string;
        slug: string;
        updated_at: string | null;
        created_at: string | null;
      };
      if (hidden.has(pr.id)) continue;
      out.push({
        loc: `${origin}/programs/${pr.slug}`,
        lastmod: day(pr.updated_at, pr.created_at),
        changefreq: "weekly",
        priority: "0.6",
      });
    }
    return out;
  },

  async stories({ admin, tenantId, origin }) {
    const { data } = await readPagedRows((from, to) =>
      admin
        .from("web_stories")
        .select("slug, updated_at, published_at", { count: "exact" })
        .eq("tenant_id", tenantId)
        .eq("status", "published")
        .order("id", { ascending: true })
        .range(from, to),
    );
    return data.map((row) => {
      const s = row as { slug: string; updated_at: string | null; published_at: string | null };
      return {
        loc: `${origin}/web-stories/${s.slug}`,
        lastmod: day(s.updated_at, s.published_at),
        changefreq: "monthly" as const,
        priority: "0.5",
      };
    });
  },

  // Dossier trackera legislacyjnego UE - tracker pozycjonuje się jako źródło
  // prawdy, każde dossier jest indeksowalną stroną.
  async tracker({ admin, tenantId, origin }) {
    const { data } = await readPagedRows((from, to) =>
      admin
        .from("eu_policy_items")
        .select("slug, updated_at, created_at", { count: "exact" })
        .eq("tenant_id", tenantId)
        .eq("status", "published")
        .order("id", { ascending: true })
        .range(from, to),
    );
    return data.map((row) => {
      const d = row as { slug: string; updated_at: string | null; created_at: string | null };
      return {
        loc: `${origin}/tracker/${d.slug}`,
        lastmod: day(d.updated_at, d.created_at),
        changefreq: "weekly" as const,
        priority: "0.6",
      };
    });
  },

  async events({ admin, tenantId, origin }) {
    const [{ data }, hidden] = await Promise.all([
      readPagedRows((from, to) =>
        admin
          .from("events")
          .select("id, slug, updated_at, created_at", { count: "exact" })
          .eq("tenant_id", tenantId)
          .eq("status", "published")
          .order("id", { ascending: true })
          .range(from, to),
      ),
      hiddenEntityIds(admin, tenantId, "event"),
    ]);
    const out: SitemapEntry[] = [];
    for (const row of data) {
      const ev = row as {
        id: string;
        slug: string;
        updated_at: string | null;
        created_at: string | null;
      };
      // Wydarzenie TESTOWE (`test-*`/`e2e-*`, zakładane przez testy e2e jako
      // `published`) nie jest treścią - jego strona ma `noindex` (2026-11:
      // `/events/test-e2e-zakup` w `sitemaps/events.xml`) - `lib/seo/testContent.ts`.
      if (eventSlugExcludedFromIndex(ev.slug) || hidden.has(ev.id)) continue;
      out.push({
        loc: `${origin}/events/${ev.slug}`,
        lastmod: day(ev.updated_at, ev.created_at),
        changefreq: "weekly",
        priority: "0.6",
      });
    }
    return out;
  },

  /** Publiczne sesje Q&A (poza szkicami) - strony z markupem QAPage. */
  async qa({ admin, tenantId, origin }) {
    const { data } = await readPagedRows((from, to) =>
      admin
        .from("qa_sessions")
        .select("slug, updated_at, opens_at", { count: "exact" })
        .eq("tenant_id", tenantId)
        .neq("status", "draft")
        .order("id", { ascending: true })
        .range(from, to),
    );
    return data.map((row) => {
      const qa = row as { slug: string; updated_at: string | null; opens_at: string | null };
      return {
        loc: `${origin}/qa/${qa.slug}`,
        lastmod: day(qa.updated_at, qa.opens_at),
        changefreq: "weekly" as const,
        priority: "0.5",
      };
    });
  },

  /**
   * Huby ekspertów - profile z odznaką 'expert' i publicznym profilem autorskim
   * są pełnoprawnymi landing page (indeksowalne).
   */
  async experts({ admin, tenantId, origin }) {
    const { data: expertBadges } = await readPagedRows((from, to) =>
      admin
        .from("profile_badges")
        .select("user_id", { count: "exact" })
        .eq("tenant_id", tenantId)
        .eq("badge", "expert")
        .order("id", { ascending: true })
        .range(from, to),
    );
    const expertIds = Array.from(
      new Set(expertBadges.map((b) => (b as { user_id: string }).user_id)),
    );
    if (expertIds.length === 0) return [];

    // OBA ODCZYTY Z JAWNYM NAJEMCĄ (2026-10 audyt sitemapy). Same `user_id`
    // z odznak najemcy to za mało: `author_profiles` jest per (user_id,
    // tenant_id), więc profil publiczny u INNEGO najemcy wpuszczał tu autora,
    // którego profil u tego najemcy jest ukryty; a `/author/<slug>` czyta
    // `profiles` pod RLS-em `tenant_id = public_tenant_id()` - profil spoza
    // najemcy hosta to w mapie 404. Bramka `serviceRoleTenantScope` tego pliku
    // nie skanuje (klient przychodzi parametrem), więc filtr stoi tu jawnie.
    const [{ data: expertProfiles }, { data: publicAps }, hidden] = await Promise.all([
      readPagedRows((from, to) =>
        admin
          .from("profiles")
          .select("id, slug, updated_at", { count: "exact" })
          .eq("tenant_id", tenantId)
          .in("id", expertIds)
          .order("id", { ascending: true })
          .range(from, to),
      ),
      readPagedRows((from, to) =>
        admin
          .from("author_profiles")
          .select("id, user_id, is_public", { count: "exact" })
          .eq("tenant_id", tenantId)
          .in("user_id", expertIds)
          .order("id", { ascending: true })
          .range(from, to),
      ),
      hiddenEntityIds(admin, tenantId, "author"),
    ]);
    const publicIds = new Set(
      publicAps.filter((a) => a.is_public && !hidden.has(a.id)).map((a) => a.user_id),
    );
    const out: SitemapEntry[] = [];
    for (const row of expertProfiles) {
      const pr = row as { id: string; slug: string | null; updated_at: string | null };
      if (!pr.slug || !publicIds.has(pr.id)) continue;
      out.push({
        loc: `${origin}/author/${pr.slug}`,
        lastmod: day(pr.updated_at),
        changefreq: "weekly",
        priority: "0.7",
      });
    }
    return out;
  },
};

function pagePathsOnce(admin: DbClient, tenantId: string) {
  let cached: Promise<PagePaths> | null = null;
  return () => (cached ??= buildPagePaths(admin, tenantId));
}

/** Kolektor sekcji pod budżetem czasu - awaria i przekroczenie terminu dają `failed`. */
async function runCollector(
  section: Exclude<SitemapSection, "core">,
  ctx: Parameters<SectionCollector>[0],
): Promise<SitemapSectionResult> {
  // Błąd łapiemy PRZED budżetem: `settleWithinBudget` opakowuje odrzucenie
  // nie-`Error` (np. `PostgrestError` z RPC) w `new Error("[object Object]")`,
  // a log awarii sekcji ma nieść ORYGINALNY komunikat bazy.
  const work = (async () => COLLECTORS[section](ctx))().then(
    (entries) => ({ ok: true as const, entries }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  const settled = await settleWithinBudget(work, SITEMAP_SECTION_BUDGET_MS);
  if (settled === BUDGET_LAPSED) {
    console.warn(
      `[seo] sitemap section "${section}" read timed out after ${SITEMAP_SECTION_BUDGET_MS}ms`,
    );
    return { entries: [], failed: true };
  }
  if (!settled.ok) {
    console.warn(`[seo] sitemap section "${section}" read failed:`, settled.error);
    return { entries: [], failed: true };
  }
  return { entries: settled.entries, failed: false };
}

/**
 * Odczyt JEDNEJ sekcji z rozróżnieniem awarii od pustki - wejście trasy
 * shardu. Sekcja "core" nie czyta bazy, więc nigdy nie jest awarią.
 */
export async function collectSitemapSectionResult(
  admin: DbClient,
  tenantId: string,
  origin: string,
  section: SitemapSection,
): Promise<SitemapSectionResult> {
  if (section === "core") return { entries: coreSitemapEntries(origin), failed: false };
  return runCollector(section, {
    admin,
    tenantId,
    origin,
    pagePaths: pagePathsOnce(admin, tenantId),
  });
}

/**
 * Adresy JEDNEJ sekcji. Powierzchnie crawlerskie DEGRADUJĄ, nigdy nie zwracają
 * 500: awaria odczytu to pusta sekcja (dla "core" - same statyczne huby), nie
 * zatruty crawl. Kto musi odróżnić awarię od pustki (trasa shardu), woła
 * `collectSitemapSectionResult`.
 */
export async function collectSitemapSection(
  admin: DbClient,
  tenantId: string,
  origin: string,
  section: SitemapSection,
): Promise<SitemapEntry[]> {
  return (await collectSitemapSectionResult(admin, tenantId, origin, section)).entries;
}

/** Wynik zbierania wszystkich sekcji dla indeksu mapy. */
export interface SitemapSectionsResult {
  /** Adresy per sekcja - sekcja, której odczyt padł, jest tu PUSTA (`[]`). */
  sections: Map<SitemapSection, SitemapEntry[]>;
  /**
   * Sekcje, których odczyt RZUCIŁ (i zdegradował do `[]`). Bez tej listy
   * indeks nie odróżnia awarii od sekcji legalnie pustej: częściowa awaria
   * (jedna sekcja padła, reszta ma treść) dostawała TTL pełny ze
   * `stale-while-revalidate`, więc brzeg podawał mapę bez całej sekcji przez
   * pół godziny po powrocie bazy. Pusta lista = wszystkie odczyty doszły.
   */
  failedSections: readonly SitemapSection[];
}

/**
 * Adresy WSZYSTKICH sekcji - potrzebne indeksowi, który musi znać liczbę adresów,
 * żeby policzyć shardy. Mapa ścieżek stron budowana raz na całe wywołanie.
 *
 * Awaria jednej sekcji NIE zabiera adresów pozostałym (sekcja dostaje `[]`),
 * ale trafia do `failedSections` - trasa indeksu podaje wtedy krótki TTL
 * odpowiedzi zdegradowanej (patrz `sitemapCacheHeaders`).
 */
export async function collectAllSitemapSections(
  admin: DbClient,
  tenantId: string | null,
  origin: string,
): Promise<SitemapSectionsResult> {
  const sections = new Map<SitemapSection, SitemapEntry[]>();
  sections.set("core", coreSitemapEntries(origin));
  // Bez tenanta (tryb degradacji) nie ma czego czytać - zostaje sam szkielet.
  // To nie jest awaria odczytu (żaden odczyt nie ruszył), więc lista awarii
  // jest pusta; o degradacji indeksu rozstrzyga trasa po braku tenanta.
  if (!tenantId) return { sections, failedSections: [] };

  const pagePaths = pagePathsOnce(admin, tenantId);
  const names = Object.keys(COLLECTORS) as Array<Exclude<SitemapSection, "core">>;
  const results = await Promise.all(
    names.map(async (section) => ({
      section,
      ...(await runCollector(section, { admin, tenantId, origin, pagePaths })),
    })),
  );
  const failedSections: SitemapSection[] = [];
  for (const { section, entries, failed } of results) {
    sections.set(section, entries);
    if (failed) failedSections.push(section);
  }
  return { sections, failedSections };
}
