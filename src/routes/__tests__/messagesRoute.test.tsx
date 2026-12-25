// Trasa `/messages`: kontrakt adresu i nagłówka, bramki (sesja, moduł, plan),
// stany listy oraz sklejenie listy z oknem rozmowy.
//
// Warstwa danych i ciężkie dzieci (`ChatWindow`, `NotificationsCenter` itd.) są
// atrapami wystawiającymi swoje propsy; mają własne testy. Prawdziwe zostają:
// AuthGate, lista z wierszami, bramka rozmowy, magazyn zminimalizowanych rozmów
// i router z odnośnikami, bo to one są przedmiotem dowodu.
//
// Tożsamości są zmyślone i pochodzą z `CHAT_IDS`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import "@/lib/i18n-chat";
import "@/lib/i18n-notifications";
import "@/lib/i18n-expert-request";
import { chatPl } from "@/lib/i18n-chat";
import { errorCopy } from "@/lib/errorCopy";
import { SITE_NAME } from "@/lib/seo/meta";
import { realT } from "@/test/i18nReal";
import { stubTouchScreen } from "@/test/lowTouchScreen";
import { smallTouchTargets } from "@/test/touchTargets";
import { renderRoute, routeMeta, routeSearchValidator } from "@/test/routeHarness";
import {
  CHAT_IDS,
  conversationView,
  groupConversationView,
  isoOffset,
  messageSearchHit,
  conversationMember,
  peerProfile,
  peerProfileMap,
} from "@/test/chat/fixtures";
import type { ConversationView, PeerProfile } from "@/lib/chat/types";
import type { MessageSearchHit } from "@/lib/chat/useMessageSearch";

/** Kontrakt propsów `ChatWindow` w części, którą podaje mu trasa. */
interface ChatWindowStubProps {
  conversationId: string;
  autoFocus?: boolean;
  jumpRequest?: { id: string; nonce: number } | null;
  onBack?: () => void;
  onMinimize?: () => void;
}

interface DemoBotChatStubProps {
  lang: string;
  onBack: () => void;
}

interface NewChatSearchStubProps {
  onOpened: (conversationId: string) => void;
}

interface GroupCreateDialogStubProps {
  open: boolean;
  onClose: () => void;
  onCreated: (conversationId: string) => void;
}

interface ExpertRequestsInboxStubProps {
  onOpenConversation: (conversationId: string) => void;
  className?: string;
}

/**
 * Router widziany OD ŚRODKA drzewa. `renderRoute` nie wystawia instancji
 * routera, a bez niej nie da się odróżnić `replace: true` od zwykłego wejścia
 * w historię - a to jest tu kontraktem (skrzynka nie może zaśmiecać przycisku
 * „wstecz" każdą otwartą rozmową). Atrapa `GroupCreateDialog` jest jedynym
 * dzieckiem montowanym ZAWSZE, więc to ona podbiera router przez `useRouter()`.
 */
interface RouterProbe {
  history: { length: number; canGoBack: () => boolean; back: () => void };
  subscribe: (event: "onRendered", listener: () => void) => () => void;
}

/** Zapytanie o zapytania eksperckie w kształcie, którego dotyka trasa. */
interface ExpertRequestStub {
  status: string;
}

const h = vi.hoisted(() => ({
  auth: {
    session: null as { access_token: string } | null,
    user: null as { id: string } | null,
    loading: false,
  },
  requestUrl: "",
  modules: { chat_enabled: true },
  /** `undefined` = lista jeszcze się wczytuje. */
  views: undefined as ConversationView[] | undefined,
  conversationsError: false,
  refetches: 0,
  access: { moduleEnabled: true, canStart: true, canReachGated: true, isPending: false },
  peers: undefined as ReadonlyMap<string, PeerProfile> | undefined,
  nicknames: undefined as ReadonlyMap<string, ReadonlyMap<string, string>> | undefined,
  online: new Set<string>() as ReadonlySet<string>,
  unreadTotal: 0,
  unreadNotif: 0,
  expertRequests: [] as ExpertRequestStub[],
  expertRequestBoxes: [] as string[],
  searchHits: [] as MessageSearchHit[],
  searchLoading: false,
  searchError: false,
  searchArgs: [] as Array<{ q: string; conversationId: string | null; enabled: boolean }>,
  chatWindow: null as ChatWindowStubProps | null,
  demoBotChat: null as DemoBotChatStubProps | null,
  newChatSearch: null as NewChatSearchStubProps | null,
  groupCreateDialog: null as GroupCreateDialogStubProps | null,
  expertInbox: null as ExpertRequestsInboxStubProps | null,
  router: null as RouterProbe | null,
}));

// --- granica sesji: bramka ma działać NAPRAWDĘ, mockujemy tylko jej źródło ---
vi.mock("@/hooks/useAuth", async () => {
  const { CHAT_IDS: ids } = await import("@/test/chat/fixtures");
  return {
    useAuth: () => ({
      session: h.auth.session,
      user: h.auth.user,
      loading: h.auth.loading,
      roles: [],
      tenantId: ids.tenant,
      isStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
      signOut: async () => {},
    }),
  };
});

vi.mock("@/lib/seo/request", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/seo/request")>()),
  getRequestUrl: () => h.requestUrl,
}));

// --- warstwa danych (ma własne testy) --------------------------------------

vi.mock("@/lib/community/useCommunityModules", () => ({
  useCommunityModules: () => h.modules,
}));

vi.mock("@/lib/chat/useExpertRequests", () => ({
  useMyExpertRequests: (box: string) => {
    h.expertRequestBoxes.push(box);
    return { data: h.expertRequests };
  },
}));

// `splitArchived` i `isMuted` zostają PRAWDZIWE - to czyste funkcje, na
// których stoi podział na listę aktywną i archiwum.
vi.mock("@/lib/chat/useConversations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/chat/useConversations")>();
  return {
    ...actual,
    useConversations: () => ({
      data: h.views,
      isError: h.conversationsError,
      refetch: () => {
        h.refetches += 1;
        return Promise.resolve();
      },
    }),
    usePeerProfiles: () => ({ data: h.peers }),
    useChatUnreadTotal: () => h.unreadTotal,
  };
});

vi.mock("@/lib/chat/useChatAccess", () => ({ useChatAccess: () => h.access }));

