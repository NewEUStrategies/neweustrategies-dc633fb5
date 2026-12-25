// Zanim padnie „nie znaleziono rozmowy", lista jest pobierana jeszcze raz: krąg
// założony przed chwilą bywa nowszy niż jej kopia w pamięci.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ConversationView } from "@/lib/chat/types";
import { CHAT_IDS, conversationView } from "@/test/chat/fixtures";

const h = vi.hoisted(() => ({
  data: undefined as ConversationView[] | undefined,
  isError: false,
  settle: null as (() => void) | null,
  refetch: null as unknown as (options?: unknown) => Promise<void>,
}));

vi.mock("@/lib/chat/useConversations", () => ({
  useConversations: () => ({ data: h.data, isError: h.isError, refetch: h.refetch }),
}));

import { useConversationLookup } from "@/lib/chat/useConversationLookup";

const lookup = (id: string = CHAT_IDS.conversation) =>
  renderHook(({ id: conversationId }) => useConversationLookup(conversationId), {
    initialProps: { id },
  });

beforeEach(() => {
  h.data = undefined;
  h.isError = false;
  h.settle = null;
  h.refetch = vi.fn(() => new Promise<void>((resolve) => (h.settle = resolve)));
});

afterEach(() => cleanup());

describe("useConversationLookup", () => {
  it("rozmowa z listy jest znaleziona bez dodatkowego pobrania", () => {
    h.data = [conversationView()];
    expect(lookup().result.current.status).toBe("found");
    expect(h.refetch).not.toHaveBeenCalled();
  });

  it("czeka na listę, a jej błędu nie nazywa brakiem rozmowy", () => {
    const { result, rerender } = lookup();
    expect(result.current.status).toBe("checking");
    h.isError = true;
    rerender({ id: CHAT_IDS.conversation });
    expect(result.current.status).toBe("error");
    expect(h.refetch).not.toHaveBeenCalled();
    result.current.retry();
    expect(h.refetch).toHaveBeenCalledTimes(1);
  });

  it("brak na liście sprawdza raz i dopiero wtedy mówi „nie znaleziono”", async () => {
    h.data = [];
    const { result, rerender } = lookup();
    expect(result.current.status).toBe("checking");
    expect(h.refetch).toHaveBeenCalledTimes(1);
    expect(h.refetch).toHaveBeenCalledWith({ cancelRefetch: false });

    await act(async () => h.settle?.());
    await waitFor(() => expect(result.current.status).toBe("missing"));
    rerender({ id: CHAT_IDS.conversation });
    expect(h.refetch).toHaveBeenCalledTimes(1);
  });

  it("ponowne pobranie, które przyniosło rozmowę, otwiera ją", async () => {
    h.data = [];
    const { result, rerender } = lookup();
    h.data = [conversationView()];
    await act(async () => h.settle?.());
    rerender({ id: CHAT_IDS.conversation });
    expect(result.current.status).toBe("found");
  });

  it("odpowiedź dla poprzedniej rozmowy nie rozstrzyga o następnej", async () => {
    h.data = [];
    const { result, rerender } = lookup("conv-pierwsza");
    const settleFirst = h.settle;
    rerender({ id: "conv-druga" });
    await act(async () => settleFirst?.());
    expect(result.current.status).toBe("checking");
  });
});
