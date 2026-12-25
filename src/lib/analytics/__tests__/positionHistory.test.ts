import { describe, expect, it } from "vitest";
import { HISTORY_WEEKS, positionSummary, positionWeeks } from "../positionHistory";

const END = "2026-12-20";
const row = (query: string, date: string, impressions: number, position: number) => ({
  keys: [query, date],
  clicks: 1,
  impressions,
  ctr: 1 / impressions,
  position,
});

describe("pozycja tydzień po tygodniu", () => {
  it("średnia jest ważona wyświetleniami, a nie liczbą dni i zapytań", () => {
    const weeks = positionWeeks(
      [row("budżet ue", "2026-12-20", 90, 2), row("budżet unii", "2026-12-14", 10, 12)],
      END,
    );
    expect(weeks).toHaveLength(HISTORY_WEEKS);
    expect(weeks.at(-1)).toEqual({
      start: "2026-12-14",
      end: END,
      clicks: 2,
      impressions: 100,
      position: 3,
    });
  });

  it("tydzień bez wyświetleń nie ma pozycji - zero udawałoby pierwsze miejsce", () => {
    expect(positionWeeks([], END).every((w) => w.position === null)).toBe(true);
  });

  it("wiersz sprzed okresu nie trafia do żadnego tygodnia", () => {
    const weeks = positionWeeks([row("budżet ue", "2025-01-01", 5, 1)], END);
    expect(weeks.every((w) => w.impressions === 0 && w.position === null)).toBe(true);
  });

  it("podsumowanie: teraz, najlepszy tydzień i rok temu", () => {
    const weeks = positionWeeks(
      [
        row("budżet ue", "2025-12-25", 50, 9),
        row("budżet ue", "2026-06-10", 20, 2.5),
        row("budżet ue", "2026-12-01", 30, 4),
        row("budżet ue", "2026-12-18", 10, 8),
      ],
      END,
    );
    const { now, best, yearAgo } = positionSummary(weeks);
    expect(now).toBe(5);
    expect(best).toEqual({ position: 2.5, start: "2026-06-08" });
    expect(yearAgo).toBe(9);
  });

  it("bez danych nie ma czego podsumować", () => {
    expect(positionSummary(positionWeeks([], END))).toEqual({
      now: null,
      best: null,
      yearAgo: null,
    });
  });
});
