// Jedna kolumna (`directory_opt_out`), dwa ekrany: lista uczestników na stronie
// wydarzenia i katalog giełdy spotkań.
//
// Każdy z dwóch hooków zna klucze sąsiada jako LITERAŁ (import wciągnąłby do
// chunka całą drugą powierzchnię), więc rozjazd z fabryką nie da ani błędu typu,
// ani błędu w konsoli: uczestnik ukrywa się na jednym ekranie i nadal widzi siebie
// na drugim. Dlatego asercje idą po kluczach z PRAWDZIWYCH fabryk.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u-1" } }) }));

import { myMeetingKeys, useSetDirectoryVisibility } from "@/lib/events/useMyMeetings";
import { publicEventKeys, useEventAttendeeVisibility } from "@/lib/events/usePublicEvent";

const LISTA = publicEventKeys.attendees("kongres", "u-1", "nowak", "g-1", 24);
const PANELE = publicEventKeys.speakerSessions("kongres", "u-1");
const KATALOG = myMeetingKeys.directory("kongres", "", null, 0);
const PROGRAM = publicEventKeys.agenda("kongres", "u-1");
const INNE_WYDARZENIE = publicEventKeys.attendees("warsztat", "u-1", "", null, 0);
const INNE_PANELE = publicEventKeys.speakerSessions("warsztat", "u-1");
const WSZYSTKIE = [LISTA, PANELE, KATALOG, PROGRAM, INNE_WYDARZENIE, INNE_PANELE];

let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const invalidated = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;

beforeEach(() => {
  h.rpc.mockReset().mockResolvedValue({ data: { listed: false }, error: null });
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  for (const key of WSZYSTKIE) client.setQueryData(key, {});
});

describe("własna widoczność na wydarzeniu gasi oba ekrany", () => {
  it.each([
    ["z katalogu giełdy", () => useSetDirectoryVisibility("kongres")],
    ["ze strony wydarzenia", () => useEventAttendeeVisibility("kongres")],
  ])("zmiana %s odświeża listę, panele prelegentów i katalog giełdy", async (_skad, hook) => {
    const { result } = renderHook(hook, { wrapper });
    await act(async () => {
      await result.current.mutateAsync(false);
    });

    expect(invalidated(LISTA)).toBe(true);
    // Mapa paneli też zależy od wypisania: baza oddaje ją tylko dla osób z listy.
    expect(invalidated(PANELE)).toBe(true);
    expect(invalidated(KATALOG)).toBe(true);
    // Decyzja dotyczy jednego wydarzenia i nie zmienia jego programu.
    expect(invalidated(PROGRAM)).toBe(false);
    expect(invalidated(INNE_WYDARZENIE)).toBe(false);
    expect(invalidated(INNE_PANELE)).toBe(false);
  });

  it("odmowa zapisu z katalogu giełdy nie gasi niczego", async () => {
    h.rpc.mockResolvedValue({ data: null, error: new Error("requester_not_participating: nope") });
    const { result } = renderHook(() => useSetDirectoryVisibility("kongres"), { wrapper });
    await expect(
      act(async () => {
        await result.current.mutateAsync(false);
      }),
    ).rejects.toThrow("requester_not_participating");

    expect(WSZYSTKIE.map(invalidated)).toEqual(WSZYSTKIE.map(() => false));
  });
});
