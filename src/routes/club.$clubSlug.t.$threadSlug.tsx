// /club/$clubSlug/t/$threadSlug - widok wątku.
//
// Nowe odpowiedzi NIE WSKAKUJĄ same do widoku. Gdy przyjdą, pojawia się pasek
// "N nowych odpowiedzi - pokaż". Wstawianie treści pod kursorem czytającego to
// najczęstszy błąd UX w tej klasie produktów: czat może sobie na to pozwolić,
// długa deliberacja nie (V1 §5.4). Mechanikę trzyma `useDeferredReplies` -
// wcześniej ten komentarz opisywał zachowanie, którego kod nie miał, a globalna
// inwalidacja z szyny zdarzeń robiła dokładnie to, przed czym on ostrzega.
//
// Kompozytor reużywa `MentionTextarea` (V1 §4.1): parser wzmianek po stronie
// bazy (`process_mentions` dla `club_reply`) jest wpięty od A12, więc bez
// podpowiedzi w polu jedyną drogą do wzmianki było wpisanie sluga z pamięci.
//
// Wejście "Zgłoś" stoi przy KAŻDYM wpisie - wątku i odpowiedzi (V1 §7).
//
// Od A28 widok jest PRZESTRZENIĄ ROBOCZĄ, nie samą dyskusją. Kolejność: linia
// kontekstu klubu (`ClubPageFrame`), post otwierający z sondażem albo
// stanowiskami, belka zakładek, a pod nią dyskusja - pierwsza i domyślna
// zakładka. Post stoi NAD belką, więc tytuł jest pierwszą rzeczą na ekranie
// i nie znika, gdy czytelnik otworzy dokumenty albo pytania. Reszta paneli
// (uczestnicy, źródła, harmonogram, pytania, głosowania, powiązania, dane,
// szukanie) mieszka w `ClubThreadWorkspace` i ładuje się leniwie. Trasa celowo
// NIE oddaje dyskusji do powłoki: eksperci, odpowiedzi i kompozytor mają się
// renderować bez czekania na cokolwiek z A28, więc jadą jako `children`.
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { flushSync } from "react-dom";
import { createFileRoute, Link } from "@tanstack/react-router";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  CheckCircle2,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  Pencil,
  Pin,
  ShieldQuestion,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { normalizeClubThreadIcon } from "@/lib/clubs/threadIcons";
import {
  ClubDossierKind,
  ClubDossierRow,
  clubThreadTone,
} from "@/components/clubs/atoms/ClubDossierRow";

import { ClubThreadKindIcon } from "@/components/clubs/atoms/ClubThreadKindIcon";
import { ClubTopicChip } from "@/components/clubs/atoms/ClubTopicChip";
import { useClubTopics } from "@/lib/clubs/useClubTopics";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MentionTextarea } from "@/components/mentions/MentionTextarea";
import {
  useClubBySlug,
  useClubReactions,
  useClubReactionActors,
  useClubReplies,
  useClubStanceSummary,
  useClubThread,
  useEditClubReply,
  useEditClubThread,
  useMyThreadSubscription,
  useReplyToThread,
  useResolveClubThread,
  useSetClubStance,
  useSetThreadSubscription,
  useToggleClubReaction,
} from "@/lib/clubs/useClubs";
import { useDeferredReplies } from "@/lib/clubs/useDeferredReplies";
import {
  CLUB_HOVER_ICON_ONLY,
  ClubHoverActionBody,
  clubHoverActionClass,
} from "@/components/clubs/atoms/ClubHoverAction";
import { ClubReactionBar } from "@/components/clubs/molecules/ClubReactionBar";
import { ClubReactionAvatars } from "@/components/clubs/molecules/ClubReactionAvatars";
import { ClubFollowButton } from "@/components/clubs/molecules/ClubFollowButton";
import { ClubInlineEditor } from "@/components/clubs/molecules/ClubInlineEditor";
import { ClubStanceBar } from "@/components/clubs/molecules/ClubStanceBar";

import { ClubNewRepliesBar } from "@/components/clubs/molecules/ClubNewRepliesBar";
import { ClubReplyJump } from "@/components/clubs/molecules/ClubReplyJump";
import { ClubReportButton } from "@/components/clubs/molecules/ClubReportButton";
import { ClubThreadChatActions } from "@/components/clubs/molecules/ClubThreadChatActions";
import { ClubErrorNotice } from "@/components/clubs/molecules/ClubErrorNotice";
import { ClubAuthorAvatar } from "@/components/clubs/atoms/ClubAuthorAvatar";
import { ClubAuthorIdentity } from "@/components/clubs/atoms/ClubAuthorIdentity";
import {
  Discussion,
  DiscussionExpand,
  DiscussionItem,
  DiscussionReplies,
} from "@/components/ui/discussion";
import { MentionDirectoryProvider } from "@/components/mentions/MentionDirectory";
import { collectMentionSlugs, withAuthorSlugs } from "@/lib/mentions/directory";
import { splitInline } from "@/lib/clubs/inlineSegments";
import { countDescendants, revealBranch, toggleBranch } from "@/lib/discussion/branches";
import { ClubProse } from "@/components/clubs/atoms/ClubProse";

import { ClubThreadListSkeleton, Shimmer } from "@/components/clubs/atoms/ClubSkeletons";
import { ClubThreadWorkspace } from "@/components/clubs/organisms/ClubThreadWorkspace";
import { ClubPageFrame } from "@/components/clubs/organisms/ClubPageFrame";
import { useClubThreadWorkspace } from "@/lib/clubs/useClubWorkspace";
import { EMPTY_WORKSPACE_SUMMARY } from "@/lib/clubs/workspaceTypes";
import { buildClubHead } from "@/lib/clubs/clubHead";
import { clubHeadLoader } from "@/lib/clubs/clubHeadLoader";
import { formatDateTime, formatDateTimeAttr } from "@/lib/i18n/format";
import {
  buildClubReplyTree,
  toAuthorLabel,
  type ClubReactionKind,
  type ClubReactionActor,
  type ClubReactionTally,
  type ClubReplyNode,
  type ClubReplySort,
} from "@/lib/clubs/types";
// Reguły tej trasy (etapy wczytywania, uprawnienia wpisu, licznik strony,
// rozstrzygnięcie) mieszkają w warstwie `lib` i mają własne tabele przypadków -
// patrz nagłówek `threadPageView.ts`. Trasa je WOŁA, nie liczy.
import {
  clubReactionTotal,
  clubReplyCapabilities,
  clubRepliesMeter,
  clubResolveToastKey,
  clubThreadCapabilities,
  clubThreadHasResolution,
  resolveClubThreadStage,
  CLUB_RESOLVE_LABEL_KEYS,
  type ClubResolveAction,
} from "@/lib/clubs/threadPageView";
import {
  canSubmitClubReply,
  clubBlockedReplyKey,
  clubComposerHeadingKey,
  clubComposerKeyIntent,
  clubReplyBodyLength,
  clubReplyQuote,
  showsClubReplyCounter,
  CLUB_REPLY_BODY_MAX,
} from "@/lib/clubs/threadComposer";
import {
  readDraftIntent,
  readFeedDraft,
  replyTargetKey,
  threadPageDraftKey,
  useDraftIntent,
  useFeedDraft,
  withoutSent,
} from "@/components/clubs/molecules/feedDrafts";
import { ensureClubI18n } from "@/lib/i18n-club";

