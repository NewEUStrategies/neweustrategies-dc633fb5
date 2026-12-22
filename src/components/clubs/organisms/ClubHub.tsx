// Hub klubu - powłoka trzykolumnowa i orkiestracja danych.
//
// UKŁAD. Trzy kolumny to nie moda, tylko odpowiedź na trzy różne pytania,
// które użytkownik zadaje w różnym rytmie:
//   * LEWA (nawigacja, działy)  - "gdzie mogę pójść" - rzadko, ale musi być
//     pod ręką, więc `sticky` i wąska; sekcje jako siatka kafelków z liczbami,
//     pod nimi drzewo działów,
//   * ŚRODEK (strumień)         - "co się dzieje" - to jest treść i dostaje
//     całą pozostałą szerokość, ograniczoną do ~46 rem, bo linia dłuższa niż
//     ~90 znaków przestaje się czytać,
//   * PRAWA (źródła i kontekst) - "skąd to jest i co mnie czeka" - otwiera ją
//     panel wątków POGRUPOWANYCH według działu, z którego pochodzą, bo strumień
//     w środku miesza sześć działów w jeden ciąg i sam z siebie nie powie, ile
//     ich naprawdę żyje. Reszta kolumny jest skanowana wzrokiem, nie czytana,
//     więc może być gęsta i też jest `sticky`.
//
// PIERWSZY EKRAN NALEŻY DO ROZMOWY. Nad strumieniem stoi tylko to, czego
// trzeba przed czytaniem: niski nagłówek (`ClubHubHeader`), linia pisania
// i jeden rząd z wyszukiwaniem i „Filtrami". Okładka z hasłem mieszka na
// stronie „O klubie".
//
// STOPNIOWANIE. Poniżej `lg` znika lewa kolumna (jej nawigacja wraca jako
// poziomy pasek nad strumieniem, a działy - w „Filtrach"), poniżej `xl` znika
// prawa (jej panele lądują POD strumieniem, nie nad - na telefonie treść ma
// być pierwsza). To jest świadomie inne niż "wszystko w jednej kolumnie
// w kolejności DOM": kontekst wypchnięty nad strumień oznaczałby, że na
// telefonie pierwsze, co widać po nagłówku, to pięć kafelków, a nie rozmowa.
//
// DANE. Sześć zapytań, wszystkie już istniejące - hub niczego nie dokłada po
// stronie bazy. Cztery z nich (dokumenty, kalendarz, harmonogram, pomiar) są
// LEKKIE i mają krótkie limity, bo w hubie służą za kontekst, a pełne listy
// mają własne ekrany. Rozmowy w kartach (komentarze wpisów, podgląd odpowiedzi
// wątków) pytają o siebie same - i dopiero po rozwinięciu.
//
// WEJŚCIE Z POWIADOMIENIA. `?post=<uuid>` (komentarz lub wzmianka we wpisie
// ściany) przewija do karty tego wpisu i rozwija jej komentarze - RAZ NA
// WIZYTĘ, nie raz na zamontowanie: po obsłużeniu parametr znika z adresu
// (`replace`), więc „Wstecz", „Dalej" i przeładowanie nie szarpią widoku
// z powrotem. Wejście zdejmuje lokalne zawężenia, które chowają wpisy (tryb,
// dział, fraza), a wpis spoza pierwszej strony ściany jest doczytywany
// (najwyżej `POST_FOCUS_MAX_PAGES` stron). Gdy go nie ma - zdanie, nie cisza.
//
// AWARIA W TLE NIE ZDEJMUJE STRUMIENIA. Pełny komunikat błędu stoi tylko
// wtedy, gdy nie ma czego pokazać. Nieudane odświeżenie albo doładowanie
// zostawia karty - a z nimi rozwinięte rozmowy i szkice komentarzy.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHydrated, useNavigate, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  CalendarDays,
  FileText,
  LayoutList,
  MessagesSquare,
  Newspaper,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useAuth } from "@/hooks/useAuth";
