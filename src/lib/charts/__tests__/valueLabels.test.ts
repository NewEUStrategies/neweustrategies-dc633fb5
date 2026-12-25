// Reguły miejsca na napisy przy danych: co zostaje, gdy nie mieści się wszystko.
import { describe, expect, it } from "vitest";
import { isFree, keepLabels, labelAt, lineHits, lineSpan, spreadLabels } from "../valueLabels";

/** Napis szeroki na 30 px, wyśrodkowany na `x`. */
const napis = (text: string, x: number, y = 100) => labelAt(text, x, y, "middle", 30, 11);
const teksty = (labels: readonly { text: string }[]) => labels.map((l) => l.text);

describe("keepLabels", () => {
  it("zostawia wszystkie napisy, które się mieszczą", () => {
    expect(teksty(keepLabels([napis("a", 20), napis("b", 60), napis("c", 100)]))).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("przy ciasnocie pierwszy i ostatni mają pierwszeństwo, reszta wchodzi od lewej", () => {
    const gesto = Array.from({ length: 6 }, (_, i) => napis(`${i}`, 20 + i * 20));
    // Napisy co 20 px i szerokie na 30: „4" zmieściłoby się obok „2", ale nie obok ostatniego.
    expect(teksty(keepLabels(gesto))).toEqual(["0", "2", "5"]);
  });

  it("dwa napisy w tej samej kolumnie zostają, gdy stoją na różnych wysokościach", () => {
    expect(teksty(keepLabels([napis("a", 20, 100), napis("b", 25, 114)]))).toEqual(["a", "b"]);
  });

  it("liczby stykające się bokami czytają się jak jedna, więc druga odpada", () => {
    expect(isFree(napis("b", 52), [napis("a", 20)])).toBe(false);
    expect(isFree(napis("b", 54), [napis("a", 20)])).toBe(true);
  });
});

describe("spreadLabels", () => {
  it("nie rusza nazw, które na siebie nie wchodzą", () => {
    expect(spreadLabels([20, 60, 120], 14, 290)).toEqual([20, 60, 120]);
  });

  it("rozsuwa w dół, a od dna z powrotem w górę - nazwa bez kolizji zostaje przy swojej linii", () => {
    expect(spreadLabels([50, 100, 104], 14, 290)).toEqual([50, 100, 114]);
    expect(spreadLabels([50, 290, 290, 290], 14, 290)).toEqual([50, 262, 276, 290]);
  });
});

describe("lineHits", () => {
  const label = (left: number, top: number) => ({ left, right: left + 40, top, bottom: top + 11 });

  it("mówi, czy linia biegnie przez napis, także między pomiarami", () => {
    const line: [number, number][] = [
      [0, 100],
      [200, 0],
    ];
    expect(lineHits(line, label(80, 40))).toBe(true);
    expect(lineHits(line, label(80, 80))).toBe(false);
    expect(lineHits(line, label(260, 0))).toBe(false);
  });
});

describe("lineSpan", () => {
  const linia: [number, number][] = [
    [0, 10],
    [100, 60],
    [200, 60],
  ];

  it("liczy wysokość linii także między pomiarami", () => {
    expect(lineSpan(linia, 50, 150)).toEqual({ top: 35, bottom: 60 });
  });

  it("poza zakresem linii oddaje null, a na jej końcu - sam punkt", () => {
    expect(lineSpan(linia, 210, 260)).toBeNull();
    expect(lineSpan(linia, 200, 260)).toEqual({ top: 60, bottom: 60 });
  });
});