vi.mock("@/lib/chat/nicknames", () => ({
  useNicknames: () => ({ data: h.nicknames }),
}));

vi.mock("@/lib/chat/presence", () => ({
  useOnlineUsers: () => h.online,
}));

vi.mock("@/lib/notifications/useNotifications", () => ({
  useUnreadCount: () => ({ data: h.unreadNotif }),
}));

// `MESSAGE_SEARCH_MIN_CHARS` zostaje prawdziwy - próg widoczności sekcji
// wyników jest w tym pliku przedmiotem dowodu, więc nie może być literałem.
vi.mock("@/lib/chat/useMessageSearch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/chat/useMessageSearch")>();
  return {
    ...actual,
    useMessageSearch: (q: string, conversationId: string | null, enabled = true) => {
      h.searchArgs.push({ q, conversationId, enabled });
      return {
        data: h.searchError ? undefined : h.searchHits,
        isLoading: h.searchLoading,
        isError: h.searchError,
        refetch: () => Promise.resolve(),
      };
    },
  };
});

// --- atrapy ciężkich dzieci (każda wystawia swój kontrakt propsów) ----------

vi.mock("@/components/chat/ChatWindow", () => ({
  ChatWindow: (props: ChatWindowStubProps) => {
    h.chatWindow = props;
    return <div data-testid="chat-window" data-conversation={props.conversationId} />;
  },
}));

// `DEMO_BOT_ID` bierzemy z ORYGINAŁU - to identyfikator, który trafia do
// adresu (`?c=...`), więc test nie może go sobie wymyślić.
vi.mock("@/components/chat/DemoBotChat", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/chat/DemoBotChat")>();
  return {
    DEMO_BOT_ID: actual.DEMO_BOT_ID,
    DemoBotChat: (props: DemoBotChatStubProps) => {
      h.demoBotChat = props;
      return <div data-testid="demo-bot-chat" data-lang={props.lang} />;
    },
  };
});

vi.mock("@/components/chat/NewChatSearch", () => ({
  NewChatSearch: (props: NewChatSearchStubProps) => {
    h.newChatSearch = props;
    return <div data-testid="new-chat-search" />;
  },
}));

vi.mock("@/components/chat/GroupCreateDialog", async () => {
  const { useRouter } = await import("@tanstack/react-router");
  return {
    GroupCreateDialog: (props: GroupCreateDialogStubProps) => {
      h.groupCreateDialog = props;
      h.router = useRouter();
      return <div data-testid="group-create-dialog" data-open={String(props.open)} />;
    },
  };
});

vi.mock("@/components/chat/ExpertRequestsInbox", () => ({
  ExpertRequestsInbox: (props: ExpertRequestsInboxStubProps) => {
    h.expertInbox = props;
    return <div data-testid="expert-requests-inbox" />;
  },
}));

vi.mock("@/components/notifications/NotificationsCenter", () => ({
  NotificationsCenter: (props: { mode?: string }) => (
    <div data-testid="notifications-center" data-mode={String(props.mode)} />
  ),
}));

import { DEMO_BOT_ID } from "@/components/chat/DemoBotChat";
import { minimizedChatsStore } from "@/lib/chat/minimizedChats";
import { MESSAGE_SEARCH_MIN_CHARS } from "@/lib/chat/useMessageSearch";
import { Route } from "@/routes/messages";

const t = realT("pl");
/** Etykiety zakładek spoza słownika czatu - ze słownika, nie z literałów. */
const TAB_NOTIFICATIONS = t("notifications.title");
const TAB_CONSENTS = t("notifications.consents.tab");
const TAB_REQUESTS = t("expertRequest.inbox.tab");

const ARCHIVED_ONE = "arch-1";
const ARCHIVED_TWO = "arch-2";

/** Wątek bezpośredni z „Zofią Testową" (domyślny rozmówca fixture'ów). */
const zofiaThread = () => conversationView();

/** Wątek bezpośredni z „Janem Przykładowym", z nieprzeczytanymi. */
const janThread = () =>
  conversationView({
    conversation: { id: CHAT_IDS.otherConversation },
    me: { unread_count: 3 },
    peers: [conversationMember({ user_id: CHAT_IDS.peerTwo })],
  });

/** Krąg (rozmowa grupowa) - jedyny wątek, który przechodzi filtr „Kręgi". */
const circleThread = () => groupConversationView();

const archivedThread = (id: string, title: string) =>
  groupConversationView({
    conversation: { id, title },
    me: { archived_at: isoOffset(-100) },
  });

const mountMessages = (initialEntry = "/messages") =>
  renderRoute({ route: Route, path: "/messages", initialEntry });

/** Pole filtra listy - jedno wejście dla nazw rozmów i dla treści wiadomości. */
const filterInput = () => screen.getByLabelText(chatPl.chat.searchConversations);

/** Przełącznik widoków strony i odnośnik do jednego z nich. */
const viewsNav = () => screen.queryByRole("navigation", { name: chatPl.chat.inbox.views });
const viewLink = (name: string) => screen.queryByRole("link", { name });

/** Router przechwycony przez atrapę dialogu - strażnik zamiast rzutowania. */
function routerProbe(): RouterProbe {
  const probe = h.router;
  if (!probe) throw new Error("test: atrapa GroupCreateDialog nie przechwyciła routera");
  return probe;
}

beforeEach(() => {
  h.auth.session = { access_token: "test-session" };
  h.auth.user = { id: CHAT_IDS.me };
  h.auth.loading = false;
  h.requestUrl = "";
  h.modules = { chat_enabled: true };
  h.views = [];
  h.conversationsError = false;
  h.refetches = 0;
  h.access = { moduleEnabled: true, canStart: true, canReachGated: true, isPending: false };
  h.peers = peerProfileMap([
    peerProfile({ id: CHAT_IDS.peer, display_name: "Zofia Testowa", slug: "zofia-testowa" }),
    peerProfile({ id: CHAT_IDS.peerTwo, display_name: "Jan Przykładowy", slug: "jan-przykladowy" }),
  ]);
  h.nicknames = new Map();
  h.online = new Set();
  h.unreadTotal = 0;
  h.unreadNotif = 0;
  h.expertRequests = [];
  h.expertRequestBoxes = [];
  h.searchHits = [];
  h.searchLoading = false;
  h.searchError = false;
  h.searchArgs = [];
  minimizedChatsStore.reset();
  h.chatWindow = null;
  h.demoBotChat = null;
  h.newChatSearch = null;
  h.groupCreateDialog = null;
  h.expertInbox = null;
  h.router = null;
});

