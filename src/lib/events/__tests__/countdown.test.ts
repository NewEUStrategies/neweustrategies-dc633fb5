// Kontrakt czystej logiki odliczania (event-countdown).
import { describe, it, expect } from "vitest";
import {
  countdownParts,
  calendarDaysUntil,
  eventEndMs,
  eventPhase,
  isStartingSoon,
  pad2,
  parseCountdownTarget,
} from "@/lib/events/countdown";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe("parseCountdownTarget", () => {
  it("parses ISO timestamps and rejects empty/garbage", () => {
    expect(parseCountdownTarget("2026-10-12T09:00:00Z")).toBe(Date.parse("2026-10-12T09:00:00Z"));
    expect(parseCountdownTarget("")).toBeNull();
    expect(parseCountdownTarget("   ")).toBeNull();
    expect(parseCountdownTarget("garbage")).toBeNull();
  });

  // Strefa testów to UTC, więc odczyt „zegarem maszyny" dałby 09:00Z.
  it("godzina bez strefy to czas polski, latem i zimą", () => {
    expect(parseCountdownTarget("2026-07-12T09:00")).toBe(Date.parse("2026-07-12T07:00:00Z"));
    expect(parseCountdownTarget("2026-12-12T09:00")).toBe(Date.parse("2026-12-12T08:00:00Z"));
  });
});

describe("countdownParts", () => {
  it("splits the distance into days/hours/minutes/seconds", () => {
    const now = Date.parse("2026-01-01T00:00:00Z");
    const target = now + 2 * DAY + 3 * HOUR + 4 * 60_000 + 5_000;
    expect(countdownParts(target, now)).toEqual({
      days: 2,
      hours: 3,
      minutes: 4,
      seconds: 5,
      done: false,
    });
  });

  it("returns done with zeroed parts for past targets", () => {
    const now = Date.parse("2026-01-01T00:00:00Z");
    expect(countdownParts(now - 1, now)).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      done: true,
    });
    expect(countdownParts(now, now)).toMatchObject({ done: true });
  });
});

describe("pad2", () => {
  it("zero-pads and clamps negatives", () => {
    expect(pad2(7)).toBe("07");
    expect(pad2(59)).toBe("59");
    expect(pad2(-3)).toBe("00");
  });
});

describe("calendarDaysUntil", () => {
  const at = (iso: string) => Date.parse(iso);

  it("liczy dni kalendarzowe strefy serwisu, nie doby", () => {
    const now = at("2026-12-22T09:00:00Z");
    expect(calendarDaysUntil(at("2026-12-22T17:00:00Z"), now)).toBe(0);
    expect(calendarDaysUntil(at("2026-12-23T07:00:00Z"), now)).toBe(1);
    expect(calendarDaysUntil(at("2026-12-24T07:00:00Z"), now)).toBe(2);
    // 23:30 UTC to w Warszawie już następny dzień.
    expect(calendarDaysUntil(at("2026-12-22T23:30:00Z"), now)).toBe(1);
  });

  it("noc zmiany czasu nie gubi ani nie dokłada dnia", () => {
    expect(calendarDaysUntil(at("2026-03-30T08:00:00Z"), at("2026-03-28T08:00:00Z"))).toBe(2);
    expect(calendarDaysUntil(at("2026-10-26T08:00:00Z"), at("2026-10-24T08:00:00Z"))).toBe(2);
  });
});

describe("eventEndMs / eventPhase", () => {
  const start = Date.parse("2026-12-22T17:00:00Z");

  it("bierze podany koniec", () => {
    const end = eventEndMs(start, "2026-12-22T19:00:00Z");
    expect(eventPhase(start, end, start - 1)).toBe("before");
    expect(eventPhase(start, end, start)).toBe("live");
    expect(eventPhase(start, end, end - 1)).toBe("live");
    expect(eventPhase(start, end, end)).toBe("ended");
  });

  it("bez końca trwa do północy w strefie serwisu", () => {
    expect(new Date(eventEndMs(start, null)).toISOString()).toBe("2026-12-22T23:00:00.000Z");
    // Doba zmiany czasu na letni: start o 01:00, koniec o północy CEST.
    expect(new Date(eventEndMs(Date.parse("2026-03-29T00:00:00Z"), "")).toISOString()).toBe(
      "2026-03-29T22:00:00.000Z",
    );
  });

  it("koniec nieczytelny albo sprzed startu nie skraca wydarzenia", () => {
    expect(eventEndMs(start, "nie-data")).toBe(eventEndMs(start, null));
    expect(eventEndMs(start, "2026-12-01T00:00:00Z")).toBe(eventEndMs(start, null));
  });
});

describe("isStartingSoon", () => {
  const now = Date.parse("2026-01-01T12:00:00Z");
  it("true dla startu w ciagu 24h", () => {
    expect(isStartingSoon(now + 3_600_000, now)).toBe(true);
  });
  it("false dla startu dalej niz 24h", () => {
    expect(isStartingSoon(now + 48 * 3_600_000, now)).toBe(false);
  });
  it("false dla celu w przeszlosci", () => {
    expect(isStartingSoon(now - 1000, now)).toBe(false);
  });
  it("respektuje wlasne okno godzinowe", () => {
    expect(isStartingSoon(now + 5 * 3_600_000, now, 2)).toBe(false);
    expect(isStartingSoon(now + 1 * 3_600_000, now, 2)).toBe(true);
  });
});
