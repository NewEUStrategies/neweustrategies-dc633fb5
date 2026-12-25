// @vitest-environment jsdom
// Rozmiary tekstu w treści z bloków: ustawienie motywu działa, a wariant bloku go nie traci.
//
// REGRESJE. (1) Bez rozmiaru wpisanego w Global Colors nagłówki H2-H6 w treści z CMS Gutenberg
// dziedziczyły rozmiar i grubość akapitu, a panel „Rozmiary czcionek” nie miał na nie wpływu.
// (2) Rozmiar akapitu z motywu trafiał wprost w tekst cytatu, więc na stronach z CMS Elementor
// wszystkie warianty cytatu miały 13 px, a rozmiar „Body Text” zmniejszał listy i cytaty,
// nie zmieniając akapitów obok.
//
// Testowy DOM nie liczy kaskady - sprawdzamy, które reguły trafiają w element i z jaką wagą.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HEADING_LEVELS } from "@/lib/theme/fontSizes";
import { parseCssRules, specificity, specificityAbove } from "@/test/cssRules";

const RULES = parseCssRules(readFileSync("src/styles.css", "utf8"));

const mount = (html: string, selector: string) => {
  document.body.innerHTML = html;
  const element = document.querySelector(selector);
  if (!element) throw new Error(`brak ${selector}`);
  return element;
};
/** Niewarstwowe reguły rozmiaru trafiające w element, od najsłabszej do rozstrzygającej. */
const sizeRules = (element: Element) =>
  RULES.filter(({ context, declarations }) => context.length === 0 && declarations.has("font-size"))
    .flatMap(({ selectors, declarations }) =>
      selectors
        .filter((selector) => element.matches(selector))
        .map((selector) => ({
          weight: specificity(selector),
          size: declarations.get("font-size"),
        })),
    )
    .sort((a, b) =>
      specificityAbove(a.weight, b.weight) ? 1 : specificityAbove(b.weight, a.weight) ? -1 : 0,
    );

describe("nagłówek w treści z bloków", () => {
  it.each(HEADING_LEVELS)(
    "%s bez rozmiaru z Global Colors bierze go z rozmiarów czcionek",
    (tag) => {
      for (const root of ["blocks-content", "single-post-content", "block-canvas"]) {
        const heading = mount(`<div class="${root}"><${tag}>Tytuł</${tag}></div>`, tag);
        const rules = RULES.filter(
          ({ context, selectors }) =>
            context.join() === "@layer utilities" && selectors.some((s) => heading.matches(s)),
        );
        expect(rules).toHaveLength(1);
        const [{ declarations, selectors }] = rules;
        expect(declarations.get("font-size")).toBe(`var(--gc-${tag}-size, var(--fs-${tag}))`);
        expect(declarations.get("font-weight")).toBe(`var(--gc-${tag}-weight, var(--fw-${tag}))`);
        // Mocniej niż reguła Global Colors (0,0,0), słabiej niż klasa rozmiaru na tytule karty.
        expect(selectors.map((selector) => [...specificity(selector)])).toEqual([[0, 0, 1]]);
      }
    },
  );
});

describe("cytat i lista", () => {
  const page = (inner: string) =>
    `<main><div data-builder-renderer><div class="blocks-content prose">${inner}</div></div></main>`;

  it.each([
    ["tekst cytatu", `<blockquote><p class="cms-quote-text">Teza</p></blockquote>`, "p"],
    [
      "pozycja listy",
      `<ul class="cms-content-list"><li class="cms-list-item">Punkt</li></ul>`,
      "li",
    ],
  ])("%s ma rozmiar miejsca, w którym stoi", (_name, html, tag) => {
    const rules = sizeRules(mount(page(html), tag));
    expect(rules.length).toBeGreaterThan(1);
    expect(rules.at(-1)?.size).toBe("inherit");
  });

  it("zwykły akapit dalej bierze rozmiar z motywu", () => {
    expect(sizeRules(mount(page("<p>Tekst</p>"), "p")).at(-1)?.size).toBe("var(--fs-body, 1rem)");
  });
});
