import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OWN_SURFACE } from "@/lib/builder/sectionStyles";
import { LIST_NUMBER_COLOR, ownColor } from "@/lib/theme/ownColor";

const css = readFileSync("src/styles.css", "utf8");
const palette = readFileSync("src/lib/builder/globalColors.ts", "utf8");
const flat = (text: string) => text.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")");

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return /^(__tests__|admin)$/.test(entry.name) ? [] : sources(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });

describe("kontener z własnym kolorem tekstu", () => {
  it("kolor idzie też zmienną, którą czytają reguły motywu", () => {
    expect(ownColor("#fff")).toEqual({ color: "#fff", "--own-color": "#fff" });
    // Domyślny kolor numeru listy z Theme Design ustępuje kolorowi kontenera.
    for (const value of Object.values(LIST_NUMBER_COLOR)) {
      expect(value).toMatch(/^var\(--own-color, var\(--td-li-/);
    }
  });

  it("lista powierzchni z własnym tłem jest ta sama w arkuszu i w kodzie sekcji", () => {
    expect(flat(css)).toContain(`[data-own-color] ${OWN_SURFACE}:not([data-own-color])`);
  });

  it("każde półprzezroczyste tło karty jest na liście - inaczej jej tekst wziąłby kolor kontenera", () => {
    const used = new Set<string>();
    for (const file of sources("src/components")) {
      const text = readFileSync(file, "utf8");
      for (const [, name, alpha] of text.matchAll(
        /(?<![\w:/-])bg-(card|background|popover)\/(\d+)(?![\w/-])/g,
      )) {
        if (Number(alpha) >= 50) used.add(`.bg-${name}\\/${alpha}`);
      }
    }
    const listed = new Set(OWN_SURFACE.slice(4, -1).split(", "));
    expect([...used].filter((name) => !listed.has(name))).toEqual([]);
  });

  it("reguły motywu dla tekstu i ikon czytają najpierw kolor kontenera", () => {
    const rules = [
      ...`${css}\n${palette}`.matchAll(
        /(?<![-\w])color:\s*(var\(--(?:td-(?:bh|pt|pe|meta)|gc-(?:h[1-6]|body-text|icon|link))-?[^;}]*)/g,
      ),
    ].map(([, value]) => value);
    // Ikona bieżącej pozycji (`--gc-icon-active`) trzyma kolor wyróżnienia.
    expect(rules.filter((value) => !/^var\(--gc-(icon|link)-active/.test(value))).toEqual([]);
    expect(`${css}${palette}`.match(/color:\s*var\(--own-/g)?.length).toBeGreaterThan(20);
  });

  it("odnośniki we wpisie ustępują kolorowi kontenera, także w regule poza warstwami", () => {
    const links = [...palette.matchAll(/:where\([^{}]* a:not\([^{}]*\{color:([^;}]*)/g)].map(
      ([, value]) => value,
    );
    expect(links.length).toBeGreaterThan(2);
    // Bieżąca strona w nawigacji trzyma własny kolor.
    expect(links.filter((value) => !/^var\(--(own-color|gc-link-active)/.test(value))).toEqual([]);
  });
});
