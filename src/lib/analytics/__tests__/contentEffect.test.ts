import { describe, expect, it } from "vitest";
import {
  changeEffect,
  EFFECT_DAYS,
  mergeChangesByDay,
  weeklySeries,
  type DayRow,
} from "../contentEffect";

const END = "2026-12-22";
const DAY = 86_400_000;
const dayAt = (back: number): string =>
  new Date(Date.parse(`${END}T00:00:00Z`) - back * DAY).toISOString().slice(0, 10);

/** `perDay(back)` - kliknięcia w dniu `back` dni przed końcem danych. */
const series = (perDay: (back: number) => number): DayRow[] =>
  Array.from({ length: EFFECT_DAYS }, (_, back) => ({
    date: dayAt(back),
    clicks: perDay(back),
    impressions: perDay(back) * 20,
  }));

describe("changeEffect", () => {
  const changed = dayAt(40);
  const grew = series((back) => (back < 40 ? 20 : 10));

  it("wzrost strony ponad stałe tło to poprawa", () => {
    const effect = changeEffect(changed, { page: grew, site: series(() => 500) }, END);
    expect(effect).toMatchObject({
      state: "measured",
      verdict: "better",
      metric: "clicks",
      days: 28,
      before: 280,
      after: 560,
      mixed: false,
    });
    expect(effect.state === "measured" && effect.percent).toBeGreaterThan(90);
  });

  it("ten sam wzrost nie jest zasługą zmiany, gdy tak samo urósł cały serwis", () => {
    const site = series((back) => (back < 40 ? 1000 : 500));
    expect(changeEffect(changed, { page: grew, site }, END)).toMatchObject({ verdict: "unclear" });
  });

  it("brak wzrostu przy rosnącym serwisie to pogorszenie", () => {
    const site = series((back) => (back < 40 ? 1000 : 500));
    const page = series(() => 20);
    expect(changeEffect(changed, { page, site }, END)).toMatchObject({ verdict: "worse" });
  });

  it("przy garstce kliknięć mierzy wyświetlenia", () => {
    const page = series((back) => (back % 14 === 0 ? 1 : 0)).map((r) => ({ ...r, impressions: 9 }));
    expect(changeEffect(changed, { page, site: series(() => 500) }, END)).toMatchObject({
      metric: "impressions",
    });
  });

  it("nie ocenia zbyt świeżej ani zbyt dawnej zmiany", () => {
    const data = { page: grew, site: grew };
    expect(changeEffect(dayAt(5), data, END)).toEqual({ state: "tooEarly", daysLeft: 9 });
    expect(changeEffect(dayAt(105), data, END)).toEqual({ state: "outOfRange" });
  });

  it("oznacza okno, w którym zmian było więcej", () => {
    const data = { page: grew, site: series(() => 500) };
    expect(changeEffect(changed, data, END, [changed, dayAt(30)])).toMatchObject({ mixed: true });
    expect(changeEffect(changed, data, END, [changed, dayAt(90)])).toMatchObject({ mixed: false });
  });
});

describe("weeklySeries", () => {
  it("sumuje pełne tygodnie i zostawia zero tam, gdzie Google nie dał wiersza", () => {
    const weeks = weeklySeries(
      [
        { date: END, clicks: 2, impressions: 10 },
        { date: dayAt(6), clicks: 3, impressions: 10 },
        { date: dayAt(7), clicks: 5, impressions: 10 },
        { date: "2020-01-01", clicks: 99, impressions: 99 },
      ],
      END,
      3,
    );
    expect(weeks.map((w) => w.clicks)).toEqual([0, 5, 5]);
    expect(weeks[2]).toMatchObject({ start: dayAt(6), end: END });
  });
});

describe("mergeChangesByDay", () => {
  it("łączy zmiany z jednej doby, od najnowszej", () => {
    expect(
      mergeChangesByDay([
        { changed_on: "2026-12-01", field: "title_pl" },
        { changed_on: "2026-12-10", field: "description_pl" },
        { changed_on: "2026-12-01", field: "content_pl" },
        { changed_on: "2026-12-01", field: "content_pl" },
      ]),
    ).toEqual([
      { day: "2026-12-10", fields: ["description_pl"] },
      { day: "2026-12-01", fields: ["title_pl", "content_pl"] },
    ]);
  });
});
