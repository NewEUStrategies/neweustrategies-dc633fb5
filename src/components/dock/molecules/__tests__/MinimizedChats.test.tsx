// Zminimalizowane rozmowy w pasku doku: dymki telefonu i pigułki komputera z tego
// samego magazynu sesji. Magazyn i `conversationDisplay` są prawdziwe, atrapy ma
// tylko pobieranie danych.
//
//   1. Pusta szyna nie kosztuje ani jednego zapytania - dlatego liczymy wywołania
//      haków, a nie sam brak pigułki.
//   2. Żywe zdjęcie i nazwa wygrywają z zapamiętanymi, ale tylko gdy lista coś
//      o rozmowie wie.
//   3. Przywrócenie zdejmuje rozmowę i prosi skrzynkę o jej otwarcie; zamknięcie
//      tylko zdejmuje.
//   4. „+N" ma poprawną liczbę mnogą - widać ją wyłącznie w nazwie dostępnej.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { NicknameIndex } from "@/lib/chat/nicknames";
import type { ConversationView, PeerProfile } from "@/lib/chat/types";
import "@/test/i18nReal";
import { dockPl } from "@/lib/i18n-dock";
import { axeViolations, summarize } from "@/test/axe";
import {
  CHAT_IDS,
  conversationView,
  groupConversationView,
  peerProfile,
  peerProfileMap,
} from "@/test/chat/fixtures";
import {
  MINIMIZED_VISIBLE_LIMIT,
  MOBILE_MINIMIZED_VISIBLE_LIMIT,
  minimizedChatsStore,
  type MinimizedChat,
} from "@/lib/chat/minimizedChats";

interface Hoisted {
  /** `undefined` = zapytanie o listę rozmów jeszcze nie odpowiedziało. */
  views: ConversationView[] | undefined;
  peers: ReadonlyMap<string, PeerProfile> | undefined;
  nicknames: NicknameIndex | undefined;
  prefetched: number;
  conversationsCalls: number;
  peerQueries: string[][];
}

const h = vi.hoisted((): Hoisted => ({
  views: [],
  peers: undefined,
  nicknames: undefined,
  prefetched: 0,
  conversationsCalls: 0,
  peerQueries: [],
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: CHAT_IDS.me } }) }));
vi.mock("@/lib/chat/nicknames", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/nicknames")>()),
  useNicknames: () => ({ data: h.nicknames }),
}));
vi.mock("@/lib/chat/useConversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/useConversations")>()),
  useConversations: () => {
    h.conversationsCalls += 1;
    return { data: h.views, isError: false, refetch: () => Promise.resolve() };
  },
  usePeerProfiles: (ids: ReadonlyArray<string>) => {
    h.peerQueries.push([...ids]);
    return { data: h.peers };
  },
}));

// Prawdziwy `ChatAvatar` ciągnie `useFaceAwarePosition` (FaceDetector) i router
// (opcjonalny `to`), a tutaj liczy się wyłącznie URL, który do niego trafia.
// `String(...)` zamiast `?? ""`, żeby odróżnić „profil bez zdjęcia" (pusty
// napis) od „brak danych na żywo" (`null`/`undefined`).
vi.mock("@/components/chat/ChatAvatar", () => ({
  ChatAvatar: ({ name, avatarUrl }: { name: string; avatarUrl?: string | null }) => (
    <span data-testid="avatar" data-name={name} data-url={String(avatarUrl)} />
  ),
}));

vi.mock("@/components/chat/chatWindowChunk", () => ({
  prefetchChatWindow: () => void (h.prefetched += 1),
}));

import { MinimizedChats } from "../MinimizedChats";

const STORED_AVATAR = "/zapas.png";
const LIVE_AVATAR = "/na-zywo.png";

/** Nazwy zmyślone; „Anna Nowak" jest nazwą rozmówcy z fixture'ów czatu. */
const PEER_NAME = peerProfile().display_name;

function renderRail() {
  const onOpenInbox = vi.fn();
  const view = render(
    <>
      <MinimizedChats surface="phone" onOpenInbox={onOpenInbox} />
      <MinimizedChats surface="desktop" onOpenInbox={onOpenInbox} />
    </>,
  );
  return { ...view, onOpenInbox };
}

/** Mutacje magazynu idą przez `useSyncExternalStore`, więc muszą być w `act`. */
function minimize(...chats: MinimizedChat[]): void {
  act(() => {
    for (const chat of chats) minimizedChatsStore.minimize(chat);
  });
}

type Surface = "phone" | "desktop";

