// Wpisy bez odpowiedzi - `unansweredApi.ts`.
//
// Trzy rzeczy, które ten plik dowodzi: nazwa i argumenty RPC, parser zamykający
// się w stronę anonimowości (wiersz bez wyraźnego „podpisany" nie oddaje
// nazwiska) oraz rozróżnienie „bazy jeszcze nie ma" od prawdziwej awarii.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock(
  "@/integrations/supabase/client",
  async () => (await import("@/test/clubs/fixtures")).clubSupabaseMock,
);

import { CLUB_BASE_ISO, CLUB_IDS, clubRpc, resetClubRpc } from "@/test/clubs/fixtures";
import { CLUB_UNANSWERED_LIMIT, fetchClubUnanswered } from "@/lib/clubs/unansweredApi";

const RPC = "club_unanswered_list";

function threadRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    item_type: "thread",
    item_id: "thread-1",
    thread_slug: "temat-1",
    title: "Czy rezerwy wystarczą?",
    excerpt: "Pierwsze zdanie wątku.",
    group_name_pl: "Przemysł",
    group_name_en: "Industry",
    is_masked: false,
    author_name: "Osoba Testowa A",
    author_avatar: "https://example.test/a.png",
    is_newcomer: true,
    created_at: CLUB_BASE_ISO,
    total_count: 7,
    ...overrides,
  };
}

const postRow = (overrides: Record<string, unknown> = {}): Record<string, unknown> =>
  threadRow({
    item_type: "post",
    item_id: "post-1",
    thread_slug: null,
    title: null,
    group_name_pl: null,
    group_name_en: null,
    is_newcomer: false,
    ...overrides,
  });

beforeEach(() => resetClubRpc());

describe("fetchClubUnanswered - wywołanie i mapowanie", () => {
  it("woła RPC z klubem i limitem; domyślnie pięć pozycji", async () => {
    clubRpc.setData(RPC, []);

    await fetchClubUnanswered(CLUB_IDS.club);
    expect(clubRpc.lastCall(RPC)?.args).toEqual({
      p_club_id: CLUB_IDS.club,
      p_limit: CLUB_UNANSWERED_LIMIT,
    });
    expect(CLUB_UNANSWERED_LIMIT).toBe(5);

    await fetchClubUnanswered(CLUB_IDS.club, 12);
    expect(clubRpc.lastCall(RPC)?.args).toEqual({ p_club_id: CLUB_IDS.club, p_limit: 12 });
  });

  it("mapuje wątek i wpis ściany; licznik jest sumą z bazy, nie długością strony", async () => {
    clubRpc.setData(RPC, [threadRow(), postRow()]);

    const page = await fetchClubUnanswered(CLUB_IDS.club);

    expect(page.total).toBe(7);
    expect(page.items).toEqual([
      {
        type: "thread",
        id: "thread-1",
        threadSlug: "temat-1",
        title: "Czy rezerwy wystarczą?",
        excerpt: "Pierwsze zdanie wątku.",
        group_name_pl: "Przemysł",
        group_name_en: "Industry",
        isMasked: false,
        authorName: "Osoba Testowa A",
        authorAvatar: "https://example.test/a.png",
        isNewcomer: true,
        createdAt: CLUB_BASE_ISO,
      },
      expect.objectContaining({
        type: "post",
        id: "post-1",
        threadSlug: null,
        title: null,
        group_name_pl: null,
        isNewcomer: false,
      }),
    ]);
  });

  it("pusta odpowiedź (także dla osoby bez uprawnień) to zero, nie błąd", async () => {
    clubRpc.setData(RPC, []);
    await expect(fetchClubUnanswered(CLUB_IDS.club)).resolves.toEqual({ items: [], total: 0 });

    clubRpc.setData(RPC, null);
    await expect(fetchClubUnanswered(CLUB_IDS.club)).resolves.toEqual({ items: [], total: 0 });
  });

  it("brak `total_count` degraduje licznik do liczby pozycji", async () => {
    clubRpc.setData(RPC, [threadRow({ total_count: undefined }), postRow()]);
    expect((await fetchClubUnanswered(CLUB_IDS.club)).total).toBe(2);
  });
});

describe("fetchClubUnanswered - parser zamyka się w stronę anonimowości", () => {
  it.each([
    ["true", true],
    ["null", null],
    ["brak kolumny", undefined],
    ["napis", "false"],
  ])("is_masked = %s zdejmuje nazwisko, zdjęcie i znacznik nowej osoby", async (_name, value) => {
    clubRpc.setData(RPC, [threadRow({ is_masked: value })]);

    const [item] = (await fetchClubUnanswered(CLUB_IDS.club)).items;

    expect(item).toMatchObject({
      isMasked: true,
      authorName: null,
      authorAvatar: null,
      isNewcomer: false,
    });
  });
});

describe("fetchClubUnanswered - uszkodzone wiersze", () => {
  it("pomija wiersz bez id, bez daty, wątek bez adresu i nieznany rodzaj", async () => {
    clubRpc.setData(RPC, [
      threadRow({ item_id: null }),
      threadRow({ created_at: "" }),
      threadRow({ thread_slug: null }),
      threadRow({ item_type: "document" }),
      null,
      threadRow({ item_id: "thread-ok" }),
    ]);

    const page = await fetchClubUnanswered(CLUB_IDS.club);
    expect(page.items.map((item) => item.id)).toEqual(["thread-ok"]);
  });
});

describe("fetchClubUnanswered - błędy", () => {
  it.each(["PGRST202", "42883"])("baza przed migracją (%s) to pusta lista", async (code) => {
    clubRpc.setError(RPC, "function does not exist", code);
    await expect(fetchClubUnanswered(CLUB_IDS.club)).resolves.toEqual({ items: [], total: 0 });
  });

  it.each(["42501", "57014", ""])("każdy inny błąd (%s) idzie dalej", async (code) => {
    clubRpc.setError(RPC, "odmowa", code);
    await expect(fetchClubUnanswered(CLUB_IDS.club)).rejects.toMatchObject({ message: "odmowa" });
  });
});
