// Zwarta typografia panelu admina nie wchodzi do widgetów w kanwie buildera ani
// do podglądu bloków w edytorze wpisu.
//
// REGRESJA 1 (zgłoszenie z kanwy, slider z tytułem 26 px): reguła
// `.admin-compact span:not([class*="text-"]) { font-size: 13px }` trafiała
// w `span.cms-title-underline` wewnątrz `h3.cms-post-title`. Nagłówek miał
// 26 px (interlinia z 26 px), a litery 13 px - „mały tytuł z wielkimi
// odstępami”, a autor obok (tytuł - 2 px = 24 px) wyglądał na większy od
// tytułu.
//
// REGRESJA 2: klasa zwartego paska narzędzi stała na całej kolumnie kanwy, a
// reguły „przywracające” odstępy (`… .px-4 { padding-left: 1rem }`) wygrywały
// z klasami widgetu dla szerszych ekranów. Pasek logotypów (`px-4 md:px-8`)
// miał na kanwie odstęp 16 px, na stronie 32 px; `font-size: initial` gubił
// rozmiar tekstu z „Opcji motywu”, a `.admin-compact svg` kolor ikon.
//
// Arkusz `admin-styles.css` czytamy jako DANE (selektory): happy-dom nie
// rozwiązuje złożonego `:not(A *, B *)` wewnątrz `:where()`. Samą kaskadę
// sprawdzono w Chromium: ten sam DOM z klasami panelu i bez nich ma w widgetach
// obu kanw identyczne style obliczone.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCssRules } from "@/test/cssRules";

const ADMIN_CSS = readFileSync("src/admin-styles.css", "utf8");
const EXCLUDED = ":where(:not([data-w-id] *, [data-block-view] *, .cms-post-title *))";

