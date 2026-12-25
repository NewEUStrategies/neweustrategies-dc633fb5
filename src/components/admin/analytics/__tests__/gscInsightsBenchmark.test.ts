// Jeden benchmark CTR w całym panelu: pulpit BI czyta tę samą krzywą, co edytor
// i raport serwisu. Do 2026-12 miał własną tabelę (18% dla pozycji 1-3), więc
// dwa ekrany mówiły o tej samej stronie dwie różne rzeczy.
import { describe, expect, it } from "vitest";
import type { GscRow } from "@/lib/analytics/gsc.functions";
import { CTR_BY_POSITION } from "@/lib/analytics/gscPerformance";
import { realT } from "@/test/i18nReal";
import { buildGscInsights } from "../gscInsights";

const totals = { clicks: 0, impressions: 0, ctr: 0, position: 0 };
const row = (over: Partial<GscRow>): GscRow => ({
  keys: ["x"],
  clicks: 0,
  impressions: 0,
  ctr: 0,
  position: 1,
  ...over,
});
const insight = (id: string, over: Partial<Parameters<typeof buildGscInsights>[0]>) => {
  const found = buildGscInsights({
    totals,
    prevTotals: totals,
    dateRows: [],
    queryRows: [],
    pageRows: [],
    countryRows: [],
    deviceRows: [],
    windowDays: 28,
    t: realT("pl"),
    ...over,
  }).find((i) => i.id === id);
  if (!found) throw new Error(`brak wpisu ${id}`);
  return found;
};
const shown = (ctr: number) => `~${(ctr * 100).toFixed(1)}%`;

describe("benchmark CTR pulpitu BI", () => {
  it.each([1, 2, 5, 10])("pozycja %i: oczekiwany CTR ze wspólnej krzywej", (position) => {
    const { detail } = insight("kpi-ctr", { totals: { ...totals, position } });
    expect(detail).toContain(shown(CTR_BY_POSITION[position - 1]));
  });

  it.each([0, Number.NaN, 45])("pozycja %d: najdalsze miejsce krzywej, bez NaN", (position) => {
    const { detail } = insight("kpi-ctr", { totals: { ...totals, position } });
    expect(detail).toContain(shown(CTR_BY_POSITION[CTR_BY_POSITION.length - 1]));
  });

  it("strony porównuje z krzywą własnych zapytań, gdy serwis ma dość danych", () => {
    const pageRows = [row({ impressions: 500, clicks: 10, ctr: 0.02, position: 5 })];
    // Rynek na pozycji 5 ma ok. 1%, ten serwis - 10%: 2% jest tu słabym wynikiem.
    const queryRows = Array.from({ length: 6 }, (_, i) =>
      row({ keys: [`fraza ${i}`], impressions: 1000, clicks: 100, ctr: 0.1, position: 5 }),
    );
    expect(insight("pages", { pageRows }).title).toMatch(/^0 stron .* 1 powyżej$/);
    expect(insight("pages", { pageRows, queryRows }).title).toMatch(/^1 stron .* 0 powyżej$/);
  });
});
