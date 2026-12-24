// Prostokąty napisów SVG liczone z SZACOWANEJ szerokości: happy-dom nie zna
// układu strony, a rysunek przed pomiarem kanwą stoi na tej samej heurystyce.
import { vi } from "vitest";
import { estimateLabelWidth, resetTextMeasureCache } from "@/lib/charts/measureText";

/** Render w kontenerze o podanej szerokości: 260 to telefon, 134 ćwiartka strony. */
export function atWidth<T>(width: number, run: () => T): T {
  const spy = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  try {
    return run();
  } finally {
    spy.mockRestore();
  }
}

/** Render z pomiarem kanwą, której happy-dom nie ma. */
export function withCanvas<T>(measure: (text: string) => number, run: () => T): T {
  const context = { measureText: (text: string) => ({ width: measure(text) }) };
  const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  resetTextMeasureCache();
  try {
    return run();
  } finally {
    spy.mockRestore();
    resetTextMeasureCache();
  }
}

export interface LabelRect {
  text: string;
  left: number;
  right: number;
  /** Linia pisma. */
  y: number;
}

export function labelRect(el: Element): LabelRect {
  // Bez `<title>`: pełna treść w podpowiedzi nie zajmuje miejsca na rysunku.
  const text = [...el.childNodes]
    .filter((n) => n.nodeName.toLowerCase() !== "title")
    .map((n) => n.textContent ?? "")
    .join("");
  return rowRect(el, text, Number(el.getAttribute("y")));
}

function rowRect(el: Element, content: string, y: number): LabelRect {
  // Twarda spacja („18,5 tys.") jako zwykła, żeby dało się ją zapisać w teście.
  const text = content.replace(/\s/g, " ");
  const width = estimateLabelWidth(text, Number(el.getAttribute("font-size")));
  const x = Number(el.getAttribute("x"));
  const anchor = el.getAttribute("text-anchor");
  const left = anchor === "end" ? x - width : anchor === "middle" ? x - width / 2 : x;
  return { text, left, right: left + width, y };
}

/** Każdy wiersz osobno: napis z `<tspan>` ma ich kilka. */
export function labelRows(el: Element): LabelRect[] {
  const rows = [...el.querySelectorAll("tspan")];
  if (rows.length === 0) return [labelRect(el)];
  let y = Number(el.getAttribute("y"));
  return rows.map((row) => {
    y += Number(row.getAttribute("dy"));
    return rowRect(el, row.textContent ?? "", y);
  });
}

/** Pary napisów, które leżą na sobie - pusta lista znaczy brak kolizji. */
export function overlappingLabels(els: readonly Element[]): string[] {
  const rects = els.flatMap(labelRows);
  return rects.flatMap((a, i) =>
    rects
      .slice(i + 1)
      .filter((b) => Math.abs(a.y - b.y) < 10 && a.left < b.right && b.left < a.right)
      .map((b) => `${a.text} × ${b.text}`),
  );
}