afterEach(() => cleanup());

describe("trasa /messages - kontrakt adresu", () => {
  const validate = routeSearchValidator(Route);

  it("deep link do rozmowy przechodzi, a pusty `c` nie tworzy fałszywego wskazania", () => {
    const conversationId = "11111111-1111-4111-8111-111111111111";
    expect(validate({ c: conversationId })).toEqual({ c: conversationId });
    // Pusty łańcuch otworzyłby „rozmowę o pustym id" - musi zniknąć.
    expect(validate({ c: "" })).toEqual({});
    // Wartość spoza typu (np. `?c=1&c=2` daje tablicę) też odpada.
    expect(validate({ c: 42 })).toEqual({});
    expect(validate({})).toEqual({});
  });

  it("`m` (wiadomość z powiadomienia) przechodzi tylko z rozmową i tylko jako UUID", () => {
    const c = "11111111-1111-4111-8111-111111111111";
    const m = "22222222-2222-4222-8222-222222222222";
    expect(validate({ c, m })).toEqual({ c, m });
    expect(validate({ m })).toEqual({});
    for (const bad of ["", "abc", `${m}x`, 7, "../admin"]) {
      expect(validate({ c, m: bad })).toEqual({ c });
    }
  });

  it("`view` przyjmuje wyłącznie cztery znane widoki, reszta odpada do `undefined`", () => {
    for (const view of ["chats", "notifications", "consents", "requests"] as const) {
      expect(validate({ view })).toEqual({ view });
    }
    // Nieznana wartość NIE może przeciec do stanu - inaczej skrzynka
    // renderowałaby pustkę zamiast któregokolwiek widoku.
    expect(validate({ view: "admin" })).toEqual({});
    expect(validate({ view: "" })).toEqual({});
    expect(validate({ view: 7 })).toEqual({});
  });
});

describe("trasa /messages - kontrakt nagłówka i hydratacji", () => {
  it("skrzynka prywatnych wiadomości nie może trafić do indeksu wyszukiwarek", async () => {
    const meta = await routeMeta(Route);
    expect(meta).toContainEqual({ title: `Wiadomości | ${SITE_NAME}` });
    expect(meta).toContainEqual({ name: "robots", content: "noindex, nofollow" });
  });

  it("tytuł karty ma język adresu", async () => {
    h.requestUrl = "https://example.org/en/messages";
    expect(await routeMeta(Route)).toContainEqual({ title: `Messages | ${SITE_NAME}` });
  });

  it("trasa nie renderuje się na serwerze - sesja żyje po stronie klienta", () => {
    // `ssr: false` nie jest kosmetyką: SSR wyrenderowałby spinner AuthGate,
    // a klient treść skrzynki - czyli gwarantowany mismatch hydratacji.
    expect(Route.options.ssr).toBe(false);
  });
});

describe("trasa /messages - bramka logowania", () => {
  it("anonim nie widzi ANI JEDNEJ rozmowy, tylko prośbę o zalogowanie", async () => {
    h.auth.session = null;
    h.auth.user = null;
    h.views = [zofiaThread(), janThread()];
    await mountMessages("/messages?c=" + CHAT_IDS.conversation);

    expect(screen.getAllByText(errorCopy().unauthorized.title).length).toBeGreaterThan(0);
    // Żaden element skrzynki: ani taby widoków, ani lista, ani okno rozmowy.
    expect(viewsNav()).toBeNull();
    expect(screen.queryByLabelText(chatPl.chat.searchConversations)).toBeNull();
    expect(screen.queryByTestId("chat-window")).toBeNull();
    expect(screen.queryByText("Zofia Testowa")).toBeNull();
  });

  it("dopóki sesja się wczytuje, skrzynka nie miga ani treścią, ani ekranem 401", async () => {
    h.auth.loading = true;
    h.views = [zofiaThread()];
    await mountMessages();

    expect(screen.getByLabelText("loading")).toBeInTheDocument();
    expect(screen.queryByText(errorCopy().unauthorized.title)).toBeNull();
    expect(viewsNav()).toBeNull();
  });
});

describe("trasa /messages - moduł czatu wyłączony przez administratora", () => {
  beforeEach(() => {
    h.modules = { chat_enabled: false };
    h.views = [zofiaThread(), janThread()];
  });

  it.each(["/messages", "/messages?view=chats", `/messages?c=${CHAT_IDS.conversation}`])(
    "%s mówi wprost, że czat jest wyłączony, i nie pokazuje rozmów",
    async (address) => {
      const view = await mountMessages(address);

      expect(screen.getByRole("heading", { name: chatPl.chat.moduleDisabled })).toBeVisible();
      expect(viewLink(chatPl.chat.messages)).toBeNull();
      expect(screen.queryByLabelText(chatPl.chat.searchConversations)).toBeNull();
      expect(screen.queryByTestId("chat-window")).toBeNull();
      expect(screen.queryByText("Zofia Testowa")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: chatPl.chat.inbox.moduleOffCta }));
      await waitFor(() => expect(view.search()).toEqual({ view: "notifications" }));
      expect(screen.getByTestId("notifications-center").getAttribute("data-mode")).toBe("inbox");
    },
  );

  it("zgody pozostają dostępne mimo wyłączonego czatu", async () => {
    await mountMessages("/messages?view=consents");

    expect(screen.getByTestId("notifications-center").getAttribute("data-mode")).toBe("consents");
    expect(viewLink(TAB_CONSENTS)).toHaveAttribute("aria-current", "page");
  });
});

