// Zapis widoczności własnego konta - co po nim gaśnie i kiedy się kończy.
//
// Zawężenie zapisu do własnego wiersza i odmowę bez sesji mierzy
// `chatPrivacyHooks.test.tsx`. Tutaj stoi to, co doszło razem z kartą
// „Twoje konto jest ukryte" na stronach wydarzeń:
//
//   1. zgoda jest PLATFORMOWA, więc gasną listy KAŻDEGO wydarzenia, z każdym
//      filtrem i na każdej stronie, razem z mapą paneli prelegentów - oraz
//      katalog giełdy spotkań,
//   2. gasną TYLKO listy: program, menu i sekcje od niej nie zależą,
//   3. klucze w hooku są literałami (import fabryk wciągnąłby do profilu warstwę
//      danych wydarzeń), więc zgodność z fabrykami trzyma ten plik,
//   4. zapis trwa, dopóki listy się nie odświeżą - inaczej przycisk wracałby do
//      życia przy karcie, która nadal mówi „konto ukryte".
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";

import { fail, ok, supabaseFromStub } from "@/test/supabase/chain";
import { myMeetingKeys } from "@/lib/events/useMyMeetings";
import { publicEventKeys } from "@/lib/events/usePublicEvent";

const h = vi.hoisted(() => ({ from: null as unknown, chatDictionaryLoaded: false }));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub: stub } = await import("@/test/supabase/chain");
  const from = stub();
  h.from = from;
  return { supabase: { from: from.from } };
});

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u-1" } }) }));

vi.mock("@/lib/i18n-chat", () => {
  h.chatDictionaryLoaded = true;
  return {};
});

import { useSetDiscoverable } from "@/lib/chat/useSetDiscoverable";

type FromStub = ReturnType<typeof supabaseFromStub>;
const db = () => h.from as FromStub;

const attendees = (slug: string, q = "", groupId: string | null = null, offset = 0) =>
  publicEventKeys.attendees(slug, "u-1", q, groupId, offset);

let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const invalidated = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;

beforeEach(() => {
  db().reset();
  db().setResponse("profiles", ok(null));
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});

describe("useSetDiscoverable - listy wydarzeń", () => {
  it("gasi listy uczestników KAŻDEGO wydarzenia i katalog giełdy, a reszty strony nie rusza", async () => {
    const gasnie = [
      attendees("kongres"),
      attendees("kongres", "nowak", "g-1", 24),
      attendees("warsztat"),
      publicEventKeys.speakerSessions("kongres", "u-1"),
      publicEventKeys.speakerSessions("warsztat", "u-1"),
      myMeetingKeys.directory("kongres", "", null, 0),
      myMeetingKeys.directory("warsztat", "nowak", "g-1", 24),
      ["chat", "people", "wynik"],
    ];
    const zostaje = [
      publicEventKeys.sections("kongres", "u-1"),
      publicEventKeys.menu("kongres", "u-1"),
      publicEventKeys.agenda("kongres", "u-1"),
      publicEventKeys.sponsors("kongres"),
      publicEventKeys.bookmarks("u-1", "upcoming", 0),
    ];
    for (const key of [...gasnie, ...zostaje]) client.setQueryData(key, {});

    const { result } = renderHook(() => useSetDiscoverable(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(true);
    });

    expect(gasnie.map(invalidated)).toEqual(gasnie.map(() => true));
    expect(zostaje.map(invalidated)).toEqual(zostaje.map(() => false));
  });

  it("zapis trwa, dopóki otwarta lista się nie odświeży", async () => {
    let oddaj: (value: { discoverable: boolean }) => void = () => {};
    const fetchList = vi
      .fn<() => Promise<{ discoverable: boolean }>>()
      .mockResolvedValueOnce({ discoverable: false })
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            oddaj = resolve;
          }),
      );
    const { result } = renderHook(
      () => ({
        lista: useQuery({ queryKey: attendees("kongres"), queryFn: fetchList }),
        zapis: useSetDiscoverable(),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.lista.data).toEqual({ discoverable: false }));

    act(() => result.current.zapis.mutate(true));
    await waitFor(() => expect(fetchList).toHaveBeenCalledTimes(2));
    // Baza już zapisała zgodę, ale ekran nadal pokazuje odpowiedź sprzed zapisu.
    expect(result.current.lista.data).toEqual({ discoverable: false });
    expect(result.current.zapis.isPending).toBe(true);

    act(() => oddaj({ discoverable: true }));
    await waitFor(() => expect(result.current.zapis.isSuccess).toBe(true));
    expect(result.current.lista.data).toEqual({ discoverable: true });
  });

  it("odmowa bazy niczego nie gasi i nie zapamiętuje stanu, którego nie ma", async () => {
    db().setResponse("profiles", fail("denied"));
    client.setQueryData(attendees("kongres"), {});
    const { result } = renderHook(() => useSetDiscoverable(), { wrapper });

    await expect(
      act(async () => {
        await result.current.mutateAsync(true);
      }),
    ).rejects.toThrow("denied");

    expect(invalidated(attendees("kongres"))).toBe(false);
    expect(client.getQueryData(["chat", "discoverable", "u-1"])).toBeUndefined();
  });
});

describe("useSetDiscoverable - granica paczki", () => {
  it("sam zapis nie ładuje słownika czatu, a `useDiscoverable` oddaje TĘ SAMĄ mutację", async () => {
    // Strona wydarzenia importuje zapis, nie odczyt. Gdyby słownik czatu wrócił do
    // tego modułu, każdy uczestnik pobierałby teksty czatu dla jednego przycisku.
    expect(h.chatDictionaryLoaded).toBe(false);
    const read = await import("@/lib/chat/useDiscoverable");
    expect(h.chatDictionaryLoaded).toBe(true);
    expect(read.useSetDiscoverable).toBe(useSetDiscoverable);
  });
});