/**
 * Sondaż i dialog zgłoszenia są ŁADOWANE LENIWIE - ta sama konwencja, co
 * `lazyBlockViews` dla bloków interaktywnych, i z tego samego powodu:
 *
 *   * sondaż ciągnie za sobą całą warstwę `polls` (zapytania publiczne,
 *     głosowanie, słupki), a dotyczy JEDNEGO z sześciu rodzajów wątku;
 *   * dialog zgłoszenia ciągnie radix Dialog, a otwiera się raz na wiele
 *     tysięcy odsłon.
 *
 * Statyczny import obu wciągał je do wspólnego grafu każdej odsłony wątku,
 * czyli płaciliśmy za nie zawsze, żeby użyć ich prawie nigdy.
 */
const ClubThreadPoll = lazy(() =>
  import("@/components/clubs/organisms/ClubThreadPoll").then((m) => ({
    default: m.ClubThreadPoll,
  })),
);

// Eksperci wątku (A32) - leniwie, tą samą konwencją co sondaż i panele A28.
// Panel milczy w klubie ukrywającym skład i w wątku bez obszaru tematycznego,
// więc dla sporej części wątków jego kod nie ma prawa być pobrany w ogóle.
const ClubThreadExpertsPanel = lazy(() =>
  import("@/components/clubs/organisms/ClubThreadExpertsPanel").then((m) => ({
    default: m.ClubThreadExpertsPanel,
  })),
);

export const Route = createFileRoute("/club/$clubSlug/t/$threadSlug")({
  // `?reply=1` przychodzi z paska zaangażowania w strumieniu huba. Reakcja
  // zostaje na karcie, ale KOMENTARZ prowadzi tutaj - i musi wylądować w
  // kompozytorze, a nie na górze strony pod postem otwierającym. Bez tego
  // parametru "Komentuj" byłoby zwykłym linkiem do wątku, a użytkownik i tak
  // musiałby sam przewinąć do dołu i znaleźć pole.
  validateSearch: (search: Record<string, unknown>): { reply?: true } => {
    const raw = search["reply"];
    return raw === true || raw === "true" || raw === "1" ? { reply: true } : {};
  },
  // Naglowek potrzebuje widocznosci klubu, zeby rozstrzygnac indeksowalnosc,
  // a head() jest synchroniczne. Loader dowozi kartę klubu do cache (widok i tak
  // ją zaraz przeczyta, więc to nie jest dodatkowy round-trip) i zwraca z niej
  // MINIMUM. Awaria backendu kończy się `null`, czyli `noindex` - trasa nadal
  // się renderuje (doktryna odporności publicznych tras).
  // Kartę klubu czyta RAZ loader UKŁADU `/club/$clubSlug`; tutaj zostaje sam
  // odczyt z cache'u na potrzeby nagłówka - zero round-tripów (F09).
  loader: ({ context, params, parentMatchPromise }) =>
    clubHeadLoader(context.queryClient, params.clubSlug, parentMatchPromise),
  head: ({ loaderData, params }) =>
    buildClubHead({
      fallbackPath: `/club/${params.clubSlug}/t/${params.threadSlug}`,
      club: loaderData?.club ?? null,
    }),
  // Bez tego przejście z wątku do wątku niosło stan pierwszego: adresata
  // odpowiedzi, otwarty edytor i zwinięte gałęzie. Tekst odpowiedzi i tak
  // przeżywa - ma własny szkic (`threadPageDraftKey`).
  remountDeps: ({ params }) => params,
  component: ClubThreadView,
});