import {
  useClubGroups,
  useClubReactions,
  useClubReactionActors,
  useClubSearch,
  useClubThreads,
  useToggleClubReaction,
} from "@/lib/clubs/useClubs";
import { useClubTopics } from "@/lib/clubs/useClubTopics";
import { useClubDocuments, useClubEvents, useClubMilestones } from "@/lib/clubs/useClubWorkspace";
import {
  CLUB_THREAD_SORTS,
  CLUB_THREAD_SORTS_REQUIRING_SESSION,
  type ClubThreadKind,
  type ClubThreadSort,
  type ClubViewRow,
} from "@/lib/clubs/types";
import { buildClubFeed, CLUB_FEED_MODES, type ClubFeedMode } from "@/lib/clubs/clubFeed";
import {
  useClubMediaUrls,
  useClubPosts,
  useDeleteClubPost,
  useToggleClubPostLike,
} from "@/lib/clubs/useClubPosts";
import { isMediaAttachment, parseClubPostAttachments } from "@/lib/clubs/postTypes";
import {
  ClubSegmented,
  HUB_RAIL_STICKY,
  HUB_SURFACE,
} from "@/components/clubs/atoms/ClubHubPrimitives";
import { ClubThreadListSkeleton } from "@/components/clubs/atoms/ClubSkeletons";
import { ClubErrorNotice } from "@/components/clubs/molecules/ClubErrorNotice";
import { ClubHubHeader } from "@/components/clubs/molecules/ClubHubHeader";
import { ClubHubRail, ClubHubSectionBar } from "@/components/clubs/molecules/ClubHubRail";
import { ClubGroupPanel } from "@/components/clubs/molecules/ClubGroupPanel";
import {
  ClubActiveFilterChips,
  ClubStreamFilters,
  DEFAULT_CLUB_SORT,
  type ClubStreamFilterState,
} from "@/components/clubs/molecules/ClubStreamFilters";
import { buildClubGroupTree, clubGroupPath } from "@/lib/clubs/groupTree";
import { ClubCreatePanel } from "@/components/clubs/molecules/ClubCreatePanel";
import { ClubFreshDocsPanel, ClubStagePanel } from "@/components/clubs/molecules/ClubHubContext";
import { ClubBoardPanel } from "@/components/clubs/molecules/ClubBoardPanel";
import { ClubMeetingPanel } from "@/components/clubs/molecules/ClubMeetingPanel";
import { ClubRosterPanel } from "@/components/clubs/molecules/ClubRosterPanel";
import { ClubSpotlightPanel } from "@/components/clubs/molecules/ClubSpotlightPanel";
import { ClubCycleStrip } from "@/components/clubs/organisms/ClubCycleStrip";
import { ClubFeedItem } from "@/components/clubs/organisms/ClubFeedItem";
import { MentionDirectoryProvider } from "@/components/mentions/MentionDirectory";
import { collectMentionSlugs, withAuthorSlugs } from "@/lib/mentions/directory";
import { splitInline } from "@/lib/clubs/inlineSegments";
import { parseClubPostFocus } from "@/components/clubs/organisms/clubHubPostFocus";
import { ClubGlobalSearchResults } from "@/components/clubs/organisms/ClubGlobalSearch";
import { buildClubSourceIndex } from "@/lib/clubs/threadSources";
import { uiLang, uiLocale } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { parseClubThreadKind } from "@/lib/clubs/threadKinds";

// Formularz danych klubu otwiera garstka osób - reszta go nie pobiera.
const ClubSettingsDialog = lazy(() =>
  import("@/components/clubs/molecules/ClubSettingsDialog").then((m) => ({
    default: m.ClubSettingsDialog,
  })),
);

// Lista wpisów bez odpowiedzi należy do prowadzących - czytelnik jej nie pobiera.
const ClubUnansweredPanel = lazy(() =>
  import("@/components/clubs/molecules/ClubUnansweredPanel").then((m) => ({
    default: m.ClubUnansweredPanel,
  })),
);
const ClubUnansweredEntry = lazy(() =>
  import("@/components/clubs/molecules/ClubUnansweredPanel").then((m) => ({
    default: m.ClubUnansweredEntry,
  })),
);

/** Ile stron ściany (po 20 wpisów) doczytujemy w poszukiwaniu wpisu z `?post=`. */
const POST_FOCUS_MAX_PAGES = 5;

