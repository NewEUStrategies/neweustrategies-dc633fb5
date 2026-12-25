// Warstwa danych widgetu „Lista oceniana / rankingowa" (`rated-list`)
// w trybie dynamicznym (`content.source === "dynamic"`).
//
// CO NAPRAWIA. Klucz i cały `queryFn` stały WPROST w `RatedListView.tsx`, więc
// rejestr prefetchu SSR (`prefetch.widgetQueryOptionsList`) tego typu nie
// widział i dla `rated-list` zwracał pustą listę. Skutki były dwa i oba ciche:
//   1. loader nie grzał ani jednego wpisu cache, więc serwer renderował siatkę
//      bez wierszy (`dynItems ?? []` - zero pozycji, same numery tła), a tytuły,
//      zajawki i byline doskakiwały po hydratacji i osobnym zapytaniu,
//   2. `shouldStreamSection` (sectionStreaming.tsx) bramkuje strumieniowanie na
//      NIEPUSTEJ liście zapytań sekcji - sekcja z samą listą ocenianą liczyła
//      się jako statyczna, więc `ServerSectionGate` nie miał na co czekać.
//
// `queryFn` JEST PRZENIESIONY, NIE SKOPIOWANY. Ciało zapytania (ok. 135 linii)
// zależało WYŁĄCZNIE od wartości wyliczonych z treści widgetu i z `lang` - zero
// stanu komponentu, zero refów, zero API przeglądarki - więc dało się je
// przenieść w całości. To najmocniejszy dostępny wariant: dwie kopie zapytania
// (jedna w widoku, jedna w rejestrze) rozjechałyby się przy pierwszej zmianie
// filtra, a rozjazd o JEDNĄ koercję daje rozgrzany wpis, w który widget nigdy
// nie trafia (SSR pusty, klient płaci drugie zapytanie, nic nie zgłasza błędu).
// Po przeniesieniu rozjazd jest strukturalnie niewyrażalny - jest jeden literał
// klucza i jedno ciało `queryFn`, po które sięgają obie strony. Dzięki temu
// bramka dryfu czytająca plik widoku (jak dla taksonomii i mediów) jest tu
// ZBĘDNA: sprawdzamy statycznie tylko to, że widok NADAL woła tę fabrykę,
// a nie że dwie kopie są identyczne.
//
// KOLEJNOŚĆ KLUCZY W OBIEKCIE KLUCZA - USTALONE, NIE ZGADNIĘTE.
// `@tanstack/query-core` 5.102.8, `src/utils.ts:223` (`hashKey`):
//   JSON.stringify(queryKey, (_, val) => isPlainObject(val)
//     ? Object.keys(val).sort().reduce(...)  // <- sortowanie kluczy
//     : val)
// czyli hash klucza SORTUJE klucze każdego zwykłego obiektu, więc kolejność
// pól w obiekcie wejścia NIE ma znaczenia dla trafienia w ten sam wpis cache.
// Znaczenie ma natomiast KOLEJNOŚĆ ELEMENTÓW TABLIC (`cats`, `tagSlugs`, ...):
// tablica nie przechodzi przez `isPlainObject`, więc `["a","b"]` i `["b","a"]`
// to dwa różne wpisy. Dlatego listy CSV liczy `csvList` - to samo wyrażenie,
// które miał widok - i nikt ich nie sortuje „po drodze". Kolejność pól obiektu
// zachowujemy identyczną jak w widoku wyłącznie dla czytelności diffu.
//
// TENANT / RLS: bez zmiany widoczności. Czytamy `posts`, `post_categories`,
// `post_tags` i widok `profiles_public` przez ten sam anonimowy klient
// (`@/integrations/supabase/client`), co widok - żadnego klienta serwisowego,
// żadnego `service_role`. Odcięcie robi RLS po `public_tenant_id()`, dokładnie
// jak w `postListQuery`.
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { asNum, asNumInRange, asOneOf, asStr } from "@/lib/content-model/contentValue";
import { WIDGET_QUERY_ROOTS } from "@/lib/builder/queryKeys";
import type { WidgetContent } from "@/lib/builder/types";
import { RANDOM_POOL_SIZE, inIdOrder, randomPostIds } from "@/lib/builder/postSelection";
import {
  postsConstrainedByTaxonomy,
  taxonomyConstraintsFromSlugs,
} from "@/lib/queries/taxonomyPivot";
import { postHref, type PostParentPage } from "@/lib/routing/postHref";
import { readPostsWithParentPage } from "@/lib/routing/postParentPageRead";

