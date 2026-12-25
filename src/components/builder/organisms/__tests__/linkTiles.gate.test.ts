// Odnośnik z własnym tłem to przycisk, a nie link w tekście.
//
// Kolor linków z ustawień wyglądu wygrywa z klasami `text-*`, a domyślnie jest
// zbliżony do koloru marki. Przycisk odliczania i karty promocyjnej miał przez to
// napis w barwie własnego tła (kontrast 1:1). Klasa `cms-button` go zwalnia.
import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FILES = globSync("src/components/{blocks,builder,donations,ui}/**/*.tsx").filter(
  (file) => !file.includes("__tests__"),
);
/** Pełne tło z klas, nie dopiero pod kursorem i nie półprzezroczyste. */
const FILLED = /(?<![\w:/-])bg-(?:\[(?!color-mix)[^\]]+\]|foreground|white|black)(?![\w/-])/;
/** Te klasy mają własny kolor tekstu poza warstwą albo zwalnia je sama reguła. */
const EXEMPT = /cms-button|bg-brand|bg-primary|bg-gradient/;

/** Znaczniki otwierające odnośników razem z atrybutami. */
function links(source: string): string[] {
  return [...source.matchAll(/<(?:a|AppLink|Link)\s/g)].map(({ index }) => {
    let depth = 0;
    for (let at = index; at < source.length; at++) {
      const char = source[at];
      if (char === "{") depth++;
      else if (char === "}") depth--;
      else if (char === ">" && depth === 0 && source[at - 1] !== "=")
        return source.slice(index, at + 1);
    }
    return source.slice(index);
  });
}
const all = FILES.flatMap((file) =>
  links(readFileSync(file, "utf8")).map((tag) => ({ file, tag })),
);

describe("odnośniki z własnym tłem", () => {
  it("skan widzi odnośniki i odróżnia przycisk od linku", () => {
    expect(all.length).toBeGreaterThan(60);
    expect(all.filter(({ tag }) => FILLED.test(tag)).length).toBeGreaterThan(2);
    expect(FILLED.test("hover:bg-[color:var(--brand)] bg-foreground/85")).toBe(false);
  });

  it("mają `cms-button`, więc kolor linków nie zakrywa im napisu", () => {
    const missing = all.filter(({ tag }) => FILLED.test(tag) && !EXEMPT.test(tag));
    expect(
      missing.map(({ file, tag }) => `${file}: ${tag.replace(/\s+/g, " ").slice(0, 200)}`),
    ).toEqual([]);
  });
});
