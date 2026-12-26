import { describe, expect, it } from "vitest";
import {
  comparisonPeriods,
  diagnoseContent,
  expectedCtr,
  findOpportunities,
  findSharedQueries,
  isSignificantChange,
  isWeakSnippet,
  mergeQueries,
  pageMovements,
  propertyFor,
  siteCtrCurve,
  trendOf,
  CTR_BY_POSITION,
  type SearchRow,
  type SearchTotals,
} from "../gscPerformance";

const NOW = new Date("2026-12-25T12:00:00Z");
const OLD = "2025-01-01T00:00:00Z";

const totals = (
  clicks: number,
  impressions: number,
  position: number | null = 5,
): SearchTotals => ({
  clicks,
  impressions,
  ctr: impressions ? clicks / impressions : 0,
  position,
});
const row = (keys: string[], clicks: number, impressions: number, position: number): SearchRow => ({
  keys,
  clicks,
  impressions,
  ctr: impressions ? clicks / impressions : 0,
  position,
});

describe("okresy porównania", () => {
  it("mają równą długość, pełne tygodnie i nie nachodzą na siebie", () => {
    const { current, previous } = comparisonPeriods(28, "previous", NOW);
    expect(current).toEqual({ startDate: "2026-11-25", endDate: "2026-12-22" });
    expect(previous).toEqual({ startDate: "2026-10-28", endDate: "2026-11-24" });
  });

  it("rok do roku wypada na te same dni tygodnia", () => {
    const { current, previous } = comparisonPeriods(28, "year", NOW);
    const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
    expect(weekday(previous.startDate)).toBe(weekday(current.startDate));
    expect(previous.endDate).toBe("2025-12-23");
  });

  it("dzień liczy się w strefie Google, nie w UTC", () => {
    const { current } = comparisonPeriods(28, "previous", new Date("2026-12-25T03:00:00Z"));
    expect(current.endDate).toBe("2026-12-21");
  });
});

describe("szum a zmiana", () => {
  it("mała liczba zmieniona o połowę to szum, duża - nie", () => {
    expect(isSignificantChange(2, 4)).toBe(false);
    expect(isSignificantChange(200, 400)).toBe(true);
    expect(isSignificantChange(0, 0)).toBe(false);
    expect(isSignificantChange(12, 0)).toBe(true);
  });

  it("macierz wyświetlenia × kliknięcia", () => {
    expect(trendOf({ current: totals(300, 9000), previous: totals(100, 5000) })).toBe("growing");
    expect(trendOf({ current: totals(100, 9000), previous: totals(300, 5000) })).toBe(
      "answeredAbove",
    );
    expect(trendOf({ current: totals(100, 2000), previous: totals(300, 5000) })).toBe("losing");
    expect(trendOf({ current: totals(100, 2000), previous: totals(100, 5000) })).toBe("focusing");
    expect(trendOf({ current: totals(5, 9000), previous: totals(5, 1000) })).toBe("visibility");
    expect(trendOf({ current: totals(5, 100), previous: totals(6, 110) })).toBe("steady");
  });
});

describe("CTR", () => {
  it("interpoluje między pozycjami i nie wychodzi poza krzywą", () => {
    expect(expectedCtr(1)).toBe(CTR_BY_POSITION[0]);
    expect(expectedCtr(1.5)).toBeCloseTo((CTR_BY_POSITION[0] + CTR_BY_POSITION[1]) / 2);
    expect(expectedCtr(0)).toBe(CTR_BY_POSITION[0]);
    expect(expectedCtr(99)).toBe(CTR_BY_POSITION[19]);
  });

  it("własna krzywa zastępuje benchmark dopiero przy dostatecznej próbie", () => {
    const enough = Array.from({ length: 5 }, (_, i) => row([`q${i}`, "p"], 60, 300, 1));
    expect(siteCtrCurve(enough)[0]).toBeCloseTo(0.2);
    expect(siteCtrCurve(enough.slice(0, 2))[0]).toBe(CTR_BY_POSITION[0]);
  });

  it("słaby opis w wynikach wymaga różnicy ponad szum", () => {
    expect(isWeakSnippet(totals(10, 2000, 1.2))).toBe(true);
    expect(isWeakSnippet(totals(0, 20, 1.2))).toBe(false);
    expect(isWeakSnippet(totals(0, 5000, 15))).toBe(false);
  });
});

