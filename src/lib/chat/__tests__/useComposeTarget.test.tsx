// Pole wpisywania odnosi się do wiadomości, która w każdej chwili może zniknąć.
import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BASE_ISO, CHAT_IDS, chatMessage } from "@/test/chat/fixtures";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-me" }, tenantId: "tenant-alfa" }),
}));

import { chatKeys } from "../keys";
import { singlePageData, upsertMessageInCache, type MessagesData } from "../messageCache";
import { useComposeTarget } from "../useComposeTarget";

const KEY = chatKeys.messages(CHAT_IDS.me, CHAT_IDS.conversation);
const message = chatMessage({ id: "m1", sender_id: CHAT_IDS.me, body: "do poprawy" });

function openComposer() {
  const client = new QueryClient();
  client.setQueryData<MessagesData>(KEY, singlePageData(message));
  const { result } = renderHook(() => useComposeTarget(CHAT_IDS.conversation), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  const change = (patch: Partial<typeof message>) =>
    act(async () => {
      client.setQueryData<MessagesData>(KEY, (data) =>
        upsertMessageInCache(data, { ...message, ...patch }),
      );
      // React Query powiadamia widoki w następnym zadaniu, nie od razu.
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  return { result, change };
}

describe("useComposeTarget", () => {
  it.each(["edit", "reply"] as const)(
    "usunięcie wiadomości kończy jej „%s”, a zwykła zmiana nie",
    async (kind) => {
      const { result, change } = openComposer();
      const chosen = () => (kind === "edit" ? result.current.editing : result.current.replyTo);
      act(() => result.current[kind](message));
      await change({ edited_at: BASE_ISO });
      expect(chosen()?.id).toBe("m1");

      await change({ deleted_at: BASE_ISO, body: null });
      expect(chosen()).toBeNull();
    },
  );
});
