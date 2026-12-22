// Odczyt agendy dla formularza. Najważniejsze: baza bez kolumny to `null`
// (formularz agendy nie proponuje), a każdy inny błąd jest rzucany.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  response: { data: null as unknown, error: null as unknown },
  calls: [] as unknown[],
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name: string, args: unknown) => ({
      select: async (columns: string) => {
        h.calls.push([name, args, columns]);
        return h.response;
      },
    }),
  },
}));

import { fetchClubEventAgenda } from "@/lib/clubs/agendaApi";

beforeEach(() => {
  h.calls.length = 0;
  h.response = { data: [], error: null };
});

describe("fetchClubEventAgenda", () => {
  it("prosi o samą kolumnę agendy jednego spotkania", async () => {
    h.response.data = [{ agenda: [{ title_pl: "Briefing", title_en: null, minutes: 15 }] }];
    expect(await fetchClubEventAgenda("club-1", "sesja")).toEqual([
      { title_pl: "Briefing", title_en: null, minutes: 15 },
    ]);
    expect(h.calls).toEqual([
      ["club_event_view", { p_club_id: "club-1", p_slug: "sesja" }, "agenda"],
    ]);
  });

  it("nowe spotkanie: zero wierszy znaczy, że baza zna agendę i jest ona pusta", async () => {
    expect(await fetchClubEventAgenda("club-1", "")).toEqual([]);
  });

  it("baza bez kolumny oddaje `null`, a nie pustą listę", async () => {
    h.response = { data: null, error: { code: "42703", message: "column does not exist" } };
    expect(await fetchClubEventAgenda("club-1", "")).toBeNull();
  });

  it("odmowa i awaria są rzucane", async () => {
    h.response = { data: null, error: { code: "42501", message: "permission denied" } };
    await expect(fetchClubEventAgenda("club-1", "sesja")).rejects.toMatchObject({ code: "42501" });
  });
});