describe("trasa /messages - zakładka Zapytania", () => {
  it("bez rekordów zakładki nie ma, a `?view=requests` spada na powiadomienia", async () => {
    h.expertRequests = [];
    h.views = [zofiaThread()];
    await mountMessages("/messages?view=requests");

    expect(viewLink(TAB_REQUESTS)).toBeNull();
    expect(screen.queryByTestId("expert-requests-inbox")).toBeNull();
    expect(screen.getByTestId("notifications-center").getAttribute("data-mode")).toBe("inbox");
  });

  it("zakładka pojawia się wyłącznie dla ODBIORCY zapytań", async () => {
    h.expertRequests = [{ status: "approved" }];
    h.views = [zofiaThread()];
    await mountMessages("/messages?view=requests");

    // Pytamy o skrzynkę „otrzymane" - „wysłane" ma inne uprawnienia.
    expect(h.expertRequestBoxes).toContain("received");
    expect(h.expertRequestBoxes).not.toContain("sent");
    expect(viewLink(TAB_REQUESTS)).toHaveAttribute("aria-current", "page");
    expect(screen.getByTestId("expert-requests-inbox")).toBeInTheDocument();
  });

  it("otwarcie rozmowy z zapytania przełącza panel na czat i zapisuje ją w adresie", async () => {
    h.expertRequests = [{ status: "approved" }];
    h.views = [zofiaThread()];
    const view = await mountMessages("/messages?view=requests");

    const inbox = h.expertInbox;
    if (!inbox) throw new Error("test: atrapa ExpertRequestsInbox nie dostała propsów");
    act(() => inbox.onOpenConversation(CHAT_IDS.conversation));

    await waitFor(() => expect(screen.getByTestId("chat-window")).toBeInTheDocument());
    // `search: { c }` podmienia CAŁY zestaw parametrów, więc `view=requests`
    // znika - i to ono przełącza panel z listy zapytań na rozmowę.
    expect(view.search()).toEqual({ c: CHAT_IDS.conversation });
  });
});

