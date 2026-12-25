// Selektor `:has()` w arkuszu czytelnika mnoży koszt każdego przeliczenia
// stylów na całej stronie, nawet gdy nic do niego nie pasuje. Bramka pilnuje
// własnego CSS-a i klas Tailwinda (`has-[...]:`, `has-checked:`, `[html:has(...)_&]`),
// bo z nich powstaje ten sam selektor. Panel redakcji ma osobne widoki i jest poza
// zakresem.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const HAS = /:has\(|\bhas-(\[|[a-z][\w-]*(\/\w+)?:)/;
const COMMENTS = /\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g;
const OUT_OF_SCOPE = /__tests__|\.test\.|(^|\/)admin/;

const offenders = (files: readonly string[]) =>
  files.filter((file) => HAS.test(readFileSync(file, "utf8").replace(COMMENTS, "")));

describe("publiczny CSS bez `:has()`", () => {
  it("wzorzec łapie każdą pisownię, a pomija komentarz", () => {
    expect(HAS.test("has-[textarea:focus]:border")).toBe(true);
    expect(HAS.test("[html:has([data-x])_&]:hidden")).toBe(true);
    expect(HAS.test("group-has-[img]:p-2")).toBe(true);
    expect(HAS.test("has-checked:flex")).toBe(true);
    expect(HAS.test("group-has-focus-visible/row:ring-2")).toBe(true);
    expect(HAS.test("wp-block-gallery has-nested-images")).toBe(false);
    expect(HAS.test("// bez `:has()`".replace(COMMENTS, ""))).toBe(false);
  });

  it("komponenty, trasy i biblioteki czytelnika", () => {
    const files = ["src/components", "src/routes", "src/lib"].flatMap((root) =>
      readdirSync(root, { recursive: true, encoding: "utf8" })
        .filter((name) => /\.(tsx?|css)$/.test(name) && !OUT_OF_SCOPE.test(name))
        .map((name) => `${root}/${name}`),
    );
    expect(files.length).toBeGreaterThan(500);
    expect(offenders(files)).toEqual([]);
  });

  it("arkusz główny", () => {
    expect(offenders(["src/styles.css"])).toEqual([]);
  });
});
