// `readNewestRows` - odczyt okna stronami. Błąd, który tu mieszkał: `.limit(20_000)`
// wracał z tysiącem wierszy, a flaga przycięcia porównywała go z 20 000.
import { describe, expect, it, vi } from "vitest";

import { isMissingFunction, readNewestRows } from "../windowRows.server";

/** Źródło z limitem API: strona nigdy nie ma więcej niż `apiMax` wierszy. */
function source(size: number, apiMax = 1000) {
  const rows = Array.from({ length: size }, (_v, i) => i);
  return vi.fn(async (from: number, to: number) => ({
    data: rows.slice(from, Math.min(to + 1, from + apiMax)),
    error: null,
  }));
}

describe("readNewestRows", () => {
  it("oddaje całe okno ponad limit API, po kolei i bez powtórzeń", async () => {
    const read = await readNewestRows(source(3005), { total: 3005, cap: 20_000 });
    expect(read.rows).toEqual(Array.from({ length: 3005 }, (_v, i) => i));
    expect(read.capped).toBe(false);
  });

  it("limit API niższy niż strona nie gubi wierszy", async () => {
    const read = await readNewestRows(source(1200, 250), { total: 1200, cap: 20_000 });
    expect(read.rows).toHaveLength(1200);
    expect(read.capped).toBe(false);
  });

  it("nie czyta ponad `cap` i mówi o przycięciu", async () => {
    const fetchPage = source(5000);
    const read = await readNewestRows(fetchPage, { total: 5000, cap: 2500 });
    expect(read.rows).toHaveLength(2500);
    expect(read.capped).toBe(true);
    expect(fetchPage.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2499],
    ]);
  });

  it("odczyt krótszy niż licznik jest przycięciem, nawet poniżej `cap`", async () => {
    const read = await readNewestRows(source(700), { total: 900, cap: 20_000 });
    expect(read).toMatchObject({ rows: { length: 700 }, capped: true });
  });

  it("bez licznika czyta do niepełnej strony", async () => {
    const read = await readNewestRows(source(2100), { total: null, cap: 20_000 });
    expect(read.rows).toHaveLength(2100);
    expect(read.capped).toBe(false);
  });

  it("puste okno nie kosztuje odczytu wierszy", async () => {
    const fetchPage = source(0);
    expect(await readNewestRows(fetchPage, { total: 0, cap: 10 })).toEqual({
      rows: [],
      capped: false,
    });
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("awaria dalszej strony jest błędem, a nie krótszym wynikiem", async () => {
    const pages = source(3000);
    await expect(
      readNewestRows<number>(
        (from, to) =>
          from < 1000
            ? pages(from, to)
            : Promise.resolve({ data: null, error: { message: "statement timeout" } }),
        { total: 3000, cap: 20_000 },
      ),
    ).rejects.toThrow("statement timeout");
  });
});

describe("isMissingFunction", () => {
  it("tylko brak funkcji otwiera ścieżkę awaryjną", () => {
    expect(isMissingFunction({ code: "PGRST202" })).toBe(true);
    expect(isMissingFunction({ code: "42883" })).toBe(true);
    expect(isMissingFunction({ code: "42501" })).toBe(false);
    expect(isMissingFunction({ code: "57014" })).toBe(false);
    expect(isMissingFunction({})).toBe(false);
  });
});
