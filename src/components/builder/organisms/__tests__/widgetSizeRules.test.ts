// @vitest-environment node
//
// Arkusz a rozmiary z widgetów. Reguła bez warstwy wygrywa z KAŻDĄ klasą Tailwinda, więc ogólne
// zerowanie szerokości i wysokości dawało mapie i filmowi 150 px wysokości, a karcie Web Stories
// 2 px szerokości. Zostaje w warstwie bazowej, pod klasami rozmiaru.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCssRules, type CssRule } from "@/test/cssRules";

const RULES = parseCssRules(readFileSync("src/styles.css", "utf8"));

describe("rozmiar elementów w treści z CMS Elementor", () => {
  const resets = (property: string, value: string): CssRule[] =>
    RULES.filter(
      (rule) =>
        rule.declarations.get(property) === value &&
        rule.selectors.some((s) => /^\[data-builder-renderer\] (\*$|:is\(video, iframe)/.test(s)),
    );

  it.each([
    ["min-width", "0"],
    ["height", "auto"],
  ])("ogólne `%s: %s` stoi w warstwie bazowej", (property, value) => {
    const found = resets(property, value);
    expect(found).toHaveLength(1);
    expect(found[0]?.context).toEqual(["@layer base"]);
  });

  it("na tablecie siatka dostaje najwyżej dwie kolumny, a jedna zostaje jedną", () => {
    const tablet = RULES.filter(
      (rule) =>
        rule.declarations.get("grid-template-columns") === "repeat(2, minmax(0, 1fr)) !important" &&
        rule.selectors.some((s) => s.includes("[data-widget-grid]")),
    );
    expect(tablet).toHaveLength(2);
    for (const { selectors, declarations } of tablet) {
      expect(selectors.join()).toContain(':not(.cms-mobile-hscroll, [data-widget-grid="1"])');
      // Mozaika galerii i tekst w kolumnach nie są siatką, a mają ten sam limit.
      expect(selectors.join()).toContain(".cms-text-columns");
      expect(declarations.get("column-count")).toBe("2 !important");
    }
  });

  it("obok panelu bocznego sekcja rozciągnięta zostaje w kolumnie artykułu", () => {
    const sidebar = RULES.filter((rule) =>
      rule.selectors.includes('[data-layout-sidebar="true"]'),
    ).find((rule) => rule.declarations.has("--nes-stretch"));
    expect(sidebar?.declarations.get("--nes-stretch")).toBe("50%");
    expect(sidebar?.context).toEqual(["@media (min-width: 1024px)"]);
  });

  it.each([
    ["src/components/builder/organisms/widget-view/PostListView.tsx", 2],
    ["src/components/builder/organisms/widget-view/SimpleWidgets.tsx", 3],
  ])("%s podaje liczbę kolumn w `data-widget-grid`", (path, count) => {
    const source = readFileSync(path, "utf8");
    expect(source.match(/data-widget-grid=\{/g)).toHaveLength(count);
    expect(source).not.toMatch(/data-widget-grid(?!=\{)/);
  });
});

describe("arkusz publiczny", () => {
  // Blok reguł telefonu był wklejony dwa razy: zmiana w jednej kopii nie działała, bo druga
  // stała niżej, a 3 KB powtórzeń ładowała każda strona.
  it("nie powtarza reguł słowo w słowo", () => {
    const seen = new Set<string>();
    const repeated = RULES.filter(({ context, selectors, declarations }) => {
      if (declarations.size === 0) return false;
      const key = JSON.stringify([context, selectors, [...declarations]]);
      if (seen.has(key)) return true;
      seen.add(key);
      return false;
    });
    // Licznik nieprzeczytanych musi stać też na końcu (reguły typografii widgetów mają !important).
    expect(repeated.map((rule) => rule.selectors[0]).filter((s) => !s?.includes("unread"))).toEqual(
      [],
    );
  });
});
