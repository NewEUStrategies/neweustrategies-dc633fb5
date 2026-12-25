// DirectMessageButton: uniwersalna „koperta" na profilach i kartach osób.
// Moduł czatu i relacja decydują, czy przycisk istnieje. Prawo do pisania liczy
// serwer: kłódka tylko podpowiada, klik zawsze pyta bazę - bo rozmowa, która już
// jest, otwiera się w każdym planie - a okno z planami przychodzi dopiero po
// odmowie. Do tego stan w locie i cisza, gdy otwiera się okno zapytania.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import {
  NETWORK_IDS,
  PEER_NAME,
  stateFor,
  statusMap,
  failingMutation,
  idleMutation,
  pendingMutation,
  pendingQueryStub,
  queryStub,
  structuralError,
  succeedingMutation,
  translateKey as k,
  type MutationStub,
} from "@/test/network/fixtures";
import { EXPERT_GATE_SENTINELS } from "@/lib/chat/startConversationErrors";

type StartChatVars = { peerId: string; peerName?: string | null; peerAvatar?: string | null };

const h = vi.hoisted(() => ({
  user: { id: "user-me" } as { id: string } | null,
  modules: { chat_enabled: true, connections_enabled: true },
  /** Wynik `useConnectionStatuses` - koperta pokazuje się TYLKO dla „connected". */
  statuses: null as unknown,
  /** Identyfikatory, o które komponent faktycznie zapytał (albo nie zapytał). */
  requestedIds: [] as ReadonlyArray<string>[],
  access: { moduleEnabled: true, canStart: true, canReachGated: false, isPending: false },
  startChat: null as unknown,
  openChatWindow: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("react-i18next", async () => (await import("@/test/network/fixtures")).reactI18nextStub());
vi.mock("@/lib/i18n-direct-message", () => ({ ensureDirectMessageI18n: () => {} }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock("@/lib/community/useCommunityModules", () => ({ useCommunityModules: () => h.modules }));
vi.mock("@/lib/chat/useChatAccess", () => ({ useChatAccess: () => h.access }));
// Stan relacji rozstrzyga o samym ISTNIENIU przycisku, więc musi być sterowalny.
// `importOriginal` zostawia resztę modułu prawdziwą - atrapa podmienia wyłącznie
// odczyt statusów.
vi.mock("@/lib/network/useConnections", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/network/useConnections")>()),
  useConnectionStatuses: (ids: ReadonlyArray<string>) => {
    h.requestedIds.push(ids);
    return h.statuses;
  },
}));
vi.mock("@/lib/chat/useConversations", () => ({ useStartConversation: () => h.startChat }));
vi.mock("@/lib/chat/chatDockBus", () => ({ openChatWindow: h.openChatWindow }));
vi.mock("sonner", () => ({ toast: { error: h.toastError } }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

import { DirectMessageButton } from "@/components/network/DirectMessageButton";

const startChat = (): MutationStub<StartChatVars, string> =>
  h.startChat as MutationStub<StartChatVars, string>;

function renderButton(props: { compact?: boolean; showLabel?: boolean; className?: string } = {}) {
  return render(
    <DirectMessageButton
      userId={NETWORK_IDS.peer}
      displayName={PEER_NAME}
      displayAvatar="https://cdn.test/a.png"
      compact={props.compact}
      showLabel={props.showLabel}
      className={props.className}
    />,
  );
}

const activeAria = () => k("directMessage.ariaLabel", { name: PEER_NAME });
const busyAria = () => k("directMessage.ariaBusy", { name: PEER_NAME });

/**
 * Radix montuje treść tooltipa dopiero po interakcji - focus otwiera go bez
 * czekania na `delayDuration`, więc test czyta REALNĄ podpowiedź, a nie prop.
 */
function tooltipTextFor(name: string): string {
  fireEvent.focus(screen.getByRole("button", { name }));
  const tip = screen.getAllByRole("tooltip")[0];
  return tip.textContent ?? "";
}

beforeEach(() => {
  h.user = { id: NETWORK_IDS.me };
  h.modules = { chat_enabled: true, connections_enabled: true };
  h.statuses = queryStub(statusMap({ [NETWORK_IDS.peer]: stateFor("connected") }));
  h.requestedIds = [];
  h.access = { moduleEnabled: true, canStart: true, canReachGated: false, isPending: false };
  h.startChat = idleMutation<StartChatVars, string>();
  h.openChatWindow.mockClear();
  h.toastError.mockClear();
});

describe("DirectMessageButton - bramki widoczności", () => {
  it("moduł czatu wyłączony w tenancie: przycisk nie istnieje", () => {
    h.modules = { chat_enabled: false, connections_enabled: true };
    const { container } = renderButton();
    expect(container).toBeEmptyDOMElement();
  });

  it("anon: przycisk nie istnieje", () => {
    h.user = null;
    const { container } = renderButton();
    expect(container).toBeEmptyDOMElement();
  });

  it("własny profil: przycisk nie istnieje", () => {
    h.user = { id: NETWORK_IDS.peer };
    const { container } = renderButton();
    expect(container).toBeEmptyDOMElement();
  });
});

describe("DirectMessageButton - bramka RELACJI (koperta tylko dla kontaktu)", () => {
  // Wiadomość bezpośrednia wymaga zaakceptowanego kontaktu. W pozostałych
  // stanach komponent MUSI zniknąć, bo to samo miejsce zajmuje wtedy
  // `ConnectButton` (patrz `MessageOrConnectButton`) - dwie kontrolki naraz
  // albo koperta prowadząca do odmowy z bazy to defekt widoczny na każdej
  // karcie osoby.
  it.each(["none", "pending_out", "pending_in"] as const)(
    "relacja „%s” - koperty nie ma, miejsce zostaje dla zaproszenia",
    (status) => {
      h.statuses = queryStub(statusMap({ [NETWORK_IDS.peer]: stateFor(status) }));

      const { container } = renderButton();

      expect(container).toBeEmptyDOMElement();
    },
  );

  it("brak wpisu o relacji w mapie: koperty nie ma", () => {
    // Odbiorca spoza zasięgu sieci nie pojawia się w mapie statusów wcale.
    h.statuses = queryStub(statusMap({}));

    expect(renderButton().container).toBeEmptyDOMElement();
  });

  it("ŁADOWANIE statusu: stabilny placeholder zamiast skoku układu", () => {
    // Bez placeholdera lista osób przeskakiwałaby przy każdym rozstrzygnięciu
    // statusu - koperta pojawia się i znika w trakcie przewijania.
    h.statuses = pendingQueryStub();

    renderButton();

    const placeholder = screen.getByRole("button", { hidden: true });
    expect(placeholder).toBeDisabled();
    expect(placeholder.className).toContain("cursor-not-allowed");
  });

  it("placeholder trzyma ten sam rozmiar co docelowy przycisk (h-9, compact h-8)", () => {
    h.statuses = pendingQueryStub();
    const { unmount } = renderButton();
    expect(screen.getByRole("button", { hidden: true }).className).toContain("h-9");
    unmount();

    renderButton({ compact: true });
    expect(screen.getByRole("button", { hidden: true }).className).toContain("h-8");
  });

  it("STATUS PODANY Z GÓRY (batch RPC) nie generuje drugiego zapytania", () => {
    // Listy osób czytają statusy jednym RPC. Gdyby każdy przycisk dopytywał
    // osobno, karta z dwudziestoma osobami wysyłałaby dwadzieścia zapytań.
    render(
      <DirectMessageButton
        userId={NETWORK_IDS.peer}
        displayName={PEER_NAME}
        displayAvatar={null}
        connectionState={stateFor("connected")}
      />,
    );

    expect(screen.getByRole("button", { name: activeAria() })).toBeInTheDocument();
    expect(h.requestedIds.every((ids) => ids.length === 0)).toBe(true);
  });

  it("moduł kontaktów WYŁĄCZONY: nie pytamy o status wcale", () => {
    h.modules = { chat_enabled: true, connections_enabled: false };

    renderButton();

    expect(h.requestedIds.every((ids) => ids.length === 0)).toBe(true);
  });

  it("WŁASNY profil: nie pytamy o status wcale", () => {
    h.user = { id: NETWORK_IDS.peer };

    renderButton();

    expect(h.requestedIds.every((ids) => ids.length === 0)).toBe(true);
  });
});

describe("DirectMessageButton - plan bez prawa do nowych rozmów", () => {
  /** Klik, na który baza odpowiada odmową progu. */
  function refusedByPlan(): void {
    h.access = { ...h.access, canStart: false };
    h.startChat = failingMutation<StartChatVars, string>("chat: tier disabled");
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: activeAria() }));
  }

  it("z prawem do pisania: przycisk aktywny, tooltip zachęca do rozmowy", () => {
    renderButton();
    const button = screen.getByRole("button", { name: activeAria() });
    expect(button).not.toBeDisabled();
    expect(button.className).toContain("hover:bg-brand/10");
    expect(tooltipTextFor(activeAria())).toBe(k("directMessage.tooltipEnabled"));
  });

  it("bez prawa: kłódka w podpowiedzi, ale istniejąca rozmowa i tak się otwiera", () => {
    h.access = { ...h.access, canStart: false };
    h.startChat = succeedingMutation<StartChatVars, string>(NETWORK_IDS.conversation);
    renderButton();
    const button = screen.getByRole("button", { name: activeAria() });
    expect(button.className).toContain("text-muted-foreground");
    expect(tooltipTextFor(activeAria())).toBe(k("directMessage.tooltipLocked"));

    fireEvent.click(button);
    expect(h.openChatWindow).toHaveBeenCalledWith({ conversationId: NETWORK_IDS.conversation });
    expect(screen.queryByText(k("directMessage.upgrade.title"))).not.toBeInTheDocument();
  });

  it("okno z planami dopiero po odmowie serwera, z nazwą osoby i drogą do cennika", () => {
    refusedByPlan();
    expect(startChat().mutate).toHaveBeenCalledTimes(1);
    expect(screen.getByText(k("directMessage.upgrade.title"))).toBeInTheDocument();
    expect(
      screen.getByText(k("directMessage.upgrade.description", { name: PEER_NAME })),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: k("directMessage.upgrade.cta") })).toHaveAttribute(
      "href",
      "/pricing",
    );
  });

  it("okno da się zamknąć bez wychodzenia na cennik", () => {
    refusedByPlan();
    fireEvent.click(screen.getByRole("button", { name: k("directMessage.upgrade.cancel") }));
    expect(screen.queryByText(k("directMessage.upgrade.title"))).not.toBeInTheDocument();
  });

  it("klik w cennik zamyka okno (nie zostaje otwarte pod nową trasą)", () => {
    refusedByPlan();
    fireEvent.click(screen.getByRole("link", { name: k("directMessage.upgrade.cta") }));
    expect(screen.queryByText(k("directMessage.upgrade.title"))).not.toBeInTheDocument();
  });
});

