// Publiczna wyszukiwarka premium: /search?q=...&tab=&match=&scope=&type=&org=...
// Sekcje wyników (Wszystko / Tytuły / Rodzaje treści / Tematyka / Osoby
// i organizacje), tryby zaawansowane (dopasowanie all/any/phrase, zakres
// wszędzie/tytuły, składnia "fraza" i -wykluczenie), fasety, chipy aktywnych
// filtrów, autosuggest w czterech premium kubełkach, tolerancja literówek
// (fuzzy w RPC), polska fleksja i zapisane wyszukiwania. Cały stan mieszka
// w URL (zapisywalny / do udostępnienia).
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArchiveSkeleton } from "@/components/archive/ArchiveSkeleton";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { useQuery } from "@tanstack/react-query";
import {
  parseSearchParams,
  searchParamsSchema,
  SEARCH_SORTS,
  type SearchInput,
} from "@/lib/search/searchParams";
import { useState, useEffect, useRef, useMemo, useCallback, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import {
  Search as SearchIcon,
  X,
  SlidersHorizontal,
  ChevronDown,
  CalendarIcon,
  Mic,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { format, parseISO } from "date-fns";
import { pl, enGB } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { ArchivePostList } from "@/components/archive/ArchivePostList";
import { FooterSlideup } from "@/components/ads/FooterSlideup";
import { useInFeedAds } from "@/components/ads/useInFeedAds";
import { SearchSnippet } from "@/components/search/SearchSnippet";
import { SearchFacetPanel } from "@/components/search/SearchFacetPanel";
import { ActiveFilterChips } from "@/components/search/ActiveFilterChips";
import { SearchAutosuggest, RecentSearchesList } from "@/components/search/SearchAutosuggest";
import { SavedSearchesPanel } from "@/components/search/SavedSearchesPanel";
import { AdvancedSearchPanel } from "@/components/search/AdvancedSearchPanel";
import { SearchSectionTabs } from "@/components/search/SearchSectionTabs";
import { PeopleOrgResults, PeopleOrgStrip } from "@/components/search/PeopleOrgResults";
import { TermExplorer } from "@/components/search/TermExplorer";
import { AppLink } from "@/components/atoms/AppLink";
import { supabase } from "@/integrations/supabase/client";
import {
  searchQueryOptions,
  searchAutosuggestQueryOptions,
  searchPeopleOrgsQueryOptions,
  searchEnabled,
  SEARCH_LIMIT_MAX,
  SEARCH_PAGE_SIZE,
  type FacetDim,
  type SearchFilters,
  type SearchResultItem,
  type SearchSort,
  type AutosuggestItem,
} from "@/lib/queries/archives";
import {
  urlToFilters,
  collectLabels,
  hasAnyFilter,
  orderSuggestions,
  bucketSuggestions,
  visibleSuggestionIndices,
  stepSuggestion,
  AUTOSUGGEST_LISTBOX_ID,
  autosuggestOptionId,
  searchHref,
  suggestionHref,
  type SearchTab,
  type SearchUrl,
  type SuggestTab,
} from "@/lib/search/facetModel";
import { activeLang } from "@/lib/seo/head";
import { getRequestUrl } from "@/lib/seo/request";
import { buildContentHead } from "@/lib/seo/meta";
import { ensureI18n as ensureSearchI18n } from "@/lib/i18n-search";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useVoiceSearch } from "@/lib/search/useVoiceSearch";
import { trackMetaSearch } from "@/lib/analytics/metaPixelEvents";
import { VoiceListeningIndicator } from "@/components/voice/VoiceListeningIndicator";
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
} from "@/lib/search/recentSearches";
import { revealRow } from "@/lib/search/revealRow";

interface DateFilterPickerProps {
  label: string;
  value: string | undefined;
  placeholder: string;
  onSelect: (date: Date | undefined) => void;
  lang: string;
}

function DateFilterPicker({ label, value, placeholder, onSelect, lang }: DateFilterPickerProps) {
  const date = value ? parseISO(value) : undefined;
  const locale = lang === "pl" ? pl : enGB;

  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-muted-foreground">{label}</span>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "flex h-9 w-full items-center justify-between rounded-[6px] border border-input bg-transparent px-3 py-1 text-xs shadow-sm transition-colors",
              "hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              !date && "text-muted-foreground",
            )}
          >
            <span className="truncate">
              {date ? format(date, "d MMM yyyy", { locale }) : placeholder}
            </span>
            <CalendarIcon className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={date}
            onSelect={onSelect}
            autoFocus
            locale={locale}
            className="pointer-events-auto p-3"
          />
        </PopoverContent>
      </Popover>
    </label>
  );
}