function rail(surface: Surface): HTMLElement {
  const name = surface === "phone" ? "mobile" : "desktop";
  const node = document.querySelector<HTMLElement>(`[data-${name}-minimized-chats]`);
  if (!node) throw new Error(`test: brak szyny ${surface}`);
  return node;
}

const label = (template: string, name: string) => template.replace("{{name}}", name);

/** Przycisk przywracania po nazwie dostępnej; licznik stoi w niej po kropce. */
function restoreButton(name: string, surface: Surface = "desktop"): HTMLElement {
  return within(rail(surface)).getByRole("button", {
    name: (value) => value.split(". ")[0] === label(dockPl.dock.chat.restore, name),
  });
}

function dismissButton(name: string, surface: Surface = "desktop"): HTMLElement {
  return within(rail(surface)).getByRole("button", {
    name: label(dockPl.dock.chat.dismissMinimized, name),
  });
}

function desktopAvatar(): HTMLElement {
  return within(rail("desktop")).getByTestId("avatar");
}

function overflowLabel(form: "one" | "few" | "many", count: number): string {
  const template =
    form === "one"
      ? dockPl.dock.chat.minimizedMore_one
      : form === "few"
        ? dockPl.dock.chat.minimizedMore_few
        : dockPl.dock.chat.minimizedMore_many;
  return template.replace("{{count}}", String(count));
}

beforeEach(() => {
  minimizedChatsStore.reset();
  // Domyślnie lista jeszcze się wczytuje: szyna rysuje to, co zapamiętała.
  h.views = undefined;
  h.peers = undefined;
  h.nicknames = undefined;
  h.prefetched = 0;
  h.conversationsCalls = 0;
  h.peerQueries = [];
});

afterEach(() => {
  cleanup();
  minimizedChatsStore.reset();
  // Magazyn zapisuje się do `sessionStorage` i hydratuje raz na moduł - bez
  // tego stan przeciekłby do następnego pliku w tym samym workerze.
  window.sessionStorage.clear();
});

describe("bramka szyny", () => {
  it("pusta szyna nie rysuje nic I nie montuje warstwy danych", () => {
    const { container } = renderRail();

    expect(container.firstChild).toBeNull();
    // Sedno podziału na dwa komponenty: zero zapytań, nie „zapytania, których
    // wynik jest wyrzucany".
    expect(h.conversationsCalls).toBe(0);
    expect(h.peerQueries).toEqual([]);
  });

  it("pierwsza zminimalizowana rozmowa montuje warstwę danych i rysuje pigułkę", () => {
    renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME, avatarUrl: null });

    expect(restoreButton(PEER_NAME)).toBeTruthy();
    expect(within(restoreButton(PEER_NAME)).getByText(PEER_NAME)).toBeTruthy();
    expect(h.conversationsCalls).toBeGreaterThan(0);
  });

  it("zdjęcie ostatniej rozmowy z szyny zwija ją z powrotem do niczego", () => {
    const { container } = renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });

    expect(container.querySelector(".wd-pill")).toBeTruthy();

    act(() => minimizedChatsStore.remove(CHAT_IDS.conversation));

    expect(container.firstChild).toBeNull();
  });

  it("profile rozmówców pobiera dla ZBIORU uczestników wszystkich rozmów, bez powtórzeń", () => {
    // `conv-1` i `conv-group` dzielą `user-peer`; zapytanie ma go widzieć raz,
    // inaczej klucz zapytania zmieniałby się przy każdej nowej rozmowie.
    h.views = [conversationView(), groupConversationView()];
    renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });

    const lastQuery = h.peerQueries.at(-1);
    expect(lastQuery?.filter((id) => id !== CHAT_IDS.me)).toEqual([
      CHAT_IDS.peer,
      CHAT_IDS.peerTwo,
    ]);
    expect(new Set(lastQuery).size).toBe(lastQuery?.length);
  });
});

