import { describe, expect, it } from "vitest";

import {
  billedMinutes,
  daysOfMonth,
  jobFamily,
  rateOf,
  sumBy,
  type BilledJob,
} from "../actionsMinutes";

const job = (over: Partial<BilledJob> = {}): BilledJob => ({
  workflow: "CI",
  event: "push",
  name: "verify",
  labels: ["ubuntu-latest"],
  startedAt: "2026-11-02T10:00:00Z",
  completedAt: "2026-11-02T10:01:01Z",
  steps: 5,
  ...over,
});

describe("rachunek minut Actions", () => {
  it("zaokrągla każdy job w górę do pełnej minuty", () => {
    expect(billedMinutes(job())).toBe(2);
    expect(billedMinutes(job({ completedAt: "2026-11-02T10:01:00Z" }))).toBe(1);
  });

  it("job, który nie ruszył, kosztuje zero", () => {
    expect(billedMinutes(job({ steps: 0 }))).toBe(0);
    expect(billedMinutes(job({ startedAt: null }))).toBe(0);
    expect(billedMinutes(job({ completedAt: "2026-11-02T09:59:59Z" }))).toBe(0);
  });

  it("liczy stawkę runnera, a nieznany traktuje jak zwykły", () => {
    expect(rateOf(["ubuntu-slim"])).toBe(0.002);
    expect(rateOf(["ubuntu-latest"])).toBe(0.006);
    expect(rateOf(["ubuntu-24.04"])).toBe(0.006);
  });

  it("sumuje według klucza od najdroższego i łączy warianty macierzy", () => {
    const jobs = [
      job({ name: "test-shards (1)" }),
      job({ name: "test-shards (2)" }),
      job({ name: "changes", labels: ["ubuntu-slim"], completedAt: "2026-11-02T10:04:30Z" }),
      job({ name: "e2e", steps: 0 }),
    ];
    const rows = sumBy(jobs, (item) => jobFamily(item.name));
    expect(rows.map(({ key, jobs: count, minutes }) => [key, count, minutes])).toEqual([
      ["test-shards", 2, 4],
      ["changes", 1, 5],
    ]);
    expect(rows[0]?.usd).toBeCloseTo(0.024);
  });

  it("wylicza dni miesiąca do dziś i odrzuca zły format", () => {
    expect(daysOfMonth("2028-02", "2028-12-31")).toHaveLength(29);
    expect(daysOfMonth("2026-12", "2026-12-03")).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    expect(daysOfMonth("2027-01", "2026-12-03")).toEqual([]);
    expect(() => daysOfMonth("2026-13", "2026-12-03")).toThrow();
    expect(() => daysOfMonth("", "2026-12-03")).toThrow();
  });
});
