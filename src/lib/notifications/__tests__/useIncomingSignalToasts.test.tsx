import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TableChangeHandler } from "@/lib/realtime/tableChannelHub";

const UID = "b0000000-0000-0000-0000-00000000000b";
const hub = vi.hoisted(() => ({
  handlers: [] as Array<(payload: unknown) => void>,
  specs: [] as unknown[],
  unsubscribed: 0,
}));
const sonner = vi.hoisted(() => ({ toast: vi.fn(), dismiss: vi.fn() }));
const update = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: UID } }) }));
vi.mock("sonner", () => ({
  toast: Object.assign(sonner.toast, { dismiss: sonner.dismiss }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      update: (values: unknown) => {
        update(values);
        const chain = { eq: () => chain, is: async () => ({ error: null }) };
        return chain;
      },
    }),
  },
}));
vi.mock("@/lib/realtime/tableChannelHub", () => ({
  subscribeToTable: (spec: unknown, handler: TableChangeHandler) => {
    hub.specs.push(spec);
    hub.handlers.push(handler as (payload: unknown) => void);
    return () => {
      hub.unsubscribed += 1;
    };
  },
}));

import { incomingChatToastId } from "@/lib/chat/useIncomingChatToasts";
import { useIncomingSignalToasts } from "../useIncomingSignalToasts";

function insert(row: Record<string, unknown>) {
  for (const handler of hub.handlers) handler({ eventType: "INSERT", new: row, old: {} });
}

const ping = {
  id: "n-2",
  user_id: UID,
  kind: "club",
  icon: null,
  href: "/club/klub/t/temat",
  read_at: null,
  title_pl: "Poproszono Cię o zdanie",
  title_en: "You were asked to weigh in",
  body_pl: "Anna prosi o Twoje zdanie.",
};

describe("useIncomingSignalToasts", () => {
  beforeEach(() => {
    hub.handlers = [];
    hub.specs = [];
    hub.unsubscribed = 0;
    sonner.toast.mockReset();
    sonner.dismiss.mockReset();
    update.mockReset();
  });

  it("prośba o zdanie pokazuje jedno okienko z akcją otwarcia", () => {
    const onOpen = vi.fn();
    renderHook(() => useIncomingSignalToasts(true, onOpen));
    expect(hub.specs).toEqual([{ table: "notifications", filter: `user_id=eq.${UID}` }]);

    const row = { ...ping, created_at: new Date().toISOString() };
    insert(row);
    insert(row);
    expect(sonner.toast).toHaveBeenCalledTimes(1);
    const [title, options] = sonner.toast.mock.calls[0] as [
      string,
      { id: string; action: { onClick: () => void } },
    ];
    expect(title).toBe("Poproszono Cię o zdanie");
    expect(options.id).toBe("signal:n-2");

    options.action.onClick();
    expect(onOpen).toHaveBeenCalledWith("/club/klub/t/temat");
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ read_at: expect.any(String) }));
  });

  it("zwykłe powiadomienie nie daje okienka", () => {
    renderHook(() => useIncomingSignalToasts(true, vi.fn()));
    insert({
      id: "n-3",
      user_id: UID,
      kind: "connection",
      title_pl: "Nowe zaproszenie",
      created_at: new Date().toISOString(),
    });
    expect(sonner.toast).not.toHaveBeenCalled();
  });

  it("wyłączone - bez kanału; odmontowanie zamyka kanał i okienka", () => {
    const { rerender, unmount } = renderHook(
      ({ enabled }: { enabled: boolean }) => useIncomingSignalToasts(enabled, vi.fn()),
      { initialProps: { enabled: false } },
    );
    expect(hub.specs).toHaveLength(0);
    rerender({ enabled: true });
    insert({ ...ping, created_at: new Date().toISOString() });
    unmount();
    expect(hub.unsubscribed).toBe(1);
    expect(sonner.dismiss).toHaveBeenCalledWith("signal:n-2");
  });
});

describe("wzmianka w kręgu czatu", () => {
  const CONV = "00000000-0000-4000-8000-000000000502";
  const mention = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    user_id: UID,
    kind: "message",
    icon: "at-sign",
    href: `/messages?c=${CONV}&m=00000000-0000-4000-8000-000000000001`,
    read_at: null,
    title_pl: "Anna wspomniał(a) o Tobie",
    title_en: "Anna mentioned you",
    body_pl: null,
    body_en: null,
    created_at: new Date().toISOString(),
    ...over,
  });
  const options = (call: number) =>
    sonner.toast.mock.calls[call]?.[1] as {
      id: string;
      description?: string;
      action: { onClick: () => void };
    };

  beforeEach(() => {
    hub.handlers = [];
    sonner.toast.mockReset();
    sonner.dismiss.mockReset();
    document.body.innerHTML = "";
  });
  afterEach(() => vi.restoreAllMocks());

  it("dzieli okienko ze zwykłą wiadomością z tej samej rozmowy", () => {
    const onOpen = vi.fn();
    renderHook(() => useIncomingSignalToasts(true, onOpen));
    insert(mention("n-1"));

    expect(options(0).id).toBe(incomingChatToastId(CONV));
    // Klucz musi być obecny: sonner scala okienka i zostawiłby stary podgląd.
    expect(Object.keys(options(0))).toContain("description");
    expect(options(0).description).toBeUndefined();
    options(0).action.onClick();
    expect(onOpen).toHaveBeenCalledWith(mention("n-1").href);
  });

  it("druga wzmianka z tej rozmowy pokazuje się znowu, powtórzony wiersz nie", () => {
    renderHook(() => useIncomingSignalToasts(true, vi.fn()));
    insert(mention("n-1"));
    insert(mention("n-1"));
    insert(mention("n-2"));
    expect(sonner.toast).toHaveBeenCalledTimes(2);
  });

  it("milczy, gdy użytkownik właśnie patrzy na tę rozmowę", () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    document.body.innerHTML = `<div data-active-conversation="${CONV}"></div>`;
    renderHook(() => useIncomingSignalToasts(true, vi.fn()));
    insert(mention("n-1"));
    expect(sonner.toast).not.toHaveBeenCalled();

    // Prośba o zdanie w klubie nie ma związku z otwartą rozmową.
    insert({ ...ping, created_at: new Date().toISOString() });
    expect(sonner.toast).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["wzmianka w klubie", "/club/klub/t/temat?c=1"],
    ["adres bez rozmowy", "/messages"],
    ["brak adresu", null],
  ])("%s zostaje przy okienku na powiadomienie", (_label, href) => {
    renderHook(() => useIncomingSignalToasts(true, vi.fn()));
    insert(mention("n-9", { href }));
    expect(options(0).id).toBe("signal:n-9");
  });

  it("odmontowanie chowa także okienko rozmowy", () => {
    const { unmount } = renderHook(() => useIncomingSignalToasts(true, vi.fn()));
    insert(mention("n-1"));
    unmount();
    expect(sonner.dismiss).toHaveBeenCalledWith(incomingChatToastId(CONV));
  });
});