describe("przywracanie i zamykanie", () => {
  it("przywrócenie zdejmuje pigułkę, prosi skrzynkę o tę rozmowę i otwiera ją", () => {
    const { onOpenInbox } = renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });

    fireEvent.click(restoreButton(PEER_NAME));

    const snapshot = minimizedChatsStore.getSnapshot();
    expect(snapshot.minimized).toEqual([]);
    expect(snapshot.requested).toBe(CHAT_IDS.conversation);
    expect(onOpenInbox).toHaveBeenCalledTimes(1);
  });

  it("zamknięcie zdejmuje pigułkę, ale NIE prosi o otwarcie rozmowy", () => {
    const { onOpenInbox } = renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });

    fireEvent.click(dismissButton(PEER_NAME));

    const snapshot = minimizedChatsStore.getSnapshot();
    expect(snapshot.minimized).toEqual([]);
    expect(snapshot.requested).toBeNull();
    expect(onOpenInbox).not.toHaveBeenCalled();
  });

  it("przywraca KLIKNIĘTĄ rozmowę, a nie pierwszą z brzegu", () => {
    renderRail();
    minimize(
      { id: CHAT_IDS.conversation, name: PEER_NAME },
      { id: CHAT_IDS.otherConversation, name: "Bartosz Mielnik" },
    );

    fireEvent.click(restoreButton(PEER_NAME));

    const snapshot = minimizedChatsStore.getSnapshot();
    expect(snapshot.requested).toBe(CHAT_IDS.conversation);
    expect(snapshot.minimized.map((chat) => chat.id)).toEqual([CHAT_IDS.otherConversation]);
    expect(screen.getByText("Bartosz Mielnik")).toBeTruthy();
  });

  it("rozgrzewa paczkę okna rozmowy NA ZAMIAR, zanim padnie klik", () => {
    renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });
    const pill = restoreButton(PEER_NAME);

    expect(h.prefetched).toBe(0);

    // Trzy różne drogi do tej samej pigułki: mysz, dotyk i klawiatura.
    fireEvent.pointerEnter(pill);
    expect(h.prefetched).toBe(1);
    fireEvent.pointerDown(pill);
    expect(h.prefetched).toBe(2);
    fireEvent.focus(pill);
    expect(h.prefetched).toBe(3);
  });
});

describe("zdjęcie rozmówcy", () => {
  it("bierze zdjęcie z listy rozmów, nie z tego zapamiętanego przy minimalizacji", () => {
    h.views = [conversationView()];
    h.peers = peerProfileMap([peerProfile({ avatar_url: LIVE_AVATAR })]);
    renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME, avatarUrl: STORED_AVATAR });

    expect(desktopAvatar().getAttribute("data-url")).toBe(LIVE_AVATAR);
  });

  it("zanim lista się wczyta, rysuje zapamiętane zdjęcie bez licznika", () => {
    renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME, avatarUrl: STORED_AVATAR });

    expect(desktopAvatar().getAttribute("data-url")).toBe(STORED_AVATAR);
    expect(h.peerQueries.at(-1)).toEqual([]);
    expect(document.querySelector("[data-minimized-chat-unread]")).toBeNull();
  });

  it("rozmowa, której nie ma już na wczytanej liście, znika z szyny", () => {
    // Krąg, z którego ktoś wyszedł: pigułka prowadziłaby donikąd.
    h.views = [conversationView()];
    renderRail();
    minimize(
      { id: CHAT_IDS.conversation, name: PEER_NAME },
      { id: "krag-opuszczony", name: "Krąg opuszczony" },
    );

    expect(restoreButton(PEER_NAME)).toBeTruthy();
    expect(screen.queryByText("Krąg opuszczony")).toBeNull();
  });

  it("dopóki profile się nie wczytały, zapas też przeżywa", () => {
    // Rozmowa JEST na liście, ale mapa profili jest jeszcze pusta, więc
    // `conversationDisplay` zwraca `null` - a `null` ma oddać pole zapasowi.
    h.views = [conversationView()];
    h.peers = undefined;
    renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME, avatarUrl: STORED_AVATAR });

    expect(desktopAvatar().getAttribute("data-url")).toBe(STORED_AVATAR);
  });

  it("profil BEZ zdjęcia gasi zapas - pigułka wraca do inicjału", () => {
    // Kolumna `avatar_url` trzyma pusty napis, nie `null`, więc żywa prawda
    // brzmi „ta osoba nie ma zdjęcia" i ma wygrać z wersją sprzed sesji.
    h.views = [conversationView()];
    h.peers = peerProfileMap([peerProfile({ avatar_url: "" })]);
    renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME, avatarUrl: STORED_AVATAR });

    expect(desktopAvatar().getAttribute("data-url")).toBe("");
  });

  it("krąg nie ma zdjęcia na żywo, więc korzysta z zapasu", () => {
    h.views = [groupConversationView()];
    h.peers = peerProfileMap([peerProfile({ avatar_url: LIVE_AVATAR })]);
    renderRail();
    minimize({ id: CHAT_IDS.group, name: "Krąg energetyczny", avatarUrl: STORED_AVATAR });

    const avatar = desktopAvatar();
    expect(avatar.getAttribute("data-name")).toBe("Krąg energetyczny");
    expect(avatar.getAttribute("data-url")).toBe(STORED_AVATAR);
  });

  it("nazwa jest żywa, gdy profil jest znany, a wcześniej zapamiętana", () => {
    h.views = [conversationView()];
    const first = renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });
    expect(restoreButton(PEER_NAME)).toBeTruthy();
    first.unmount();

    h.peers = peerProfileMap([peerProfile({ display_name: "Iwona Grabska" })]);
    const second = renderRail();
    expect(restoreButton("Iwona Grabska")).toBeTruthy();
    second.unmount();

    h.nicknames = new Map([[CHAT_IDS.conversation, new Map([[CHAT_IDS.peer, "Iwonka"]])]]);
    renderRail();
    expect(restoreButton("Iwonka")).toBeTruthy();
  });
});