describe("DirectMessageButton - start rozmowy", () => {
  it("sukces: przekazuje nazwę i awatar odbiorcy, otwiera dock czatu", () => {
    h.startChat = succeedingMutation<StartChatVars, string>(NETWORK_IDS.conversation);
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: activeAria() }));
    expect(startChat().lastVars()).toEqual({
      peerId: NETWORK_IDS.peer,
      peerName: PEER_NAME,
      peerAvatar: "https://cdn.test/a.png",
    });
    expect(h.openChatWindow).toHaveBeenCalledWith({ conversationId: NETWORK_IDS.conversation });
  });

  it("brak awatara: przekazuje null zamiast undefined (kontrakt busa)", () => {
    h.startChat = succeedingMutation<StartChatVars, string>(NETWORK_IDS.conversation);
    render(<DirectMessageButton userId={NETWORK_IDS.peer} displayName={PEER_NAME} />);
    fireEvent.click(screen.getByRole("button", { name: activeAria() }));
    expect(startChat().lastVars()).toEqual({
      peerId: NETWORK_IDS.peer,
      peerName: PEER_NAME,
      peerAvatar: null,
    });
  });

  it.each(EXPERT_GATE_SENTINELS)("%s: cisza w toastach (dialog idzie z busa)", (text) => {
    h.startChat = failingMutation<StartChatVars, string>(text);
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: activeAria() }));
    expect(h.toastError).not.toHaveBeenCalled();
    expect(screen.queryByText(k("directMessage.upgrade.title"))).not.toBeInTheDocument();
  });

  it.each([
    ["chat: module disabled", "moduleDisabled"],
    ["chat: not in your network", "notInNetwork"],
    ["chat: blocked", "refused"],
    ["chat: peer not available", "refused"],
    ["rate limited", "rateLimited"],
    ["timeout", "generic"],
  ])("odmowa „%s” ma własne zdanie (%s)", (text, kind) => {
    h.startChat = failingMutation<StartChatVars, string>(text);
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: activeAria() }));
    expect(h.toastError.mock.calls).toEqual([[k(`directMessage.refusal.${kind}`)]]);
    expect(screen.queryByText(k("directMessage.upgrade.title"))).not.toBeInTheDocument();
  });

  it("odmowa w kształcie, w jakim oddaje ją klient Supabase (zwykły obiekt), to nadal bramka", () => {
    // `rpc()` zwraca błąd jako sparsowany JSON, nie jako `Error`. Sprawdzanie
    // instancji gubiło powód i zamiast zachęty wychodził ogólny komunikat.
    h.startChat = failingMutation<StartChatVars, string>(structuralError("chat: tier disabled"));
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: activeAria() }));
    expect(screen.getByText(k("directMessage.upgrade.title"))).toBeInTheDocument();
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("w locie: aria-busy, spinner, kursor oczekiwania i brak drugiego RPC", () => {
    h.startChat = pendingMutation<StartChatVars, string>();
    renderButton();
    const button = screen.getByRole("button", { name: busyAria() });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("data-loading", "true");
    expect(button.className).toContain("cursor-wait");
    expect(screen.getByText(k("directMessage.opening"))).toBeInTheDocument();
    expect(tooltipTextFor(busyAria())).toBe(k("directMessage.tooltipBusy"));

    fireEvent.click(button);
    expect(startChat().mutate).not.toHaveBeenCalled();
  });
});

