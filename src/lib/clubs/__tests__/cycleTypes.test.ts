// Odczyt cyklu: karty osób i linków przychodzą z bazy jako jsonb i bywają
// `null`, choć wygenerowane typy obiecują komplet.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closedCycles,
  cycleRolesOf,
  isCycleOverdue,
  localToday,
  openCycles,
  parseClubCycle,
  pickCurrentCycle,
} from "@/lib/clubs/cycleTypes";
import { clubCycleRow } from "@/test/clubs/hubFixtures";

const RAW = {
  id: "cycle-1",
  club_id: "club-1",
  title_pl: "Tytuł",
  title_en: "Title",
  question_pl: "Pytanie przewodnie?",
  question_en: "Guiding question?",
  starts_on: "2026-07-01",
  ends_on: "2026-09-30",
  status: "active",
  closed_at: null,
  moderator: { user_id: "u1", name: "Anna Nowak", confirmed: true },
  rapporteur: { user_id: null, name: null, confirmed: false },
  briefing: null,
  outcome: { id: "d1", title_pl: "Raport", title_en: "Report", external_url: "https://e.org" },
  thread: { id: "t1", slug: "watek", title: "Wątek" },
  event: { id: "e1", slug: "sesja", title_pl: "Sesja", title_en: "Session", starts_at: null },
  my_role_pending: false,
  can_manage: true,
};

afterEach(() => vi.useRealTimers());

describe("parseClubCycle", () => {
  it("zachowuje pełne karty i rozróżnia osobę ukrytą od braku osoby", () => {
    const cycle = parseClubCycle(RAW);
    expect(cycle?.moderator).toEqual({ user_id: "u1", name: "Anna Nowak", confirmed: true });
    // Rola zaproponowana osobie ukrytej w spisie: karta jest, nazwiska nie ma.
    expect(cycle?.rapporteur).toEqual({ user_id: null, name: null, confirmed: false });
    expect(cycle?.briefing).toBeNull();
    expect(cycle?.outcome).toMatchObject({ id: "d1", external_url: "https://e.org" });
    expect(cycle?.thread?.slug).toBe("watek");
    expect(cycle?.event?.starts_at).toBeNull();
    expect(cycle?.can_manage).toBe(true);
  });

  it("uszkodzona karta staje się null bez wyjątku", () => {
    const cycle = parseClubCycle({
      ...RAW,
      moderator: "Anna",
      rapporteur: { name: "Bez zgody i bez pola" },
      outcome: [],
      thread: { id: "t1" },
      event: 7,
    });
    expect(cycle).toMatchObject({
      moderator: null,
      rapporteur: null,
      outcome: null,
      thread: null,
      event: null,
    });
  });

  it("wiersz bez id odpada, a nieznany stan nie udaje pracy w toku", () => {
    expect(parseClubCycle({ ...RAW, id: null })).toBeNull();
    expect(parseClubCycle(null)).toBeNull();
    expect(parseClubCycle({ ...RAW, status: "paused" })?.status).toBe("planned");
  });
});

describe("wybór cyklu", () => {
  const planned = clubCycleRow({ id: "p1", status: "planned" });
  const later = clubCycleRow({ id: "p2", status: "planned" });
  const closed = clubCycleRow({ id: "c1", status: "closed" });

  it("w toku przed zaplanowanym, zaplanowany przed niczym, zamknięty nigdy", () => {
    const running = clubCycleRow({ id: "r", status: "synthesis" });
    expect(pickCurrentCycle([planned, running, closed])?.id).toBe("r");
    expect(pickCurrentCycle([planned, later, closed])?.id).toBe("p1");
    expect(pickCurrentCycle([closed])).toBeNull();
    expect(pickCurrentCycle([])).toBeNull();
  });

  it("dzieli listę na otwarte i archiwum w kolejności z bazy", () => {
    expect(openCycles([planned, later, closed]).map((cycle) => cycle.id)).toEqual(["p1", "p2"]);
    expect(closedCycles([planned, later, closed]).map((cycle) => cycle.id)).toEqual(["c1"]);
  });
});

describe("termin", () => {
  it("po terminie jest tylko cykl w toku, od następnego dnia", () => {
    const active = clubCycleRow({ ends_on: "2026-09-30" });
    expect(isCycleOverdue(active, "2026-09-30")).toBe(false);
    expect(isCycleOverdue(active, "2026-10-01")).toBe(true);
    expect(isCycleOverdue({ ...active, status: "planned" }, "2026-10-01")).toBe(false);
    expect(isCycleOverdue({ ...active, status: "closed" }, "2026-10-01")).toBe(false);
  });

  it("dzisiaj liczy się w czasie lokalnym, nie w UTC", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 5, 0, 30));
    expect(localToday()).toBe("2026-01-05");
  });
});

describe("cycleRolesOf", () => {
  it("rozdziela role przyjęte od czekających i milczy dla gościa", () => {
    const cycle = clubCycleRow({
      moderator: { user_id: "me", name: "Ja", confirmed: true },
      rapporteur: { user_id: "me", name: "Ja", confirmed: false },
    });
    expect(cycleRolesOf(cycle, "me", true)).toEqual(["moderator"]);
    expect(cycleRolesOf(cycle, "me", false)).toEqual(["rapporteur"]);
    expect(cycleRolesOf(cycle, null, false)).toEqual([]);
    // Osoba ukryta ma `user_id: null` - gość nie może się z nią utożsamić.
    const hidden = clubCycleRow({ moderator: { user_id: null, name: null, confirmed: false } });
    expect(cycleRolesOf(hidden, null, false)).toEqual([]);
  });
});