describe("przepełnienie szyny", () => {
  it("pokazuje wprost tylko limit pigułek, resztę chowa pod „+N”", () => {
    renderRail();
    minimize(
      { id: "rozmowa-a", name: "Rafał Dębski" },
      { id: "rozmowa-b", name: "Lidia Ostoja" },
      { id: "rozmowa-c", name: "Bartosz Mielnik" },
      { id: "rozmowa-d", name: "Iwona Grabska" },
    );

    // Magazyn dokłada na początek, więc widoczne są DWIE ostatnio zminimalizowane.
    const visible = within(rail("desktop")).getAllByTestId("avatar");
    expect(visible).toHaveLength(MINIMIZED_VISIBLE_LIMIT);
    expect(visible.map((node) => node.getAttribute("data-name"))).toEqual([
      "Iwona Grabska",
      "Bartosz Mielnik",
    ]);
    expect(within(rail("desktop")).getByText("+2")).toBeTruthy();
  });

  it("na telefonie najwyżej trzy dymki, reszta pod „+N” z sumą nieprzeczytanych", () => {
    h.views = ["a", "b", "c", "d", "e"].map((letter, index) =>
      conversationView({
        conversation: { id: `rozmowa-${letter}` },
        me: { unread_count: index < 2 ? 2 : 0 },
      }),
    );
    renderRail();
    minimize(
      { id: "rozmowa-a", name: "Rafał Dębski" },
      { id: "rozmowa-b", name: "Lidia Ostoja" },
      { id: "rozmowa-c", name: "Bartosz Mielnik" },
      { id: "rozmowa-d", name: "Iwona Grabska" },
      { id: "rozmowa-e", name: "Anna Lis" },
    );

    const avatars = within(rail("phone")).getAllByTestId("avatar");
    expect(avatars).toHaveLength(MOBILE_MINIMIZED_VISIBLE_LIMIT);
    expect(avatars.map((node) => node.getAttribute("data-name"))).toEqual([
      "Anna Lis",
      "Iwona Grabska",
      "Bartosz Mielnik",
    ]);
    const more = within(rail("phone")).getByText("+2").closest("button");
    expect(more?.getAttribute("aria-label")).toContain(overflowLabel("few", 2));
    expect(more?.getAttribute("aria-label")).toContain("4");
  });

  it("na mobilnym dymku pokazuje licznik nieprzeczytanych tylko tej rozmowy", () => {
    h.views = [conversationView({ me: { unread_count: 7 } })];
    h.peers = peerProfileMap();
    renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });

    expect(within(rail("phone")).getByText("7")).toHaveAttribute("data-minimized-chat-unread");
  });

  it("jedna ukryta rozmowa dostaje formę POJEDYNCZĄ, nie mnogą", () => {
    // Wartość najczęstsza - limit to 2, więc trzecia rozmowa daje count = 1.
    renderRail();
    minimize(
      { id: "rozmowa-a", name: "Rafał Dębski" },
      { id: "rozmowa-b", name: "Lidia Ostoja" },
      { id: "rozmowa-c", name: "Bartosz Mielnik" },
    );

    expect(within(rail("desktop")).getByLabelText(overflowLabel("one", 1))).toBeTruthy();
  });

  it("dwie ukryte rozmowy dostają formę mnogą „few”", () => {
    renderRail();
    minimize(
      { id: "rozmowa-a", name: "Rafał Dębski" },
      { id: "rozmowa-b", name: "Lidia Ostoja" },
      { id: "rozmowa-c", name: "Bartosz Mielnik" },
      { id: "rozmowa-d", name: "Iwona Grabska" },
    );

    expect(within(rail("desktop")).getByLabelText(overflowLabel("few", 2))).toBeTruthy();
  });

  it("pięć ukrytych rozmów dostaje formę mnogą „many”", () => {
    renderRail();
    minimize(
      ...Array.from({ length: 7 }, (_, index) => ({
        id: `rozmowa-${index}`,
        name: `Rozmówca ${index}`,
      })),
    );

    expect(within(rail("desktop")).getByLabelText(overflowLabel("many", 5))).toBeTruthy();
  });

  it("klik w „+N” otwiera skrzynkę i NIE rusza szyny", () => {
    const { onOpenInbox } = renderRail();
    minimize(
      { id: "rozmowa-a", name: "Rafał Dębski" },
      { id: "rozmowa-b", name: "Lidia Ostoja" },
      { id: "rozmowa-c", name: "Bartosz Mielnik" },
    );

    fireEvent.click(within(rail("desktop")).getByLabelText(overflowLabel("one", 1)));

    expect(onOpenInbox).toHaveBeenCalledTimes(1);
    const snapshot = minimizedChatsStore.getSnapshot();
    expect(snapshot.minimized).toHaveLength(3);
    expect(snapshot.requested).toBeNull();
  });
});

