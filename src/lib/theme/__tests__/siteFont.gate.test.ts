// Bramka jednej czcionki: serwis i panel piszą rodziną z ustawień wyglądu
// (domyślnie Red Hat Display). Krój wpisany na sztywno w komponencie omija to
// ustawienie i psuje spójność - tak adresy w panelu pisały się Courierem,
// a okno wyszukiwania nie widziało zmiany czcionki marki.
import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Pliki, które mają powód nazwać krój wprost. */
const ALLOWED = new Map([
  ["src/styles.css", "definicja rodziny i jej metrycznych zamienników"],
  ["src/components/admin/seo/SerpPreview.tsx", "Google rysuje wyniki Arialem"],
  ["src/components/admin/settings/FontPicker.tsx", "lista krojów do wyboru"],
  ["src/components/admin/GlobalColorsEditor.tsx", "lista krojów do wyboru"],
  ["src/components/admin/CustomFontUploader.tsx", "podgląd wgranego kroju"],
  ["src/lib/builder/fontFamily.ts", "krój wybrany w panelu widżetu"],
]);

/** Deklaracja kroju: `font-family`, skrót `font`, `fontFamily` i klasa `font-[...]`. */
const FOREIGN =
  /(?:font-family:|fontFamily:|font:|font-\[)[^;\n]*?(?:Arial|Georgia|Playfair|Helvetica|Courier|Menlo|Consolas|monospace|system-ui)/;

describe("czcionka serwisu", () => {
  it("poza listą wyjątków nikt nie wpisuje kroju innego niż Red Hat Display", () => {
    const files = globSync("src/**/*.{ts,tsx,css}");
    expect(files.length).toBeGreaterThan(1000);
    const offenders = files
      .filter((file) => !/__tests__|\.test\.|^src\/test\//.test(file) && !ALLOWED.has(file))
      .flatMap((file) =>
        readFileSync(file, "utf8")
          .split("\n")
          .flatMap((line, index) =>
            FOREIGN.test(line) && !/Red Hat Display|var\(--font-/.test(line)
              ? [`${file}:${index + 1}`]
              : [],
          ),
      );
    expect(offenders).toEqual([]);
  });

  it("klasy i znaczniki o stałej szerokości oraz szeryfowe wskazują tę samą rodzinę", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toMatch(/--font-mono: var\(--font-sans\);/);
    expect(css).toMatch(/--font-serif: var\(--font-sans\);/);
  });
});
