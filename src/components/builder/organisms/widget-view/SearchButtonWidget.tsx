// Live search widget (desktop header + builder header). Uses the shared
// `search_autosuggest` RPC (same engine as /search) and groups results into
// four premium categories: Titles, Content types, Topics, People & orgs.
// Exposes the WAI-ARIA combobox/listbox pattern with arrow-key navigation,
// recent searches, and a "view all results" link into /search.
//
// ZALEŻNOŚCI NA INTENCJĘ (P2.3, runda poprawek po dowodzie). Chunk widgetu
// jest gruntowany i hydratowany w oknie startu, więc każdy jego STATYCZNY
// import gość pobiera i ewaluuje na każdej stronie (dowód: 10/10 przebiegów).
// Dlatego dyktowanie (`useVoiceSearch` + wskaźnik nagrywania) przychodzi
// dopiero po kliknięciu mikrofonu, a model kubełków (`facetModel` -> archiwa,
// funkcje serwerowe wyszukiwania semantycznego, schemat zod parametrów)
// dopiero po otwarciu panelu albo pierwszym wpisie - patrz `cachedKit` niżej.
// Statycznie zostaje słownik `@/lib/i18n-search`: zamknięty widget renderuje
// jego napisy już w HTML serwera (etykieta pola bez `label`,
// `aria-label` lupy, `aria-label`/`title` mikrofonu, „wyczyść" przy frazie z
// `/search?q=`), a render hydratacji musi dać ten sam tekst - inaczej React 19
// odrzuca HTML serwera wyspy i renderuje ją od nowa. Słownik i tak przychodzi
// razem z chunkiem widgetu, czyli dokładnie wtedy, gdy wyspa ma się uwodnić.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useIsomorphicLayoutEffect } from "@/lib/react/useIsomorphicLayoutEffect";
import { supabase } from "@/integrations/supabase/client";
import { hasStoredAuthSession } from "@/integrations/supabase/sessionHint";
import * as LucideIcons from "@/lib/lucide-shim";
import { AppLink } from "@/components/atoms/AppLink";
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
} from "@/lib/search/recentSearches";
import type {
  useVoiceSearch as UseVoiceSearch,
  VoiceSearch,
  VoiceSearchOptions,
} from "@/lib/search/useVoiceSearch";
import type { VoiceListeningIndicator as VoiceListeningIndicatorImpl } from "@/components/voice/VoiceListeningIndicator";
import type {
  suggestBucketOf as SuggestBucketOf,
  suggestionHref as SuggestionHref,
  SUGGEST_BUCKET_ORDER as SuggestBucketOrder,
  SUGGEST_BUCKET_LABELS as SuggestBucketLabels,
  SuggestBucket,
} from "@/lib/search/facetModel";
import type { AutosuggestItem } from "@/lib/queries/archives";
import type { Lang } from "./frame";
import { StyleSink } from "@/components/theme/StyleSink";
import i18n from "@/lib/i18n";
import "@/lib/i18n-search";
import { revealRow } from "@/lib/search/revealRow";
import { SEARCH_OPERATORS, SEARCH_OPERATORS_HEADING } from "@/lib/search/searchOperators";
import { PersonPhoto } from "@/components/atoms/PersonPhoto";

/**
 * Zestaw ładowany dynamicznym importem, raz na dokument (mapa modułów i tak
 * buforuje import). Import, który nie przyszedł (sieć, nowe wdrożenie), nie
 * zostaje w pamięci: następna intencja próbuje jeszcze raz. Wewnętrzny
 * `catch` obsługuje odrzucenie, więc rozgrzewka (`void load()`) nie zostawia
 * nieobsłużonego odrzucenia - błąd zobaczy dopiero właściwe użycie.
 */
function cachedKit<T>(importKit: () => Promise<T>): () => Promise<T> {
  let request: Promise<T> | null = null;
  return () => {
    if (request) return request;
    const next = importKit();
    request = next;
    next.catch(() => {
      if (request === next) request = null;
    });
    return next;
  };
}

/** Model kubełków podpowiedzi: tylko to, czego potrzebuje lista wyników. */
interface SearchFacetKit {
  readonly suggestBucketOf: typeof SuggestBucketOf;
  readonly suggestionHref: typeof SuggestionHref;
  readonly order: typeof SuggestBucketOrder;
  readonly labels: typeof SuggestBucketLabels;
}

/** Otwarcie panelu albo pierwszy wpis; wynik czeka na niego razem z RPC. */
const loadSearchFacetKit = cachedKit(() =>
  import("@/lib/search/facetModel").then((m): SearchFacetKit => ({
    suggestBucketOf: m.suggestBucketOf,
    suggestionHref: m.suggestionHref,
    order: m.SUGGEST_BUCKET_ORDER,
    labels: m.SUGGEST_BUCKET_LABELS,
  })),
);

/** Dyktowanie: hook i wskaźnik nagrywania (chunk `VoiceListeningIndicator`). */
interface VoiceKit {
  readonly useVoiceSearch: typeof UseVoiceSearch;
  readonly VoiceListeningIndicator: typeof VoiceListeningIndicatorImpl;
}

/** Kliknięcie mikrofonu (rozgrzewka na najechaniu, fokusie i wciśnięciu). */
const loadVoiceKit = cachedKit(() =>
  Promise.all([
    import("@/lib/search/useVoiceSearch"),
    import("@/components/voice/VoiceListeningIndicator"),
  ]).then(([hook, indicator]): VoiceKit => ({
    useVoiceSearch: hook.useVoiceSearch,
    VoiceListeningIndicator: indicator.VoiceListeningIndicator,
  })),
);

/**
 * Czy pokazać mikrofon, zanim przyjdzie zestaw dyktowania. Ten sam podział co
 * efekt montażu `useVoiceSearch`: Web Speech wystarcza zawsze, a samo
 * nagrywanie tylko z sesją (serwerowe STT odpowiada anonimowi 401, więc gość
 * dostałby przycisk, który nic nie robi). Sesję rozstrzyga tu synchronicznie
 * zapisany magazyn (`hasStoredAuthSession`) zamiast `getSession()`, żeby gość
 * nie tworzył klienta SDK. Po kliknięciu rozstrzyga już sam hook.
 * Wyłącznie w przeglądarce (efekt po hydratacji).
 */
