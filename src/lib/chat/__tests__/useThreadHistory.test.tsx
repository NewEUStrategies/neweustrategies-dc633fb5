// Otwarta rozmowa: co wolno zrobić, zanim skończy się odświeżanie historii z pamięci.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  CHAT_IDS,
  conversationView,
  fail,
  messageRow,
  minutesAgo,
  ok,
  type supabaseFromStub,
  type SupabaseResult,
} from "@/test/chat/fixtures";

const h = vi.hoisted(() => ({ from: null as unknown, markRead: vi.fn() }));

vi.mock("@/integrations/supabase/client", async () => {
  const from = (await import("@/test/chat/fixtures")).supabaseFromStub();
  h.from = from;
  return { supabase: { from: from.from } };
});
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-me" }, tenantId: "tenant-alfa" }),
}));
vi.mock("@/lib/notifications/useNotifications", () => ({
  useNotificationPreferences: () => ({ data: { auto_mark_on_open: true }, isPending: false }),
}));
vi.mock("../useConversations", () => ({
  useMarkConversationRead: () => ({ mutate: h.markRead }),
}));

import { chatKeys } from "../keys";
import type { MessagesData } from "../messageCache";
import { useThreadHistory } from "../useThreadHistory";

const db = () => h.from as ReturnType<typeof supabaseFromStub>;

const KEY = chatKeys.messages(CHAT_IDS.me, CHAT_IDS.conversation);
const old = Array.from({ length: 40 }, (_, i) =>
  messageRow({ id: `stara-${i}`, created_at: minutesAgo(100 + i) }),
);
const fresh = messageRow({ id: "nowa", created_at: minutesAgo(1) });
const older = messageRow({ id: "starsza", created_at: minutesAgo(999) });
const view = conversationView({ me: { unread_count: 1 } });

/** Wątek z historią w pamięci: otwarcie zaczyna jej odświeżanie, a test je kończy. */
function openStaleThread(ageMs = 60_000) {
  let finishRefresh: (result: SupabaseResult) => void = () => undefined;
  const refresh = new Promise<SupabaseResult>((resolve) => (finishRefresh = resolve));
  db().setResponse("messages", ((chain: { has: (method: string) => boolean }) =>
    chain.has("or") ? ok([older]) : refresh) as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const last = old[old.length - 1];
  client.setQueryData<MessagesData>(
    KEY,
    {
      pages: [{ rows: old, nextCursor: { createdAt: last.created_at, id: last.id } }],
      pageParams: [null],
    },
    { updatedAt: Date.now() - ageMs },
  );
  const { result } = renderHook(() => useThreadHistory(CHAT_IDS.conversation, view, null), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return { result, finishRefresh };
}

beforeEach(() => {
  h.markRead.mockReset();
  db().reset();
  localStorage.clear();
});

afterEach(() => onlineManager.setOnline(true));

describe("useThreadHistory - odświeżanie po wejściu do rozmowy", () => {
  it("REGRESJA: przewinięcie do starszych nie gubi najnowszych wiadomości", async () => {
    const { result, finishRefresh } = openStaleThread();
    const during = result.current.loadOlder;
    act(() => during());
    expect(
      db()
        .chainsFor("messages")
        .some((chain) => chain.has("or")),
    ).toBe(false);

    await act(async () => finishRefresh(ok([fresh, ...old.slice(0, 39)])));
    await waitFor(() => expect(result.current.messages.at(-1)?.id).toBe("nowa"));
    // Nowa referencja budzi obserwatora góry listy, więc strona dociąga się teraz sama.
    expect(result.current.loadOlder).not.toBe(during);
    act(() => result.current.loadOlder());
    await waitFor(() => expect(result.current.messages[0].id).toBe("starsza"));
    expect(result.current.messages.at(-1)?.id).toBe("nowa");
  });

  it("odczyt potwierdza dopiero, gdy nowe wiadomości są już w wątku", async () => {
    const { result, finishRefresh } = openStaleThread();
    expect(result.current.messages).toHaveLength(40);
    expect(h.markRead).not.toHaveBeenCalled();
    await act(async () => finishRefresh(ok([fresh])));
    await waitFor(() => expect(h.markRead).toHaveBeenCalledTimes(1));
    expect(h.markRead.mock.calls[0][0]).toBe(CHAT_IDS.conversation);
  });

  it.each([
    ["sprzed chwili", 1_000],
    ["sprzed minuty", 60_000],
  ])("REGRESJA: bez sieci historia %s niczego nie potwierdza", async (_, ageMs) => {
    onlineManager.setOnline(false);
    const { result, finishRefresh } = openStaleThread(ageMs);
    expect(result.current.messages).toHaveLength(40);
    expect(h.markRead).not.toHaveBeenCalled();

    await act(async () => onlineManager.setOnline(true));
    expect(h.markRead).not.toHaveBeenCalled();
    await act(async () => finishRefresh(ok([fresh])));
    await waitFor(() => expect(h.markRead).toHaveBeenCalledTimes(1));
    expect(result.current.messages.at(-1)?.id).toBe("nowa");
  });

  it("nieudane odświeżenie zostawia rozmowę nieprzeczytaną", async () => {
    const { result, finishRefresh } = openStaleThread();
    await act(async () => finishRefresh(fail("Failed to fetch")));
    await waitFor(() => expect(result.current.messages).toHaveLength(40));
    expect(h.markRead).not.toHaveBeenCalled();
  });
});