describe("okazje i rywalizacja stron", () => {
  it("rozdziela poprawę tytułu od rozbudowy treści, pomija dobre i dalekie", () => {
    const found = findOpportunities(
      [
        row(["słaby tytuł", "/a"], 5, 3000, 1.4),
        row(["blisko", "/b"], 10, 4000, 8),
        row(["dobre", "/c"], 900, 3000, 1.2),
        row(["daleko", "/d"], 0, 9000, 45),
        row(["mało", "/e"], 0, 10, 8),
      ],
      CTR_BY_POSITION,
    );
    expect(found.map((o) => [o.kind, o.page])).toEqual([
      ["snippet", "/a"],
      ["content", "/b"],
    ]);
  });

  it("wersja angielska tej samej strony nie jest konkurencją", () => {
    const rows = [
      row(["nato", "https://x.pl/analiza/nato"], 1, 100, 5),
      row(["nato", "https://x.pl/en/analiza/nato"], 1, 100, 6),
      row(["ue", "https://x.pl/a"], 1, 60, 5),
      row(["ue", "https://x.pl/b"], 1, 40, 9),
      row(["ue", "https://x.pl/c"], 0, 5, 30),
    ];
    const shared = findSharedQueries(rows);
    expect(shared.map((s) => s.query)).toEqual(["ue"]);
    expect(shared[0].pages.map((p) => p.page)).toEqual(["https://x.pl/a", "https://x.pl/b"]);
  });

  it("ruchy stron obejmują też strony, które zniknęły z wyników", () => {
    const moves = pageMovements({
      current: [row(["/stabilna"], 10, 1000, 5)],
      previous: [row(["/stabilna"], 11, 1010, 5), row(["/zniknela"], 80, 4000, 4)],
    });
    expect(moves.map((m) => [m.page, m.trend])).toEqual([["/zniknela", "losing"]]);
  });

  it("łączy zapytania obu okresów", () => {
    const [q] = mergeQueries({ current: [row(["a"], 2, 20, 3)], previous: [row(["a"], 1, 10, 4)] });
    expect(q.totals.previous.clicks).toBe(1);
  });
});

describe("diagnoza treści", () => {
  const at = (current: SearchTotals, previous: SearchTotals, published: string | null = OLD) =>
    diagnoseContent({ current, previous }, published, NOW);

  it.each([
    ["tooFresh", totals(0, 0, null), totals(0, 0, null), "2026-12-10T00:00:00Z"],
    ["invisible", totals(0, 0, null), totals(0, 0, null), OLD],
    ["fewData", totals(1, 40), totals(2, 50), OLD],
    ["growing", totals(300, 9000), totals(100, 5000), OLD],
    ["answeredAbove", totals(100, 6000, 3), totals(300, 5900, 3), OLD],
    ["lostRank", totals(100, 6000, 9), totals(300, 5900, 3), OLD],
    ["lostDemand", totals(100, 2000, 3), totals(300, 5000, 3), OLD],
    ["weakSnippet", totals(10, 3000, 1.5), totals(11, 3010, 1.5), OLD],
    ["leading", totals(300, 3000, 1.5), totals(301, 3010, 1.5), OLD],
    ["nearTop", totals(20, 3000, 9), totals(21, 3010, 9), OLD],
    ["deep", totals(1, 3000, 40), totals(1, 3010, 40), OLD],
  ] as const)("%s", (expected, current, previous, published) => {
    expect(at(current, previous, published)).toBe(expected);
  });
});

describe("propertyFor", () => {
  const properties = ["https://example.com/", "sc-domain:example.com", "https://b.example.org/en/"];

  it("właściwość domenowa ma pierwszeństwo i obejmuje subdomeny", () => {
    expect(propertyFor("https://example.com/a", properties)).toBe("sc-domain:example.com");
    expect(propertyFor("https://www.example.com/a", properties)).toBe("sc-domain:example.com");
  });

  it("właściwość z prefiksem obejmuje tylko swój prefiks", () => {
    expect(propertyFor("https://b.example.org/en/a", properties)).toBe("https://b.example.org/en/");
    expect(propertyFor("https://b.example.org/a", properties)).toBeNull();
  });

  it("podobna domena i zepsuty adres nie pasują do niczego", () => {
    expect(propertyFor("https://notexample.com/a", ["sc-domain:example.com"])).toBeNull();
    expect(propertyFor("…/a", properties)).toBeNull();
  });
});