const FEED_ICONS = {
  all: LayoutList,
  posts: Newspaper,
  threads: MessagesSquare,
  documents: FileText,
  calendar: CalendarDays,
} as const;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Dzisiaj jako `YYYY-MM-DD` w czasie LOKALNYM - `due_on` jest datą bez strefy. */
function localToday(): string {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function ClubHub({ club }: { club: ClubViewRow }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const locale = uiLocale(i18n.language);
  const clubSlug = club.slug;

  // Sesja obowiązuje DOPIERO po hydratacji: serwer renderuje hub gościa,
  // a gotowa sesja z pamięci zmieniałaby pierwszy render i zrywała hydratację.
  const { session } = useAuth();
  const hydrated = useHydrated();
  const signedIn = hydrated && Boolean(session);
  const moderates = signedIn && club.can_moderate;

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mode, setMode] = useState<ClubFeedMode>("all");
  const navigate = useNavigate();
  const routeSearch = useSearch({ strict: false });
  const routeGroup = parseClubPostFocus(routeSearch.group);
  const [groupId, setGroupId] = useState<string | null>(routeGroup);
  const [sort, setSort] = useState<ClubThreadSort>(DEFAULT_CLUB_SORT);
  const [query, setQuery] = useState("");
  // Segmentacja #tagami: tag z URL-a (klik w #tag w treści) zasiewa frazę
  // wyszukiwania, więc strumień zawęża się do wątków i wpisów z tym tagiem.
  // Zdjęty z adresu („Wstecz", rodzaj w szynie) zabiera swoją frazę ze sobą -
  // chyba że czytelnik wpisał już własną.
  const activeTag = typeof routeSearch.tag === "string" ? routeSearch.tag.trim() : "";
  useEffect(() => {
    if (activeTag === "") return;
    setQuery(activeTag);
    return () => setQuery((current) => (current === activeTag ? "" : current));
  }, [activeTag]);
  const clearTag = () => {
    setQuery("");
    if (activeTag !== "") {
      void navigate({ to: "/club/$clubSlug", params: { clubSlug }, search: {} });
    }
  };
  // Zawężenia, które NIE są działem - patrz `ClubStreamFilters`.
  const kind = parseClubThreadKind(routeSearch.kind);
  const setKind = (next: ClubThreadKind | null) => {
    void navigate({
      to: "/club/$clubSlug",
      params: { clubSlug },
      search: (previous) => ({ ...previous, kind: next ?? undefined }),
    });
  };
  // Rodzaj z adresu pokazuje wątki niezależnie od wybranego trybu.
  const shownMode: ClubFeedMode = kind !== null ? "threads" : mode;
  const [anchoredOnly, setAnchoredOnly] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  // Obszar tematyczny - oś PROSTOPADŁA do działu (poziom "wybór tematu" między
  // działem a wątkiem, patrz `ClubThreadTopicBar`). Wątek o cyberbezpieczeństwie
  // może siedzieć w dowolnym dziale - ten filtr go znajdzie niezależnie od tego.
  const [topic, setTopic] = useState<string | null>(null);

  const groupsQ = useClubGroups(club.id);
  const { topics: topicsCatalog } = useClubTopics();
  const threadsQ = useClubThreads({
    clubId: club.id,
    groupId,
    sort,
    kind,
    // `false` znaczyłoby "tylko BEZ kotwicy" - to jest trzeci stan, którego ta
    // kontrolka nie oferuje, więc wyłączony filtr musi być `null`.
    anchored: anchoredOnly ? true : null,
    unreadOnly: signedIn && unreadOnly,
    topic,
  });
  // Konteksty: krótkie limity, bo w hubie są kontekstem, a nie listą.
  // Dokumenty idą tym samym zawężeniem, co strumień: panel działu ma pokazywać
  // materiały TEGO działu, a nie całego klubu.
  const documentsQ = useClubDocuments({ clubId: club.id, groupId, limit: 6 });
  const [eventsFrom] = useState(() => new Date().toISOString());
  const eventsQ = useClubEvents({ clubId: club.id, from: eventsFrom, limit: 12 });
  const milestonesQ = useClubMilestones(club.id);
  // Ściana (A31). Wpisy idą tym samym zawężeniem działu, co strumień - inaczej
  // wybrany dział pokazywałby wątki jednego działu i wpisy całego klubu.
  const postsQ = useClubPosts({ clubId: club.id, groupId });
  const deletePost = useDeleteClubPost(club.id);
  const toggleLike = useToggleClubPostLike();
  // PEŁNA lista wątków klubu, bez zawężenia działem i bez porządku wybranego
  // przez użytkownika. Zasila kompozytor (wybór wątku, do którego wpina się
  // wpis) i pasek obszarów tematycznych, którego liczniki mają mówić o CAŁYM
  // klubie - inaczej po wybraniu działu pokazywałyby liczby tego działu.
  const sourceThreadsQ = useClubThreads({ clubId: club.id, sort: "new" });

  // Wyszukiwanie ZASTĘPUJE strumień, nie stoi obok niego: dwie listy naraz na
  // telefonie znaczą, że użytkownik nie wie, którą czyta.
  const debouncedQuery = useDebouncedValue(query, 250);
  const searching = debouncedQuery.trim().length >= 2;
  const searchQ = useClubSearch({
    query: debouncedQuery,
    clubId: club.id,
    enabled: searching,
  });

  const threads = useMemo(
    () => (threadsQ.data?.pages ?? []).flatMap((page) => page.rows),
    [threadsQ.data],
  );
  // Wszystkie cztery listy przechodzą przez `useMemo`, bo `?? []` tworzy NOWĄ
  // tablicę przy każdym renderze - a ta trafia do zależności `buildClubFeed`
  // i przeliczałaby strumień bez powodu.
  const documents = useMemo(() => documentsQ.data?.rows ?? [], [documentsQ.data]);
  const events = useMemo(() => eventsQ.data ?? [], [eventsQ.data]);
  const milestones = useMemo(() => milestonesQ.data ?? [], [milestonesQ.data]);
  const posts = useMemo(
    () => (postsQ.data?.pages ?? []).flatMap((page) => page.rows),
    [postsQ.data],
  );
  // Wszystkie ścieżki plików ze ściany podpisujemy JEDNYM żądaniem - podpis
  // per karta znaczyłby tyle round-tripów, ile wpisów na ekranie.
  const mediaPaths = useMemo(
    () =>
      posts.flatMap((post) =>
        parseClubPostAttachments(post.attachments)
          .filter(isMediaAttachment)
          .map((item) => item.path),
      ),
    [posts],
  );
  const mediaUrls = useClubMediaUrls(mediaPaths);

  const feed = useMemo(
    () =>
      buildClubFeed({
        mode: shownMode,
        threads,
        documents,
        events,
        milestones,
        posts,
      }),
    [shownMode, threads, documents, events, milestones, posts],
  );

  // Reakcje CAŁEJ widocznej partii wątków jednym zapytaniem - nigdy N+1.
  // Klucz zapytania zawiera listę identyfikatorów, więc doładowanie kolejnej
  // strony strumienia pobiera komplet od nowa zamiast sklejać dwie mapy.
  const feedThreadIds = useMemo(
    () => feed.flatMap((entry) => (entry.kind === "thread" ? [entry.thread.id] : [])),
    [feed],
  );
  // Autorzy CAŁEJ widocznej partii strumienia jednym zapytaniem - byline
  // dokłada firmę z profilu, a bez katalogu każda karta pytałaby osobno.
  // Do tego @wzmianki z treści wpisów ściany (wpis renderuje treść z
  // wizytówkami) - inaczej wzmianka pokazywała imię zgadnięte ze sluga i bez
  // twarzy, a rozwiązywała się dopiero po najechaniu. Autorzy idą PIERWSI:
  // katalog ma limit, a bylina każdej karty jest ważniejsza niż awatar
  // w środku zdania. Zajawki wątków są czystym tekstem - nie mają wzmianek.
  const feedDirectorySlugs = useMemo(
    () =>
      withAuthorSlugs(
        withAuthorSlugs(
          [],
          feed.flatMap((entry) =>
            entry.kind === "thread"
              ? [entry.thread.author_slug]
              : entry.kind === "post"
                ? [entry.post.author_slug]
                : [],
          ),
        ),
        collectMentionSlugs(
          feed.flatMap((entry) => (entry.kind === "post" ? [entry.post.body] : [])),
          splitInline,
        ),
      ),
    [feed],
  );

  // `?post=` - przewinięcie do karty wpisu RAZ NA WIZYTĘ. Lokalna straż
  // (`focusHandled`) trzyma obsłużony identyfikator, dopóki zdjęcie parametru
  // z adresu nie wejdzie w życie - odświeżenie listy w tym czasie nie szarpie
  // widoku. Gdy parametr zniknie, straż się zeruje: kolejne wejście z tym
  // samym `?post=` (nowe powiadomienie) jest nową wizytą.
  const focusPostId = parseClubPostFocus(routeSearch.post);
  const [focusHandled, setFocusHandled] = useState<string | null>(null);
  const pendingFocus = focusPostId !== null && focusPostId !== focusHandled ? focusPostId : null;
  // „Odpowiedz" z listy prowadzącego: karta stawia kursor w polu komentarza.
  const focusReply = routeSearch.reply === true;

  // Wejście z powiadomienia zdejmuje LOKALNE zawężenia, pod którymi wpisu nie
  // byłoby w strumieniu: tryb bez wpisów, dział, frazę wyszukiwania.
  useEffect(() => {
    if (focusPostId === null) {
      setFocusHandled(null);
      return;
    }
    setMode("all");
    setGroupId(null);
    setQuery("");
  }, [focusPostId]);

  /**
   * Koniec wizyty: straż lokalna + parametr zdjęty z BIEŻĄCEGO wpisu historii.
   * Pozostałe parametry huba (`tag`, `kind`) przechodzą bez zmian.
   */
  const routeTag = typeof routeSearch.tag === "string" ? routeSearch.tag : "";
  const finishPostFocus = useCallback(
    (postId: string): void => {
      setFocusHandled(postId);
      void navigate({
        to: "/club/$clubSlug",
        params: { clubSlug },
        search: {
          ...(routeTag !== "" ? { tag: routeTag } : {}),
          ...(kind !== null ? { kind } : {}),
        },
        replace: true,
        // Bez tego router przewija na górę strony i kasuje `scrollIntoView`.
        resetScroll: false,
      });
    },
    [navigate, clubSlug, routeTag, kind],
  );

  // Karta musi STAĆ w DOM-ie: wpisy bywają wczytane, zanim lista wątków
  // zdejmie szkielet, a pod wyszukiwaniem strumienia nie ma wcale.
  const focusReady =
    pendingFocus !== null &&
    !searching &&
    !threadsQ.isPending &&
    !(threadsQ.isError && threadsQ.data === undefined) &&
    feed.some((entry) => entry.kind === "post" && entry.post.id === pendingFocus);
  useEffect(() => {
    if (!focusReady || pendingFocus === null) return;
    // Klatka zwłoki: karta rozwija komentarze w tym samym commicie, a układ
    // ma się ustalić, zanim policzymy, dokąd przewinąć.
    const frame = requestAnimationFrame(() => {
      const card = document.querySelector<HTMLElement>(`[data-post-id="${pendingFocus}"]`);
      if (card === null) return;
      card.scrollIntoView({
        block: "center",
        behavior: prefersReducedMotion() ? "auto" : "smooth",
      });
      finishPostFocus(pendingFocus);
    });
    return () => cancelAnimationFrame(frame);
  }, [focusReady, pendingFocus, finishPostFocus]);

  // WPIS SPOZA PIERWSZEJ STRONY. Ściana przychodzi po 20 wpisów, a hub sam
  // jej nie doczytuje - wpis 25. nigdy nie stanąłby w strumieniu. Szukamy go
  // kolejnymi stronami (z limitem), a gdy go nie ma (usunięty, poza zasięgiem
  // czytelnika, awaria) - mówimy to i kończymy wizytę zamiast czekać w ciszy.
  // Czekamy, aż zawężenia zejdą: inaczej pierwsza klatka szukałaby jeszcze
  // w ścianie działu i ogłosiła brak wpisu, który leży w ścianie klubu.
  const focusPagesRef = useRef<{ id: string | null; pages: number }>({ id: null, pages: 0 });
  const focusLoaded = pendingFocus !== null && posts.some((post) => post.id === pendingFocus);
  const focusUnfiltered = groupId === null && (mode === "all" || mode === "posts") && !searching;
  const {
    isPending: postsPending,
    isError: postsError,
    isFetchingNextPage: postsFetchingNext,
    hasNextPage: postsHasNext,
    fetchNextPage: fetchNextPosts,
  } = postsQ;
  useEffect(() => {
    if (pendingFocus === null || focusLoaded || !focusUnfiltered) return;
    if (postsPending || postsFetchingNext) return;
    if (focusPagesRef.current.id !== pendingFocus) {
      focusPagesRef.current = { id: pendingFocus, pages: 0 };
    }
    if (!postsError && postsHasNext && focusPagesRef.current.pages < POST_FOCUS_MAX_PAGES) {
      focusPagesRef.current.pages += 1;
      void fetchNextPosts();
      return;
    }
    toast.info(t("club.hub.postFocus.unavailable"));
    finishPostFocus(pendingFocus);
  }, [
    pendingFocus,
    focusLoaded,
    focusUnfiltered,
    postsPending,
    postsError,
    postsFetchingNext,
    postsHasNext,
    fetchNextPosts,
    finishPostFocus,
    t,
  ]);

  const threadReactionsQ = useClubReactions({ targetType: "thread", targetIds: feedThreadIds });
  // Gość nie dostaje nazwisk (RPC jest tylko dla zalogowanych); liczniki pod
  // wpisem widzi dalej, bo przychodzą z `useClubReactions`.
  const threadActorsQ = useClubReactionActors({
    targetType: "thread",
    targetIds: feedThreadIds,
    enabled: signedIn,
  });
  const toggleThreadReaction = useToggleClubReaction({
    targetType: "thread",
    targetIds: feedThreadIds,
  });

  const groups = useMemo(() => groupsQ.data ?? [], [groupsQ.data]);
  // Dział z adresu (szyna na stronie wątku) jest WEJŚCIEM: ustawia filtr i znika,
  // bo dalej filtr należy do czytelnika. Dział spoza listy (usunięty, zamknięty)
  // odsiałby wszystko bez słowa, więc go nie bierzemy.
  useEffect(() => {
    if (routeGroup === null || groupsQ.data === undefined) return;
    setGroupId(groupsQ.data.some((group) => group.id === routeGroup) ? routeGroup : null);
    void navigate({
      to: "/club/$clubSlug",
      params: { clubSlug },
      search: (previous) => ({ ...previous, kind: kind ?? undefined, group: undefined }),
      replace: true,
    });
  }, [routeGroup, groupsQ.data, navigate, clubSlug, kind]);
  const groupTree = useMemo(() => buildClubGroupTree(groups), [groups]);
  const groupPath = useMemo(() => clubGroupPath(groupTree, groupId), [groupTree, groupId]);
  const activeGroupNode = groupPath.length > 0 ? groupPath[groupPath.length - 1] : null;
  // Kolor i ikona działu liczone RAZ na render listy, nie raz na kartę.
  const sourceIndex = useMemo(() => buildClubSourceIndex(groups, lang), [groups, lang]);
  const sourceThreads = useMemo(
    () => (sourceThreadsQ.data?.pages ?? []).flatMap((page) => page.rows),
    [sourceThreadsQ.data],
  );

  const availableSorts = CLUB_THREAD_SORTS.filter(
    (value) => signedIn || !CLUB_THREAD_SORTS_REQUIRING_SESSION.includes(value),
  );

  // Zawężenie wątkowe włączone w trybie "Wszystko" przestawia strumień na
  // "Wątki". Bez tego użytkownik zawęża rodzaj wątku i dalej widzi dokumenty
  // oraz terminy, których to zawężenie nie dotyczy - czyli filtr wygląda na
  // zepsuty. Przestawienie jest WIDOCZNE, bo rusza się segmentowany
  // przełącznik obok; cicha zmiana źródła byłaby gorsza niż niespójność.
  const applyThreadFilter = (change: () => void, becomesActive: boolean): void => {
    change();
    if (becomesActive && mode === "all") setMode("threads");
  };

  // DOŁADOWANIE PRZY DOJŚCIU DO KOŃCA. Przycisk zostaje - jest jawną kontrolką
  // dla klawiatury i czytnika ekranu, i jedyną drogą, gdy obserwator nie ruszy.
  // Obserwator go tylko UPRZEDZA: czytelnik, który doszedł do końca strony,
  // już zadeklarował zamiar czytania dalej, więc kazanie mu celować w przycisk
  // jest podatkiem od tej deklaracji.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  // Doładowuje się to, co stoi w strumieniu: „Wszystko" miesza ścianę z wątkami,
  // więc ciągnie dalej każde z dwóch źródeł, które ma jeszcze stronę.
  const { fetchNextPage: fetchNextThreads } = threadsQ;
  const showsPosts = shownMode === "posts" || shownMode === "all";
  const showsThreads = shownMode !== "posts";
  const moreThreads = showsThreads && threadsQ.hasNextPage;
  const morePosts = showsPosts && postsHasNext;
  const hasNextPage = moreThreads || morePosts;
  const isFetchingNextPage =
    (showsThreads && threadsQ.isFetchingNextPage) || (showsPosts && postsFetchingNext);
  const fetchNextPage = useCallback(() => {
    if (moreThreads) void fetchNextThreads();
    if (morePosts) void fetchNextPosts();
  }, [moreThreads, morePosts, fetchNextThreads, fetchNextPosts]);
  useEffect(() => {
    const node = sentinelRef.current;
    if (node === null || !hasNextPage || isFetchingNextPage) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) fetchNextPage();
      },
      // Margines dolny: strona zaczyna się ładować, ZANIM czytelnik dobije do
      // krawędzi, więc lista rzadko kiedy w ogóle się zatrzymuje.
      { rootMargin: "600px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const feedOptions = CLUB_FEED_MODES.map((value) => ({
    value,
    label: t(`club.hub.feed.mode.${value}`),
    icon: FEED_ICONS[value],
    count:
      value === "posts"
        ? (postsQ.data?.pages[0]?.total ?? 0)
        : value === "documents"
          ? (documentsQ.data?.total ?? 0)
          : value === "calendar"
            ? events.length
            : undefined,
  }));

  // KOLEJNOŚĆ PRAWEJ KOLUMNY JEST TEZĄ - i po A32 jest to teza o LUDZIACH.
  //
  // Do A31 kolumnę otwierał panel źródeł ("skąd pochodzi to, co widzę"),
  // a zamykał puls liczący wpisy. Oba mówiły o treści. Nowa kolejność
  // odpowiada na pytania w takim porządku, w jakim realnie zapadają decyzje
  // członka think tanku:
  //
  //   0. WPISY BEZ ODPOWIEDZI - tylko dla prowadzących i tylko, gdy coś czeka.
  //      Stoją przed `context`, nie w nim: poniżej `xl` szyna leży pod
  //      strumieniem, a tam tę samą listę otwiera przycisk obok „Filtrów".
  //   1. TABLICA "SZUKAM / OFERUJĘ" - jedyna powierzchnia, która daje POWÓD,
  //      żeby odezwać się do konkretnej osoby dziś. Stoi pierwsza, bo jest
  //      najsilniejszym mechanizmem sieciującym z całej szyny i jako jedyna
  //      działa także wtedy, gdy w klubie akurat nic się nie dzieje.
  //   2. NAJBLIŻSZE SPOTKANIE + KTO BĘDZIE - most do formatów offline.
  //      Lista potwierdzonych konwertuje, sama data nie.
  //   3. SKŁAD Z SYGNAŁEM OBECNOŚCI - "czy ktokolwiek tu jest": sześć twarzy
  //      dobieranych rotacyjnie i trzy liczby o ludziach.
  //   4. POZNAJ CZŁONKA - jedna twarz tygodniowo, żeby skład przestał być
  //      listą nazwisk.
  //   5. ETAP i 6. ŚWIEŻE MATERIAŁY - kontekst pracy, bez zmian.
  //
  // Cztery pierwsze panele mówią WYŁĄCZNIE o ludziach i stoją bez przerwy -
  // dlatego dorobek klubu wypadł stąd w A34 razem z całym modułem: lista
  // materiałów w środku tego ciągu przerywała go pytaniem, na które i tak
  // odpowiada biblioteka.
  //
  // Panel źródeł zniknął w całości: drzewo działów z licznikami stoi w LEWEJ
  // szynie, a każda karta strumienia niesie chip działu, którym można zawęzić
  // listę - trzeci byt mówiący to samo dodawał wysokości, nie informacji.
  const context = (
    <>
      {/* Najbliższe spotkanie stoi NAD giełdą "Szukam / Oferuję": most do
          formatów offline konwertuje przez listę potwierdzonych osób, więc
          musi trafiać w pierwsze spojrzenie na szynę. */}
      <ClubMeetingPanel
        clubSlug={clubSlug}
        clubId={club.id}
        events={events}
        // Patrz trasa spotkania: `can_see_members` przepuszcza anonima
        // w klubie `public`, a RPC z nazwiskami jest dla niego zamkniete.
        canSeeMembers={signedIn && club.can_see_members}
        canRsvp={signedIn && club.can_reply}
        canManage={signedIn && club.can_manage}
      />
      <ClubBoardPanel clubSlug={clubSlug} clubId={club.id} canPost={signedIn && club.can_reply} />

      <ClubRosterPanel
        clubSlug={clubSlug}
        clubId={club.id}
        canSeeMembers={club.can_see_members}
        canDeclare={signedIn && club.can_reply}
        locale={locale}
      />
      <ClubSpotlightPanel clubSlug={clubSlug} clubId={club.id} />
      <ClubStagePanel clubSlug={clubSlug} milestones={milestones} today={localToday()} />
      <ClubFreshDocsPanel clubSlug={clubSlug} documents={documents} />
    </>
  );

  // Jeden stan dla przycisku „Filtry" i rzędu chipów - dwie kopie z czasem
  // liczyłyby co innego.
  const filterTriggerRef = useRef<HTMLButtonElement | null>(null);
  const filterState: ClubStreamFilterState = {
    groups,
    groupId,
    onGroupChange: setGroupId,
    // Zawężenia dotyczą WĄTKÓW - nad dokumentami, terminami i wpisami nie
    // miałyby czego odsiać.
    threadFilters: kind !== null || mode === "all" || mode === "threads",
    kind,
    // Rodzaj z adresu pokazuje wątki niezależnie od trybu. Zdjęty zostawia
    // czytelnika przy nich - inaczej strumień wracałby do wpisów, a przycisk
    // „Filtry" znikałby razem z fokusem.
    onKindChange: (next) => {
      applyThreadFilter(() => setKind(next), next !== null);
      if (next === null && kind !== null && mode !== "all") setMode("threads");
    },
    anchoredOnly,
    onAnchoredOnlyChange: (next) => applyThreadFilter(() => setAnchoredOnly(next), next),
    unreadOnly,
    onUnreadOnlyChange: (next) => applyThreadFilter(() => setUnreadOnly(next), next),
    canFilterUnread: signedIn,
    topic,
    onTopicChange: (next) => applyThreadFilter(() => setTopic(next), next !== null),
    // Liczniki obszarów jadą z WSZYSTKICH wątków klubu, nie z zawężonych.
    threads: sourceThreads,
    catalog: topicsCatalog,
    sort,
    sorts: availableSorts,
    onSortChange: setSort,
  };

  // „Moje", „Śledzone" i „Bez odpowiedzi" odsiewają wątki tak samo jak filtr.
  const threadsNarrowed =
    filterState.threadFilters &&
    (kind !== null ||
      anchoredOnly ||
      topic !== null ||
      (signedIn && unreadOnly) ||
      sort !== DEFAULT_CLUB_SORT);

  return (
    <div className="mx-auto w-full max-w-page-[1600px] px-3 pb-5 pt-3 sm:px-5 lg:px-8">
      {settingsOpen ? (
        <Suspense fallback={null}>
          <ClubSettingsDialog club={club} open={settingsOpen} onOpenChange={setSettingsOpen} />
        </Suspense>
      ) : null}
      <ClubHubHeader club={club} onEdit={() => setSettingsOpen(true)} className="mb-3" />

      <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_20rem]">
        {/* Lewa szyna: tylko od `lg`. Niżej jej nawigacja wraca paskiem. */}
        <aside
          style={HUB_RAIL_STICKY}
          className="hidden lg:sticky lg:block lg:overflow-y-auto lg:overscroll-contain lg:pr-1 [scrollbar-width:thin]"
        >
          <ClubHubRail
            clubSlug={clubSlug}
            canSeeMembers={club.can_see_members}
            groups={groups}
            policyArea={club.policy_area}
            activeGroupId={groupId}
            onGroupChange={setGroupId}
            // Liczby przy kafelkach biorą się WYŁĄCZNIE z zapytań, które hub
            // i tak wykonuje - szyna nie dokłada ani jednego round-tripu po to,
            // żeby narysować plakietkę.
            counts={{
              threads: club.thread_count,
              documents: documentsQ.data?.total,
              calendar: events.length,
              schedule: milestones.length,
              members: club.member_count,
            }}
            hasRules={pickLocalized(club, "rules", lang) !== ""}
          />
        </aside>

        <div className="min-w-0">
          <ClubHubSectionBar
            clubSlug={clubSlug}
            canSeeMembers={club.can_see_members}
            className="mb-2 lg:hidden"
          />

          {activeGroupNode !== null ? (
            <ClubGroupPanel
              node={activeGroupNode}
              path={groupPath}
              documentCount={documentsQ.data?.total ?? 0}
              onGroupChange={setGroupId}
              className="mb-3"
            />
          ) : null}

          <ClubCreatePanel
            // Szkic i rozwinięcie należą do klubu - bez klucza przejście do
            // innego klubu zostawiłoby w polu tekst poprzedniego.
            key={club.id}
            clubSlug={clubSlug}
            clubId={club.id}
            groupId={groupId}
            groups={groups}
            threads={sourceThreads}
            canPost={signedIn && club.can_reply}
            canPostThread={club.can_post_thread}
            whoCanPost={club.who_can_post}
            preModerated={club.reason === "pre_moderation"}
            className="mb-2"
          />

          {/* Tytuły kart to <h3>: poniżej `lg` nie ma szyny z jej <h2>, a powyżej
              należałyby do ostatniego działu szyny. */}
          <h2 className="sr-only">{t("club.hub.feed.modeLabel")}</h2>

          {/* Pasek sterowania strumieniem: fraza + „Filtry" (z porządkiem).
              Filtr trybu stoi osobno pod spodem, bo zmienia ŹRÓDŁO. */}
          {activeTag !== "" ? (
            <div className="mb-2 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-[6px] bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                {t("club.inline.tagFilter", { tag: activeTag })}
              </span>
              <button
                type="button"
                onClick={clearTag}
                className="text-xs text-muted-foreground underline-offset-2 hover:underline"
              >
                {t("club.inline.tagClear")}
              </button>
            </div>
          ) : null}

          {/* Wysokość pola ustawia motyw - przycisk rozciąga się do niego. */}
          <div className="mb-2 flex items-stretch gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("club.searchPlaceholder")}
                aria-label={t("club.searchPlaceholder")}
                className="rounded-[6px] py-0 pl-9 pr-9"
              />
              {query !== "" ? (
                <button
                  type="button"
                  onClick={clearTag}
                  aria-label={t("club.searchClear")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
            {moderates ? (
              <Suspense fallback={null}>
                <ClubUnansweredEntry clubId={club.id} clubSlug={clubSlug} />
              </Suspense>
            ) : null}
            {/* Wyszukiwanie zastępuje strumień, więc nie ma czego zawężać. */}
            {searching ? null : (
              <ClubStreamFilters state={filterState} triggerRef={filterTriggerRef} />
            )}
          </div>

          {!searching ? (
            <>
              <ClubSegmented
                value={shownMode}
                options={feedOptions}
                onChange={(next) => {
                  setMode(next);
                  if (kind !== null && next !== "threads") setKind(null);
                }}
                ariaLabel={t("club.hub.feed.modeLabel")}
                dense
                className="mb-2"
              />
              <ClubActiveFilterChips
                state={filterState}
                triggerRef={filterTriggerRef}
                className="mb-2"
              />
              <ClubCycleStrip
                // Przejście do innego klubu zaczyna od nowa: pasek znów czeka
                // na jego strumień.
                key={club.id}
                clubId={club.id}
                clubSlug={clubSlug}
                streamReady={!threadsQ.isPending}
                className="mb-2"
              />
            </>
          ) : null}

          {searching ? (
            <ClubGlobalSearchResults
              hits={searchQ.data ?? []}
              pending={searchQ.isPending}
              failed={searchQ.isError}
              query={debouncedQuery}
              onRetry={() => void searchQ.refetch()}
            />
          ) : threadsQ.isError && threadsQ.data === undefined ? (
            <ClubErrorNotice onRetry={() => void threadsQ.refetch()} />
          ) : threadsQ.isPending ? (
            <ClubThreadListSkeleton />
          ) : feed.length === 0 ? (
            <p className={cn(HUB_SURFACE, "p-10 text-center text-sm text-muted-foreground")}>
              {/* Pustka Z ZAWĘŻENIEM to nie jest pusty klub. Komunikat
                  "nie ma jeszcze tematów" pod włączonym filtrem jest po
                  prostu nieprawdą i wypycha użytkownika z klubu, który ma
                  treść dwa kliknięcia dalej. */}
              {threadsNarrowed
                ? t("club.filters.empty")
                : mode === "all"
                  ? t("club.noThreads")
                  : t(`club.hub.feed.empty.${mode}`)}
            </p>
          ) : (
            <MentionDirectoryProvider slugs={feedDirectorySlugs} lang={lang}>
              <div className="flex flex-col gap-3">
                {feed.map((entry, index) => (
                  <ClubFeedItem
                    key={entry.key}
                    entry={entry}
                    index={index}
                    clubSlug={clubSlug}
                    mediaUrls={mediaUrls}
                    sourceIndex={sourceIndex}
                    activeGroupId={groupId}
                    onSourceSelect={setGroupId}
                    topicsCatalog={topicsCatalog}
                    activeTopic={topic}
                    onTopicSelect={(next) => applyThreadFilter(() => setTopic(next), next !== null)}
                    onPostLike={(postId) => {
                      toggleLike.mutate(postId, {
                        onSuccess: () => void postsQ.refetch(),
                      });
                    }}
                    onPostDelete={(postId) =>
                      // Udane usunięcie widać: wpis znika ze ściany.
                      deletePost.mutate(postId, {
                        onError: () => toast.error(t("club.post.deleteFailed")),
                      })
                    }
                    threadReactions={threadReactionsQ.data}
                    threadReactionActors={signedIn ? threadActorsQ.data : undefined}
                    reactionsPending={toggleThreadReaction.isPending}
                    canReact={signedIn && club.can_reply}
                    onThreadReact={(threadId, kind, active) =>
                      toggleThreadReaction.mutate({ targetId: threadId, kind, active })
                    }
                    clubId={club.id}
                    signedIn={signedIn}
                    focusPostId={pendingFocus}
                    focusReply={focusReply}
                  />
                ))}
              </div>
            </MentionDirectoryProvider>
          )}

          {/* Doładowanie dotyczy wątków i wpisów - konteksty przyjechały w całości. */}
          {!searching && shownMode !== "documents" && shownMode !== "calendar" && hasNextPage ? (
            <>
              <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
              <div className="mt-4 text-center">
                <Button
                  variant="outline"
                  className="rounded-lg"
                  disabled={isFetchingNextPage}
                  onClick={fetchNextPage}
                >
                  {isFetchingNextPage ? t("club.loadingMore") : t("club.loadMore")}
                </Button>
              </div>
            </>
          ) : null}

          {/* Kontekst na telefonie i tablecie: POD strumieniem - patrz nagłówek. */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:hidden">{context}</div>
        </div>

        <aside
          style={HUB_RAIL_STICKY}
          className="hidden xl:sticky xl:block xl:overflow-y-auto xl:overscroll-contain xl:pl-1 [scrollbar-width:thin]"
        >
          <div className="flex flex-col gap-3">
            {moderates ? (
              <Suspense fallback={null}>
                <ClubUnansweredPanel clubId={club.id} clubSlug={clubSlug} />
              </Suspense>
            ) : null}
            {context}
          </div>
        </aside>
      </div>
    </div>
  );
}
