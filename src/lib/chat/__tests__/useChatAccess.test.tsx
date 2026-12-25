// Uprawnienia czatu: co widzi osoba przed odpowiedzią, po niej, po błędzie
// i po zmianie planu.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { billingKeys } from "@/lib/billing/keys";

const h = vi.hoisted(() => ({ uid: "user-me" as string | null, rpc: vi.fn() }));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: h.uid ? { id: h.uid } : null }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));

import { useChatAccess } from "../useChatAccess";

const access = (can_start: boolean) => ({
  data: { module_enabled: true, can_start, can_reach_gated: false },
  error: null,
});

let client: QueryClient;
const mount = () =>
  renderHook(() => useChatAccess(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });

beforeEach(() => {
  h.uid = "user-me";
  h.rpc.mockReset();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

describe("useChatAccess", () => {
  it("czeka na serwer, a potem mówi dokładnie to co on", async () => {
    h.rpc.mockResolvedValue(access(false));
    const { result } = mount();
    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(h.rpc).toHaveBeenCalledWith("my_chat_access");
    expect(result.current).toEqual({
      moduleEnabled: true,
      canStart: false,
      canReachGated: false,
      isPending: false,
    });
  });

  it("zmiana planu odświeża uprawnienia razem z warstwą", async () => {
    h.rpc.mockResolvedValue(access(false));
    const { result } = mount();
    await waitFor(() => expect(result.current.isPending).toBe(false));
    h.rpc.mockResolvedValue(access(true));
    await client.invalidateQueries({ queryKey: billingKeys.currentTierAll() });
    await waitFor(() => expect(result.current.canStart).toBe(true));
  });

  it("błąd odczytu nie chowa przycisków: odmówi najwyżej serwer", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
    const { result } = mount();
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current).toMatchObject({ moduleEnabled: true, canStart: true });
  });

  it("gość nie czeka i nie pyta serwera", () => {
    h.uid = null;
    const { result } = mount();
    expect(result.current).toMatchObject({ canStart: false, isPending: false });
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
