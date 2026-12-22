// Reguły agendy spotkania: godziny bloków, szkic formularza i ładunek zapisu.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildClubAgenda,
  CLUB_AGENDA_MAX_BLOCKS,
  CLUB_AGENDA_OUTLINE,
  clubAgendaDraft,
} from "@/lib/clubs/agendaForm";
import { clubAgendaStarts, type ClubAgendaBlock } from "@/lib/clubs/meetingAgenda";

const START = "2026-09-10T16:00:00Z";

const block = (minutes: number | null, title = "Blok"): ClubAgendaBlock => ({
  title_pl: title,
  title_en: null,
  minutes,
});

const iso = (value: number) => (Number.isNaN(value) ? null : new Date(value).toISOString());

describe("godziny bloków", () => {
  it("każdy blok zaczyna się po minutach poprzednich", () => {
    expect(clubAgendaStarts([block(5), block(90), block(10)], START).map(iso)).toEqual([
      "2026-09-10T16:00:00.000Z",
      "2026-09-10T16:05:00.000Z",
      "2026-09-10T17:35:00.000Z",
    ]);
  });

  it("po bloku bez długości nie ma już żadnej godziny", () => {
    const blocks = [block(5), block(null), block(10), block(10)];
    expect(clubAgendaStarts(blocks, START).map(iso)).toEqual([
      "2026-09-10T16:00:00.000Z",
      "2026-09-10T16:05:00.000Z",
      null,
      null,
    ]);
  });

  it("pusty początek (spotkanie całodniowe) nie daje godzin", () => {
    expect(clubAgendaStarts([block(5), block(5)], "")).toEqual([NaN, NaN]);
  });
});

describe("szkic formularza", () => {
  it("wzór ma siedem bloków i dokładnie 120 minut", () => {
    expect(CLUB_AGENDA_OUTLINE).toHaveLength(7);
    expect(CLUB_AGENDA_OUTLINE.reduce((sum, [, minutes]) => sum + minutes, 0)).toBe(120);
  });

  it("zapis przycina tytuły, a puste pola oddaje jako `null`", () => {
    expect(
      buildClubAgenda([
        { key: 4, title_pl: "  Briefing  ", title_en: "", minutes: "15" },
        { key: 0, title_pl: " ", title_en: "Synthesis", minutes: "" },
      ]),
    ).toEqual([
      { title_pl: "Briefing", title_en: null, minutes: 15 },
      { title_pl: null, title_en: "Synthesis", minutes: null },
    ]);
  });

  it("odczyt i zapis bez zmian oddają tę samą listę", () => {
    const stored = [block(5, "Otwarcie"), block(null, "Dyskusja")];
    expect(buildClubAgenda(clubAgendaDraft(stored))).toEqual(stored);
  });
});

describe("zgodność z bazą", () => {
  it("limit bloków formularza jest limitem migracji", () => {
    const sql = readFileSync("supabase/migrations/20261221220000_club_event_agenda.sql", "utf8");
    expect(sql).toMatch(
      new RegExp(`jsonb_array_length\\(agenda\\) <= ${CLUB_AGENDA_MAX_BLOCKS}\\b`),
    );
  });
});