describe("dostępność", () => {
  it("szyna z przepełnieniem nie ma naruszeń axe", async () => {
    h.views = [conversationView()];
    h.peers = peerProfileMap();
    const { container } = renderRail();
    minimize(
      { id: CHAT_IDS.conversation, name: PEER_NAME, avatarUrl: STORED_AVATAR },
      { id: CHAT_IDS.otherConversation, name: "Lidia Ostoja" },
      { id: CHAT_IDS.group, name: "Krąg energetyczny" },
    );

    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });
});

describe("dymki telefonu", () => {
  const typeInto = (node: HTMLElement) => act(() => node.focus());

  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(pointer: coarse)",
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });

  afterEach(() => vi.unstubAllGlobals());

  it("dymek przywraca rozmowę przez wspólny magazyn i otwiera skrzynkę", () => {
    const { onOpenInbox } = renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });

    fireEvent.click(restoreButton(PEER_NAME, "phone"));

    const snapshot = minimizedChatsStore.getSnapshot();
    expect(snapshot.minimized).toEqual([]);
    expect(snapshot.requested).toBe(CHAT_IDS.conversation);
    expect(onOpenInbox).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-mobile-minimized-chats]")).toBeNull();
    expect(document.querySelector("[data-desktop-minimized-chats]")).toBeNull();
  });

  it("krzyżyk zdejmuje dymek bez otwierania skrzynki", () => {
    const { onOpenInbox } = renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });

    fireEvent.click(dismissButton(PEER_NAME, "phone"));

    expect(minimizedChatsStore.getSnapshot()).toEqual({ minimized: [], requested: null });
    expect(onOpenInbox).not.toHaveBeenCalled();
  });

  it("ustępuje klawiaturze ekranowej i wraca po jej schowaniu", () => {
    renderRail();
    const field = document.body.appendChild(document.createElement("textarea"));
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });

    typeInto(field);
    expect(document.querySelector("[data-mobile-minimized-chats]")).toBeNull();
    // Pigułki komputera leżą w samym pasku i niczego nie zasłaniają.
    expect(restoreButton(PEER_NAME)).toBeTruthy();

    act(() => field.blur());
    expect(restoreButton(PEER_NAME, "phone")).toBeTruthy();
    field.remove();
  });

  it("znika, gdy na ekranie jest już rozmowa albo panel", () => {
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });
    const { container } = render(
      <MinimizedChats surface="phone" onOpenInbox={() => {}} chatOnScreen />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("nowa wiadomość rusza pierścień, sam odczyt po wejściu nie", () => {
    h.views = [conversationView({ me: { unread_count: 1 } })];
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });
    const ui = () => <MinimizedChats surface="phone" onOpenInbox={() => {}} />;
    const { rerender } = render(ui());
    expect(document.querySelector("[data-unread-pulse]")).toBeNull();

    h.views = [conversationView({ me: { unread_count: 2 } })];
    rerender(ui());
    expect(document.querySelectorAll("[data-unread-pulse]")).toHaveLength(1);
    expect(restoreButton(PEER_NAME, "phone").getAttribute("aria-label")).toContain("2");
  });

  it("licznik nieprzeczytanych powyżej stu skraca się do 99+", () => {
    h.views = [conversationView({ me: { unread_count: 140 } })];
    h.peers = peerProfileMap();
    renderRail();
    minimize({ id: CHAT_IDS.conversation, name: PEER_NAME });

    expect(within(rail("phone")).getByText("99+")).toHaveAttribute("data-minimized-chat-unread");
  });
});