function voiceCapabilityHint(): boolean {
  const w = window as Window & {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  if (w.SpeechRecognition || w.webkitSpeechRecognition) return true;
  const canRecord =
    !!navigator.mediaDevices?.getUserMedia && typeof window.MediaRecorder !== "undefined";
  return canRecord && hasStoredAuthSession();
}

/** Stan dyktowania widziany przez pasek ikon (podzbiór `VoiceSearch`). */
type VoiceUi = Pick<VoiceSearch, "supported" | "listening" | "toggle">;

/**
 * Most do `useVoiceSearch`, montowany dopiero po pierwszym kliknięciu
 * mikrofonu (hook przychodzi z zestawem). Nic nie renderuje: przycisk
 * mikrofonu zostaje TYM SAMYM węzłem paska ikon, więc fokus z klawiatury się
 * nie gubi, a most publikuje do niego stan hooka. Kliknięcie, które zamontowało
 * most, startuje dyktowanie zaraz po montażu - jak dawny `toggle` w `onClick`.
 */
function VoiceSearchBridge({
  kit,
  lang,
  onText,
  onFinal,
  onState,
}: VoiceSearchOptions & {
  kit: VoiceKit;
  onState: (state: VoiceUi) => void;
}): null {
  const { useVoiceSearch } = kit;
  const { supported, listening, toggle } = useVoiceSearch({ lang, onText, onFinal });
  // `supported` rozstrzyga efekt montażu hooka; ten stan zmienia się w tym
  // samym przebiegu efektów, więc stan trafia do paska dopiero rozstrzygnięty
  // (bez klatki z mikrofonem schowanym przez początkowe `false` hooka).
  const [checked, setChecked] = useState(false);
  // Tryb ścisły powtarza efekty montażu - start ma być jeden.
  const startedRef = useRef(false);
  useEffect(() => {
    setChecked(true);
    if (startedRef.current) return;
    startedRef.current = true;
    toggle();
    // Wyłącznie przy montażu: start z kliknięcia, które zamontowało most.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (checked) onState({ supported, listening, toggle });
  }, [checked, supported, listening, toggle, onState]);
  return null;
}

// Arkusz STAŁY widgetu wyszukiwarki - nic w nim nie zależy od instancji.
//
// W MIEJSCU, NIE W `<head>` (P2.3). Dotąd był zasobem React 19 (`<style href
// precedence>`, `WidgetStyleSheet`): raz na dokument, hoistowany do `<head>`.
// Na zimnym izolacie widget zawieszał się jednak przy pierwszym renderze
// (leniwy chunk także na serwerze), więc w dokumencie z cache'u brzegowego
// arkusz i sam widget dojeżdżały na końcu strumienia - to było źródło
// przesunięcia wiersza nagłówka. Teraz serwer renderuje widget w pierwszej
// powłoce (`lazyWidgets.tsx`), a zasób z powłoki trafiłby do `<head>`: +2,5 KB
// blokującego parsowania przed `<body>` (`check:document-weight`,
// `headRawBytes`). Arkusz jest więc zwykłym blokiem `<style>` (liść
// `StyleSink`: `memo` po napisie, utwardzenie w miejscu renderu) PIERWSZYM
// dzieckiem korzenia widgetu - parser czyta go przed znacznikami pola, więc
// obowiązuje od pierwszej klatki, a `display: none` bloku nie zmienia układu
// kolumny flex. Kaskada jak w dokumencie zimnego izolatu i jak przed F22
// (arkusz w `<body>`, za `<head>`). Koszt: każda instancja niesie własną kopię
// (pasek czytania wpisu, szuflada mobilna po otwarciu).
//
// Objaśnienia reguł stoją tutaj, w arkuszu same reguły (każdy bajt tekstu
// jedzie w HTML każdej strony):
//  - Wymuszamy overflow: visible na całym łańcuchu przodków widgetu, żeby chip
//    floating-labela nie był przycinany przez kolumny/sekcje headera z
//    overflow: hidden. Znacznik (data-search-overflow) wypisuje już SSR
//    renderer buildera (lib/builder/searchOverflow), resztę przodków oznacza
//    efekt w widgecie po hydratacji; ta sama reguła stoi w styles.css, bo ten
//    arkusz przychodzi z leniwym chunkiem. Dawny selektor
//    ":where(*):has(.builder-search-widget)" był jedną z reguł ":has()",
//    których sama obecność w dokumencie mnożyła koszt każdego pełnego
//    przeliczenia stylu ~70x (pomiar 2026-10-02). Wiersz paska czytania ([data-
//    reading-row]) musi zachować poziomy clip.
//  - Placeholder text w kolorze jasnoszarym, spójnym z ikonami. Transition
//    dodany na transform, żeby unoszenie było animowane.
//  - Ikony jasnoszare, hover -> foreground.
//  - Builder/CMS typography has stronger inherited rules. These selectors
//    intentionally lock compact metadata and operators.
//  - Klasyczny floating label: unosi się na górną krawędź inputa.
//  - Cieńsze obramowanie w spoczynku, brak drop shadowa na focus.
//  - Bez reguł `::-webkit-search-*`: pole jest `type="text"` (combobox), więc
//    tych pseudo-elementów nie ma - reguła byłaby martwym bajtem w HTML.
const SEARCH_WIDGET_CSS = /* @nes-static-css */ `
[data-search-overflow]:not([data-reading-row]) {
  overflow: visible !important;
}
.builder-search-widget {
  position: relative;
  z-index: 40;
}
.builder-search-widget .input-group {
  overflow: visible !important;
}
.builder-search-widget input::-ms-clear,
.builder-search-widget input::-ms-reveal {
  display: none;
  width: 0;
  height: 0;
}
.builder-search-widget .input-group > .user-label {
  color: color-mix(in oklab, var(--muted-foreground) 65%, transparent);
  font-size: 0.8125rem;
  font-weight: 400;
  z-index: 50;
  transition: transform 180ms cubic-bezier(0.4, 0, 0.2, 1),
              color 180ms cubic-bezier(0.4, 0, 0.2, 1),
              background-color 180ms cubic-bezier(0.4, 0, 0.2, 1),
              padding 180ms cubic-bezier(0.4, 0, 0.2, 1);
}
.builder-search-widget button svg,
.builder-search-widget .absolute svg {
  color: color-mix(in oklab, var(--muted-foreground) 60%, transparent);
}
.builder-search-widget button:hover svg {
  color: var(--foreground);
}
.builder-search-widget .search-kind-label {
  font-family: "Red Hat Display", system-ui, sans-serif !important;
  font-size: 9px !important;
  line-height: 9px !important;
  letter-spacing: 0 !important;
}
.builder-search-widget .search-operators-heading {
  font-family: "Red Hat Display", system-ui, sans-serif !important;
  font-size: 9px !important;
  line-height: 9px !important;
  letter-spacing: 0.04em !important;
}
.builder-search-widget .search-operator-button {
  font-family: "Red Hat Display", system-ui, sans-serif !important;
  font-size: 9px !important;
  line-height: 9px !important;
  letter-spacing: 0 !important;
  min-height: 12px !important;
}
.builder-search-widget .input-group > .input:focus ~ .user-label,
.builder-search-widget .input-group > .input:not(:placeholder-shown) ~ .user-label {
  top: 0;
  transform: translateY(-50%) scale(0.78);
  background-color: var(--background);
  padding: 0 0.35em;
  color: var(--ring);
  opacity: 1;
}
.builder-search-widget .input-group > .input {
  border-width: 1px;
  border-color: color-mix(in oklab, var(--border) 80%, transparent);
}
.builder-search-widget .input-group > .input:focus {
  box-shadow: none;
  border-color: var(--ring);
}
`;

function SearchWidgetSheet() {
  return <StyleSink css={SEARCH_WIDGET_CSS} data-search-sheet="" />;
}

/** Odstęp panelu podpowiedzi od krawędzi, która by go ucięła. */
const PANEL_GAP = 8;

/**
 * Panel ma do 720 px i zaczyna się przy lewej krawędzi pola, więc przy polu po prawej
 * wychodził poza ekran. Zostaje w oknie, a w szufladzie menu i w wierszu paska czytania
 * (przycinają w poziomie) - w nich: zwęża się i przesuwa tylko o tyle, ile brakuje.
 * `min-width`, bo szuflada narzuca wszystkim potomkom `max-width: 100%`.
 */
function keepPanelInside(panel: HTMLDivElement | null) {
  if (!panel) return undefined;
  const place = () => {
    const clip =
      panel.closest("[data-mobile-drawer-scroller], [data-reading-row]") ??
      document.documentElement;
    const field = (panel.parentElement ?? panel).getBoundingClientRect();
    const start = clip.getBoundingClientRect().left + PANEL_GAP;
    const room = clip.clientWidth - 2 * PANEL_GAP;
    const width = Math.min(room, Math.max(field.width, Math.min(720, window.innerWidth * 0.94)));
    const left = Math.max(start, Math.min(field.left, start + room - width));
    panel.style.minWidth = `${width}px`;
    panel.style.left = `${left - field.left}px`;
  };
  place();
  window.addEventListener("resize", place);
  // Stopka jest osobną warstwą nad treścią strony, więc przykrywałaby panel otwarty tuż nad nią.
  const main = panel.closest("main");
  if (main) main.style.zIndex = "1";
  return () => {
    window.removeEventListener("resize", place);
    if (main) main.style.zIndex = "";
  };
}

interface BucketedItem {
  item: AutosuggestItem;
  bucket: SuggestBucket;
  index: number;
  /** Cel podpowiedzi (`suggestionHref`), wyliczony razem z kubełkiem. */
  href: string;
}

/** Podpowiedzi pogrupowane modelem kubełków; bez modelu - pusto. */
interface SuggestionGroups {
  readonly order: readonly SuggestBucket[];
  readonly labels: Readonly<Record<SuggestBucket, string>> | null;
  readonly grouped: ReadonlyMap<SuggestBucket, readonly BucketedItem[]>;
  readonly flat: readonly BucketedItem[];
}

/**
 * Pole dotyku lupy i mikrofonu: 24 × 24 px (WCAG 2.5.8, audyt Lighthouse
 * „target-size"), choć ikona ma 18 px. Dopełnienie 3 px znosi równy ujemny
 * margines, więc miejsce w układzie zostaje 18 × 18 - ikony, separator
 * i fraza w polu nie przesuwają się ani o piksel.
 */
const SEARCH_ICON_TARGET_CLASS = "-m-[3px] p-[3px]";

const NO_SUGGESTIONS: SuggestionGroups = {
  order: [],
  labels: null,
  grouped: new Map(),
  flat: [],
};

// Czysta projekcja lokalizacji routera -> fraza ?q= z /search (PL i /en); `null` poza /search.
// Wydzielona, bo czyta ja zarowno inicjalizacja stanu (synchronicznie, bez
// subskrypcji), jak i SearchUrlQSync (subskrypcja na nawigacje).
function urlQFromLocation(location: { pathname: string; search: unknown }): string | null {
  const path = location.pathname || "";
  if (!/(^|\/)search(\/?$|\?)/.test(path) && !path.endsWith("/search")) return null;
  const sp = location.search as Record<string, unknown> | undefined;
  return sp && typeof sp.q === "string" ? sp.q : "";
}

/**
 * Most subskrypcji routera renderowany TYLKO, gdy RouterProvider istnieje.
 * Dzieki temu hook useRouterState nigdy nie odpala bez kontekstu (render w
 * testach jednostkowych / poza aplikacja), a widget degraduje do zwyklego
 * pola wyszukiwania zamiast sie wywracac. Wzorzec "hook w dziecku" zamiast
 * warunkowego hooka - zgodny z rules-of-hooks.
 */
function SearchUrlQSync({ onAddress }: { onAddress: (path: string, q: string | null) => void }) {
  const location = useRouterState({ select: (s) => s.location });
  const { pathname } = location;
  const urlQ = urlQFromLocation(location);
  useEffect(() => {
    onAddress(pathname, urlQ);
  }, [pathname, urlQ, onAddress]);
  return null;
}

export function SearchButtonWidget({
  label,
  liveResults,
  limit,
  lang,
  height,
  radius,
}: {
  label: string;
  liveResults: boolean;
  limit: number;
  lang: Lang;
  height: number;
  radius: number;
}) {
  // warn:false - poza RouterProvider (testy jednostkowe, render izolowany)
  // router jest undefined, a widget dziala jako zwykle pole wyszukiwania;
  // synchronizacja ?q= i nawigacja SPA wlaczaja sie tylko z routerem.
  const router = useRouter({ warn: false });
  // Sync the header search bar with /search?q=... so header and page never
  // disagree. The subscription lives in <SearchUrlQSync> (rendered only with
  // a router); the initial value is read synchronously to avoid a first-frame
  // flash of an empty input on /search.
  const [address, setAddress] = useState(() => {
    // Optional chaining az do location: poza aplikacja router bywa nie tylko
    // nieobecny, ale i CZESCIOWY (testy mockuja useRouter samym navigate).
    const location = router?.state?.location;
    return { path: location?.pathname, q: location ? urlQFromLocation(location) : null };
  });
  const onAddress = useCallback((path: string, q: string | null) => {
    setAddress((prev) => (prev.path === path && prev.q === q ? prev : { path, q }));
  }, []);
  const [q, setQ] = useState(address.q ?? "");
  const [items, setItems] = useState<AutosuggestItem[]>([]);
  // Model kubełków (zestaw na intencję) - ustawiany razem z pierwszymi
  // wynikami, więc `items` nigdy nie czekają na niego w renderze.
  const [facets, setFacets] = useState<SearchFacetKit | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  // "closed": Escape zamknął sam panel, a pole nadal ma fokus i wpisaną frazę.
  const [focused, setFocused] = useState<boolean | "closed">(false);
  const [active, setActive] = useState(-1);
  const [pickedTab, setTab] = useState<SuggestBucket | "all">("all");
  // Ostatnie wyszukiwania (localStorage) - pokazywane po fokusie przy pustym
  // polu, odświeżane przy każdym otwarciu popovera.
  const [recent, setRecent] = useState<string[]>([]);
  // Avatary autorów dociągane batch-em z profiles_public - pokazywane
  // w wierszach osób/organizacji jak w /messages i na kartach eksperta.
  const [authorAvatars, setAuthorAvatars] = useState<Record<string, string | null>>({});
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reqIdRef = useRef(0);

  // Przodkowie widgetu dostają znacznik `data-search-overflow`, którym arkusz
  // SEARCH_WIDGET_CSS zdejmuje im `overflow: hidden` (popover wyszukiwarki jest
  // szerszy niż pole i wyjeżdża poza kolumnę nagłówka). Robił to selektor
  // `:where(*):has(.builder-search-widget)`, ale sama OBECNOŚĆ reguły `:has()`
  // w dokumencie podnosiła koszt KAŻDEGO pełnego przeliczenia stylu z ~0,5 ms
  // do ~35 ms (desktop, 1x CPU, 1260 elementów; przy 4x CPU telefonu ~300 ms),
  // a strona główna robi po hydratacji kilkanaście takich przeliczeń
  // (pomiar 2026-10-02, docs/performance). Pomijamy wiersz paska czytania
  // ([data-reading-row]) - on MUSI przycinać w poziomie (horizontalPanGuard).
  // Opakowania buildera (sekcja, kontener, wiersz, slot, ramka widgetu) dostają
  // znacznik już w HTML-u SSR (`@/lib/builder/searchOverflow`) - bez niego
  // pierwsza klatka ucinała pływającą etykietę i obwódkę fokusu. Te znaczniki
  // należą do renderera: zdejmuje je zwykły render, gdy wyszukiwarka przestaje
  // się renderować (zakładka, urządzenie, dostęp). Ten efekt domyka przodków
  // spoza renderera, których SSR nie zna; jego znaczniki zostają po
  // odmontowaniu - atrybutu na cudzym przodku nikt inny nie zdejmie.
  // Stop before the drawer's scroll root: removing its overflow disables
  // native scrolling and also releases the panel's clipping boundary.
  useEffect(() => {
    let el = wrapRef.current?.parentElement ?? null;
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.hasAttribute("data-mobile-drawer-scroller")) break;
      if (!el.hasAttribute("data-reading-row") && !el.hasAttribute("data-search-overflow")) {
        el.setAttribute("data-search-overflow", "");
      }
      el = el.parentElement;
    }
  }, []);
  const listboxId = useId();
  const optionId = (i: number): string => `${listboxId}-opt-${i}`;
  const t = (k: string): string => i18n.t(`search.widget.${k}`, { lng: lang }) as string;

  // Nawigacja SPA, gdy router istnieje; twarde przejscie, gdy widget renderuje
  // sie poza RouterProvider (izolowany render) - identyczny URL, pelna strona.
  const navigateToHref = (href: string): void => {
    if (router) {
      void router.navigate({ href } as never);
    } else if (typeof window !== "undefined") {
      window.location.assign(href);
    }
  };

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setFocused(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFocused(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // Mirror ?q= from /search into the header input on navigation - so header
  // and page always show the same phrase. We skip while the input is focused
  // to avoid clobbering what the user is typing, and we mirror ONLY when a
  // router location exists as the source of truth - without it (isolated
  // render) there is no URL to mirror and wiping the input would be a bug.
  // Merely leaving the field restores the phrase on the results page only;
  // elsewhere a phrase that was typed but not sent yet stays.
  const hasRouterSync = Boolean(router?.state);
  const mirrored = useRef(address);
  useEffect(() => {
    if (!hasRouterSync) return;
    const navigated = mirrored.current !== address;
    mirrored.current = address;
    const phrase = address.q ?? "";
    if (!focused && (navigated || address.q !== null) && phrase !== q) setQ(phrase);
    // `q` z tego samego renderu, bez zależności: fraza wpisana przed hydratacją zostaje.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, focused, hasRouterSync]);

  const runSearch = async (term: string) => {
    const t = term.trim();
    if (t.length < 2) {
      setItems([]);
      setSearched(false);
      return;
    }
    const reqId = ++reqIdRef.current;
    setLoading(true);
    // Model kubełków jedzie równolegle z RPC (zwykle jest już rozgrzany
    // otwarciem panelu); wyniki trafiają do stanu dopiero razem z nim.
    const facetRequest = loadSearchFacetKit();
    // Shared autosuggest RPC - splits posts, authors and taxonomy terms in
    // one round-trip; rendering groups them into 4 premium buckets below.
    const capped = Math.max(4, Math.min(limit * 2, 24));
    const { data } = await supabase.rpc("search_autosuggest", { _q: t, _limit: capped });
    if (reqId !== reqIdRef.current) return;
    let kit: SearchFacetKit;
    try {
      kit = await facetRequest;
    } catch (err) {
      // Bez modelu nie ma kubełków; następne zapytanie spróbuje jeszcze raz.
      console.warn("[search] facet model chunk failed", err);
      if (reqId === reqIdRef.current) setLoading(false);
      return;
    }
    if (reqId !== reqIdRef.current) return;
    setFacets(kit);
    setItems(
      (data ?? []).map((r) => ({
        kind: r.kind as AutosuggestItem["kind"],
        id: (r.id as string | null) ?? null,
        slug: (r.slug as string | null) ?? null,
        label_pl: (r.label_pl as string | null) ?? "",
        label_en: (r.label_en as string | null) ?? "",
        parentPageId: (r.parent_page_id as string | null) ?? null,
        score: Number(r.score ?? 0),
      })),
    );
    setActive(-1);
    setLoading(false);
    setSearched(true);
  };

  useEffect(() => {
    if (!liveResults) return;
    const h = setTimeout(() => runSearch(q), 200);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, liveResults]);

  // Batch-fetch avatarów dla autorów w bieżącym zestawie podpowiedzi.
  // Cache w stanie unika ponownych zapytań przy dopisywaniu do frazy.
  useEffect(() => {
    const ids = Array.from(
      new Set(
        items
          .filter((it) => it.kind === "author" && it.id && !(it.id in authorAvatars))
          .map((it) => it.id as string),
      ),
    );
    if (ids.length === 0) return;
    let cancelled = false;
    void (async () => {
      // Awatary są ozdobą podpowiedzi: błąd zapytania nie może wywrócić widgetu
      // ani zostawić nieobsłużonego odrzucenia (poprzednio padało tu na offline
      // i w każdym teście bez mocka `from`). Przy porażce zostają inicjały, a
      // wpisy i tak trafiają do cache'u jako `null` - bez pętli ponowień.
      let rows: { id: string; avatar_url: string | null }[] = [];
      try {
        const { data } = await supabase
          .from("profiles_public")
          .select("id, avatar_url")
          .in("id", ids);
        rows = (data ?? []) as { id: string; avatar_url: string | null }[];
      } catch (err) {
        console.warn("[search] avatar batch failed", err);
      }
      if (cancelled) return;
      const next: Record<string, string | null> = {};
      for (const id of ids) next[id] = null;
      for (const row of rows) {
        next[row.id] = row.avatar_url ?? null;
      }
      setAuthorAvatars((prev) => ({ ...prev, ...next }));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  // Dyktowanie frazy: transkrypcja płynie do pola (live results reagują same
  // przez debounce wyżej); przy wyłączonych live results finał odpala search.
  // Hook przychodzi zestawem po pierwszym kliknięciu mikrofonu (`loadVoiceKit`,
  // most `VoiceSearchBridge`). Do tego czasu o pokazaniu mikrofonu decyduje
  // sonda możliwości przeglądarki - w efekcie po hydratacji, jak dawny efekt
  // hooka (serwer i pierwsza klatka klienta widzą „nie wiadomo").
  const [voiceProbe, setVoiceProbe] = useState<boolean | null>(null);
  useEffect(() => setVoiceProbe(voiceCapabilityHint()), []);
  const [voiceKit, setVoiceKit] = useState<VoiceKit | null>(null);
  const [voice, setVoice] = useState<VoiceUi | null>(null);
  const voiceSupported = voice ? voice.supported : voiceProbe === true;
  const voiceListening = voice?.listening ?? false;
  const onVoiceText = (text: string) => {
    setQ(text);
    setFocused(true);
  };
  const onVoiceFinal = (text: string) => {
    setQ(text);
    if (!liveResults) {
      setFocused(true);
      void runSearch(text);
    }
  };
  const warmVoice = () => {
    void loadVoiceKit();
  };
  const toggleVoice = () => {
    if (voice) {
      voice.toggle();
      return;
    }
    // Most już się montuje i sam wystartuje dyktowanie.
    if (voiceKit) return;
    loadVoiceKit().then(setVoiceKit, (err: unknown) => {
      // Mikrofon zostaje; kolejne kliknięcie spróbuje jeszcze raz.
      console.warn("[search] voice chunk failed", err);
    });
  };

  const placeholder = label || t("search");
  const hasQuery = q.trim().length >= 2;

  // Group + flatten while keeping a stable index used by keyboard navigation
  // and aria-activedescendant. Empty buckets are skipped for a clean list.
  // Bez modelu kubełków (zestaw jeszcze nie przyszedł) nie ma też wyników.
  const suggestions = useMemo((): SuggestionGroups => {
    if (!facets) return NO_SUGGESTIONS;
    const g = new Map<SuggestBucket, BucketedItem[]>();
    for (const bucket of facets.order) g.set(bucket, []);
    for (const it of items) {
      const bucket = facets.suggestBucketOf(it.kind);
      g.get(bucket)!.push({ item: it, bucket, index: 0, href: facets.suggestionHref(it) });
    }
    const flatList: BucketedItem[] = [];
    for (const bucket of facets.order) {
      for (const entry of g.get(bucket)!) {
        entry.index = flatList.length;
        flatList.push(entry);
      }
    }
    return { order: facets.order, labels: facets.labels[lang], grouped: g, flat: flatList };
  }, [items, facets, lang]);
  const { order: bucketOrder, grouped, flat } = suggestions;
  // Kategoria bez trafień w nowej frazie ustępuje „wszystkim": lista byłaby pusta.
  const tab = pickedTab !== "all" && grouped.get(pickedTab)?.length ? pickedTab : "all";

  const showEmpty = hasQuery && !loading && searched && flat.length === 0;
  // Puste pole + historia = panel ostatnich wyszukiwań (kontrakt z
  // lib/search/recentSearches: "surfaced on focus when the query box is empty").
  const showRecent = focused && !hasQuery && recent.length > 0;
  const showPopover = focused === true && (hasQuery || showRecent);
  const searchAllHref = `/search?q=${encodeURIComponent(q.trim())}`;
  // Klawisze wskazują i otwierają tylko wiersze, które widać: bez innych kategorii,
  // bez poprzednich wyników w trakcie szukania i przy zamkniętym panelu.
  const listed = showPopover && hasQuery && !loading;
  const rows = !listed ? [] : tab === "all" ? flat : (grouped.get(tab) ?? []);
  const at = rows.findIndex((entry) => entry.index === active);

  // Otwarcie panelu to intencja wyszukiwania: rozgrzewa model kubełków, żeby
  // pierwsze wyniki nie czekały na jego chunk dłużej niż na RPC.
  const openFocus = () => {
    void loadSearchFacetKit();
    setRecent(getRecentSearches());
    setFocused(true);
  };

  // STAN SPRZED HYDRATACJI (wyspa na intencję, P2.3). Na stronie publicznej
  // widget jest wyspą: HTML serwera stoi, a hydratacja rusza dopiero na
  // fokus/dotknięcie/najechanie (`lazyWidgets.tsx`). Natywne pole przyjmuje w
  // tym czasie fokus i znaki, a React przy hydratacji NIE nadpisuje wartości
  // pola (`initInput` z flagą hydratacji) - za to pierwszy re-render z `q`
  // sprzed wpisania skasowałby wpisaną frazę, a `onFocus` sprzed hydratacji nie
  // otworzył panelu ostatnich wyszukiwań. Efekt warstwy (przed malowaniem)
  // przejmuje więc to, co odwiedzający już zrobił. Przy montażu bez HTML
  // serwera (nawigacja SPA, szuflada) pole ma dokładnie `q`, a fokusu nie ma -
  // nic się nie zmienia.
  useIsomorphicLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    if (input.value !== q) setQ(input.value);
    if (document.activeElement === input) openFocus();
    // Wyłącznie przy montażu: późniejsze zmiany prowadzi już React.
  }, []);

  const goToResult = () => {
    addRecentSearch(q);
    setFocused(false);
  };

  const bucketLabel = (b: SuggestBucket) => suggestions.labels?.[b] ?? "";

  const iconFor = (b: SuggestBucket) => {
    if (b === "titles") return LucideIcons.FileText;
    if (b === "contentTypes") return LucideIcons.LayoutGrid;
    if (b === "topics") return LucideIcons.Tags;
    return LucideIcons.Users;
  };

  const itemLabel = (it: AutosuggestItem) =>
    (lang === "pl" ? it.label_pl || it.label_en : it.label_en || it.label_pl) || "";

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const to = e.key === "ArrowDown" ? Math.min(at + 1, rows.length - 1) : at - 1;
      const next = rows[to]?.index ?? -1;
      setActive(next);
      setFocused(true);
      revealRow(optionId(next));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (at >= 0) {
        addRecentSearch(q);
        setFocused(false);
        navigateToHref(rows[at].href);
      } else if (!liveResults) {
        void runSearch(q);
        setFocused(true);
      } else if (hasQuery) {
        addRecentSearch(q);
        setFocused(false);
        navigateToHref(searchAllHref);
      }
    }
  };

  // Pasek w nagłówku pozostaje niski, zgodnie z pierwotnym układem nawigacji.
  const h = Math.max(28, Math.min(36, height || 36));
  const pad = Math.max(8, Math.round(h * 0.28));

  // Trailing icon cluster width (X + Search + divider + Mic), reserved through `--field-end`
  // so neither the text nor the label slides under the icons.
  // REGRESJA CLS: rezerwa jest STAŁA i liczona z KOMPLETEM ikon. Wcześniej
  // odejmowała 27 px, gdy obsługa dyktowania była fałszem - a ta flaga jest
  // fałszem przy renderze serwerowym i w PIERWSZEJ klatce klienta, bo
  // możliwości przeglądarki rozstrzyga dopiero efekt po hydratacji (sonda
  // `voiceCapabilityHint`, po kliknięciu sam hook). Rezerwa zmieniała się
  // więc pod już namalowanym polem.
  const trailingPad = q ? 108 : 84;
  // Mikrofon i separator są widoczne od pierwszej klatki; ukrywamy je dopiero,
  // gdy po hydratacji wiadomo, że przeglądarka nie obsługuje dyktowania.
  const hideVoice = (voice !== null || voiceProbe !== null) && !voiceSupported;

  return (
    <div
      ref={wrapRef}
      onBlur={(e) => {
        // Tab za ostatni element zamyka panel; bez celu (klik w tło, inna karta) zostaje.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !showPopover) return;
        // Jeden Escape zamyka jedną warstwę: nasłuch okna zamykał razem z panelem całe menu.
        e.stopPropagation();
        inputRef.current?.focus();
        setFocused("closed");
      }}
      className="builder-search-widget relative flex w-full max-w-full flex-col items-center justify-center self-center my-auto min-w-[200px] sm:min-w-[240px]"
      style={
        {
          overflow: "visible",
          // Arkusz daje każdej wyszukiwarce 40, a otwarty panel stoi nad następną w kolumnie.
          zIndex: showPopover ? 41 : undefined,
          "--search-h": `${h}px`,
          "--field-radius": `${Math.min(radius, 6)}px`,
          fontFamily:
            '"Red Hat Display", "Red Hat Display Fallback", system-ui, -apple-system, "Segoe UI", sans-serif',
        } as React.CSSProperties
      }
    >
      {/* Arkusz przed znacznikami pola - patrz komentarz przy SEARCH_WIDGET_CSS. */}
      <SearchWidgetSheet />
      {router?.state ? <SearchUrlQSync onAddress={onAddress} /> : null}
      {voiceKit ? (
        <VoiceSearchBridge
          kit={voiceKit}
          lang={lang === "en" ? "en" : "pl"}
          onText={onVoiceText}
          onFinal={onVoiceFinal}
          onState={setVoice}
        />
      ) : null}
      <div
        className="input-group"
        style={
          {
            height: `${h}px`,
            minHeight: `${h}px`,
            overflow: "visible",
            "--field-end": `${trailingPad}px`,
          } as React.CSSProperties
        }
      >
        {/* `type="text"`, nie `search`: ARIA in HTML dopuszcza na `type="search"`
            (bez `list`) wyłącznie rolę `searchbox`, a to pole jest comboboxem.
            Klawisz „Szukaj" na klawiaturach ekranowych dają `inputMode` i
            `enterKeyHint`; Escape przy zamkniętym panelu obsługuje nasłuch okna. */}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={showPopover}
          aria-controls={listboxId}
          aria-activedescendant={at >= 0 ? optionId(active) : undefined}
          aria-autocomplete="list"
          autoComplete="one-time-code"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="search"
          enterKeyHint="search"
          name="site_search_query"
          data-mobile-search-input=""
          data-1p-ignore="true"
          data-lpignore="true"
          data-bwignore="true"
          data-form-type="other"
          value={q}
          onChange={(e) => {
            // Pierwszy wpis = intencja (także bez wcześniejszego `focus`).
            void loadSearchFacetKit();
            setQ(e.target.value);
            setActive(-1);
            // Typing must always reopen the popover — some parents (header
            // scroll shadows, click-outside handlers on rerender) can clear
            // `focused` between keystrokes, which would otherwise hide the
            // real-time suggestions until the user re-clicks the input.
            setFocused(true);
          }}
          onFocus={openFocus}
          onPointerDown={openFocus}
          onKeyDown={onKeyDown}
          placeholder=" "
          aria-label={label || placeholder}
          dir="ltr"
          className="input"
          data-typography-exempt=""
          style={{
            height: `${h}px`,
            minHeight: `${h}px`,
            // Rozmiar pól formularzy jest ujednolicony globalnie (13px);
            // konfiguracja widgetu nie może rozjeżdżać typografii formularzy.
            fontSize: "16px",
            textAlign: "left",
            direction: "ltr",
            unicodeBidi: "plaintext",
          }}
        />
        <label className="user-label" data-typography-exempt="">
          {placeholder}
        </label>
        <div
          className="absolute top-0 flex h-full items-center gap-2"
          style={{ right: `${pad}px` }}
        >
          {loading && (
            <LucideIcons.Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground shrink-0" />
          )}
          {q && (
            <button
              type="button"
              aria-label={t("clear")}
              onClick={() => {
                setQ("");
                setItems([]);
                setSearched(false);
                setActive(-1);
                inputRef.current?.focus();
              }}
              className="shrink-0 rounded-[6px] p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <LucideIcons.X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label={t("search")}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (hasQuery) {
                addRecentSearch(q);
                setFocused(false);
                navigateToHref(searchAllHref);
              } else {
                inputRef.current?.focus();
              }
            }}
            className={`${SEARCH_ICON_TARGET_CLASS} flex shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground`}
          >
            <LucideIcons.Search className="w-[18px] h-[18px]" aria-hidden />
          </button>
          {/* REGRESJA CLS: separator i mikrofon SĄ W UKŁADZIE ZAWSZE, nawet
              zanim wiadomo, czy przeglądarka udźwignie dyktowanie. MECHANIZM:
              obsługa dyktowania (MediaRecorder / Web Speech) rozstrzyga się
              w efekcie PO hydratacji, a ten pasek ikon jest kotwiczony do
              PRAWEJ krawędzi pola (`right: pad`), więc doklejenie dwóch
              elementów poszerzało go W LEWO i przesuwało lupę (oraz „wyczyść")
              o 27 px - przesunięcie 0,00005 CLS widoczne w KAŻDYM przebiegu
              `test:e2e:performance`. Warunkowe jest więc tylko POKAZANIE:
              `visibility: hidden` zachowuje pudełko (w odróżnieniu od
              `display: none`) i zdejmuje element z drzewa dostępności, a
              `inert` domyka fokus i zdarzenia także tam, gdzie silnik trzyma
              ukryte przyciski w kolejności tabulacji. */}
          <span
            aria-hidden
            className="h-6 w-px shrink-0 bg-border"
            style={hideVoice ? { visibility: "hidden" } : undefined}
          />
          {/* Zestaw dyktowania rusza na intencję (najechanie, fokus,
              wciśnięcie), a startuje po kliknięciu - ten sam węzeł przycisku
              przez cały import, więc fokus z klawiatury zostaje na nim. */}
          <button
            type="button"
            onClick={toggleVoice}
            onPointerEnter={warmVoice}
            onPointerDown={warmVoice}
            onFocus={warmVoice}
            aria-pressed={voiceListening}
            aria-label={voiceListening ? t("voice_stop") : t("voice")}
            title={voiceListening ? t("voice_stop") : t("voice")}
            data-voice-unsupported={voiceSupported ? undefined : ""}
            inert={hideVoice}
            style={hideVoice ? { visibility: "hidden" } : undefined}
            className={`${SEARCH_ICON_TARGET_CLASS} flex shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground`}
          >
            {voiceListening && voiceKit ? (
              <voiceKit.VoiceListeningIndicator />
            ) : (
              <LucideIcons.Mic className="w-[18px] h-[18px]" aria-hidden />
            )}
          </button>
        </div>
      </div>

      {showPopover && (
        <div
          ref={keepPanelInside}
          // Mysz nie zabiera polu fokusu; przyciski działają w `onClick`, więc i z klawiatury.
          onMouseDown={(e) => e.preventDefault()}
          className="builder-search-megabox absolute left-0 right-0 top-[calc(100%+10px)] z-[70] origin-top overflow-hidden rounded-[14px] border border-border/80 bg-popover/95 text-popover-foreground shadow-[0_24px_70px_-18px_rgba(0,0,0,0.28),0_10px_30px_-12px_rgba(0,0,0,0.18)] ring-1 ring-black/[0.06] backdrop-blur-2xl animate-in fade-in-0 zoom-in-[0.99] slide-in-from-top-1 duration-200"
          style={{
            fontFamily:
              '"Red Hat Display", "Red Hat Display Fallback", system-ui, -apple-system, "Segoe UI", sans-serif',
          }}
        >
          {/* ============= Tabs (mega-box category filter) ============= */}
          {focused && hasQuery && !loading && flat.length > 0 && (
            <div
              role="tablist"
              aria-label={t("categories")}
              className="flex flex-wrap items-center gap-1.5 border-b border-border/50 bg-muted/50 px-3 py-2"
            >
              {(["all", ...bucketOrder] as const).map((k) => {
                const count =
                  k === "all" ? flat.length : (grouped.get(k as SuggestBucket)?.length ?? 0);
                if (k !== "all" && count === 0) return null;
                const isActive = tab === k;
                const tabLabel = k === "all" ? t("all") : bucketLabel(k as SuggestBucket);
                return (
                  <button
                    key={k}
                    role="tab"
                    aria-selected={isActive}
                    type="button"
                    onClick={() => {
                      setTab(k);
                      setActive(-1);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-[10px] font-medium leading-none transition-all ${
                      isActive
                        ? "bg-background text-foreground shadow-sm ring-1 ring-border/70"
                        : "text-muted-foreground hover:bg-background/70 hover:text-foreground"
                    }`}
                  >
                    {tabLabel}
                    <span
                      className={`inline-flex min-w-[16px] items-center justify-center rounded-full px-1.5 py-px text-[8px] font-semibold tabular-nums ${
                        isActive
                          ? "bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] text-[var(--brand-ink)]"
                          : "bg-muted/70 text-muted-foreground/80"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div
            data-search-results=""
            className="max-h-[min(520px,70vh)] overflow-y-auto overscroll-contain"
          >
            {/* ============= Ostatnie wyszukiwania (puste pole) ============= */}
            {showRecent && (
              <div className="border-b border-border/40 bg-muted/20 px-4 py-3">
                <div className="mb-2.5 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    <LucideIcons.Clock className="w-3 h-3 text-[var(--brand)]" aria-hidden />
                    {t("recent")}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearRecentSearches();
                      setRecent([]);
                      inputRef.current?.focus();
                    }}
                    className="shrink-0 text-[10px] font-medium text-muted-foreground transition-colors hover:text-[var(--brand)]"
                  >
                    {t("recent_clear")}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recent.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => {
                        setQ(term);
                        addRecentSearch(term);
                        setFocused(false);
                        navigateToHref(`/search?q=${encodeURIComponent(term)}`);
                      }}
                      className="group inline-flex items-center gap-1.5 rounded-[6px] border border-border/60 bg-background px-2.5 py-1.5 text-[11px] leading-none text-foreground transition-all hover:border-[var(--brand)] hover:bg-[color-mix(in_oklab,var(--brand)_7%,transparent)] hover:text-[var(--brand-ink)]"
                    >
                      <LucideIcons.Clock
                        className="w-3 h-3 shrink-0 text-muted-foreground/70 group-hover:text-[var(--brand)]"
                        aria-hidden
                      />
                      <span className="max-w-[180px] truncate">{term}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {focused && hasQuery && loading && (
              <div className="px-3 py-3">
                <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                  <LucideIcons.Loader2 className="w-3 h-3 animate-spin" aria-hidden />
                  {t("searching")}
                </div>
                <ul className="space-y-1.5" aria-hidden>
                  {[70, 55, 62].map((w, i) => (
                    <li key={i} className="flex items-center gap-2.5 rounded-md px-2 py-2">
                      <span className="h-6 w-6 shrink-0 animate-pulse rounded-md bg-muted" />
                      <span
                        className="h-3 animate-pulse rounded bg-muted"
                        style={{ width: `${w}%` }}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {focused && hasQuery && !loading && showEmpty && (
              <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted/70">
                  <LucideIcons.Search className="h-5 w-5 text-muted-foreground" aria-hidden />
                </div>
                <div className="max-w-[18rem] text-[13px] leading-snug text-foreground">
                  {t("no_results")}
                  <span className="font-semibold">„{q.trim()}"</span>
                </div>
                <div className="text-[11px] text-muted-foreground">{t("no_results_hint")}</div>
              </div>
            )}

            {focused && hasQuery && !loading && flat.length > 0 && (
              <div id={listboxId} role="listbox" aria-label={t("results")} className="py-1">
                {bucketOrder.map((bucket) => {
                  if (tab !== "all" && tab !== bucket) return null;
                  const entries = grouped.get(bucket) ?? [];
                  if (entries.length === 0) return null;
                  const Icon = iconFor(bucket);
                  return (
                    <div key={bucket} className="pb-1">
                      <div className="flex items-center gap-2.5 px-3 pt-3 pb-2">
                        <span
                          className="flex h-5 w-5 items-center justify-center rounded-[5px]"
                          style={{
                            backgroundColor: "color-mix(in oklab, var(--brand) 14%, transparent)",
                          }}
                        >
                          <Icon className="h-3 w-3" aria-hidden style={{ color: "var(--brand)" }} />
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                          {bucketLabel(bucket)}
                        </span>
                        <span className="ml-auto rounded-full bg-muted/70 px-2 py-0.5 text-[8px] font-semibold tabular-nums text-muted-foreground">
                          {entries.length}
                        </span>
                      </div>
                      <ul role="presentation">
                        {entries.map((entry) => {
                          const it = entry.item;
                          const i = entry.index;
                          const isActive = i === active;
                          const kindLabel = i18n.t(`search.widget.kind.${it.kind}`, {
                            lng: lang,
                            defaultValue: "",
                          }) as string;
                          return (
                            <li key={`${it.kind}:${it.id ?? it.slug ?? i}`} role="presentation">
                              <AppLink
                                href={entry.href}
                                id={optionId(i)}
                                role="option"
                                aria-selected={isActive}
                                tabIndex={-1}
                                onClick={goToResult}
                                // Nie `mouseenter`: lista przewinięta strzałką jedzie pod
                                // nieruchomą myszą, która cofałaby zaznaczenie do siebie.
                                onMouseMove={() => setActive(i)}
                                className={`group relative mx-1.5 flex items-center gap-3 rounded-[10px] px-3 py-2 text-[12px] leading-[1.45] transition-all ${
                                  isActive
                                    ? "bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] text-foreground"
                                    : "text-foreground hover:bg-muted/60"
                                }`}
                                style={{ overflow: "visible" }}
                              >
                                <span
                                  aria-hidden
                                  className={`absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full transition-opacity ${
                                    isActive ? "opacity-100" : "opacity-0"
                                  }`}
                                  style={{ backgroundColor: "var(--brand)" }}
                                />
                                <PersonPhoto
                                  src={it.kind === "author" && it.id ? authorAvatars[it.id] : ""}
                                  px={32}
                                  className="h-8 w-8 shrink-0 rounded-[9px] border border-border/60 object-cover"
                                  fallback={
                                    <span
                                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border transition-all ${
                                        isActive
                                          ? "border-transparent"
                                          : "border-border/60 bg-background/60 group-hover:border-border"
                                      }`}
                                      style={
                                        isActive
                                          ? {
                                              backgroundColor:
                                                "color-mix(in oklab, var(--brand) 16%, transparent)",
                                            }
                                          : undefined
                                      }
                                    >
                                      <Icon
                                        className="h-4 w-4"
                                        aria-hidden
                                        style={{
                                          color: isActive
                                            ? "var(--brand)"
                                            : "var(--muted-foreground)",
                                        }}
                                      />
                                    </span>
                                  }
                                />
                                <span className="min-w-0 flex-1 truncate font-medium">
                                  {itemLabel(it)}
                                </span>
                                {kindLabel && (
                                  <span
                                    data-typography-exempt
                                    className={`search-kind-label hidden shrink-0 items-center rounded-[6px] px-1.5 py-px font-semibold uppercase sm:inline-flex ${
                                      isActive ? "text-[var(--brand-ink)]" : "text-muted-foreground"
                                    }`}
                                    style={{
                                      backgroundColor: isActive
                                        ? "color-mix(in oklab, var(--brand) 14%, transparent)"
                                        : "color-mix(in oklab, var(--muted-foreground) 12%, transparent)",
                                    }}
                                  >
                                    {kindLabel}
                                  </span>
                                )}
                                <LucideIcons.ArrowRight
                                  className={`h-4 w-4 shrink-0 transition-all ${
                                    isActive
                                      ? "translate-x-0 opacity-100"
                                      : "-translate-x-1 opacity-0 group-hover:translate-x-0 group-hover:opacity-70"
                                  }`}
                                  aria-hidden
                                  style={{ color: "var(--brand)" }}
                                />
                              </AppLink>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}

            {/* "View all results" link into the full /search page */}
            {focused && hasQuery && !loading && (flat.length > 0 || showEmpty) && (
              <AppLink
                href={searchAllHref}
                onClick={() => {
                  addRecentSearch(q);
                  setFocused(false);
                }}
                className="group flex items-center justify-between gap-2 border-t border-border/60 bg-muted/30 px-4 py-2.5 text-[11px] font-semibold leading-none transition-colors hover:bg-[color-mix(in_oklab,var(--brand)_7%,transparent)]"
                style={{ color: "var(--brand)" }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <LucideIcons.Search className="h-4 w-4" aria-hidden />
                  {t("view_all")}
                  <span className="font-bold">„{q.trim()}"</span>
                </span>
                <LucideIcons.ArrowRight
                  className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </AppLink>
            )}
          </div>

          {/* Footer: operators + keyboard hints + advanced search */}
          {focused && hasQuery && !loading && (flat.length > 0 || showEmpty) && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border/60 bg-muted/60 px-4 py-3">
              <div className="flex flex-wrap items-center gap-1">
                <span
                  data-typography-exempt
                  className="search-operators-heading mr-0.5 font-semibold uppercase text-muted-foreground"
                >
                  {SEARCH_OPERATORS_HEADING[lang]}
                </span>
                {SEARCH_OPERATORS.map(({ id, insert: ins, caret, label, hint }) => (
                  <button
                    data-typography-exempt
                    key={id}
                    type="button"
                    title={hint[lang]}
                    aria-label={`${label[lang]}: ${hint[lang]}`}
                    onClick={() => {
                      const el = inputRef.current;
                      if (!el) return;
                      const start = el.selectionStart ?? q.length;
                      const end = el.selectionEnd ?? q.length;
                      const next = q.slice(0, start) + ins + q.slice(end);
                      setQ(next);
                      requestAnimationFrame(() => {
                        el.focus();
                        const pos = start + (caret ?? ins.length);
                        el.setSelectionRange(pos, pos);
                      });
                    }}
                    className="search-operator-button inline-flex items-center rounded-[6px] border border-border/60 bg-background px-2 py-0.5 font-semibold text-foreground shadow-[0_1px_0_rgba(0,0,0,0.04)] transition-all hover:-translate-y-px hover:border-[var(--brand)] hover:text-[var(--brand)]"
                  >
                    {label[lang]}
                  </button>
                ))}
              </div>
              <div className="hidden items-center gap-2 text-[8px] text-muted-foreground md:flex">
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-border/60 bg-background px-1 py-0.5 font-mono text-[8px] leading-none text-foreground/80">
                    ↑
                  </kbd>
                  <kbd className="rounded border border-border/60 bg-background px-1 py-0.5 font-mono text-[8px] leading-none text-foreground/80">
                    ↓
                  </kbd>
                  {t("kbd_navigate")}
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-border/60 bg-background px-1 py-0.5 font-mono text-[8px] leading-none text-foreground/80">
                    ↵
                  </kbd>
                  {t("kbd_select")}
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-border/60 bg-background px-1 py-0.5 font-mono text-[8px] leading-none text-foreground/80">
                    esc
                  </kbd>
                  {t("kbd_close")}
                </span>
              </div>
              <AppLink
                href={hasQuery ? `${searchAllHref}&adv=1` : "/search?adv=1"}
                onClick={() => {
                  if (hasQuery) addRecentSearch(q);
                  setFocused(false);
                }}
                className="inline-flex items-center gap-1 text-[9px] font-semibold hover:underline"
                style={{ color: "var(--brand)" }}
              >
                <LucideIcons.SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden />
                {t("advanced")}
              </AppLink>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
