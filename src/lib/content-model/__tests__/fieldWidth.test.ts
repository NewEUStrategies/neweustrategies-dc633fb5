// Pola formularza kontaktowego obok siebie albo jedno pod drugim: rozstrzyga miejsce, w którym
// stoi formularz. Wcześniej liczyła się szerokość ekranu i w ćwiartce sekcji pola miały 30 px.
import { describe, it, expect } from "vitest";
import { fieldWidth } from "../tileGrid";

/** Szerokość pola w px, gdy formularz ma `room` px. */
function widthIn(room: number, span: number, count: number): number {
  const match = /\* ([\d.]+) - 12px, \((\d+)rem - 100%\)/.exec(
    String(fieldWidth(span, count).width),
  );
  if (!match) throw new Error("nieznany zapis szerokości pola");
  const share = (room + 12) * Number(match[1]) - 12;
  const fullRow = (Number(match[2]) * 16 - room) * 999;
  return Math.max(share, Math.min(fullRow, room));
}

describe("fieldWidth", () => {
  it.each([
    [2, 720],
    [3, 720],
  ])("%i pola wypełniają wiersz razem z odstępami", (count, room) => {
    expect(widthIn(room, 1, count) * count + 12 * (count - 1)).toBeCloseTo(room, 0);
  });

  it("w wąskiej kolumnie każde pole zajmuje cały wiersz", () => {
    expect(widthIn(167, 1, 2)).toBe(167);
    expect(widthIn(408, 1, 2)).toBe(408);
    expect(widthIn(560, 1, 3)).toBe(560);
  });

  it("pole na całą szerokość nie zależy od miejsca", () => {
    for (const room of [167, 408, 720]) expect(widthIn(room, 2, 2)).toBeCloseTo(room, 0);
  });
});