describe("trasa /messages - deep link i wybór rozmowy", () => {
  it("`?c=<id>` otwiera dokładnie tę rozmowę, nie pierwszą z listy", async () => {
    h.views = [zofiaThread(), janThread()];
    await mountMessages(`/messages?c=${CHAT_IDS.otherConversation}`);

    await waitFor(() => expect(screen.getByTestId("chat-window")).toBeInTheDocument());
    expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.otherConversation);
  });

  it("`?c=<demo>` otwiera wątek demonstracyjny, a nie realne okno rozmowy", async () => {
    h.views = [zofiaThread()];
    await mountMessages(`/messages?c=${DEMO_BOT_ID}`);

    expect(screen.getByTestId("demo-bot-chat")).toBeInTheDocument();
    expect(screen.queryByTestId("chat-window")).toBeNull();
    expect(h.demoBotChat?.lang).toBe("pl");
  });

  it("wybór rozmowy zapisuje ją w adresie i NIE dokłada wpisu do historii", async () => {
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages("/messages");
    const history = routerProbe().history;

    // Punkt odniesienia: zwykłe przejście DOKŁADA wpis do historii...
    const before = history.length;
    await view.navigate("/messages?view=chats");
    expect(history.length).toBe(before + 1);
    const afterPush = history.length;

    // ...a otwarcie rozmowy z listy - nie, bo idzie z `replace: true`.
    fireEvent.click(screen.getByRole("button", { name: /Jan Przykładowy/ }));
    await waitFor(() => expect(view.search().c).toBe(CHAT_IDS.otherConversation));
    expect(history.length).toBe(afterPush);
    // `search: { c }` podaje CAŁY zestaw parametrów, więc `view` odpada.
    expect(view.search()).toEqual({ c: CHAT_IDS.otherConversation });
    expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.otherConversation);
  });

  it("bez deep linku pulpit otwiera PIERWSZY aktywny wątek, nigdy zarchiwizowanego", async () => {
    // Archiwalny wątek stoi NA CZELE listy, a aktywnych jest dwa. Oba warunki
    // są potrzebne: przy jednym aktywnym kandydacie test przechodziłby także
    // implementacji biorącej `views.at(-1)`, a bez archiwum na czele - takiej,
    // która bierze `views[0]` i otwiera użytkownikowi to, co sam schował.
    h.views = [archivedThread(ARCHIVED_ONE, "Archiwum jeden"), janThread(), zofiaThread()];
    const view = await mountMessages();

    await waitFor(() => expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.otherConversation));
    // Auto-otwarcie idzie przez `setSelected` BEZ `navigate`, więc deep link
    // zostaje pusty - inaczej odświeżenie strony przyklejałoby przypadkowe
    // `?c=`, którego użytkownik nigdy nie wybrał.
    expect(view.search()).toEqual({});
  });

  it("otwarty wątek oddaje na telefonie miejsce zakładek i linku do profilu", async () => {
    // Wątek ma własną strzałkę powrotu; na ekranie 390x664 te dwa rzędy zabierały
    // miejsce polu wiadomości. Od `md` układ się nie zmienia.
    h.views = [zofiaThread()];
    const profileRow = () =>
      screen.getByRole("link", { name: chatPl.chat.backToProfile }).parentElement;

    await mountMessages(`/messages?c=${CHAT_IDS.conversation}`);
    await waitFor(() => expect(screen.getByTestId("chat-window")).toBeInTheDocument());
    expect(profileRow()).toHaveClass("hidden", "md:block");
    expect(viewsNav()).toHaveClass("hidden", "md:inline-flex");
    cleanup();

    h.views = [];
    await mountMessages("/messages");
    expect(profileRow()).not.toHaveClass("hidden");
    expect(smallTouchTargets(document.body)).toEqual([]);
    expect(viewsNav()).not.toHaveClass("hidden");
  });

  it("REGRESJA: „Czaty” w dolnym pasku wraca na telefonie z wątku do listy", async () => {
    stubTouchScreen(390, 664);
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages(`/messages?c=${CHAT_IDS.conversation}`);
    await waitFor(() => expect(screen.getByTestId("chat-window")).toBeInTheDocument());

    // Zakładka doku to zwykły odnośnik do /messages.
    await view.navigate("/messages");
    await waitFor(() => expect(screen.queryByTestId("chat-window")).toBeNull());
    expect(screen.getByRole("button", { name: /Jan Przykładowy/ })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("na telefonie ognisko idzie za widokiem: na rozmowę i z powrotem na listę", async () => {
    stubTouchScreen(390, 664);
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages("/messages");
    const row = await screen.findByRole("button", { name: /Jan Przykładowy/ });
    row.focus();
    fireEvent.click(row);

    const thread = await screen.findByTestId("chat-window");
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toContainElement(thread);

    await view.navigate("/messages");
    await waitFor(() => expect(screen.queryByTestId("chat-window")).toBeNull());
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toContainElement(
      screen.getByRole("button", { name: /Jan Przykładowy/ }),
    );
    vi.unstubAllGlobals();
  });

  it("na telefonie systemowe „wstecz” wraca z rozmowy do listy, a nie wychodzi ze skrzynki", async () => {
    stubTouchScreen(390, 664);
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages("/messages");
    fireEvent.click(await screen.findByRole("button", { name: /Jan Przykładowy/ }));
    await waitFor(() => expect(view.search().c).toBe(CHAT_IDS.otherConversation));

    act(() => routerProbe().history.back());
    await waitFor(() => expect(screen.queryByTestId("chat-window")).toBeNull());
    expect(view.search()).toEqual({});
    expect(screen.getByRole("button", { name: /Jan Przykładowy/ })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("strzałka w rozmowie cofa ten sam wpis, zamiast dokładać listę drugi raz", async () => {
    stubTouchScreen(390, 664);
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages("/messages");
    fireEvent.click(await screen.findByRole("button", { name: /Jan Przykładowy/ }));
    await waitFor(() => expect(view.search().c).toBe(CHAT_IDS.otherConversation));
    act(() => h.chatWindow?.onBack?.());
    await waitFor(() => expect(view.search()).toEqual({}));
    expect(routerProbe().history.canGoBack()).toBe(false);
    cleanup();

    // Rozmowa z odnośnika nie ma listy za sobą, więc strzałka tylko podmienia adres.
    const direct = await mountMessages(`/messages?c=${CHAT_IDS.conversation}`);
    await screen.findByTestId("chat-window");
    act(() => h.chatWindow?.onBack?.());
    await waitFor(() => expect(direct.search()).toEqual({}));
    vi.unstubAllGlobals();
  });

  it("na pulpicie zdjęcie rozmowy z adresu zostawia ją obok listy", async () => {
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages(`/messages?c=${CHAT_IDS.conversation}`);
    await waitFor(() => expect(screen.getByTestId("chat-window")).toBeInTheDocument());
    await view.navigate("/messages");
    expect(screen.getByTestId("chat-window")).toBeInTheDocument();
  });

  it("telefon poziomo: czat staje na nagłówku strony, a przy klawiaturze zostaje sam wątek", async () => {
    const phone = stubTouchScreen(844, 390);
    h.views = [zofiaThread()];
    await mountMessages(`/messages?c=${CHAT_IDS.conversation}`);
    await waitFor(() => expect(screen.getByTestId("chat-window")).toBeInTheDocument());
    const tabs = viewsNav()?.parentElement;
    const page = tabs?.parentElement;

    expect(page).toHaveClass("fixed", "top-0");
    // Pasek doku zostaje pod spodem: tędy wychodzi się ze strony.
    expect(page?.style.bottom).toBe("var(--mbb-reserve, 0px)");
    expect(tabs).not.toHaveClass("hidden");
    // Bez tego `<main>` trzyma czat pod nagłówkiem strony.
    expect(page?.querySelector("style")?.textContent).toContain("view-transition-name:none");

    phone.resize(844, 200);
    expect(page?.style.bottom).toBe("0px");
    expect(tabs).toHaveClass("hidden");

    phone.resize(390, 664);
    expect(page).not.toHaveClass("fixed");
    expect(page?.querySelector("style")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("nieznana rozmowa z adresu mówi, że jej nie ma - bez okna i pola pisania", async () => {
    h.views = [zofiaThread()];
    const view = await mountMessages("/messages?c=nie-ma-takiej");

    const notice = await screen.findByRole("alert");
    expect(within(notice).getByText(chatPl.chat.inbox.notFoundTitle)).toBeVisible();
    // Lista bywa starsza niż rozmowa, więc zanim to powiemy, pobieramy ją raz.
    expect(h.refetches).toBe(1);
    expect(screen.queryByTestId("chat-window")).toBeNull();

    fireEvent.click(within(notice).getByRole("button", { name: chatPl.chat.inbox.backToList }));
    await waitFor(() => expect(view.search()).toEqual({}));
    expect(screen.queryByRole("alert")).toBeNull();
    // Pusty prawy panel zostaje pusty: nic nie otwiera się samo po raz drugi.
    expect(screen.queryByTestId("chat-window")).toBeNull();
    expect(screen.getByText(chatPl.chat.emptyHero.title)).toBeInTheDocument();
  });
});

describe("trasa /messages - minimalizacja", () => {
  const minimizeOpen = () => act(() => h.chatWindow?.onMinimize?.());

  it("odkłada rozmowę na pasek z nazwą, zwalnia panel i czyści adres", async () => {
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages(`/messages?c=${CHAT_IDS.conversation}`);
    await screen.findByTestId("chat-window");

    minimizeOpen();

    await waitFor(() => expect(view.search()).toEqual({}));
    expect(screen.queryByTestId("chat-window")).toBeNull();
    expect(minimizedChatsStore.getSnapshot().minimized).toMatchObject([
      { id: CHAT_IDS.conversation, name: "Zofia Testowa" },
    ]);
  });

  it("wejście na stronę nie otwiera samo zminimalizowanej rozmowy, tylko następną", async () => {
    h.views = [zofiaThread(), janThread()];
    minimizedChatsStore.minimize({ id: CHAT_IDS.conversation, name: "Zofia Testowa" });
    await mountMessages();

    await waitFor(() => expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.otherConversation));
    expect(minimizedChatsStore.getSnapshot().minimized).toHaveLength(1);
  });

  it("otwarcie rozmowy zdejmuje jej pigułkę - z listy i z adresu", async () => {
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages(`/messages?c=${CHAT_IDS.otherConversation}`);
    act(() => minimizedChatsStore.minimize({ id: CHAT_IDS.conversation, name: "Zofia Testowa" }));
    await view.navigate(`/messages?c=${CHAT_IDS.conversation}`);

    await waitFor(() => expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.conversation));
    expect(minimizedChatsStore.getSnapshot().minimized).toEqual([]);
  });
});

describe("trasa /messages - plan bez prawa do rozpoczynania rozmów", () => {
  beforeEach(() => {
    h.access = { moduleEnabled: true, canStart: false, canReachGated: false, isPending: false };
    h.views = [zofiaThread()];
  });

  it("istniejąca rozmowa otwiera się normalnie", async () => {
    await mountMessages(`/messages?c=${CHAT_IDS.conversation}`);
    expect(await screen.findByTestId("chat-window")).toBeInTheDocument();
  });

  it.each([chatPl.chat.newMessage, chatPl.chat.group.new])(
    "„%s” pokazuje potrzebny plan z odnośnikiem do cennika, zanim powstanie formularz",
    async (label) => {
      await mountMessages();
      fireEvent.click(screen.getByRole("button", { name: label }));

      expect(screen.getByText(chatPl.chat.planGate.title)).toBeVisible();
      expect(screen.getByRole("link", { name: chatPl.chat.planGate.cta })).toHaveAttribute(
        "href",
        "/pricing",
      );
      expect(screen.queryByTestId("new-chat-search")).toBeNull();
      expect(h.groupCreateDialog?.open).toBe(false);
    },
  );
});

describe("trasa /messages - zakładki widoków", () => {
  it("przełączenie na powiadomienia zapisuje widok w adresie i zachowuje otwartą rozmowę", async () => {
    h.views = [zofiaThread()];
    const view = await mountMessages(`/messages?c=${CHAT_IDS.conversation}`);

    fireEvent.click(viewLink(TAB_NOTIFICATIONS)!);
    await waitFor(() => expect(view.search().view).toBe("notifications"));
    // Zakładki scalają parametry (`...prev`), więc otwarta rozmowa przeżywa
    // wycieczkę do powiadomień.
    expect(view.search()).toEqual({ c: CHAT_IDS.conversation, view: "notifications" });
    expect(screen.getByTestId("notifications-center").getAttribute("data-mode")).toBe("inbox");

    fireEvent.click(viewLink(chatPl.chat.messages)!);
    // Czat jest widokiem domyślnym - w adresie nie zostaje po nim parametr.
    await waitFor(() => expect(view.search()).toEqual({ c: CHAT_IDS.conversation }));
    expect(screen.getByTestId("chat-window")).toBeInTheDocument();
  });
});

describe("trasa /messages - filtry listy rozmów", () => {
  beforeEach(() => {
    h.views = [zofiaThread(), janThread(), circleThread()];
  });

  it("filtr nieprzeczytanych zostawia tylko wątki z licznikiem", async () => {
    await mountMessages();
    const filter = screen.getByRole("button", { name: chatPl.chat.filters.unread });
    fireEvent.click(filter);

    expect(filter).toHaveClass("text-foreground");
    expect(screen.getByText("Jan Przykładowy")).toBeInTheDocument();
    expect(screen.queryByText("Zofia Testowa")).toBeNull();
    expect(screen.queryByText("Krąg energetyczny")).toBeNull();
  });

  it("filtr kręgów zostawia tylko rozmowy grupowe", async () => {
    await mountMessages();
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.filters.circles }));

    expect(screen.getByText("Krąg energetyczny")).toBeInTheDocument();
    expect(screen.queryByText("Zofia Testowa")).toBeNull();
    expect(screen.queryByText("Jan Przykładowy")).toBeNull();
  });

  it("fraza zawęża listę po nazwie rozmowy", async () => {
    await mountMessages();
    fireEvent.change(filterInput(), { target: { value: "jan" } });

    await waitFor(() => expect(screen.queryByText("Zofia Testowa")).toBeNull());
    expect(screen.getByText("Jan Przykładowy")).toBeInTheDocument();
    expect(screen.queryByText("Krąg energetyczny")).toBeNull();
  });

  it("pusta skrzynka mówi wprost, że rozmów nie ma", async () => {
    h.views = [];
    await mountMessages();

    expect(screen.getByText(chatPl.chat.noConversations)).toBeInTheDocument();
    expect(screen.queryByText(chatPl.chat.filters.empty)).toBeNull();
  });

  it("gdy filtr wyciął wszystko, komunikat dotyczy FILTRA, nie pustej skrzynki", async () => {
    h.views = [zofiaThread()];
    await mountMessages();
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.filters.unread }));

    expect(screen.getByText(chatPl.chat.filters.empty)).toBeInTheDocument();
    expect(screen.queryByText(chatPl.chat.noConversations)).toBeNull();
  });

  it("fraza bez trafień mówi o frazie, a nie o pustej skrzynce", async () => {
    await mountMessages();
    fireEvent.change(filterInput(), { target: { value: "fraza-bez-trafien" } });

    expect(
      await screen.findByText(t("chat.inbox.noMatch", { q: "fraza-bez-trafien" })),
    ).toBeVisible();
    expect(screen.queryByText("Zofia Testowa")).toBeNull();
    expect(screen.queryByText(chatPl.chat.noConversations)).toBeNull();
    expect(screen.queryByText(chatPl.chat.filters.empty)).toBeNull();
  });

  it("Escape czyści frazę i wraca pełna lista", async () => {
    await mountMessages();
    fireEvent.change(filterInput(), { target: { value: "jan" } });
    await waitFor(() => expect(screen.queryByText("Zofia Testowa")).toBeNull());
    fireEvent.keyDown(filterInput(), { key: "Escape" });
    expect(filterInput()).toHaveValue("");
    expect(screen.getByText("Zofia Testowa")).toBeInTheDocument();
  });

  it("wczytywanie i błąd listy to nie pusta skrzynka", async () => {
    h.views = undefined;
    await mountMessages();
    expect(document.querySelector("[data-conversation-skeleton]")).not.toBeNull();
    expect(screen.queryByText(chatPl.chat.noConversations)).toBeNull();
    cleanup();

    h.conversationsError = true;
    await mountMessages();
    expect(screen.getByText(chatPl.chat.inbox.loadError)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.inbox.retry }));
    expect(h.refetches).toBe(1);
  });
});

