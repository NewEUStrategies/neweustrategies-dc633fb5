import { describe, expect, it } from "vitest";
import { CHECK_GROUPS } from "@/lib/seo/contentAnalysis/types";
import { correlate, scoreValidity, spearman, VALIDITY_MIN_ITEMS } from "../scoreValidity";

const upTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);

describe("spearman", () => {
  it("patrzy na kolejność, nie na wielkość różnic", () => {
    expect(spearman([1, 2, 3, 4], [1, 10, 100, 100_000])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [9, 7, 5, 1])).toBeCloseTo(-1);
  });

  it("uśrednia rangi remisów (wartość z ręcznego rachunku)", () => {
    expect(spearman([1, 2, 3, 4], [1, 1, 2, 3])).toBeCloseTo(0.9487, 3);
  });

  it("nie udaje wyniku bez zmienności", () => {
    expect(spearman([1, 2, 3], [5, 5, 5])).toBeNull();
  });
});

describe("correlate", () => {
  it("milczy przy zbyt małej liczbie treści", () => {
    const few = upTo(VALIDITY_MIN_ITEMS - 1);
    expect(correlate(few, few)).toBeNull();
  });

  it("silna zależność przewiduje, przypadkowa nie", () => {
    const xs = upTo(30);
    expect(
      correlate(
        xs,
        xs.map((x) => x + (x % 3)),
      ),
    ).toMatchObject({ verdict: "predicts", n: 30 });
    const noise = xs.map((x) => (x * 17) % 31);
    const result = correlate(xs, noise);
    expect(result?.verdict).toBe("unclear");
    expect(result && result.low < 0 && result.high > 0).toBe(true);
  });
});

describe("scoreValidity", () => {
  it("grupę liczy tylko z treści, w których dało się ją zmierzyć", () => {
    const rows = upTo(24).map((i) => ({
      score: i,
      groups: { seo: i, aeo: i > 10 ? i : null, geo: 50, readability: 25 - i, trust: null },
      clicks: i * i,
    }));
    const result = scoreValidity(rows, CHECK_GROUPS);
    expect(result.items).toBe(24);
    expect(result.overall?.rho).toBe(1);
    expect(result.groups.aeo).toBeNull();
    expect(result.groups.geo).toBeNull();
    expect(result.groups.readability?.verdict).toBe("inverse");
  });
});