export type Lang = "pl" | "en";

/**
 * Świeżość listy dynamicznej. Ta sama wartość, co `postListQuery` - to ta sama
 * klasa danych (opublikowane wpisy), więc rozjazd TTL-i byłby zaskoczeniem.
 * Wartość MUSI zostać jawna: przy `undefined` `widgetCacheTargets` raportowało
 * by zero, a wtedy bramka SWR `useSectionPreload.isSectionFresh` uznaje sekcję
 * za przestarzałą po KAŻDYM renderze i grzeje ją w kółko.
 */
export const RATED_LIST_STALE_MS = 2 * 60_000;

/**
 * Kolumny wpisu - jedyny literał kolumn tego zapytania. Eksportowane, bo
 * `sectionPrefetch.test.ts` przypina literał: zmiana kształtu wiersza zmienia
 * to, co prefetch SSR wpisuje do cache, a widok czyta ten wpis bez żadnej
 * walidacji.
 *
 * Zapytanie leci z dopisanym osadzeniem strony-rodzica (dokleja je
 * `readPostsWithParentPage`); gdy tamten odczyt odda błąd, leci DOKŁADNIE ten
 * literał i lista ma te same wpisy z adresem `/post/<slug>` zamiast pustki.
 */
export const RATED_LIST_POST_PLAIN_COLUMNS =
  "id, slug, title_pl, title_en, excerpt_pl, excerpt_en, published_at, post_format, author_id";

/** Kolumny publicznej projekcji profilu (`profiles_public`). */
export const RATED_LIST_PROFILE_COLUMNS = "id, display_name, avatar_url";

const ORDER_BY = ["last_published", "title_asc", "title_desc", "random"] as const;
const SOURCES = ["manual", "dynamic"] as const;

export type RatedListOrderBy = (typeof ORDER_BY)[number];

/**
 * Pozycja listy. Kształt WSPÓLNY dla trybu ręcznego (mapowanie `content.items`
 * w widoku) i dynamicznego (wynik `queryFn`) - widok renderuje jedną pętlę.
 */
export interface RatedListItem {
  /** Id wpisu (tryb dynamiczny) - lista zgłasza nim pokazane wpisy. */
  id?: string;
  title: string;
  excerpt: string;
  author: string;
  authorAvatar?: string;
  authorHref?: string;
  rating: number;
  href?: string;
  category?: string;
  date?: string;
  format?: string;
}

/** Wiersz `posts` w kształcie, który wpada do cache. */
interface PostRow {
  id: string;
  slug: string;
  title_pl: string;
  title_en: string;
  excerpt_pl: string | null;
  excerpt_en: string | null;
  published_at: string | null;
  post_format: string | null;
  author_id: string | null;
  /** Strona-rodzic z osadzenia (źródło adresu kanonicznego); bez pola w odczycie zapasowym. */
  parent_page?: PostParentPage | null;
}