describe("trasa /messages - sekcja archiwum", () => {
  it("rozwijanie ogłasza stan, pokazuje licznik i podmienia listę", async () => {
    h.views = [
      zofiaThread(),
      archivedThread(ARCHIVED_ONE, "Archiwum jeden"),
      archivedThread(ARCHIVED_TWO, "Archiwum dwa"),
    ];
    await mountMessages();

    const toggle = screen.getByRole("button", {
      name: new RegExp(chatPl.chat.menu.archivedSection),
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.textContent).toContain("2");
    expect(screen.queryByText("Archiwum jeden")).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Archiwum jeden")).toBeInTheDocument();
    expect(screen.getByText("Archiwum dwa")).toBeInTheDocument();
    // Archiwum ZASTĘPUJE listę aktywną, nie dokleja się do niej.
    expect(screen.queryByText("Zofia Testowa")).toBeNull();
  });

  it("szukanie obejmuje archiwum i oznacza trafienie", async () => {
    h.views = [zofiaThread(), archivedThread(ARCHIVED_ONE, "Archiwum jeden")];
    await mountMessages();
    fireEvent.change(filterInput(), { target: { value: "jeden" } });

    const row = await screen.findByRole("button", { name: /Archiwum jeden/ });
    expect(within(row).getByLabelText(chatPl.chat.inbox.archivedBadge)).toBeInTheDocument();
    expect(screen.queryByText("Zofia Testowa")).toBeNull();
  });

  it("bez zarchiwizowanych wątków sekcja w ogóle się nie pojawia", async () => {
    h.views = [zofiaThread()];
    await mountMessages();

    expect(
      screen.queryByRole("button", { name: new RegExp(chatPl.chat.menu.archivedSection) }),
    ).toBeNull();
  });
});

describe("trasa /messages - wyszukiwanie w treści wiadomości", () => {
  beforeEach(() => {
    h.views = [zofiaThread(), janThread()];
    h.searchHits = [
      messageSearchHit({
        id: "hit-1",
        conversation_id: CHAT_IDS.otherConversation,
        snippet: "[[[zofia]]] pisała o terminie",
      }),
    ];
  });

  it("sekcja wyników pojawia się dopiero od progu długości frazy", async () => {
    await mountMessages();
    const section = () => screen.queryByRole("region", { name: chatPl.chat.search.sectionTitle });

    expect(section()).toBeNull();

    fireEvent.change(filterInput(), {
      target: { value: "zofia".slice(0, MESSAGE_SEARCH_MIN_CHARS - 1) },
    });
    expect(section()).toBeNull();

    fireEvent.change(filterInput(), {
      target: { value: "zofia".slice(0, MESSAGE_SEARCH_MIN_CHARS) },
    });
    expect(section()).toBeInTheDocument();
  });

  it("wpisana fraza dojeżdża do wyszukiwarki treści i szuka po WSZYSTKICH rozmowach", async () => {
    await mountMessages();
    const phrase = "zofia";
    fireEvent.change(filterInput(), { target: { value: phrase } });

    // Zapytanie jest WYCISZONE (`useDebouncedValue`, 220 ms), więc pierwsze
    // wywołania hooka po wpisaniu lecą jeszcze ze STARĄ frazą. Bez tego
    // oczekiwania asercja na `at(-1)` czytałaby pusty łańcuch i „przechodziła"
    // dla implementacji, która wpisanego tekstu nigdy nie podaje dalej.
    await waitFor(() => expect(h.searchArgs.at(-1)?.q).toBe(phrase));
    const last = h.searchArgs.at(-1);
    // `null` = szukamy po wszystkich rozmowach, nie tylko po otwartej.
    expect(last?.conversationId).toBeNull();
    expect(last?.enabled).toBe(true);
  });

  it("wzmianka w trafieniu z kręgu pokazuje nazwę osoby z listy", async () => {
    h.views = [circleThread()];
    h.searchHits = [
      messageSearchHit({
        conversation_id: circleThread().conversation.id,
        snippet: "[[[termin]]] zna @zofia-testowa",
      }),
    ];
    await mountMessages();
    fireEvent.change(filterInput(), { target: { value: "termin" } });
    expect(screen.getByRole("region", { name: chatPl.chat.search.sectionTitle })).toHaveTextContent(
      "termin zna @Zofia Testowa",
    );
  });

  it("poza zakładką czatu wyszukiwanie treści w ogóle nie rusza", async () => {
    await mountMessages("/messages?view=notifications");

    expect(h.searchArgs.map((a) => a.enabled)).not.toContain(true);
  });

  it("błąd wyszukiwania nie udaje braku wyników", async () => {
    h.searchError = true;
    await mountMessages();
    fireEvent.change(filterInput(), { target: { value: "zofia" } });
    const section = screen.getByRole("region", { name: chatPl.chat.search.sectionTitle });
    expect(
      await within(section).findByRole("button", { name: chatPl.chat.inbox.retry }),
    ).toBeVisible();
    expect(within(section).queryByRole("status")).toBeNull();
  });

  it("klik w trafienie otwiera właściwą rozmowę i przekazuje żądanie skoku", async () => {
    const view = await mountMessages();
    fireEvent.change(filterInput(), {
      target: { value: "zofia".slice(0, MESSAGE_SEARCH_MIN_CHARS) },
    });

    const section = screen.getByRole("region", { name: chatPl.chat.search.sectionTitle });
    fireEvent.click(within(section).getByRole("button"));

    await waitFor(() => expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.otherConversation));
    await waitFor(() => expect(h.chatWindow?.jumpRequest).toEqual({ id: "hit-1", nonce: 1 }));
    expect(view.search()).toEqual({ c: CHAT_IDS.otherConversation });
  });
});