function ClubThreadView() {
  ensureClubI18n();
  const { t, i18n } = useTranslation();
  const lang: "pl" | "en" = (i18n.language ?? "pl").startsWith("pl") ? "pl" : "en";
  const { clubSlug, threadSlug } = Route.useParams();
  const { reply: replyIntent } = Route.useSearch();
  const { user } = useAuth();
  const { topics: topicCatalog } = useClubTopics();

  const clubQ = useClubBySlug(clubSlug);
  const club = clubQ.data ?? null;
  const threadQ = useClubThread({ clubId: club?.id, slug: threadSlug });
  const thread = threadQ.data ?? null;
  // Nazwa spoza katalogu degraduje do braku ikony - patrz `threadIcons.ts`.
  const threadIcon = normalizeClubThreadIcon(thread?.icon ?? null);
  // Ton grzbietu = rodzaj wątku - ten sam, co w wierszu strumienia.
  const threadTone = clubThreadTone(thread?.kind ?? null);

  const [replySort, setReplySort] = useState<ClubReplySort>("chronological");
  const repliesQ = useClubReplies({ threadId: thread?.id, sort: replySort });

  // Szkic należy do TEGO wątku i pamięta, że miał pójść anonimowo i do kogo.
  const draftKey = threadPageDraftKey(thread?.id ?? "");
  const [body, setBody] = useFeedDraft(draftKey);
  const [intent, setIntent] = useDraftIntent(draftKey);
  const targetKey = replyTargetKey(draftKey);
  const [target, setReplyTo] = useDraftIntent(targetKey);
  const replyTo = target ?? null;
  // Bez czekającego tekstu wejście na wątek zaczyna od domyślnego podpisu
  // i odpowiedzi do całego wątku.
  useEffect(() => {
    if (readFeedDraft(draftKey) !== "") return;
    setIntent(undefined);
    setReplyTo(undefined);
  }, [draftKey, setIntent, setReplyTo]);
  /** Ostatnia odpowiedź poszła do kolejki moderacji - patrz `submitReply`. */
  const [queued, setQueued] = useState(false);
  // Redakcja: `"thread"` albo id odpowiedzi. Jeden stan, bo w danej chwili
  // otwarty jest najwyżej jeden edytor - dwa naraz to dwie wersje tej samej
  // dyskusji na ekranie.
  const [editing, setEditing] = useState<string | null>(null);
  // Zbiór ZWINIĘTYCH gałęzi, kluczowany po id odpowiedzi. Pusty zbiór znaczy
  // „wszystko rozwinięte", więc odpowiedź, która właśnie przyszła, jest widoczna
  // bez dopisywania jej gdziekolwiek. Klucz po id, a nie po pozycji: nowa partia
  // z `useDeferredReplies` przestawiłaby stan indeksowany na złe gałęzie.
  const [collapsedBranches, setCollapsedBranches] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );

  const replyM = useReplyToThread(club?.id ?? "", threadSlug);
  const resolveM = useResolveClubThread(club?.id ?? "", threadSlug);
  const editThreadM = useEditClubThread(club?.id ?? "", threadSlug);
  const editReplyM = useEditClubReply(threadQ.data?.id ?? "");

  // Stanowiska tylko dla wątku typu "stanowisko" - baza odrzuca resztę
  // z 22023, więc pytanie o nie gdzie indziej byłoby pytaniem o błąd.
  const isPosition = threadQ.data?.kind === "position";
  const stanceQ = useClubStanceSummary(isPosition ? threadQ.data?.id : undefined);
  const setStanceM = useSetClubStance(threadQ.data?.id ?? "");
  const subscriptionQ = useMyThreadSubscription(threadQ.data?.id);
  const setSubscriptionM = useSetThreadSubscription(threadQ.data?.id ?? "");

  // Liczniki paneli - JEDNO wywołanie na całą belkę zakładek. Osiem zapytań
  // liczących po jednym liczniku to osiem round-tripów, zanim czytelnik
  // zobaczy, że w wątku nie ma ŻADNEGO dokumentu; a właśnie ta informacja
  // decyduje, czy w ogóle kliknie.
  const workspaceQ = useClubThreadWorkspace(threadQ.data?.id);

  // Projekcja odroczona: dane są świeże (licznik w pasku musi być prawdziwy),
  // renderujemy tylko to, co czytelnik przyjął.
  const deferred = useDeferredReplies(repliesQ.data?.rows, thread?.id);

  // Dwie partie, dwa zapytania wsadowe - nigdy jedno na wpis.
  const threadIds = thread ? [thread.id] : [];
  const replyIds = deferred.rows.map((r) => r.id);
  const threadReactionsQ = useClubReactions({ targetType: "thread", targetIds: threadIds });
  const replyReactionsQ = useClubReactions({ targetType: "reply", targetIds: replyIds });
  const toggleThreadReaction = useToggleClubReaction({
    targetType: "thread",
    targetIds: threadIds,
  });
  const toggleReplyReaction = useToggleClubReaction({ targetType: "reply", targetIds: replyIds });
  // Twarze: jedno zapytanie wsadowe na partię, tak samo jak liczniki.
  // Gość nie dostaje nazwisk (RPC jest tylko dla zalogowanych), widzi liczniki.
  // Klucz zapytania nie zna czytelnika, więc po wylogowaniu wynik z pamięci
  // trzeba pominąć także przy renderze.
  const signedIn = user !== null && user !== undefined;
  const threadActorsQ = useClubReactionActors({
    targetType: "thread",
    targetIds: threadIds,
    enabled: signedIn,
  });
  const replyActorsQ = useClubReactionActors({
    targetType: "reply",
    targetIds: replyIds,
    enabled: signedIn,
  });

  // Hooki kompozytora muszą być wywołane PRZED stanami loading/error/404.
  // Pierwszy render kończy się zwykle na szkielecie, a następny pokazuje wątek;
  // trzymanie tych hooków pod wczesnymi returnami zmieniało wtedy kolejność
  // hooków i React przerywał nawigację błędem "Rendered more hooks".
  const composerRef = useRef<HTMLElement | null>(null);
  const focusedRef = useRef(false);
  useEffect(() => {
    if (replyIntent !== true || thread === null || focusedRef.current) return;
    const node = composerRef.current;
    if (node === null) return;
    focusedRef.current = true;
    // Wejście z "Komentuj" NIE przewija już do kompozytora na dole. Czytelnik
    // ma zacząć od góry wątku (kontekst dyskusji), a dopiero potem zejść do
    // odpowiedzi - dlatego ustawiamy widok na początek strony, a pole tekstowe
    // dostaje fokus bez przewijania (`preventScroll`).
    window.scrollTo({ top: 0, behavior: "auto" });
    const field = document.getElementById("club-reply-body");
    if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement)
      field.focus({ preventScroll: true });
  }, [replyIntent, thread]);

  // Zapytanie o wątek jest WYŁĄCZONE, dopóki nie znamy id klubu, a wyłączone
  // `useQuery` zostaje w stanie `isPending` na zawsze. Warunek musi więc pytać
  // o wątek tylko wtedy, gdy klub faktycznie jest - inaczej wejście na
  // nieistniejący slug kończy się wiecznym szkieletem zamiast 404.
  // Etap wczytywania jako JEDNA decyzja - kolejność warunków jest regułą,
  // nie kosmetyką (patrz `resolveClubThreadStage`).
  const stage = resolveClubThreadStage({
    clubPending: clubQ.isPending,
    clubMissing: club === null,
    threadPending: threadQ.isPending,
    threadMissing: thread === null,
    failed: clubQ.isError || threadQ.isError,
  });

  if (stage === "loading") {
    return (
      <div
        className="mx-auto w-full max-w-page-[1600px] px-3 pb-5 pt-2 sm:px-5 lg:px-8"
        aria-busy="true"
      >
        {/* Wysokość linii kontekstu (na dotyku 44 px) - post nie podskakuje,
            gdy wątek dojdzie. */}
        <div className="mb-3 flex items-center pointer-coarse:min-h-11">
          <Shimmer className="h-7 w-48" />
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-5">
          <Shimmer className="h-4 w-24" />
          <Shimmer className="mt-3 h-7 w-3/4" />
          <Shimmer className="mt-3 h-4 w-1/3" />
          <div className="mt-5 space-y-2">
            <Shimmer className="h-4 w-full" />
            <Shimmer className="h-4 w-11/12" />
            <Shimmer className="h-4 w-4/5" />
          </div>
        </div>
        <Shimmer className="mt-4 h-28 w-full rounded-xl" />
        <div className="mt-6">
          <ClubThreadListSkeleton count={3} />
        </div>
      </div>
    );
  }

  // Awaria zapytania to NIE jest "nie ma takiego wątku". Pusta odpowiedź znaczy
  // 404 (klub `secret` nie ma prawa zdradzić, że istnieje), a błąd sieci albo
  // bazy ma powiedzieć, że to problem po naszej stronie i da się spróbować
  // ponownie - inaczej użytkownik kasuje poprawny link jako martwy.
  if (stage === "error") {
    return (
      <div className="mx-auto w-full max-w-page-[1600px] px-3 sm:px-5 lg:px-8 py-12">
        <ClubErrorNotice
          onRetry={() => {
            void clubQ.refetch();
            void threadQ.refetch();
          }}
        />
      </div>
    );
  }

  if (!club || !thread) {
    return (
      <div className="mx-auto w-full max-w-page-[1600px] px-3 sm:px-5 lg:px-8 py-12">
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <p className="text-sm text-muted-foreground">{t("club.reason.not_found")}</p>
            <Button asChild variant="outline" size="sm">
              <Link to="/club/$clubSlug" params={{ clubSlug }}>
                {pickLocalized(club, "name", lang, t("club.title"))}
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const author = toAuthorLabel(thread, t("club.anonymousAuthor"), t("club.deletedAuthor"));
  const tree = buildClubReplyTree(deferred.rows);
  // Wzmianki w treści i autorzy wpisów schodzą do JEDNEGO zapytania zbiorczego:
  // etykietą wzmianki jest imię i nazwisko, a bylina dokłada firmę z profilu,
  // więc oba potrzebują profilu przy renderze, nie dopiero po najechaniu.
  const mentionSlugs = withAuthorSlugs(
    collectMentionSlugs([thread.body, ...deferred.rows.map((row) => row.body)], splitInline),
    [thread.author_slug, ...deferred.rows.map((row) => row.author_slug)],
  );
  const onBranchToggle = (replyId: string, open: boolean) =>
    setCollapsedBranches((prev) => toggleBranch(prev, replyId, open));
  // Licznik strony odpowiedzi: `undefined` znaczy ZAPYTANIE W LOCIE, nie zero.
  const replies = clubRepliesMeter(repliesQ.data);
  // Uprawnienia postu otwierającego - jedno wejście, jeden wynik. Trasa nie
  // liczy dostępu, tylko czyta to, co oddało SECURITY DEFINER RPC.
  const caps = clubThreadCapabilities({
    kind: thread.kind,
    authorId: thread.author_id,
    canModerate: thread.can_moderate,
    lockedAt: thread.locked_at,
    attributionMode: thread.attribution_mode,
    viewerId: user?.id ?? null,
    signedIn,
  });
  const canGoAnonymous = caps.canGoAnonymous;
  const anonymous = intent !== undefined;
  // Tekst pisany jako anonimowy zostaje taki, nawet gdy prowadzący wyłączy
  // w tym czasie anonimowość: przełącznik czeka na decyzję autora, zamiast
  // zniknąć i puścić odpowiedź pod nazwiskiem.
  // To samo dotyczy tekstu pisanego pod regułą Chatham House, którą prowadzący
  // właśnie cofa: przełącznika tam nie ma, ale zamiar jest zapamiętany.
  const isChatham = thread.attribution_mode === "chatham";
  const showsAnonymity = !isChatham && (canGoAnonymous || anonymous);
  // Czy ktoras z ZALADOWANYCH odpowiedzi nosi juz flage rozstrzygniecia -
  // decyduje o tym, czy akcja to "oznacz", czy "przenies".
  const hasResolution = clubThreadHasResolution(deferred.rows);

  const submitReply = () => {
    if (!canSubmitClubReply(body, replyM.isPending)) return;
    const parentId = replyTo;
    setQueued(false);
    // Obietnica, nie callbacki `mutate`: te milkną, gdy autor wyjdzie z wątku
    // w trakcie, a wysłany tekst zostałby wtedy szkicem do wysłania drugi raz.
    const vars = { threadId: thread.id, body: body.trim(), parentId };
    void replyM.mutateAsync({ ...vars, anonymous: anonymous || isChatham }).then(
      (outcome) => {
        setBody(withoutSent(body));
        // Dopisek z czasu wysyłki jest dalszym ciągiem - zostaje przy adresacie.
        if (readFeedDraft(draftKey) === "" && readDraftIntent(targetKey) === target) {
          setReplyTo(undefined);
        }
        // Własna odpowiedź nie czeka w kolejce "pokaż nowe" - ale przyjmujemy
        // WYŁĄCZNIE ją. `reveal()` wpuściłby przy okazji każdy cudzy wpis,
        // który dojechał w międzyczasie, czyli wstawił cudzą treść pod
        // kursorem dokładnie w chwili, gdy autor sam coś wysyła.
        //
        // Dotyczy to TAKŻE wpisu w kolejce: `club_replies_list` oddaje autorowi
        // jego własną odpowiedź o statusie `pending`, więc ona się na liście
        // pojawi - i bez przyjęcia jej tutaj wpadłaby do licznika "N nowych
        // odpowiedzi" jako cudza treść.
        deferred.accept([outcome.id]);
        // Autor wysłał odpowiedź w gałąź, którą sam wcześniej zwinął -
        // zostawienie jej zwiniętej wyglądałoby jak zgubiona wypowiedź.
        setCollapsedBranches((prev) => revealBranch(prev, parentId));
        if (outcome.queued) {
          // Wpis jest widoczny dla autora, ale dla nikogo więcej - dopóki
          // prowadzenie go nie zatwierdzi. Obiecywanie publikacji byłoby więc
          // nieprawdą. Komunikat zostaje na ekranie, bo toast znika, a ta
          // informacja musi przeżyć dłużej niż cztery sekundy.
          setQueued(true);
          toast.success(t("club.replyQueued"));
          return;
        }
        toast.success(t("club.replyPosted"));
      },
      () => {
        toast.error(t("adminClubs.saveFailed"));
        // Odmowa znaczy zwykle, że zasady wątku są już inne niż na ekranie.
        void threadQ.refetch();
      },
    );
  };

  // Adresat wskazany przyciskiem „Odpowiedz” - `null`, gdy moderacja zdjęła
  // jego wpis w trakcie pisania.
  const replyTarget = deferred.rows.find((row) => row.id === replyTo) ?? null;

  // Droga do pola odpowiedzi: z „Odpowiedz” pod wypowiedzią (z adresatem)
  // i z przycisku na telefonie (`null` nie zdejmuje adresata wybranego
  // wcześniej). Samo ustawienie adresata nie wystarcza: kompozytor stoi pod
  // całą listą, więc dotknięcie wyglądało na martwe. Wszystko dzieje się
  // SYNCHRONICZNIE w uchwycie zdarzenia, bo iOS otwiera klawiaturę wyłącznie
  // dla fokusu ustawionego w trakcie gestu. Fokus BEZ `preventScroll`: pole jest
  // już na ekranie, więc nic nie przeskakuje, a przeglądarka może je podnieść
  // nad klawiaturę, która wysuwa się dopiero po fokusie.
  const openComposer = (replyId: string | null) => {
    // Cytat i jego opis dla czytnika ekranu muszą stać w DOM PRZED fokusem,
    // a pozycja przewinięcia liczyć się już z jego wysokością.
    if (replyId !== null) flushSync(() => setReplyTo(replyId));
    composerRef.current?.scrollIntoView?.({ block: "center" });
    document.getElementById("club-reply-body")?.focus();
  };

  const isPreModerated = thread.reason === "pre_moderation";
  // To, co wzrok widzi nad polem, czytnik ekranu dostaje jako jego opis:
  // fokus ląduje od razu w polu, więc inaczej nikt by tego nie odczytał.
  const composerDescription = [
    replyTarget !== null && "club-reply-heading club-reply-target",
    isChatham && "club-reply-attribution",
    isPreModerated && "club-reply-moderation",
  ]
    .filter(Boolean)
    .join(" ");

  // Wysyłka z klawiatury. Enter zostaje znakiem nowej linii - to jest pole
  // deliberacji, nie okno czatu, a wysłanie akapitu w połowie zdania jest tu
  // kosztowniejsze niż jedno kliknięcie więcej.
  const onComposerKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const intent = clubComposerKeyIntent(event, replyTo !== null);
    if (intent === "ignore") return;
    event.preventDefault();
    if (intent === "submit") submitReply();
    else setReplyTo(undefined);
  };

  // Wątek NIE jest osobną, pełnoekranową stroną: otwiera się w środkowej
  // kolumnie klubu, dokładnie tam, gdzie stała lista tematów - szyny klubu
  // (nawigacja po lewej, kontekst po prawej) zostają na ekranie.
  return (
    // Katalog wzmianek dla CAŁEJ strony wątku: jedno zapytanie rozwiązuje
    // wszystkie @wzmianki w treści i wszystkich autorów w bylinach. Bez niego
    // każda wzmianka pytałaby osobno.
    <MentionDirectoryProvider slugs={mentionSlugs} lang={lang}>
      <ClubPageFrame
        club={club}
        attributionMode={thread.attribution_mode}
        groupId={thread.group_id}
      >
        {/* --- post otwierający --- */}
        {/* Post otwierający mówi tym samym językiem, co wiersz dossier w
          strumieniu: grzbiet rodzaju po lewej, ikona rodzaju w kwadracie,
          meta wersalikami nad tytułem. Inaczej ten sam wątek wyglądałby
          inaczej na hubie i na własnej stronie. */}
        <ClubDossierRow
          testId="club-thread-lead"
          tone={threadTone}
          pinned={thread.pinned_at !== null}
          titleStyle="headline"
          icon={<ClubThreadKindIcon kind={thread.kind} icon={threadIcon} />}
          meta={
            <>
              <ClubDossierKind className="text-xs">{t(`club.kind.${thread.kind}`)}</ClubDossierKind>
              {thread.status === "resolved" ? (
                <Badge className="rounded-lg bg-emerald-600 px-1.5 py-0 text-xs hover:bg-emerald-600">
                  {t("club.threadStatus.resolved")}
                </Badge>
              ) : null}
              {thread.locked_at !== null ? (
                <Badge variant="outline" className="gap-1 text-xs">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  {t("club.threadStatus.locked")}
                </Badge>
              ) : null}
              {/* Reguły Chatham House tu nie ma: mówi o niej linia kontekstu
                  tuż nad kartą. */}
              {/* Obszar tematyczny wątku - wyraźniejszy chip-label na stronie wątku. */}
              <ClubTopicChip
                topic={thread.topic}
                lang={lang}
                catalog={topicCatalog}
                size="sm"
                tone="outline"
              />
              {thread.anchor_type !== null ? (
                <Badge variant="secondary" className="gap-1 text-xs">
                  <Link2 className="h-3 w-3" aria-hidden="true" />
                  {t(`club.anchorType.${thread.anchor_type}`)}
                </Badge>
              ) : null}
              {thread.pinned_at !== null ? (
                <span className="inline-flex items-center gap-1 text-primary">
                  <Pin className="h-3 w-3" aria-hidden="true" />
                  {t("club.hub.feed.pinned")}
                </span>
              ) : null}
            </>
          }
          title={
            <h1 className="text-2xl font-bold leading-tight sm:text-3xl [overflow-wrap:anywhere]">
              {thread.title}
            </h1>
          }
          byline={
            <>
              <ClubAuthorAvatar
                name={author.name}
                avatarUrl={author.avatarUrl}
                size="sm"
                muted={author.kind !== "named"}
              />
              <ClubAuthorIdentity
                author={author}
                nameClassName="truncate font-semibold text-foreground"
              />
              <span aria-hidden="true">·</span>
              <time dateTime={formatDateTimeAttr(thread.created_at)}>
                {formatDateTime(thread.created_at, lang)}
              </time>
              {thread.edited_at !== null ? <span>{t("club.edited")}</span> : null}
            </>
          }
          footer={
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border/60 pt-2.5">
              <ClubReactionBar
                tallies={threadReactionsQ.data?.get(thread.id) ?? []}
                disabled={!thread.can_reply || toggleThreadReaction.isPending}
                variant="full"
                labels="hover"
                onToggle={(kind, active) =>
                  toggleThreadReaction.mutate({ targetId: thread.id, kind, active })
                }
              />
              <ClubReactionAvatars
                actors={(signedIn ? threadActorsQ.data?.get(thread.id) : undefined) ?? []}
                total={clubReactionTotal(threadReactionsQ.data?.get(thread.id) ?? [])}
                size="sm"
              />
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                {caps.canEdit && editing !== "thread" ? (
                  <button
                    type="button"
                    onClick={() => setEditing("thread")}
                    aria-label={t("club.editor.edit")}
                    className={clubHoverActionClass({ className: CLUB_HOVER_ICON_ONLY })}
                  >
                    <ClubHoverActionBody icon={Pencil} label={t("club.editor.edit")} />
                  </button>
                ) : null}
                {caps.canReport ? (
                  <ClubReportButton targetType="thread" targetId={thread.id} />
                ) : null}
                <ClubFollowButton
                  compact
                  state={subscriptionQ.data ?? null}
                  pending={setSubscriptionM.isPending}
                  disabled={subscriptionQ.isPending}
                  onChange={(next) =>
                    setSubscriptionM.mutate(next, {
                      onError: () => toast.error(t("adminClubs.saveFailed")),
                    })
                  }
                />
              </div>
              {/* Osobny wiersz: w jednej grupie z „Zgłoś” dzwonek obserwowania
                  spadał sam do trzeciego. Bez danych autora, bo akcje mają
                  wyglądać tak samo dla każdego. */}
              <ClubThreadChatActions
                // „Wstecz” do innego wątku nie może zostawić okna otwartego nad nim.
                key={thread.id}
                clubId={club.id}
                clubSlug={clubSlug}
                clubVisibility={club.visibility}
                groupId={thread.group_id}
                threadSlug={thread.slug}
                threadTitle={thread.title}
                threadStatus={thread.status}
                attributionMode={thread.attribution_mode}
              />
            </div>
          }
        >
          {editing === "thread" ? (
            <ClubInlineEditor
              idPrefix="club-thread-edit"
              initialTitle={thread.title}
              initialBody={thread.body}
              showReason={!caps.isMine}
              pending={editThreadM.isPending}
              onCancel={() => setEditing(null)}
              onSave={(patch) =>
                editThreadM.mutate(
                  { threadId: thread.id, ...patch },
                  {
                    onSuccess: () => {
                      setEditing(null);
                      toast.success(t("club.editor.saved"));
                    },
                    onError: () => toast.error(t("adminClubs.saveFailed")),
                  },
                )
              }
            />
          ) : (
            <ClubProse className="max-w-none" body={thread.body} clubSlug={clubSlug} />
          )}
        </ClubDossierRow>

        {/* --- sondaż (wyłącznie wątek typu "sondaż") ---
        Rodzaj `poll` był do A20 samą etykietą: model dopuszczał go od A3,
        specyfikacja obiecywała reużycie `polls`, a krawędzi między wątkiem
        a ankietą nie było. Teraz jest kolumna `poll_id` i to samo
        głosowanie, co na /polls - z anti-anchoringiem włącznie. */}
        {thread.kind === "poll" && thread.poll_id !== null ? (
          <div className="mt-4">
            <Suspense
              fallback={
                <div className="h-40 animate-pulse rounded-lg bg-muted/50" aria-busy="true" />
              }
            >
              <ClubThreadPoll
                pollId={thread.poll_id}
                lang={lang}
                userId={user?.id ?? null}
                canVote={thread.can_reply}
              />
            </Suspense>
          </div>
        ) : null}

        {/* --- stanowiska (wyłącznie wątek typu "stanowisko") --- */}
        {isPosition ? (
          <div className="mt-4">
            <ClubStanceBar
              rows={stanceQ.data ?? []}
              disabled={!thread.can_reply}
              pending={setStanceM.isPending}
              onSet={(stance) =>
                setStanceM.mutate(
                  { stance },
                  {
                    onSuccess: () => toast.success(t("club.stance.saved")),
                    onError: () => toast.error(t("adminClubs.saveFailed")),
                  },
                )
              }
            />
          </div>
        ) : null}

        {/* --- przestrzeń robocza ---
          Belka zakładek + panele A28. Dyskusja jedzie jako `children`, więc
          renderuje się natychmiast, niezależnie od tego, czy liczniki paneli
          zdążyły dojść. */}
        <ClubThreadWorkspace
          threadId={thread.id}
          lang={lang}
          userId={user?.id ?? null}
          summary={workspaceQ.data ?? EMPTY_WORKSPACE_SUMMARY}
          canGoAnonymous={canGoAnonymous}
        >
          {/* --- eksperci tego wątku ---
          Stoi MIĘDZY postem otwierającym a dyskusją, bo dokładnie w tym
          miejscu czytelnik zadaje pytanie, na które ten panel odpowiada:
          "kto właściwie mógłby to rozstrzygnąć". Nad postem byłby przedwczesny
          (nie wiadomo jeszcze, o co chodzi), pod odpowiedziami - spóźniony
          (decyzja o zaproszeniu kogoś zapada przed przeczytaniem trzydziestu
          wypowiedzi, nie po).

          Bez `Suspense` z widocznym szkieletem: panel ma prawo nie istnieć,
          więc placeholder w jego miejscu obiecywałby treść, której często nie
          będzie, i rozpychałby dyskusję przy każdym wejściu w wątek. */}
          <Suspense fallback={null}>
            <ClubThreadExpertsPanel
              threadId={thread.id}
              canAsk={
                thread.can_reply &&
                thread.locked_at === null &&
                ["open", "resolved", "dormant"].includes(thread.status)
              }
              className="mt-4"
            />
          </Suspense>

          {/* --- odpowiedzi --- */}
          <section className="mt-6">
            {/* Pasek przykleja się POD belką zakładek, nie do tej samej krawędzi:
              `position: sticky` nie układa się w stos sam z siebie, więc dwa
              paski z tym samym `top` po prostu na siebie nachodzą. Offset przychodzi
              z `--club-ws-stack` ustawianego przez powłokę przestrzeni - jedna
              liczba na oba paski. */}
            <div className="sticky top-[var(--club-ws-stack,4rem)] z-10 mb-3 -mx-1 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-background/95 px-1 py-2 backdrop-blur">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
                {t("club.repliesCount", { count: thread.reply_count })}
              </h2>
              {replies.sortPickerVisible ? (
                <Select value={replySort} onValueChange={(v) => setReplySort(v as ClubReplySort)}>
                  <SelectTrigger
                    className="h-8 w-auto min-w-40"
                    aria-label={t("club.replySort.label")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {caps.replySorts.map((sort) => (
                      <SelectItem key={sort} value={sort}>
                        {t(`club.replySort.${sort}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              {/* W TYM SAMYM przyklejonym wierszu, nie pod nim: osobny pasek
                  sticky chował się za nagłówkiem strony i belką zakładek,
                  czyli dokładnie wtedy, gdy przychodziły nowe wpisy. */}
              <ClubNewRepliesBar
                count={deferred.pendingCount}
                onReveal={deferred.reveal}
                className="mb-0 basis-full"
              />
            </div>

            {repliesQ.isPending ? (
              <ClubThreadListSkeleton count={3} />
            ) : tree.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border/60 bg-muted/20 px-6 py-8 text-center">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                </span>
                <p className="text-sm text-muted-foreground">{t("club.noReplies")}</p>
              </div>
            ) : (
              <Discussion
                siblingIds={tree.map((node) => node.reply.id)}
                collapsed={collapsedBranches}
                onToggle={onBranchToggle}
              >
                {tree.map((node) => (
                  <ReplyBranch
                    key={node.reply.id}
                    node={node}
                    collapsed={collapsedBranches}
                    onBranchToggle={onBranchToggle}
                    lang={lang}
                    clubSlug={clubSlug}
                    canResolve={caps.canResolve}
                    canReply={thread.can_reply}
                    canModerate={thread.can_moderate}
                    threadLocked={thread.locked_at !== null}
                    myUserId={user?.id ?? null}
                    editing={editing}
                    editPending={editReplyM.isPending}
                    onEdit={setEditing}
                    onSaveEdit={(replyId, patch) =>
                      editReplyM.mutate(
                        { replyId, body: patch.body, reason: patch.reason },
                        {
                          onSuccess: () => {
                            setEditing(null);
                            toast.success(t("club.editor.saved"));
                          },
                          onError: () => toast.error(t("adminClubs.saveFailed")),
                        },
                      )
                    }
                    reactions={replyReactionsQ.data ?? new Map()}
                    reactionActors={(signedIn ? replyActorsQ.data : undefined) ?? new Map()}
                    onToggleReaction={(targetId, kind, active) =>
                      toggleReplyReaction.mutate({ targetId, kind, active })
                    }
                    onReply={openComposer}
                    hasResolution={hasResolution}
                    onResolve={(replyId) =>
                      resolveM.mutate(
                        { threadId: thread.id, replyId },
                        {
                          onSuccess: () =>
                            toast.success(t(clubResolveToastKey(replyId, hasResolution))),
                          onError: () => toast.error(t("adminClubs.saveFailed")),
                        },
                      )
                    }
                  />
                ))}
              </Discussion>
            )}

            {/* Ucięcie strony mówi się WPROST. Nagłówek pokazuje pełny licznik
            z denormalizacji, więc milcząca różnica wyglądałaby jak utrata
            treści, a nie jak paginacja. */}
            {replies.truncated ? (
              <p className="mt-3 rounded-lg border border-dashed border-border/60 p-3 text-center text-xs text-muted-foreground">
                {t("club.repliesTruncated", { shown: replies.shown, total: replies.total })}
              </p>
            ) : null}
          </section>

          {/* Wpis w drodze. Widać go od razu, zanim baza odpowie - bez tego
            jedynym sygnałem jest wyszarzony przycisk, a przy wolnym łączu
            wygląda to jak kliknięcie, które nic nie zrobiło. */}
          {replyM.isPending && replyM.variables !== undefined ? (
            <div
              aria-live="polite"
              className="mt-6 flex items-start gap-3 rounded-xl border border-dashed border-primary/40 bg-primary/5 p-4"
            >
              <Loader2
                className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-primary">{t("club.replySending")}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                  {replyM.variables.body}
                </p>
              </div>
            </div>
          ) : null}

          {/* Kolejka moderacji - komunikat, który nie znika razem z toastem. */}
          {queued ? (
            <div className="mt-6 flex items-start gap-3 rounded-xl border border-brand/40 bg-brand/10 p-4">
              <ShieldQuestion
                className="mt-0.5 h-4 w-4 shrink-0 text-brand-ink dark:text-brand"
                aria-hidden="true"
              />
              <p className="text-sm text-brand-ink dark:text-brand">{t("club.replyQueuedHint")}</p>
            </div>
          ) : null}

          {thread.can_reply ? (
            <ClubReplyJump composerRef={composerRef} onJump={() => openComposer(null)} />
          ) : null}

          {/* --- kompozytor ---
            Skrót Ctrl/Cmd + Enter DALEJ działa (patrz `onComposerKeyDown`), ale
            znika z ekranu: plakietka klawiszy stała w miejscu, w którym oko
            szuka przycisku wysyłki, i konkurowała z nim o uwagę. Licznik
            znaków też przestał być stałym elementem - pokazuje się dopiero,
            gdy limit robi się realny (od 70% długości). */}
          {thread.can_reply ? (
            <section
              ref={composerRef}
              id="club-reply-composer"
              // Bez `overflow-hidden`: ucinało listę osób po „@" na krawędzi karty.
              className="mt-6 rounded-xl border border-border/60 bg-card shadow-sm focus-within:border-primary/40"
              // Dolna belka członka nie należy do obszaru przewijania, więc bez
              // zapasu kompozytor dociągnięty do krawędzi stanąłby pod nią.
              style={{ scrollMarginBottom: "calc(var(--mbb-reserve, 0px) + 0.75rem)" }}
              onKeyDown={onComposerKeyDown}
            >
              <header
                className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/25 px-4 py-2"
                style={{ borderTopLeftRadius: "inherit", borderTopRightRadius: "inherit" }}
              >
                <span
                  id="club-reply-heading"
                  className="inline-flex items-center gap-2 text-xs font-semibold text-foreground"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {t(clubComposerHeadingKey(replyTo))}
                </span>
                {replyTo !== null ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs"
                    onClick={() => setReplyTo(undefined)}
                  >
                    {t("club.cancelReplyTo")}
                  </Button>
                ) : null}
              </header>

              <div className="p-4">
                {/* Komu odpowiadam. Autor przez `toAuthorLabel`, więc wypowiedź
                    anonimowa cytuje pseudonim, nigdy nazwisko. */}
                {replyTarget !== null ? (
                  <p
                    id="club-reply-target"
                    className="mb-3 truncate border-l-2 border-primary/40 pl-3 text-xs text-muted-foreground"
                  >
                    <span className="font-semibold text-foreground">
                      {
                        toAuthorLabel(
                          replyTarget,
                          t("club.anonymousAuthor"),
                          t("club.deletedAuthor"),
                        ).name
                      }
                    </span>
                    {": "}
                    {clubReplyQuote(replyTarget.body)}
                  </p>
                ) : null}
                {/* Zasady mówi się PRZED napisaniem. `thread.reason` jest już
                    policzony dla DZIAŁU, a `club.reason` tylko dla klubu, więc
                    kłamałby w dziale z innym trybem moderacji. */}
                {isChatham ? (
                  <p id="club-reply-attribution" className="mb-3 text-xs text-muted-foreground">
                    {t("club.attributionHint.chatham")}
                  </p>
                ) : null}
                {isPreModerated ? (
                  <p
                    id="club-reply-moderation"
                    className="mb-3 text-xs font-medium text-foreground"
                  >
                    {t("club.reason.pre_moderation")}
                  </p>
                ) : null}
                {/* Wzmianki: ten sam komponent i ten sam parser, co w komentarzach.
                Backend obsługuje `club_reply` w `process_mentions` od A12, więc
                bez podpowiedzi w polu jedyną drogą było wpisanie sluga z pamięci. */}
                <MentionTextarea
                  id="club-reply-body"
                  label={t("club.replyPlaceholder")}
                  value={body}
                  onChange={(next) => {
                    setBody(next);
                    if (isChatham) setIntent("anonymous");
                    // Pisanie nowej odpowiedzi zdejmuje komunikat o poprzedniej:
                    // "czeka na zatwierdzenie" nad świeżym tekstem sugerowałoby,
                    // że to TEN wpis czeka.
                    if (queued) setQueued(false);
                  }}
                  lang={lang}
                  rows={4}
                  maxLength={CLUB_REPLY_BODY_MAX}
                  describedBy={composerDescription || undefined}
                />

                <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    {showsAnonymity ? (
                      <div className="flex items-center gap-2">
                        <Switch
                          id="club-reply-anon"
                          checked={anonymous}
                          disabled={replyM.isPending}
                          onCheckedChange={(on) => setIntent(on ? "anonymous" : undefined)}
                        />
                        <Label htmlFor="club-reply-anon" className="text-xs">
                          {t("club.postAnonymously")}
                        </Label>
                      </div>
                    ) : null}
                    {showsClubReplyCounter(body) ? (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {clubReplyBodyLength(body)} / {CLUB_REPLY_BODY_MAX}
                      </span>
                    ) : null}
                  </div>
                  <Button
                    size="sm"
                    onClick={submitReply}
                    disabled={!canSubmitClubReply(body, replyM.isPending)}
                  >
                    {replyM.isPending ? (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    )}
                    {t("club.postReply")}
                  </Button>
                </div>
              </div>
            </section>
          ) : (
            <p className="mt-6 rounded-lg border border-border/60 bg-muted/30 p-4 text-center text-sm text-muted-foreground">
              {t(clubBlockedReplyKey(thread.reason))}
            </p>
          )}
        </ClubThreadWorkspace>
      </ClubPageFrame>
    </MentionDirectoryProvider>
  );
}

/**
 * Strażnik zawężający akcję rozstrzygnięcia do tej, która MA etykietę.
 * `none` (brak prawa) i `unmark` (potwierdzenie w osobnym dialogu) nie stoją
 * w tym przycisku, a `CLUB_RESOLVE_LABEL_KEYS[resolveAction]` musi dostać klucz
 * istniejący w mapie - stąd zawężenie w runtime zamiast rzutowania.
 */
function isClubMarkAction(action: ClubResolveAction): action is "mark" | "move" {
  return action === "mark" || action === "move";
}

interface ReplyBranchProps {
  node: ClubReplyNode;
  lang: "pl" | "en";
  /** Kontekst klubu - #tagi w odpowiedzi prowadzą do filtra tego klubu. */
  clubSlug: string;
  canResolve: boolean;
  /** Prawo głosu w wątku: reakcje i „Odpowiedz”. */
  canReply: boolean;
  canModerate: boolean;
  threadLocked: boolean;
  myUserId: string | null;
  /** `"thread"` albo id odpowiedzi w edycji; `null` gdy nic nie jest otwarte. */
  editing: string | null;
  editPending: boolean;
  onEdit: (target: string | null) => void;
  onSaveEdit: (replyId: string, patch: { body: string; reason: string | null }) => void;
  reactions: Map<string, ClubReactionTally[]>;
  reactionActors: Map<string, ClubReactionActor[]>;
  onToggleReaction: (targetId: string, kind: ClubReactionKind, active: boolean) => void;
  onReply: (replyId: string) => void;
  onResolve: (replyId: string | null) => void;
  /** Czy w watku JUZ jest odpowiedz rozstrzygajaca - zmienia etykiete akcji. */
  hasResolution: boolean;
  /** Zbiór ZWINIĘTYCH gałęzi, kluczowany po id odpowiedzi. */
  collapsed: ReadonlySet<string>;
  onBranchToggle: (replyId: string, open: boolean) => void;
}

function ReplyBranch(props: ReplyBranchProps) {
  const {
    node,
    lang,
    clubSlug,
    canResolve,
    canReply,
    canModerate,
    threadLocked,
    myUserId,
    editing,
    editPending,
    onEdit,
    onSaveEdit,
    reactions,
    reactionActors,
    onToggleReaction,
    onReply,
    onResolve,
    hasResolution,
    collapsed,
    onBranchToggle,
  } = props;
  const { t } = useTranslation();
  const [unmarkOpen, setUnmarkOpen] = useState(false);
  const { reply, children } = node;
  const author = toAuthorLabel(reply, t("club.anonymousAuthor"), t("club.deletedAuthor"));
  // W klubie pod regułą Chatham House `author_id` nie wychodzi z RPC, więc
  // porównanie jest tam zawsze fałszywe - i tak ma być. Baza sprawdzi
  // autorstwo przy zapisie, a interfejs nie może zdradzić, czyj to wpis.
  // Uprawnienia wpisu liczy `clubReplyCapabilities` - razem z regułą, że
  // redakcja pyta o STATUS (wpis zdjęty przez moderację jej nie ma) i że
  // przycisk „Odpowiedz” gaśnie na drugim poziomie przyciętego drzewa.
  const { isMine, canEdit, canReport, canReplyTo, resolveAction } = clubReplyCapabilities({
    authorId: reply.author_id,
    status: reply.status,
    depth: reply.depth,
    isResolution: reply.is_resolution,
    viewerId: myUserId,
    canModerate,
    threadLocked,
    canResolve,
    hasResolution,
  });

  return (
    <DiscussionItem value={reply.id}>
      <div
        className={
          "rounded-lg border p-3 transition-colors sm:p-4 " +
          (reply.is_resolution
            ? "border-emerald-500/40 bg-emerald-500/5"
            : "border-border/60 bg-card hover:border-primary/30")
        }
      >
        {/* Nagłówek odpowiedzi: awatar w osi tekstu, autor i czas w DWÓCH
            wierszach. Wcześniej wszystko leciało jednym `flex-wrap` i przy
            wąskim ekranie data lądowała pod awatarem, oddzielona od nazwiska,
            do którego się odnosi. */}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1">
          <ClubAuthorAvatar
            name={author.name}
            avatarUrl={author.avatarUrl}
            muted={author.kind !== "named"}
          />
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <ClubAuthorIdentity author={author} />
              {/* Stanowisko autora - jedyny sygnał, który zamienia listę odpowiedzi
                  w mapę sporu. Baza zwraca je wyłącznie w wątku `position` i
                  wyłącznie przy autorstwie jawnym. */}
              {reply.author_stance !== null ? (
                <Badge variant="outline" className="text-xs">
                  {t(`club.stance.${reply.author_stance}`)}
                </Badge>
              ) : null}
              {reply.is_resolution ? (
                <Badge className="gap-1 bg-emerald-500/15 text-xs text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  {t("club.resolution")}
                </Badge>
              ) : null}
              {reply.status === "pending" ? (
                <Badge variant="outline" className="text-xs text-brand-ink dark:text-brand">
                  {t("club.threadStatus.pending")}
                </Badge>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {formatDateTime(reply.created_at, lang)}
              {reply.edited_at !== null ? ` \u00b7 ${t("club.edited")}` : ""}
            </p>
          </div>
        </div>

        {editing === reply.id ? (
          <div className="mt-3">
            <ClubInlineEditor
              idPrefix={`club-reply-edit-${reply.id}`}
              initialBody={reply.body}
              showReason={!isMine}
              pending={editPending}
              onCancel={() => onEdit(null)}
              onSave={(patch) => onSaveEdit(reply.id, { body: patch.body, reason: patch.reason })}
            />
          </div>
        ) : (
          <ClubProse className="mt-2 max-w-none" size="sm" body={reply.body} clubSlug={clubSlug} />
        )}

        {/* Pasek zwinięty: przy trzydziestu odpowiedziach sześć pustych
            przycisków pod każdą byłoby ścianą szumu. */}
        <div className="mt-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <ClubReactionBar
              tallies={reactions.get(reply.id) ?? []}
              disabled={!canReply}
              variant="compact"
              onToggle={(kind, active) => onToggleReaction(reply.id, kind, active)}
            />
            <ClubReactionAvatars
              actors={reactionActors.get(reply.id) ?? []}
              total={clubReactionTotal(reactions.get(reply.id) ?? [])}
              maxVisible={4}
            />
          </div>
        </div>

        {/* Akcje bez przygaszenia: krycie 70 % zostawiało podpisy z kontrastem
            2,7:1 każdemu, kto akurat nie trzyma kursora nad odpowiedzią. */}
        <div className="mt-1.5 flex flex-wrap gap-1">
          {/* Poziom 2 nie dostaje przycisku "Odpowiedz": drzewo jest przycięte,
              a przycisk, który po cichu przypina odpowiedź gdzie indziej,
              wprowadza w błąd. Bez prawa do odpowiedzi nie ma kompozytora,
              więc przycisk prowadziłby donikąd - powód stoi pod dyskusją. */}
          {canReply && canReplyTo ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => onReply(reply.id)}
            >
              {t("club.reply")}
            </Button>
          ) : null}
          {/* Cofnięcie oznaczenia idzie przez potwierdzenie, bo jest to
              jedyna akcja w tym pasku, która KASUJE decyzję wątku, a stoi
              piksele od "Odpowiedz". Nadanie i przeniesienie potwierdzenia nie
              wymagają - one zostawiają rozstrzygnięcie na miejscu i cofa się
              je jednym kliknięciem. */}
          {resolveAction === "unmark" ? (
            <AlertDialog open={unmarkOpen} onOpenChange={setUnmarkOpen}>
              <AlertDialogTrigger asChild>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs">
                  {t(CLUB_RESOLVE_LABEL_KEYS.unmark)}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("club.unmarkResolutionConfirm.title")}</AlertDialogTitle>
                  <AlertDialogDescription>
                    {t("club.unmarkResolutionConfirm.body")}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t("club.unmarkResolutionConfirm.cancel")}</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onResolve(null)}>
                    {t("club.unmarkResolutionConfirm.confirm")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}

          {isClubMarkAction(resolveAction) ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => onResolve(reply.id)}
            >
              {t(CLUB_RESOLVE_LABEL_KEYS[resolveAction])}
            </Button>
          ) : null}
          {canEdit && editing !== reply.id ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => onEdit(reply.id)}
            >
              <Pencil className="mr-1 h-3 w-3" />
              {t("club.editor.edit")}
            </Button>
          ) : null}
          {canReport ? <ClubReportButton targetType="reply" targetId={reply.id} /> : null}
        </div>
      </div>

      {children.length > 0 ? (
        <>
          {/* Zwijanie gałęzi przez akordeon, a nie przez lokalny stan i zwykły
              przycisk: stan jest kluczowany po ID odpowiedzi (nowa partia z
              `useDeferredReplies` nie przestawia go na inną gałąź), Radix sam
              pilnuje `aria-expanded` i powiązania wyzwalacza z treścią, a
              licznik mówi o CAŁEJ gałęzi, nie o samych dzieciach bezpośrednich.
              Domyślnie gałąź jest ROZWINIĘTA - czytelnik wchodzący z
              powiadomienia ma zobaczyć odpowiedź, a nie przycisk. */}
          <div className="mt-1.5">
            <DiscussionExpand
              label={t(
                collapsed.has(reply.id) ? "club.showNestedReplies" : "club.hideNestedReplies",
                { count: countDescendants(node) },
              )}
            />
          </div>
          <DiscussionReplies>
            <Discussion
              siblingIds={children.map((child) => child.reply.id)}
              collapsed={collapsed}
              onToggle={onBranchToggle}
              className="space-y-2"
            >
              {children.map((child) => (
                <ReplyBranch {...props} key={child.reply.id} node={child} />
              ))}
            </Discussion>
          </DiscussionReplies>
        </>
      ) : null}
    </DiscussionItem>
  );
}
