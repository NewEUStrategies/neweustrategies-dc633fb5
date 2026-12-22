// Kontrakt RPC cykli: nazwy, argumenty i okno "kod przed migracją".
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/integrations/supabase/client", async () => {
  return (await import("@/test/clubs/fixtures")).clubSupabaseMock;
});
const auth = vi.hoisted(() => ({ userId: "user-me" as string | null }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: auth.userId === null ? null : { id: auth.userId } }),
}));

import {
  deleteClubCycle,
  fetchClubCycles,
  respondClubCycleRole,
  upsertClubCycle,
} from "@/lib/clubs/cycleApi";
import { clubKeys } from "@/lib/clubs/queryKeys";
import { useClubCycles, useRespondClubCycleRole } from "@/lib/clubs/useClubCycles";
import { CLUB_IDS, clubRpc, resetClubRpc, setClubAuthUser } from "@/test/clubs/fixtures";
import { clubCycleRow } from "@/test/clubs/hubFixtures";

const CLUB = CLUB_IDS.club;

beforeEach(() => {
  resetClubRpc();
  auth.userId = CLUB_IDS.me;
});

describe("fetchClubCycles", () => {
  it("czyta jednym RPC i zawęża wiersze", async () => {
    clubRpc.setData("club_cycles_list", [clubCycleRow(), { id: null }]);
    const page = await fetchClubCycles(CLUB);
    expect(clubRpc.lastCall("club_cycles_list")?.args).toEqual({ p_club_id: CLUB });
    expect(page).toMatchObject({ available: true, viewerId: CLUB_IDS.me });
    expect(page.rows.map((row) => row.id)).toEqual(["cycle-1"]);
  });

  it("pusta lista to nadal działająca funkcja", async () => {
    clubRpc.setData("club_cycles_list", []);
    expect(await fetchClubCycles(CLUB)).toMatchObject({ available: true, rows: [] });
  });

  it.each(["PGRST202", "42883"])("brak funkcji w bazie (%s) to cisza, nie błąd", async (code) => {
    clubRpc.setError("club_cycles_list", "missing", code);
    expect(await fetchClubCycles(CLUB)).toMatchObject({ available: false, rows: [] });
  });

  it("odmowa i awaria są rzucane", async () => {
    clubRpc.setError("club_cycles_list", "permission denied", "42501");
    await expect(fetchClubCycles(CLUB)).rejects.toMatchObject({ code: "42501" });
  });
});

describe("zapis", () => {
  it("odsiewa undefined i zachowuje null, bo znaczą co innego", async () => {
    clubRpc.setData("club_cycle_upsert", "cycle-9");
    const id = await upsertClubCycle(CLUB, {
      id: "cycle-1",
      title_pl: undefined,
      thread_id: null,
    });
    expect(id).toBe("cycle-9");
    // `toStrictEqual`, bo zwykłe porównanie uznaje klucz z `undefined` za brak.
    expect(clubRpc.lastCall("club_cycle_upsert")?.args).toStrictEqual({
      p_club_id: CLUB,
      p_payload: { id: "cycle-1", thread_id: null },
    });
  });

  it("odpowiedź na rolę i usunięcie idą po id cyklu", async () => {
    clubRpc.setData("club_cycle_respond_role", true);
    clubRpc.setData("club_cycle_delete", true);
    expect(await respondClubCycleRole("cycle-1", false)).toBe(true);
    expect(clubRpc.lastCall("club_cycle_respond_role")?.args).toEqual({
      p_cycle_id: "cycle-1",
      p_accept: false,
    });
    expect(await deleteClubCycle("cycle-1")).toBe(true);
    expect(clubRpc.lastCall("club_cycle_delete")?.args).toEqual({ p_cycle_id: "cycle-1" });
  });
});

describe("hooki", () => {
  function harness() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return { queryClient, wrapper };
  }
  const reads = () => clubRpc.callsFor("club_cycles_list").length;

  it("odczyt gościa jest nieaktualny po zalogowaniu, odczyt tej samej osoby nie", async () => {
    clubRpc.setData("club_cycles_list", [clubCycleRow()]);
    const { wrapper } = harness();
    auth.userId = null;
    setClubAuthUser(null);
    const guest = renderHook(() => useClubCycles(CLUB), { wrapper });
    await waitFor(() => expect(guest.result.current.isSuccess).toBe(true));
    guest.unmount();
    expect(reads()).toBe(1);

    auth.userId = CLUB_IDS.me;
    setClubAuthUser(CLUB_IDS.me);
    const member = renderHook(() => useClubCycles(CLUB), { wrapper });
    await waitFor(() => expect(member.result.current.data?.viewerId).toBe(CLUB_IDS.me));
    member.unmount();
    expect(reads()).toBe(2);

    renderHook(() => useClubCycles(CLUB), { wrapper });
    expect(reads()).toBe(2);
  });

  it("mutacja trwa do świeżej listy, więc drugie kliknięcie nie trafia w starą", async () => {
    clubRpc.setData("club_cycle_respond_role", true);
    const { queryClient, wrapper } = harness();
    let refreshed = () => {};
    vi.spyOn(queryClient, "invalidateQueries").mockImplementation(
      () => new Promise<void>((resolve) => (refreshed = resolve)),
    );
    const { result } = renderHook(() => useRespondClubCycleRole(CLUB), { wrapper });
    act(() => result.current.mutate({ cycleId: "cycle-1", accept: true }));
    await waitFor(() => expect(queryClient.invalidateQueries).toHaveBeenCalled());
    // Zapis już się udał, ale przyciski rysuje jeszcze stara lista.
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(result.current.isPending).toBe(true);
    refreshed();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it("odpowiedź na rolę odświeża cykle, nie cały klub", async () => {
    clubRpc.setData("club_cycle_respond_role", true);
    const { queryClient, wrapper } = harness();
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useRespondClubCycleRole(CLUB), { wrapper });
    await result.current.mutateAsync({ cycleId: "cycle-1", accept: true });
    expect(spy.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([clubKeys.cycles(CLUB)]);
  });
});