describe("trasa /messages - odnośnik do wiadomości", () => {
  const M = "22222222-2222-4222-8222-222222222222";

  it("przekazuje jeden skok i zdejmuje `m` z adresu bez wpisu w historii", async () => {
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages("/messages");
    const history = routerProbe().history;
    await view.navigate(`/messages?c=${CHAT_IDS.otherConversation}&m=${M}`);
    const afterPush = history.length;

    await waitFor(() => expect(view.search()).toEqual({ c: CHAT_IDS.otherConversation }));
    expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.otherConversation);
    expect(h.chatWindow?.jumpRequest).toEqual({ id: M, nonce: 1 });
    expect(history.length).toBe(afterPush);
  });

  // Na `onRendered` router przywraca przewinięcie listy wiadomości, więc skok
  // rozpoczęty wcześniej kończyłby się z powrotem na dole.
  it("skacze dopiero po zakończonej nawigacji", async () => {
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages("/messages");
    const atRendered: unknown[] = [];
    routerProbe().subscribe("onRendered", () => atRendered.push(h.chatWindow?.jumpRequest ?? null));
    await view.navigate(`/messages?c=${CHAT_IDS.otherConversation}&m=${M}`);

    await waitFor(() => expect(h.chatWindow?.jumpRequest).toEqual({ id: M, nonce: 1 }));
    expect(atRendered[0]).toBeNull();
  });

  it("ten sam odnośnik użyty ponownie skacze jeszcze raz", async () => {
    h.views = [zofiaThread()];
    const view = await mountMessages(`/messages?c=${CHAT_IDS.conversation}&m=${M}`);
    await waitFor(() => expect(h.chatWindow?.jumpRequest?.nonce).toBe(1));
    await view.navigate(`/messages?c=${CHAT_IDS.conversation}&m=${M}`);
    await waitFor(() => expect(h.chatWindow?.jumpRequest).toEqual({ id: M, nonce: 2 }));
  });

  it("wejście w rozmowę z listy nie powtarza starego skoku", async () => {
    h.views = [zofiaThread(), janThread()];
    await mountMessages(`/messages?c=${CHAT_IDS.otherConversation}&m=${M}`);
    await waitFor(() => expect(h.chatWindow?.jumpRequest).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: /Zofia Testowa/ }));
    await waitFor(() => expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.conversation));
    fireEvent.click(screen.getByRole("button", { name: /Jan Przykładowy/ }));
    await waitFor(() => expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.otherConversation));
    expect(h.chatWindow?.jumpRequest).toBeNull();
  });

  it("odnośnik do innej rozmowy i z powrotem też go nie powtarza", async () => {
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages(`/messages?c=${CHAT_IDS.otherConversation}&m=${M}`);
    await waitFor(() => expect(h.chatWindow?.jumpRequest).toBeTruthy());

    await view.navigate(`/messages?c=${CHAT_IDS.conversation}`);
    await waitFor(() => expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.conversation));
    await view.navigate(`/messages?c=${CHAT_IDS.otherConversation}`);
    await waitFor(() => expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.otherConversation));
    expect(h.chatWindow?.jumpRequest).toBeNull();
  });
});