describe("admin-compact: rozmiary tekstu kończą się na ramce widgetu", () => {
  it("każda reguła rozmiaru tekstu treści omija widget i tytuł wpisu", () => {
    const textRules = parseCssRules(ADMIN_CSS).filter(
      (rule) =>
        rule.context.length === 0 &&
        rule.declarations.has("font-size") &&
        rule.selectors.some((s) =>
          /^\.admin-compact (?:p|li|label|span|small|\.text-(?:xs|sm|base|lg|[234]?xl))\b/.test(s),
        ),
    );
    expect(textRules.length).toBeGreaterThanOrEqual(9);
    for (const rule of textRules) {
      for (const selector of rule.selectors) expect(selector).toContain(EXCLUDED);
    }
  });

  /** Tylko pola samego edytora i klucze `data-*`, których widgety nie mają. */
  const EDITOR_ONLY = /\.block-canvas|\[data-admin-dashboard\]|\[data-multiline/;

  it("żadna reguła elementu ani klasy Tailwinda nie sięga ramki widgetu", () => {
    const leaking = parseCssRules(ADMIN_CSS)
      .filter((rule) => rule.context.length === 0)
      .flatMap((rule) => rule.selectors)
      .map((selector) => selector.replace(/\s+/g, " "))
      .filter((selector) => /^\.admin-compact ./.test(selector) && !EDITOR_ONLY.test(selector))
      .filter(
        (selector) =>
          !/:not\(\[data-w-id\] \*, (?:\[data-block-(?:view|preview)\]|\.block-canvas) \*/.test(
            selector,
          ),
      );
    expect(leaking).toEqual([]);
  });

  // REGRESJA 5: rząd, stos i siatka w CMS Gutenberg miały na kanwie odstępy panelu
  // (10 zamiast 16 px między blokami), więc układ kontenera nie zgadzał się ze stroną.
  it("ciasne odstępy panelu nie zwężają kontenerów na kanwie bloków", () => {
    const gaps = parseCssRules(ADMIN_CSS)
      .flatMap((rule) => rule.selectors)
      .filter((selector) => /^\.admin-compact \.(?:gap|space-[xy])-\d/.test(selector));
    expect(gaps.length).toBeGreaterThanOrEqual(4);
    for (const selector of gaps) expect(selector).toContain(".block-canvas *");
  });

  // REGRESJA 4: „wszystkie pola w panelu mają 12 px” obejmowało pola widgetów,
  // więc wyszukiwarka w podglądzie telefonu miała 12 px, a na telefonie 16 px.
  it("wymuszony rozmiar pól, etykiet i przycisków panelu omija obie kanwy", () => {
    const forced = parseCssRules(ADMIN_CSS)
      .filter(({ declarations }) => /var\(--fs-/.test(declarations.get("font-size") ?? ""))
      .flatMap((rule) => rule.selectors)
      .map((selector) => selector.replace(/\s+/g, " "))
      .filter((selector) => selector.startsWith("[data-admin-shell] "));
    expect(forced.length).toBeGreaterThanOrEqual(5);
    for (const selector of forced) {
      expect(selector).toMatch(
        /:where\( ?:not\(\[data-w-id\] \*, \[data-block-preview\] \*\) ?\)$/,
      );
    }
  });

  // REGRESJA 3: `height: auto !important` na polach kanwy bloków kasowało wysokość
  // dobraną do treści (`AutoGrowTextarea`), więc z cytatu na cztery wiersze
  // redaktor widział jeden.
  it("nic nie wymusza wysokości pola, w którym pisze się treść bloku", () => {
    const forced = parseCssRules(ADMIN_CSS)
      .filter(({ declarations }) =>
        [...declarations].some(([name, value]) => /height$/.test(name) && /!important/.test(value)),
      )
      .flatMap((rule) => rule.selectors)
      .map((selector) => selector.replace(/\s+/g, " "))
      .filter((selector) => /textarea|input/.test(selector))
      .filter(
        (selector) => !/\[data-block-view\] \*|\[data-multiline|\[data-w-id\]/.test(selector),
      );
    expect(forced).toEqual([]);
  });

  it("klasa zwartego paska stoi na pasku narzędzi, a scena kanwy ma rozmiar strony", () => {
    const builder = readFileSync("src/components/admin/builder/Builder.tsx", "utf8");
    expect(builder.match(/className="[^"]*cms-builder-compact[^"]*"/g)).toHaveLength(1);
    expect(builder).toMatch(/data-tour="builder-toolbar" className="cms-builder-compact /);
    expect(builder).toMatch(/data-tour="builder-canvas"\s+data-page-stage/);
    const rules = parseCssRules(ADMIN_CSS);
    const stage = rules.find((rule) => rule.selectors.includes("[data-page-stage]"));
    expect(stage?.declarations.get("font-size")).toBe("1rem");
    // Kanwa nie potrzebuje reguł przywracających - i nie może ich mieć.
    const restoring = rules
      .flatMap((rule) => rule.selectors)
      .filter((selector) =>
        /\.cms-builder-compact .*data-(visual-canvas|builder-renderer)/.test(selector),
      );
    expect(restoring).toEqual([]);
  });
});

// REGRESJA: tekst edytowany na kanwie ma `role="textbox"` i `contenteditable`,
// więc obejmowała go reguła „każde pole ma 12 px" z `!important`. Nagłówek,
// tytuł wezwania do działania i napis przycisku stały w CMS Elementor na 12 px
// bez względu na rozmiar ustawiony w panelu, a na stronie były właściwe.
describe("reguła „pola mają 12 px” nie obejmuje tekstu edytowanego na kanwie", () => {
  it("każdy selektor edytowanego tekstu omija kanwy obu edytorów", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const selectors = parseCssRules(css)
      .filter((rule) => rule.declarations.has("font-size"))
      .flatMap((rule) => rule.selectors)
      .filter((selector) => /\[contenteditable="true"\]|\[role="textbox"\]/.test(selector));
    expect(selectors.length).toBeGreaterThanOrEqual(2);
    for (const selector of selectors) {
      expect(selector.replace(/\s+/g, " ")).toMatch(
        /:where\( ?:not\(\[data-visual-canvas\] \*, \.block-canvas \*\) ?\)/,
      );
    }
  });
});