/** Publiczna projekcja profilu (`profiles_public`) - `id` bywa nullowalne w typach widoku. */
interface ProfileRow {
  id: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

/**
 * Wejście zapytania - DOKŁADNIE to, co ląduje w drugim elemencie klucza.
 * Pola w tej samej kolejności, w jakiej stały w widoku (dla hasha nieistotnej -
 * patrz nagłówek - ale diff czyta człowiek).
 */
export interface RatedListInput {
  lang: Lang;
  cats: string[];
  excludeCats: string[];
  tagSlugs: string[];
  excludeTagSlugs: string[];
  postFormat: string;
  authors: string[];
  postIds: string[];
  excludePostIds: string[];
  orderBy: RatedListOrderBy;
  limit: number;
  offset: number;
}

/**
 * Lista z pola CSV. Kopia lokalnego `csv` z widoku (`asStr` -> split "," ->
 * trim -> odrzucenie pustych). Kolejność elementów JEST częścią klucza, więc
 * nie wolno tu niczego sortować ani deduplikować „przy okazji".
 */
function csvList(c: WidgetContent, key: string): string[] {
  return asStr(c[key])
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Czy widget czyta wpisy z bazy, a nie ręczne pozycje z panelu. Mirror bramki
 * `enabled: source === "dynamic"` z widoku - i JEDYNE miejsce, w którym ta
 * decyzja jest liczona (widok woła tę samą funkcję, więc nie ma drugiego
 * wyrażenia, które mogłoby się rozjechać). Tryb `manual` nie ma żadnego
 * zapytania, więc nie wolno go zgłaszać jako sekcji z danymi: `pricing`
 * w trybie ręcznym rozstrzygnięto identycznie (`pricingUsesPlansSource`).
 */
export function ratedListUsesDynamicSource(c: WidgetContent): boolean {
  return asOneOf(c.source, SOURCES, "manual") === "dynamic";
}

/**
 * Wejście klucza z treści widgetu. Każde wyrażenie jest tym samym wyrażeniem,
 * które liczył widok - `asStr`/`asNum`/`asNumInRange`/`asOneOf` z tego samego
 * wspólnego modułu `@/lib/content-model/contentValue`, te same wartości
 * domyślne i te same klamry.
 */
export function ratedListInput(c: WidgetContent, lang: Lang): RatedListInput {
  return {
    lang,
    cats: csvList(c, "categoriesFilter"),
    excludeCats: csvList(c, "excludeCategories"),
    tagSlugs: csvList(c, "tagsFilter"),
    excludeTagSlugs: csvList(c, "excludeTags"),
    postFormat: asStr(c.postFormatFilter),
    authors: csvList(c, "authorFilter"),
    postIds: csvList(c, "postIdsFilter"),
    excludePostIds: csvList(c, "excludePostIds"),
    orderBy: asOneOf(c.orderBy, ORDER_BY, "last_published"),
    limit: asNumInRange(c.numberOfPosts, 4, 1, 50),
    offset: Math.max(0, asNum(c.postOffset, 0)),
  };
}

/**
 * Wiersze listy dynamicznej.
 *
 * Ciało przeniesione z `RatedListView.tsx` bez zmiany semantyki. Wpieka
 * ZLOKALIZOWANY tytuł i zajawkę w cache'owane pozycje i sortuje po
 * `title_${lang}`, dlatego `lang` MUSI być w kluczu (patrz
 * `localizedQueryKeys.gate.test.ts` - fabryka nie jest na liście `LANG_FREE`).
 */
async function fetchRatedListItems(input: RatedListInput): Promise<RatedListItem[]> {
  const {
    lang,
    cats,
    excludeCats,
    tagSlugs,
    excludeTagSlugs,
    postFormat,
    authors,
    postIds,
    excludePostIds,
    orderBy,
    limit,
    offset,
  } = input;

  // ZAWĘŻENIE TAKSONOMIĄ ROBI BAZA, NIE ADRES URL. Do 03.10.2026 cztery
  // odczyty tabel pośrednich bez `.limit()` oddawały identyfikatory WPISÓW do
  // `.in("id", ...)` (włączenia) i `.not("id", "in", ...)` (wykluczenia), więc
  // kategoria albo tag z kilkuset wpisami przepełniały linię żądania. Teraz do
  // bazy jadą identyfikatory TERMINÓW, a (anty-)złączenie liczy PostgREST -
  // `lib/queries/taxonomyPivot.ts`.
  //
  // Polityka błędów listy bez zmian („bez throw" - patrz `ratedListQueryOptions`),
  // ale odmowa odczytu słownika daje teraz PUSTĄ listę także przy wykluczeniach
  // (`.catch(() => null)` niżej). Wcześniej połknięty błąd kasował wykluczenie
  // i lista pokazywała wpisy, które redakcja świadomie wycięła - pustka jest tu
  // jedynym bezpiecznym wynikiem.
  //
  // Filtr autora MUSI zawezic zapytanie, a nie jego wynik. Filtrowanie po
  // stronie klienta dzialo sie PO `.range(offset, offset+limit-1)`, wiec
  // widget oddawal mniej wierszy niz `numberOfPosts` (a przy autorze spoza
  // pierwszej strony - zero). Rozwiazujemy nazwy na identyfikatory i
  // wkladamy je do zapytania o wpisy. Trzymamy tez avatar_url, zeby
  // renderowac spojny byline (12 px / 20 px) zamiast samego tekstu.
  //
  // IZOLACJA NAJEMCY: `profiles_public` zamiast tabeli `profiles`. Widok
  // zawezony do `public_tenant_id()` wystawia wylacznie kolumny publiczne,
  // wiec filtr "autor o nazwie X" nie ma jak trafic w profil z obszaru
  // roboczego innej firmy (ani ujawnic, ze taki profil istnieje).
  //
  // Słowniki taksonomii i autorzy nie zależą od siebie - jedna fala zamiast dwóch.
  const [constraints, matchedAuthors] = await Promise.all([
    taxonomyConstraintsFromSlugs({
      includeCategories: cats,
      includeTags: tagSlugs,
      excludeCategories: excludeCats,
      excludeTags: excludeTagSlugs,
    }).catch((): null => null),
    authors.length
      ? supabase
          .from("profiles_public")
          .select(RATED_LIST_PROFILE_COLUMNS)
          .in("display_name", authors)
      : null,
  ]);
  if (constraints === null) return [];

  const authorById = new Map<string, ProfileRow>();
  let authorIdFilter: string[] | null = null;
  if (matchedAuthors) {
    // Widok publiczny typuje `id` jako nullowalne - zawezamy raz, zeby
    // dalsza czesc zapytania pracowala na pewnych identyfikatorach.
    const matchedRows = ((matchedAuthors.data ?? []) as ProfileRow[]).filter(
      (row): row is ProfileRow & { id: string } => !!row.id,
    );
    for (const p of matchedRows) {
      if (p.display_name) authorById.set(p.id, p);
    }
    authorIdFilter = matchedRows.map((p) => p.id);
    // Zaden profil o takiej nazwie = pusty wynik. Bez tego `.in()` z pusta
    // lista i tak nie zwrocilby nic, ale oszczedzamy round-trip.
    if (authorIdFilter.length === 0) return [];
  }

  // KOLUMNA SORTOWANIA SKLEJANA Z SZABLONU, nie wybierana ternarym po języku.
  // Zachowanie jest identyczne (`lang` to `"pl" | "en"`, więc typ wyrażenia to
  // `"title_pl" | "title_en"` - ten sam union, który przyjmuje `order`), ale
  // ternary z DWOMA LITERAŁAMI wygląda dla `check:i18n-hardcoded` jak tekst dla
  // użytkownika rozgałęziony po języku i był liczony jako dwa wystąpienia długu.
  // Bramka sama pisze w nagłówku, że wybór KOLUMNY jest świadomie poza jej
  // zasięgiem - tylko rozpoznaje to po zmiennej, a nie po literale. Szablon
  // zdejmuje ten fałszywy pozytyw bez rozluźniania bramki i bez wpisu do jej
  // baseline'u, a przy okazji zapisuje kolumnę tak, jak od dawna opisywał ją
  // komentarz w widoku (`sortuje po title_${lang}`).
  const titleColumn = `title_${lang}` as const;
  const from = offset;
  const to = from + limit - 1;

  // Jedno zapytanie w dwóch wariantach kolumn: z osadzeniem strony-rodzica
  // (adres kanoniczny w tym samym odczycie) i - tylko gdy tamto odda błąd -
  // bez osadzenia. `columns: string` - powód w `postListQuery.ts`.
  const matching = (columns: string, ids: readonly string[] | null) => {
    let q = postsConstrainedByTaxonomy(columns, constraints)
      .eq("status", "published")
      .is("deleted_at", null);

    if (postFormat && postFormat !== "all") q = q.eq("post_format", postFormat);
    if (ids) q = q.in("id", [...ids]);
    if (authorIdFilter) q = q.in("author_id", authorIdFilter);
    if (excludePostIds.length) {
      q = q.not("id", "in", `(${Array.from(new Set(excludePostIds)).join(",")})`);
    }
    return q;
  };

  let idFilter: string[] | null = postIds.length ? Array.from(new Set(postIds)) : null;
  // Kolejność ustalana poza bazą; `null` = sortuje i stronicuje zapytanie.
  let idOrder: readonly string[] | null = null;
  if (orderBy === "random") {
    const pool = idFilter;
    idFilter = await randomPostIds((fromId) => {
      const page = matching("id", pool);
      return (fromId ? page.gte("id", fromId) : page)
        .order("id", { ascending: true })
        .limit(RANDOM_POOL_SIZE);
    }, limit).catch((): string[] => []);
    if (idFilter.length === 0) return [];
    idOrder = idFilter;
  } else if (idFilter && orderBy === "last_published") {
    // Domyślne sortowanie ustępuje kolejności ułożonej przez redakcję.
    idOrder = idFilter;
  }

  const read = (columns: string) => {
    let q = matching(columns, idFilter);
    if (idOrder) return q;
    if (orderBy === "title_asc") q = q.order(titleColumn, { ascending: true });
    else if (orderBy === "title_desc") q = q.order(titleColumn, { ascending: false });
    else q = q.order("published_at", { ascending: false });

    return q.range(from, to);
  };

  const { data } = await readPostsWithParentPage(read, RATED_LIST_POST_PLAIN_COLUMNS);
  const fetched = (data ?? []) as unknown as PostRow[];
  const rows = idOrder
    ? inIdOrder(fetched, idOrder, orderBy === "random" ? 0 : offset, limit)
    : fetched;

  const missingAuthorIds = Array.from(
    new Set(rows.map((r) => r.author_id).filter((x): x is string => !!x)),
  ).filter((id) => !authorById.has(id));
  if (missingAuthorIds.length) {
    const { data: profs } = await supabase
      .from("profiles_public")
      .select(RATED_LIST_PROFILE_COLUMNS)
      .in("id", missingAuthorIds);
    for (const p of (profs ?? []) as ProfileRow[]) {
      if (p.id && p.display_name) authorById.set(p.id, p);
    }
  }

  return rows.map((r) => {
    const profile = r.author_id ? authorById.get(r.author_id) : undefined;
    // Adres kanoniczny z rodzica osadzonego w wierszu; bez niego `/post/<slug>`.
    // Policzony TU, w zapytaniu: jedzie w stanie odwodnionym, więc HTML serwera
    // i strona po hydratacji mają ten sam odnośnik.
    const href = postHref(r);
    return {
      id: r.id,
      title: (lang === "pl" ? r.title_pl : r.title_en) || r.title_pl,
      excerpt: (lang === "pl" ? r.excerpt_pl : r.excerpt_en) || r.excerpt_pl || "",
      author: profile?.display_name || "",
      authorAvatar: profile?.avatar_url || undefined,
      authorHref: href,
      // Wpisy nie maja oceny w bazie - patrz `showRating` w widoku.
      rating: 0,
      href,
      date: r.published_at || "",
      format: r.post_format || "standard",
    };
  });
}

/**
 * JEDNE `queryOptions` czytane i przez widok, i przez rejestr prefetchu SSR.
 *
 * `lang` NALEŻY do klucza: `queryFn` sortuje po `title_${lang}` i wpieka
 * zlokalizowany tytuł/zajawkę w cache'owane wiersze. Bez języka w kluczu
 * przełączenie PL/EN oddawało poprzedni język aż do wygaśnięcia świeżości
 * (regresja przypięta w `widget-view/__tests__/ratedListRegressions.test.tsx`).
 *
 * Bez `throw` na błędzie - dokładnie jak w widoku: pusta lista jest poprawnym
 * stanem, a rzucenie zamieniłoby brak wpisów w błąd całej sekcji.
 */
export function ratedListQueryOptions(c: WidgetContent, lang: Lang) {
  const input = ratedListInput(c, lang);
  return queryOptions({
    // Korzeń z WIDGET_QUERY_ROOTS - ten sam literał zasila zbiór inwalidacji
    // live (LIVE_INVALIDATED_ROOTS), więc publikacja wpisu odświeża ten widget.
    queryKey: [WIDGET_QUERY_ROOTS.ratedList, input] as const,
    staleTime: RATED_LIST_STALE_MS,
    queryFn: (): Promise<RatedListItem[]> => fetchRatedListItems(input),
  });
}