describe("trasa /messages - wątek demonstracyjny", () => {
  it("jest tylko w skrzynce, w której nie ma jeszcze żadnej rozmowy", async () => {
    const demoRow = () => screen.queryByRole("button", { name: chatPl.chat.demoBot.openAria });
    h.views = [];
    await mountMessages();
    expect(demoRow()).toBeInTheDocument();
    cleanup();

    for (const views of [[zofiaThread()], undefined]) {
      h.views = views;
      await mountMessages();
      expect(demoRow()).toBeNull();
      cleanup();
    }
  });

  it("otwarcie wątku demo zapisuje jego identyfikator w adresie", async () => {
    h.views = [];
    const view = await mountMessages();

    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.demoBot.openAria }));
    await waitFor(() => expect(screen.getByTestId("demo-bot-chat")).toBeInTheDocument());
    expect(view.search()).toEqual({ c: DEMO_BOT_ID });
  });
});

describe("trasa /messages - tworzenie kręgu", () => {
  it("dialog kręgu otwiera się z nagłówka listy, a utworzony krąg ląduje w adresie", async () => {
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages();

    expect(h.groupCreateDialog?.open).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.group.new }));
    await waitFor(() => expect(h.groupCreateDialog?.open).toBe(true));

    const dialog = h.groupCreateDialog;
    if (!dialog) throw new Error("test: atrapa GroupCreateDialog nie dostała propsów");
    act(() => dialog.onCreated(CHAT_IDS.otherConversation));

    // `onCreated` idzie tą samą drogą co klik w listę (`openConversation`),
    // więc świeży krąg ma się otworzyć I zapisać w adresie - inaczej po
    // odświeżeniu użytkownik wraca do rozmowy sprzed założenia kręgu.
    await waitFor(() => expect(view.search()).toEqual({ c: CHAT_IDS.otherConversation }));
    expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.otherConversation);
  });

  it("zamknięcie dialogu nie otwiera żadnej rozmowy ani nie rusza adresu", async () => {
    h.views = [zofiaThread()];
    const view = await mountMessages();
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.group.new }));
    await waitFor(() => expect(h.groupCreateDialog?.open).toBe(true));

    const dialog = h.groupCreateDialog;
    if (!dialog) throw new Error("test: atrapa GroupCreateDialog nie dostała propsów");
    act(() => dialog.onClose());

    await waitFor(() => expect(h.groupCreateDialog?.open).toBe(false));
    expect(view.search()).toEqual({});
  });
});

describe("trasa /messages - tryb nowej rozmowy", () => {
  it("przełącznik podmienia listę na wyszukiwarkę osób i wraca", async () => {
    h.views = [zofiaThread()];
    await mountMessages();

    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.newMessage }));
    expect(screen.getByTestId("new-chat-search")).toBeInTheDocument();
    expect(screen.queryByLabelText(chatPl.chat.searchConversations)).toBeNull();

    const back = screen.getByRole("button", { name: chatPl.chat.inbox.backToList });
    // Globalna reguła barwi ikony pod kursorem na kolor marki; wyjątek ma tylko klasa
    // `bg-brand`, bez niej krzyżyk znikał na pomarańczowym tle.
    expect(back).toHaveClass("bg-brand", "text-brand-foreground");
    fireEvent.click(back);
    expect(screen.queryByTestId("new-chat-search")).toBeNull();
    expect(screen.getByLabelText(chatPl.chat.searchConversations)).toBeInTheDocument();
  });

  it("rozpoczęta rozmowa z wyszukiwarki wraca do listy i ląduje w adresie", async () => {
    h.views = [zofiaThread(), janThread()];
    const view = await mountMessages();

    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.newMessage }));
    const search = h.newChatSearch;
    if (!search) throw new Error("test: atrapa NewChatSearch nie dostała propsów");
    act(() => search.onOpened(CHAT_IDS.otherConversation));

    await waitFor(() => expect(view.search()).toEqual({ c: CHAT_IDS.otherConversation }));
    expect(screen.queryByTestId("new-chat-search")).toBeNull();
    expect(h.chatWindow?.conversationId).toBe(CHAT_IDS.otherConversation);
  });
});
