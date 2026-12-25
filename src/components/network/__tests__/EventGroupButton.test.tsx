// EventGroupButton: „wydarzenie jako iskra" - host albo staff tworzy trwały
// krąg czatu z uczestników RSVP. RPC jest idempotentne, więc drugi klik ma
// tylko otworzyć istniejącą grupę. Testujemy krąg uprawnionych (taki sam jak
// w bazie), zależność od modułu czatu, status wydarzenia i osobny komunikat na
// każdą odmowę.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  NETWORK_IDS,
  failingMutation,
  idleMutation,
  pendingMutation,
  succeedingMutation,
  translateKey as k,
  type MutationStub,
} from "@/test/network/fixtures";

const h = vi.hoisted(() => ({
  user: { id: "user-me" } as { id: string } | null,
  isAdmin: false,
  roles: [] as string[],
  modules: { chat_enabled: true },
  createGroup: null as unknown,
  navigate: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("react-i18next", async () => (await import("@/test/network/fixtures")).reactI18nextStub());
vi.mock("@/lib/i18n-network", () => ({}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: h.user, isAdmin: h.isAdmin, roles: h.roles }),
}));
vi.mock("@/lib/community/useCommunityModules", () => ({ useCommunityModules: () => h.modules }));
vi.mock("@/lib/network/useConnections", () => ({ useCreateEventGroup: () => h.createGroup }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => h.navigate,
}));
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastError } }));

import { EventGroupButton } from "@/components/network/EventGroupButton";

const createGroup = (): MutationStub<string, string> =>
  h.createGroup as MutationStub<string, string>;

function renderButton(overrides: { hostUserId?: string | null; eventStatus?: string } = {}) {
  return render(
    <EventGroupButton
      eventId={NETWORK_IDS.event}
      hostUserId={overrides.hostUserId === undefined ? NETWORK_IDS.me : overrides.hostUserId}
      eventStatus={overrides.eventStatus ?? "published"}
    />,
  );
}

beforeEach(() => {
  h.user = { id: NETWORK_IDS.me };
  h.isAdmin = false;
  h.roles = [];
  h.modules = { chat_enabled: true };
  h.createGroup = idleMutation<string, string>();
  h.navigate.mockClear();
  h.toastSuccess.mockClear();
  h.toastError.mockClear();
});

describe("EventGroupButton - krąg uprawnionych", () => {
  it("host wydarzenia widzi panel tworzenia grupy", () => {
    renderButton();
    expect(screen.getByText(k("network.eventGroupTitle"))).toBeInTheDocument();
    expect(screen.getByText(k("network.eventGroupHint"))).toBeInTheDocument();
  });

  it("administrator i redaktor widzą panel także dla cudzego wydarzenia", () => {
    h.isAdmin = true;
    const { unmount } = renderButton({ hostUserId: "kto-inny" });
    expect(screen.getByRole("button", { name: k("network.eventGroupOpen") })).toBeInTheDocument();
    unmount();
    h.isAdmin = false;
    h.roles = ["editor"];
    renderButton({ hostUserId: null });
    expect(screen.getByRole("button", { name: k("network.eventGroupOpen") })).toBeInTheDocument();
  });

  it("autor cudzego wydarzenia: panelu nie ma, bo baza i tak by odmówiła", () => {
    h.roles = ["author"];
    renderButton({ hostUserId: "kto-inny" });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("zwykły uczestnik: panel niewidoczny", () => {
    renderButton({ hostUserId: "kto-inny" });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("anon: panel niewidoczny nawet gdy hostUserId jest puste", () => {
    h.user = null;
    const { container } = renderButton({ hostUserId: null });
    expect(container).toBeEmptyDOMElement();
  });

  it("moduł czatu wyłączony w tenancie: panel niewidoczny", () => {
    h.modules = { chat_enabled: false };
    const { container } = renderButton();
    expect(container).toBeEmptyDOMElement();
  });

  it("wydarzenie nieopublikowane (szkic / odwołane): panel niewidoczny", () => {
    const { container } = renderButton({ eventStatus: "draft" });
    expect(container).toBeEmptyDOMElement();
  });
});

describe("EventGroupButton - tworzenie grupy", () => {
  it("sukces: toast i przejście do konwersacji w /messages", () => {
    h.createGroup = succeedingMutation<string, string>(NETWORK_IDS.conversation);
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: k("network.eventGroupOpen") }));

    expect(createGroup().lastVars()).toBe(NETWORK_IDS.event);
    expect(h.toastSuccess).toHaveBeenCalledWith(k("network.eventGroupCreated"));
    expect(h.navigate).toHaveBeenCalledWith({
      to: "/messages",
      search: { c: NETWORK_IDS.conversation },
    });
  });

  it.each([
    ["events: no attendees to invite", "network.eventGroupEmpty"],
    ["chat: no eligible members", "network.eventGroupEmpty"],
    ["events: chatham house", "network.eventGroupChatham"],
    ["events: group already exists", "network.eventGroupNotMember"],
    ["events: host or staff role required", "network.eventGroupForbidden"],
    ["chat: module disabled", "chat.moduleDisabled"],
    ["permission denied", "network.eventGroupError"],
  ])("odmowa „%s” ma własne zdanie i nigdzie nie przenosi", async (error, text) => {
    h.createGroup = failingMutation<string, string>(error);
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: k("network.eventGroupOpen") }));
    await waitFor(() => expect(h.toastError.mock.calls).toEqual([[k(text)]]));
    expect(h.navigate).not.toHaveBeenCalled();
  });

  it("zerwane połączenie zabiera też słownik czatu: komunikat i tak się pokazuje", async () => {
    vi.resetModules();
    vi.doMock("@/lib/chat/groupRules", () => {
      throw new TypeError("Failed to fetch dynamically imported module");
    });
    h.createGroup = failingMutation<string, string>("Failed to fetch");
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: k("network.eventGroupOpen") }));
    await waitFor(() => expect(h.toastError.mock.calls).toEqual([[k("network.eventGroupError")]]));
    vi.doUnmock("@/lib/chat/groupRules");
  });

  it("tworzenie w locie: przycisk zablokowany (RPC jest idempotentne, ale nie zapraszamy do dubli)", () => {
    h.createGroup = pendingMutation<string, string>();
    renderButton();
    expect(screen.getByRole("button", { name: k("network.eventGroupOpen") })).toBeDisabled();
  });
});