// Wymiary eksplorowane w zakładkach "Rodzaje treści" i "Tematyka".
const TYPES_DIMS: readonly FacetDim[] = ["pub_type", "format", "access", "lang"] as const;
const TOPICS_DIMS: readonly FacetDim[] = [
  "topic",
  "region",
  "category",
  "project",
  "series",
] as const;

export const Route = createFileRoute("/search")({
  validateSearch: (s: Record<string, unknown>): SearchInput => parseSearchParams(s),

  head: () => {
    // Route through buildContentHead so /search emits the canonical + hreflang
    // (x-default / pl / en) cluster like the other public routes.
    const url = getRequestUrl() || "/search";
    const lang = activeLang(url);
    return buildContentHead({
      url,
      lang,
      type: "website",
      title: lang === "en" ? "Search" : "Szukaj",
      description: lang === "en" ? "Article search" : "Wyszukiwarka wpisów",
    });
  },
  component: SearchPage,
  pendingComponent: () => <ArchiveSkeleton />,
});

function SearchPage() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  ensureSearchI18n();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { t, i18n } = useTranslation();
  const lang: "pl" | "en" = i18n.language === "en" ? "en" : "pl";
  const [draft, setDraft] = useState(search.q);

  useEffect(() => {
    setDraft(search.q);
  }, [search.q]);

  const url = search as SearchUrl;
  const tab: SearchTab = search.tab ?? "all";
  const filters: SearchFilters = useMemo(() => urlToFilters(url), [url]);

  // Reklamy in-feed między wynikami (typ strony: "search").
  const inFeed = useInFeedAds("search");

  // Panel trybów zaawansowanych: otwarty, gdy dowolny tryb jest aktywny
  // albo przyszliśmy deep-linkiem adv=1 (stopka widgetu w nagłówku).
  const [advOpen, setAdvOpen] = useState(!!(url.match || url.scope) || search.adv === "1");

  // "load more" rośnie przez _limit od początku zbioru (offset 0). Stronicowanie
  // po `_offset` ma wyłącznie biblioteka /publications (tryb `page` w
  // `searchQueryOptions`). Okno jest kluczowane pełnym zestawem filtrów: każda
  // zmiana wraca na pierwszą stronę.
  const filterKey = JSON.stringify(filters);
  const [paging, setPaging] = useState({ key: filterKey, limit: SEARCH_PAGE_SIZE });
  const limit = paging.key === filterKey ? paging.limit : SEARCH_PAGE_SIZE;

  const enabled = searchEnabled(filters);
  const qTrimmed = filters.q.trim();

  const { data, isFetching, isError } = useQuery({
    ...searchQueryOptions(filters, limit),
    placeholderData: (prev) => prev,
  });

  // Meta: wyszukiwanie w witrynie - jedno zdarzenie na ustaloną frazę, bez frazy.
  useEffect(() => {
    if (!enabled || isFetching || isError || qTrimmed.length < 2) return;
    trackMetaSearch(qTrimmed, "search_page");
  }, [enabled, isFetching, isError, qTrimmed]);

  // Osoby i organizacje: pełna sekcja w zakładce "people" (także tryb
  // przeglądania bez frazy) + kompaktowy pasek nad wynikami "Wszystko".
  const peopleLimit = tab === "people" ? 60 : 6;
  const peopleQuery = useQuery({
    ...searchPeopleOrgsQueryOptions(qTrimmed, peopleLimit),
    enabled: tab === "people" || (tab === "all" && qTrimmed.length >= 2),
    placeholderData: (prev) => prev,
  });
  const peopleItems = peopleQuery.data ?? [];

  const posts = data?.posts ?? [];
  const facets = data?.facets ?? [];
  const total = data?.total ?? 0;
  const fuzzy = data?.fuzzy ?? false;
  const canLoadMore = posts.length < total && limit < SEARCH_LIMIT_MAX;

  // Liczniki zakładek: tanie i uczciwe - wyniki na aktywnej zakładce wpisów,
  // liczności termów z faset, osoby/organizacje po załadowaniu sekcji.
  const tabCounts = useMemo(() => {
    const counts: Partial<Record<SearchTab, number>> = {};
    if (data) {
      if (tab === "all") counts.all = total;
      if (tab === "titles") counts.titles = total;
      counts.types = data.facets.filter((f) =>
        (TYPES_DIMS as readonly string[]).includes(f.dim),
      ).length;
      counts.topics = data.facets.filter((f) =>
        (TOPICS_DIMS as readonly string[]).includes(f.dim),
      ).length;
    }
    if (peopleQuery.data) counts.people = peopleQuery.data.length;
    return counts;
  }, [data, peopleQuery.data, tab, total]);

  // Cache etykiet id→nazwa (dla chipów odpornych na zerową liczność). Merge w
  // trakcie renderu jest idempotentny, więc ref jest tu bezpieczny.
  const labelCacheRef = useRef<Record<string, string>>({});
  labelCacheRef.current = collectLabels(facets, lang, labelCacheRef.current);

  // ---- Autosuggest -------------------------------------------------------
  const [sugOpen, setSugOpen] = useState(false);
  const [sugIndex, setSugIndex] = useState(-1);
  // Zakładka kubełka mega-boxa. Mieszka TU, a nie w autosuggeście, bo strzałki
  // i Enter muszą chodzić wyłącznie po wierszach, które zakładka pokazuje.
  const [sugTab, setSugTab] = useState<SuggestTab>("all");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  // Debounce jak w widgecie nagłówka: RPC podpowiedzi strzela po pauzie w
  // pisaniu, nie na każde naciśnięcie klawisza.
  const suggestQ = useDebouncedValue(draft.trim(), 200);
  const { data: sugRaw } = useQuery({
    ...searchAutosuggestQueryOptions(suggestQ, 8),
    enabled: sugOpen && suggestQ.length >= 2,
  });
  const suggestions = useMemo(() => orderSuggestions(sugRaw ?? []), [sugRaw]);
  const showSuggest = sugOpen && suggestions.length > 0 && suggestQ.length >= 2;
  // Numeracja opcji wspólna z renderem (`flat[i].index === i`) i indeksy
  // wierszy, które bieżąca zakładka faktycznie pokazuje.
  const flatSuggestions = useMemo(() => bucketSuggestions(suggestions), [suggestions]);
  const visibleSug = useMemo(
    () => visibleSuggestionIndices(suggestions, sugTab),
    [suggestions, sugTab],
  );
  const activeSug = showSuggest && visibleSug.includes(sugIndex) ? sugIndex : -1;
  useEffect(() => {
    if (activeSug >= 0) revealRow(autosuggestOptionId(activeSug));
  }, [activeSug]);

  useEffect(() => {
    setSugIndex(-1);
  }, [suggestQ]);

  // Zamknięty popover wraca przy następnym otwarciu do „wszystko" - tak jak
  // wtedy, gdy zakładka żyła w odmontowywanym komponencie listy.
  useEffect(() => {
    if (!showSuggest) setSugTab("all");
  }, [showSuggest]);

  const pickSugTab = (next: SuggestTab) => {
    setSugTab(next);
    setSugIndex(-1);
  };

  // Popover zamyka KLIK POZA formularzem, a NIE utrata fokusu przez input.
  //
  // Zamykanie na `onBlur` wiązało życie listy z fokusem, a domyślną akcją
  // `mousedown` jest przeniesienie fokusu na kotwicę pod kursorem - więc każdy
  // gest, którego nie da się (albo nie wolno) zdusić przez `preventDefault`,
  // odmontowywał wiersz MIĘDZY `mousedown` a `mouseup`. Zmierzone w Chromium:
  // środkowym przyciskiem nie otwierała się nowa karta (nie dochodził
  // `auxclick`), a prawy przycisk pokazywał menu STRONY zamiast menu linku.
  // Ten sam wzorzec (klik poza obudową) działa w widgecie nagłówka -
  // `SearchButtonWidget`.
  const formRef = useRef<HTMLFormElement | null>(null);
  useEffect(() => {
    if (!sugOpen) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (formRef.current && !formRef.current.contains(e.target as Node)) setSugOpen(false);
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [sugOpen]);

  // Klawiatura: Tab poza formularz też musi zamknąć listę - `mousedown` wtedy
  // nie pada, a otwarty popover zasłaniałby treść i zostawiał `aria-expanded`
  // na `true`, mimo że fokus jest już gdzie indziej.
  //
  // Zamykamy WYŁĄCZNIE przy przejściu fokusu na konkretny element poza
  // formularzem. Gdy `relatedTarget` jest pusty (klik w tło, utrata fokusu
  // okna, a także klik w padding popovera albo pasek przewijania), listę
  // zostawiamy: te przypadki obsługuje `mousedown` powyżej i to on decyduje,
  // czy klik padł poza formularzem. Wiersz i przyciski kubełków są WEWNĄTRZ
  // formularza, więc fokus przeniesiony na nie przez środkowy lub prawy
  // przycisk myszy nie zamyka listy.
  const onFormFocusOut = (e: React.FocusEvent<HTMLFormElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && !e.currentTarget.contains(next)) setSugOpen(false);
  };

  // ---- Ostatnie wyszukiwania (localStorage, jak w overlayu/widgecie) ------
  // Stan ładowany w efekcie: SSR nie widzi localStorage, a hydratacja musi
  // zgadzać się z HTML-em serwera.
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    setRecent(getRecentSearches());
  }, []);
  const rememberSearch = (phrase: string) => {
    addRecentSearch(phrase);
    setRecent(getRecentSearches());
  };

  const applyPatch = (patch: Partial<SearchUrl>) => {
    navigate({ search: (s: SearchInput) => ({ ...s, ...patch }) as SearchInput });
  };

  const setTab = (next: SearchTab) => {
    applyPatch({ tab: next === "all" ? undefined : next });
  };

  const submitPhrase = (phrase: string) => {
    setSugOpen(false);
    rememberSearch(phrase);
    navigate({ search: (s: SearchInput) => ({ ...s, q: phrase }) });
  };

  // ---- Dyktowanie frazy (Web Speech API; przycisk znika bez wsparcia) -----
  const voice = useVoiceSearch({
    lang,
    onText: (text) => setDraft(text),
    onFinal: (text) => submitPhrase(text),
  });

  // JEDEN cel podpowiedzi dla myszy i klawiatury. Scalony z bieżącym adresem,
  // więc wybór nie kasuje zakładki, sortowania ani pozostałych faset, a
  // etykieta termu wraca do pola frazy (`phrase`) - żeby to, co widać
  // w inpucie, odpowiadało temu, co filtruje wyniki (bez tego input czyścił
  // się do pustego stringa, a lista pokazywała wszystkich).
  const suggestHref = useCallback(
    (item: AutosuggestItem) => suggestionHref(item, { lang, base: url, phrase: true }),
    [lang, url],
  );

  // Wybór podpowiedzi to WYŁĄCZNIE księgowość stanu. Nawiguje `href` wiersza
  // (AppLink) albo - pod Enterem - `navigate` poniżej; oba czytają ten sam
  // `suggestHref`, więc nie mogą się rozjechać ani zadziałać dwa razy.
  const pickSuggestion = (item: AutosuggestItem) => {
    setSugOpen(false);
    rememberSearch(draft);
    const [path, qs = ""] = suggestHref(item).split("?");
    if (path !== "/search") return;
    // Zostajemy na /search: przepisz pole frazy od razu, bez mignięcia starym
    // tekstem do czasu, aż `useEffect` zsynchronizuje je z adresem.
    const q = new URLSearchParams(qs).get("q");
    if (q) setDraft(q);
  };

  const onInputKeyDown = (e: React.KeyboardEvent) => {
    if (!showSuggest) {
      // Pole przestało być `type="search"`, więc natywne czyszczenie Escape'em
      // (Chromium/WebKit) odtwarzamy jawnie, jak w APG combobox: przy otwartej
      // liście Escape tylko ją zamyka, przy zamkniętej - czyści frazę.
      if (e.key === "Escape" && draft && !e.nativeEvent.isComposing) setDraft("");
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSugIndex((i) => stepSuggestion(visibleSug, i, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSugIndex((i) => stepSuggestion(visibleSug, i, -1));
    } else if (e.key === "Enter" && activeSug >= 0) {
      e.preventDefault();
      const item = flatSuggestions[activeSug].item;
      pickSuggestion(item);
      // href-owa nawigacja (jak AppLink): dowolna ścieżka splat bez
      // typowanych params trasy.
      navigate({ href: suggestHref(item) } as never);
    } else if (e.key === "Escape") {
      setSugOpen(false);
    }
  };

  // ---- Did-you-mean (trgm nad tytułami) - tylko przy prawdziwym zerze ------
  const suggest = useQuery({
    queryKey: ["public", "search-suggest", filters.q] as const,
    enabled: enabled && !isFetching && posts.length === 0 && filters.q.trim().length >= 2,
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const { data: rows } = await supabase.rpc("search_suggest", {
          _q: filters.q.trim(),
          _limit: 5,
        });
        return rows ?? [];
      } catch {
        return [];
      }
    },
  });

  // Popularne frazy - podpowiedź w stanie pustym (brak frazy i filtrów).
  const popular = useQuery({
    queryKey: ["public", "popular-searches"] as const,
    enabled: !enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      try {
        const { data: rows } = await supabase.rpc("popular_searches", { _days: 30, _limit: 6 });
        return rows ?? [];
      } catch {
        return [];
      }
    },
  });

  const snippetFor = (p: SearchResultItem) => {
    const raw = lang === "en" ? p.headline_en || p.headline_pl : p.headline_pl || p.headline_en;
    if (!raw || !raw.includes("[[[")) return undefined;
    return <SearchSnippet text={raw} />;
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    submitPhrase(draft);
  };

  const clearAll = () =>
    navigate({ search: (s: SearchInput) => ({ q: s.q, tab: s.tab }) as SearchInput });

  const anyFilter = hasAnyFilter(url);
  const showPostTabs = tab === "all" || tab === "titles";

  // Sekcja wpisów (Wszystko / Tytuły): fasety + lista wyników.
  const postResults = (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-8">
      <aside className="space-y-5">
        <header className="flex items-center justify-between">
          <h2 className="text-sm font-semibold flex items-center gap-1.5">
            <SlidersHorizontal className="w-4 h-4" />
            {t("search.filters")}
          </h2>
          {anyFilter && (
            <button
              onClick={clearAll}
              className="text-xs text-brand-ink inline-flex items-center gap-1 hover:underline"
            >
              <X className="w-3 h-3" />
              {t("search.clear_all")}
            </button>
          )}
        </header>

        <div>
          <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
            {t("search.date")}
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <DateFilterPicker
              label={t("search.date_from")}
              value={search.from}
              placeholder={t("search.date_from_placeholder")}
              onSelect={(date) =>
                applyPatch({
                  from: date ? format(date, "yyyy-MM-dd") : undefined,
                  year: undefined,
                })
              }
              lang={i18n.language}
            />
            <DateFilterPicker
              label={t("search.date_to")}
              value={search.to}
              placeholder={t("search.date_to_placeholder")}
              onSelect={(date) =>
                applyPatch({
                  to: date ? format(date, "yyyy-MM-dd") : undefined,
                  year: undefined,
                })
              }
              lang={i18n.language}
            />
          </div>
        </div>

        <SearchFacetPanel facets={facets} url={url} lang={lang} onChange={applyPatch} />

        <div className="pt-4 border-t border-border">
          <SavedSearchesPanel
            current={url}
            canSave={enabled}
            entity="posts"
            // Snapshot z bazy jest nieufany (jsonb, mógł powstać w starszej
            // wersji modelu), więc przechodzi przez ten sam walidator, co URL.
            onApply={(params) => navigate({ search: () => searchParamsSchema.parse(params) })}
          />
        </div>
      </aside>

      <section>
        {isError ? (
          <p className="text-sm text-destructive mb-4">{t("search.error")}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {isFetching ? t("search.searching") : t("search.results_count", { count: total })}
              </p>
              <div
                className="inline-flex rounded-lg border border-border p-0.5 text-xs"
                role="group"
                aria-label={t("search.sort.label")}
              >
                {SEARCH_SORTS.map((s) => {
                  const active = (search.sort ?? "relevance") === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        applyPatch({
                          sort: s === "relevance" ? undefined : (s as SearchSort),
                        })
                      }
                      className={`px-2.5 py-1 rounded-md transition ${
                        active
                          ? "bg-brand text-brand-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {t(`search.sort.${s}`)}
                    </button>
                  );
                })}
              </div>
            </div>

            {anyFilter && (
              <div className="mb-4">
                <ActiveFilterChips
                  url={url}
                  facets={facets}
                  labelCache={labelCacheRef.current}
                  lang={lang}
                  onChange={applyPatch}
                />
              </div>
            )}

            {fuzzy && (
              <p className="mb-4 text-xs text-muted-foreground rounded-md bg-muted/40 border border-border px-3 py-2">
                {t("search.fuzzy_note")}
              </p>
            )}

            {tab === "all" && peopleItems.length > 0 && (
              <div className="mb-6">
                <PeopleOrgStrip items={peopleItems} lang={lang} onSeeAll={() => setTab("people")} />
              </div>
            )}

            {data && (
              <ArchivePostList
                posts={posts}
                lang={lang}
                emptyText={t("search.empty")}
                getExcerptOverride={(p) => snippetFor(p as SearchResultItem)}
                titleClassName="text-base"
                gridClassName="grid gap-6 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
                renderAfterCard={inFeed}
              />
            )}

            {!isFetching && posts.length === 0 && (suggest.data?.length ?? 0) > 0 && (
              <div className="mt-6">
                <p className="text-sm font-medium mb-2">{t("search.didYouMean")}</p>
                <ul className="space-y-1.5">
                  {(suggest.data ?? []).map((s) => {
                    // JEDEN tytuł dla etykiety i adresu. Adres brał `title_pl`
                    // bez zapasu, więc wpis bez polskiego tytułu pokazywał
                    // angielski, a prowadził pod pustą frazę (`/search?q=`).
                    const title =
                      (lang === "en" ? s.title_en || s.title_pl : s.title_pl || s.title_en) ?? "";
                    return (
                      <li key={s.id}>
                        <AppLink
                          href={searchHref({ q: title })}
                          className="text-sm text-brand-ink hover:underline"
                        >
                          {title}
                        </AppLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {canLoadMore && (
              <div className="flex justify-center pt-6">
                <Button
                  variant="outline"
                  disabled={isFetching}
                  onClick={() =>
                    setPaging({
                      key: filterKey,
                      limit: Math.min(limit + SEARCH_PAGE_SIZE, SEARCH_LIMIT_MAX),
                    })
                  }
                >
                  {isFetching ? t("common.loading") : t("common.loadMore")}
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );

  // Zakładki eksploracyjne: Rodzaje treści / Tematyka.
  const explorerResults = (dims: readonly FacetDim[]) => (
    <TermExplorer facets={facets} dims={dims} lang={lang} onChange={applyPatch} />
  );

  // Sekcja "Osoby i organizacje": działa też bez frazy (tryb przeglądania).
  const peopleResults = (
    <div className="space-y-4">
      {qTrimmed.length < 2 && (
        <p className="text-sm text-muted-foreground">{t("search.people.browse_hint")}</p>
      )}
      {peopleQuery.isFetching && peopleItems.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-border/60 bg-muted/40 animate-pulse"
            />
          ))}
        </div>
      ) : peopleItems.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          {t("search.people.empty")}
        </p>
      ) : (
        <PeopleOrgResults items={peopleItems} lang={lang} />
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <div className="flex-1 max-w-page-[1600px] w-full mx-auto px-4 lg:px-8 py-10">
        <Breadcrumbs items={[{ label: t("search.title") }]} />
        <header className="mb-6">
          <h1 className="font-display text-3xl lg:text-5xl tracking-tight mb-2">
            {t("search.title")}
          </h1>
          <p className="text-sm text-muted-foreground max-w-2xl">{t("search.hero_sub")}</p>
        </header>

        <form
          ref={formRef}
          onBlur={onFormFocusOut}
          onSubmit={submit}
          className="search-page-form relative z-40 mb-2"
          role="search"
        >
          <div className="input-group" style={{ "--field-end": "84px" } as CSSProperties}>
            {/* `type="text"`: rola `combobox` jest niedozwolona na `type="search"`
                bez `list` (ARIA in HTML); Escape obsługuje `onInputKeyDown`. */}
            <input
              type="text"
              ref={searchInputRef}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setSugOpen(true);
              }}
              onFocus={() => setSugOpen(true)}
              onKeyDown={onInputKeyDown}
              placeholder=" "
              aria-label={t("search.placeholder")}
              className="input"
              name="site_search_query"
              autoComplete="one-time-code"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              inputMode="search"
              enterKeyHint="search"
              data-mobile-search-input=""
              data-1p-ignore="true"
              data-lpignore="true"
              data-bwignore="true"
              data-form-type="other"
              autoFocus
              role="combobox"
              aria-expanded={showSuggest}
              aria-controls={AUTOSUGGEST_LISTBOX_ID}
              aria-autocomplete="list"
              aria-activedescendant={activeSug >= 0 ? autosuggestOptionId(activeSug) : undefined}
            />
            <label className="user-label">{t("search.placeholder")}</label>
            <div className="absolute right-3 top-0 flex h-full items-center gap-2">
              <button
                type="submit"
                aria-label={t("search.submit")}
                title={t("search.submit")}
                className="flex h-6 w-6 shrink-0 items-center justify-center transition-colors"
              >
                <SearchIcon className="h-[16px] w-[16px]" aria-hidden />
              </button>
              {voice.supported && (
                <>
                  <span aria-hidden className="h-5 w-px shrink-0 bg-border/60" />
                  <button
                    type="button"
                    onClick={voice.toggle}
                    aria-pressed={voice.listening}
                    aria-label={voice.listening ? t("search.voice_stop") : t("search.voice")}
                    title={voice.listening ? t("search.voice_stop") : t("search.voice")}
                    className="flex h-6 min-w-6 shrink-0 items-center justify-center transition-colors"
                  >
                    {voice.listening ? (
                      <VoiceListeningIndicator />
                    ) : (
                      <Mic className="h-[16px] w-[16px]" aria-hidden />
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
          {showSuggest && (
            <SearchAutosuggest
              items={suggestions}
              activeIndex={activeSug}
              lang={lang}
              tab={sugTab}
              onTabChange={pickSugTab}
              onPick={pickSuggestion}
              hrefFor={suggestHref}
              query={draft}
              inputRef={searchInputRef}
              onSetQuery={(next) => setDraft(next)}
              onSubmitPhrase={(phrase) => submitPhrase(phrase)}
            />
          )}
          <style
            dangerouslySetInnerHTML={{
              __html: `
                .search-page-form .input-group > .user-label {
                  color: color-mix(in oklab, var(--muted-foreground) 65%, transparent);
                  font-size: 0.8125rem;
                }
                .search-page-form button svg {
                  color: color-mix(in oklab, var(--muted-foreground) 60%, transparent);
                  transition: color 150ms ease;
                }
                .search-page-form button:hover svg { color: var(--foreground); }
                .search-page-form .input-group > .input:focus ~ .user-label,
                .search-page-form .input-group > .input:not(:placeholder-shown) ~ .user-label {
                  top: 50%;
                  transform: translateY(-50%) scale(0.75);
                  background: transparent;
                  padding: 0;
                  opacity: 0;
                }
                .search-page-form .input-group > .input:focus {
                  box-shadow: 0 0 0 2px color-mix(in oklab, var(--ring) 18%, transparent);
                }
              `,
            }}
          />
        </form>

        <div className="mb-4">
          <button
            type="button"
            onClick={() => setAdvOpen((o) => !o)}
            aria-expanded={advOpen}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-brand hover:underline"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden />
            {t("search.adv.toggle")}
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${advOpen ? "rotate-180" : ""}`}
              aria-hidden
            />
          </button>
          {advOpen && (
            <div className="mt-3">
              <AdvancedSearchPanel url={url} onChange={applyPatch} />
            </div>
          )}
        </div>

        <div className="mb-6">
          <SearchSectionTabs active={tab} counts={tabCounts} onPick={setTab} />
        </div>

        {tab === "people" ? (
          peopleResults
        ) : !enabled ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t("search.min_chars")}</p>
            {recent.length > 0 && (
              <RecentSearchesList
                items={recent}
                lang={lang}
                onPick={(term) => {
                  // Nawigację robi `href` wiersza - tu tylko księgowość.
                  setSugOpen(false);
                  setDraft(term);
                  rememberSearch(term);
                }}
                hrefFor={(term) => searchHref({ ...url, q: term })}
                onClear={() => {
                  clearRecentSearches();
                  setRecent([]);
                }}
              />
            )}
            {(popular.data?.length ?? 0) > 0 && (
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
                  {t("search.popular")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(popular.data ?? []).map((p) => (
                    <button
                      key={p.q}
                      type="button"
                      onClick={() => {
                        setDraft(p.q);
                        submitPhrase(p.q);
                      }}
                      className="rounded-[6px] border border-border bg-muted/40 px-3 py-1 text-xs text-foreground transition hover:bg-muted"
                    >
                      {p.q}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : showPostTabs ? (
          postResults
        ) : tab === "types" ? (
          explorerResults(TYPES_DIMS)
        ) : (
          explorerResults(TOPICS_DIMS)
        )}
      </div>
      <FooterSlideup pageType="search" />
    </div>
  );
}
