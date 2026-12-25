// Blokada założona albo zdjęta w czacie a imienne listy wydarzeń.
//
// Baza od razu chowa parę na listach i zamyka jej otwarte zaproszenia. Bez
// wygaszenia zapytań ekran dalej pokazywałby zablokowaną osobę z przyciskiem
// „Zaproś", a po odblokowaniu nie oddałby jej z powrotem. Hook zna klucze jako
// literały, więc asercje idą po kluczach z PRAWDZIWYCH fabryk.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { fail, ok, type supabaseFromStub } from "@/test/supabase/chain";
import { myMeetingKeys } from "@/lib/events/useMyMeetings";
import { speakerDetailQueryOptions } from "@/lib/events/speakerDetail";
import { publicEventKeys } from "@/lib/events/usePublicEvent";

const h = vi.hoisted(() => ({ from: null as unknown }));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub: stub } = await import("@/test/supabase/chain");
  const from = stub();
  h.from = from;
  return { supabase: { from: from.from } };
});
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, tenantId: "t-1" }),
}));

import { chatKeys } from "@/lib/chat/keys";
import { useBlockUser, useUnblockUser } from "@/lib/chat/useBlocks";
import { networkKeys } from "@/lib/network/keys";

const db = () => h.from as ReturnType<typeof supabaseFromStub>;

const LISTY = [
  publicEventKeys.attendees("kongres", "u-1", "", null, 0),
  publicEventKeys.attendees("warsztat", "u-1", "nowak", "g-1", 24),
  publicEventKeys.speakerSessions("kongres", "u-1"),
  myMeetingKeys.directory("kongres", "", null, 0),
  myMeetingKeys.list("kongres", "all"),
  myMeetingKeys.slots("kongres", "r-2"),
  // Blokada odbiera karcie prelegenta e-mail i telefon.
  speakerDetailQueryOptions("e-1", "sp-1", false, "u-1").queryKey,
];
/** Blokada zrywa kontakt i zmienia to, z kim wolno pisać. */
const OSOBY = [
  chatKeys.people("u-1", "nowak:20"),
  chatKeys.conversations("u-1"),
  networkKeys.connections("u-1", ""),
  ["people", "directory", "u-1", ""],
];
const PROGRAM = publicEventKeys.agenda("kongres", "u-1");

let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const invalidated = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;

beforeEach(() => {
  db().reset();
  db().setResponse("user_blocks", ok(null));
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  for (const key of [...LISTY, ...OSOBY, PROGRAM]) client.setQueryData(key, {});
});

describe.each([
  ["blokada", () => useBlockUser()],
  ["odblokowanie", () => useUnblockUser()],
])("%s a listy wydarzeń", (_nazwa, hook) => {
  it("gasi listy, giełdę, kontakty i rozmowy, a programu nie rusza", async () => {
    const { result } = renderHook(hook, { wrapper });
    await act(async () => {
      await result.current.mutateAsync("u-2");
    });

    expect(LISTY.map(invalidated)).toEqual(LISTY.map(() => true));
    expect(OSOBY.map(invalidated)).toEqual(OSOBY.map(() => true));
    expect(invalidated(PROGRAM)).toBe(false);
  });

  it("odmowa bazy niczego nie gasi", async () => {
    db().setResponse("user_blocks", fail("denied"));
    const { result } = renderHook(hook, { wrapper });
    await expect(
      act(async () => {
        await result.current.mutateAsync("u-2");
      }),
    ).rejects.toThrow("denied");

    expect([...LISTY, ...OSOBY].map(invalidated)).not.toContain(true);
  });
});