describe("DirectMessageButton - layout", () => {
  it("domyślnie h-9, compact h-8 (kafelki wyszukiwarki i listy)", () => {
    const { unmount } = renderButton();
    expect(screen.getByRole("button", { name: activeAria() }).className).toContain("h-9 w-9");
    unmount();
    renderButton({ compact: true });
    expect(screen.getByRole("button", { name: activeAria() }).className).toContain("h-8 w-8");
  });

  it("showLabel: krótki podpis WIDOCZNY, nazwa dostępna bez zmian", () => {
    renderButton({ compact: true, showLabel: true });
    const button = screen.getByRole("button", { name: activeAria() });
    const label = within(button).getByText(k("directMessage.short"));
    expect(label.className).not.toContain("sr-only");
    expect(button.className).toContain("h-8");
    expect(button.className).not.toContain("w-8");
  });

  it("bez showLabel podpis zostaje wyłącznie dla czytnika ekranu", () => {
    renderButton({ compact: true });
    const button = screen.getByRole("button", { name: activeAria() });
    expect(within(button).getByText(k("directMessage.button")).className).toContain("sr-only");
  });

  it("showLabel w locie: podpis mówi, że rozmowa się otwiera", () => {
    h.startChat = pendingMutation<StartChatVars, string>();
    renderButton({ showLabel: true });
    const button = screen.getByRole("button", { name: busyAria() });
    expect(within(button).getByText(k("directMessage.opening")).className).not.toContain("sr-only");
  });

  it("klik nie propaguje się do karty osoby pod przyciskiem", () => {
    const onCardClick = vi.fn();
    h.startChat = succeedingMutation<StartChatVars, string>(NETWORK_IDS.conversation);
    render(
      <button type="button" onClick={onCardClick}>
        <DirectMessageButton userId={NETWORK_IDS.peer} displayName={PEER_NAME} />
      </button>,
    );
    fireEvent.click(screen.getByRole("button", { name: activeAria() }));
    expect(onCardClick).not.toHaveBeenCalled();
    expect(startChat().mutate).toHaveBeenCalledTimes(1);
  });

  it("przyjmuje className wywołującego", () => {
    renderButton({ className: "ml-1" });
    expect(screen.getByRole("button", { name: activeAria() }).className).toContain("ml-1");
  });
});
