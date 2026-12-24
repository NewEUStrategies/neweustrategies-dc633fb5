// Pliki rozmowy: strony z bazy połączone z wczytanym wątkiem i jeden przycisk na
// „następna strona" oraz „spróbuj ponownie". Samo zapytanie ma `useMessages.test.tsx`.
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_IDS, chatAttachment, chatMessage, isoOffset } from "@/test/chat/fixtures";
import type { ChatMessage } from "@/lib/chat/types";

const h = vi.hoisted(() => ({
  thread: undefined as { pages: Array<{ rows: ChatMessage[] }> } | undefined,
  history: {} as Record<string, unknown>,
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
}));
vi.mock("../useMessages", () => ({ useMessages: () => ({ data: h.thread }) }));
vi.mock("../useConversationAttachments", () => ({
  useConversationAttachments: () => ({
    data: undefined,
    isLoading: false,
    isError: false,
    isFetching: false,
    isFetchNextPageError: false,
    hasNextPage: false,
    fetchNextPage: h.fetchNextPage,
    refetch: h.refetch,
    ...h.history,
  }),
}));

import { useConversationFiles } from "../useConversationFiles";

const file = (n: number, overrides: Partial<ChatMessage> = {}) =>
  chatMessage({
    id: `m${n}`,
    kind: "file",
    created_at: isoOffset(-n),
    attachments: [chatAttachment({ name: `${n}.pdf` })] as unknown as ChatMessage["attachments"],
    ...overrides,
  });
const files = () => renderHook(() => useConversationFiles(CHAT_IDS.conversation, true)).result;

beforeEach(() => {
  h.thread = undefined;
  h.history = {};
  h.fetchNextPage.mockClear();
  h.refetch.mockClear();
});

describe("useConversationFiles", () => {
  it("pliki z wczytanego wątku są od razu, bez czekania na pierwszą stronę", () => {
    h.thread = { pages: [{ rows: [file(1)] }] };
    h.history = { isLoading: true };
    expect(files().current).toMatchObject({ loading: true, messages: [{ id: "m1" }] });
  });

  it("dokłada starsze strony, a usunięte w wątku zdejmuje z listy", () => {
    h.thread = { pages: [{ rows: [file(0), file(1, { deleted_at: isoOffset(1) })] }] };
    h.history = { data: [file(1), file(2)], hasNextPage: true };
    const { current } = files();
    expect(current.messages.map((message) => message.id)).toEqual(["m0", "m2"]);
    expect(current.hasMore).toBe(true);
  });

  it("dociąga następną stronę, a po nieudanej próbuje jej jeszcze raz", () => {
    h.history = { hasNextPage: true };
    files().current.loadMore();
    h.history = { isError: true, isFetchNextPageError: true, hasNextPage: true };
    files().current.loadMore();
    expect(h.fetchNextPage).toHaveBeenCalledTimes(2);
    expect(h.refetch).not.toHaveBeenCalled();
  });

  it("po nieudanym pierwszym wczytaniu zaczyna od początku", () => {
    h.history = { isError: true };
    const { current } = files();
    expect(current.failed).toBe(true);
    current.loadMore();
    expect(h.refetch).toHaveBeenCalledTimes(1);
    expect(h.fetchNextPage).not.toHaveBeenCalled();
  });
});
