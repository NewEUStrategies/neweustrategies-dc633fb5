// Wskaźniki podsumowania newslettera.
//
// PO CO OSOBNY TEST. Te cztery liczby są jedynym miejscem, w którym operator
// widzi, czy lista rośnie - i nie ma ich z czym porównać. Błąd nie wywala
// panelu, tylko podaje inną liczbę: „wzrost 0%" przy rosnącej liście albo
// „opt-in 0%" przy pustej bazie czyta się jako awaria zapisu.
import { describe, it, expect } from "vitest";
import {
  DAY_MS,
  kpisFromCounts,
  kpiWindows,
  pctDelta,
  type NewsletterKpiCounts,
} from "@/components/admin/newsletter/overviewKpis";

const NOW = Date.parse("2026-08-19T12:00:00.000Z");

const counts = (over: Partial<NewsletterKpiCounts> = {}): NewsletterKpiCounts => ({
  subscribed: 0,
  pending: 0,
  newRecent: 0,
  newPrevious: 0,
  unsubscribedRecent: 0,
  unsubscribedPrevious: 0,
  ...over,
});

describe("zmiana procentowa", () => {
  it("wzrost ze ZERA na cokolwiek to 100%, nie nieskończoność", () => {
    expect(pctDelta(5, 0)).toBe(100);
    expect(Number.isFinite(pctDelta(5, 0))).toBe(true);
  });

  it("ze zera na zero to 0%, nie 100%", () => {
    // „100% wzrostu" przy braku zapisów w obu okresach byłoby kłamstwem.
    expect(pctDelta(0, 0)).toBe(0);
    // Spadek do zera z niezerowej bazy to -100%, a nie też 0%.
    expect(pctDelta(0, 4)).toBe(-100);
  });

  it("podwojenie to +100%, połowa to -50%", () => {
    expect(pctDelta(20, 10)).toBe(100);
    expect(pctDelta(5, 10)).toBe(-50);
  });

  it("wynik jest zaokrąglany do liczby całkowitej", () => {
    expect(pctDelta(10, 3)).toBe(233);
    expect(Number.isInteger(pctDelta(10, 3))).toBe(true);
  });

  it("brak zmiany to 0%", () => {
    expect(pctDelta(7, 7)).toBe(0);
    // Zero bez znaku - „-0%" w panelu czyta się jak spadek.
    expect(Object.is(pctDelta(7, 7), -0)).toBe(false);
  });
});

describe("okna czasowe", () => {
  it("30 i 60 dni wstecz, stykają się i nie zachodzą na siebie", () => {
    const { recentFrom, previousFrom } = kpiWindows(NOW);
    expect(NOW - Date.parse(recentFrom)).toBe(30 * DAY_MS);
    // Poprzednie okno to [previousFrom, recentFrom) - jego koniec jest początkiem
    // bieżącego, więc żaden zapis nie liczy się dwa razy.
    expect(Date.parse(recentFrom) - Date.parse(previousFrom)).toBe(30 * DAY_MS);
  });
});

describe("wskaźniki z liczników bazy", () => {
  it("przepisuje liczniki bez progu tysiąca wierszy", () => {
    const kpis = kpisFromCounts(counts({ subscribed: 12_345, pending: 40, newRecent: 1300 }));
    expect(kpis.total).toBe(12_345);
    expect(kpis.pending).toBe(40);
    expect(kpis.new30).toBe(1300);
  });

  it("wzrost i wypisania porównują ostatnie 30 dni z POPRZEDNIMI 30", () => {
    const kpis = kpisFromCounts(
      counts({ newRecent: 3, newPrevious: 2, unsubscribedRecent: 1, unsubscribedPrevious: 4 }),
    );
    expect(kpis.growthPct).toBe(50);
    expect(kpis.unsub30).toBe(1);
    expect(kpis.unsubDeltaPct).toBe(-75);
  });

  it("wskaźnik potwierdzeń to udział potwierdzonych w podjętych próbach", () => {
    expect(kpisFromCounts(counts({ subscribed: 3, pending: 1 })).optInRate).toBe(75);
    expect(kpisFromCounts(counts({ pending: 5 })).optInRate).toBe(0);
  });

  it("PUSTA lista daje 100%, nie NaN i nie 0%", () => {
    expect(kpisFromCounts(counts()).optInRate).toBe(100);
  });
});
