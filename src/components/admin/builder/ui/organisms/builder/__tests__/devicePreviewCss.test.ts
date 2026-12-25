// @vitest-environment jsdom
// Podgląd telefonu i tabletu w kanwie: reguły `@media`, `rem` i `vw` liczone dla
// ramki podglądu, a nie dla okna panelu. jsdom, bo happy-dom nie pozwala zmienić
// warunku ani selektora istniejącej reguły.
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adaptStyleSheets,
  appendToSelectors,
  conditionForWidth,
  windowUnitsToPx,
} from "../devicePreviewCss";
import { useDevicePreviewCss } from "../useDevicePreviewCss";

const YES = "(min-width: 0px)";
const NO = "(max-width: 0px)";

describe("conditionForWidth", () => {
  it.each([
    ["(max-width: 767px)", 390, YES],
    ["(max-width: 767px)", 820, NO],
    ["(min-width: 48rem)", 820, YES],
    ["(width >= 48rem)", 390, NO],
    ["(40rem <= width < 64rem)", 820, YES],
    ["(40rem <= width < 64rem)", 1024, NO],
    [
      "screen and (min-width: 640px) and (hover: hover)",
      390,
      `screen and ${NO} and (hover: hover)`,
    ],
    ["not all and (min-width: 640px)", 390, `not all and ${NO}`],
    ["(max-width: 500px), (min-width: 700px)", 820, `${NO}, ${YES}`],
  ])("„%s” przy %i px", (condition, width, expected) => {
    expect(conditionForWidth(condition, width)).toBe(expected);
  });

  it.each([
    "print",
    "(prefers-reduced-motion: reduce)",
    "(max-device-width: 500px)",
    "(min-width: calc(40rem + 1px))",
    "(min-width: 30vh)",
  ])("„%s” zostawia przeglądarce", (condition) => {
    expect(conditionForWidth(condition, 390)).toBeNull();
  });
});

describe("windowUnitsToPx", () => {
  it.each([
    ["font-size: 1.5rem", "font-size: 24px"],
    ["width: calc(100vw - 2rem)", "width: calc(390px - 32px)"],
    ["margin: -.5rem 10dvw", "margin: -8px 39px"],
    // `em`, `vh`, nazwy zmiennych i klas zostają.
    ["padding: 2em 10vh var(--gap-1rem)", "padding: 2em 10vh var(--gap-1rem)"],
  ])("%s", (css, expected) => {
    expect(windowUnitsToPx(css, 390)).toBe(expected);
  });
});

describe("appendToSelectors", () => {
  it.each([
    [".a, .b > .c", ".a!, .b > .c!"],
    [".a::before", ".a!::before"],
    [":is(.a, .b) .c", ":is(.a, .b) .c!"],
    ['[title="a, b"], .d', '[title="a, b"]!, .d!'],
    [".sm\\:grid", ".sm\\:grid!"],
  ])("%s", (selector, expected) => {
    expect(appendToSelectors(selector, "!")).toBe(expected);
  });
});

/** Okno panelu: komputer, więc reguły dla telefonu są tu nieaktywne. */
const PANEL_MATCHES = new Set([YES, "(min-width: 1024px)"]);

function addSheet(css: string): HTMLStyleElement {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  return style;
}

const rules = (style: HTMLStyleElement) =>
  Array.from(style.sheet?.cssRules ?? []).map((rule) => rule.cssText.replace(/\s+/g, " "));

const IN = (device: string) => `:where([data-preview-device="${device}"] *)`;
const ALL = ":where([data-preview-device] *)";

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: PANEL_MATCHES.has(query) }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.replaceChildren();
});

describe("adaptStyleSheets", () => {
  it("reguła dla telefonu działa w ramce telefonu, a nie w ramce tabletu", () => {
    const style = addSheet("@media (max-width: 767px) { .w { color: blue } }");
    adaptStyleSheets();
    expect(rules(style)).toEqual([
      `@media (max-width: 767px) { .w:where(:not([data-preview-device="tablet"] *)) { color: blue; } }`,
      `@media ${YES} { .w${IN("mobile")} { color: blue; } }`,
    ]);
  });

  it("reguła dla komputera omija obie ramki", () => {
    const style = addSheet("@media (min-width: 1024px) { .w::after { color: green } }");
    adaptStyleSheets();
    expect(rules(style)).toEqual([
      "@media (min-width: 1024px) { .w:where(:not([data-preview-device] *))::after { color: green; } }",
    ]);
  });

  it("reguły niezależne od szerokości zostają bez zmian", () => {
    const css = ["@media print { .w { display: none; } }", ".w { color: red; }"];
    const style = addSheet(css.join(" "));
    adaptStyleSheets();
    expect(rules(style)).toEqual(css);
  });

  it("`rem` i `vw` dostają w ramkach wartość z urządzenia", () => {
    const style = addSheet(".r { font-size: 1.5rem; color: red } .v { width: 50vw }");
    adaptStyleSheets();
    expect(rules(style)).toEqual([
      ".r { font-size: 1.5rem; color: red; }",
      `.r${ALL} { font-size: 24px; }`,
      ".v { width: 50vw; }",
      `.v${IN("mobile")} { width: 195px; }`,
      `.v${IN("tablet")} { width: 410px; }`,
    ]);
  });

  it("zmienne motywu z `rem` i z reguł dla telefonu mają w ramce wartość urządzenia", () => {
    const style = addSheet(
      ":root { --h1: 3rem; --lead: calc(var(--h1) + 1px); --x: 4px } @media (max-width: 767px) { :root { --h1: 2rem } }",
    );
    adaptStyleSheets();
    const frames = rules(style).filter((rule) => /^(:where\()?\[data-preview-device/.test(rule));
    expect(frames).toEqual([
      '[data-preview-device="tablet"] { --h1: 48px; }',
      '[data-preview-device="mobile"] { --h1: 32px; }',
      ':where([data-preview-device="mobile"]) { --h1: 48px; --lead: calc(var(--h1) + 1px); --vw: 3.9px; }',
      ':where([data-preview-device="tablet"]) { --h1: 48px; --lead: calc(var(--h1) + 1px); --vw: 8.2px; }',
    ]);
  });

  it("każdy arkusz uzupełnia raz, a dodany później też", () => {
    const first = addSheet(".r { font-size: 1rem }");
    adaptStyleSheets();
    const once = rules(first);
    const second = addSheet(".s { font-size: 2rem }");
    adaptStyleSheets();
    expect(rules(first)).toEqual(once);
    expect(rules(second)).toContain(`.s${ALL} { font-size: 32px; }`);
  });
});

describe("useDevicePreviewCss", () => {
  it("obejmuje style dodane i zmienione w trakcie podglądu", async () => {
    renderHook(() => useDevicePreviewCss("mobile"));
    const style = addSheet(".r { font-size: 1rem }");
    await waitFor(() => expect(rules(style)).toContain(`.r${ALL} { font-size: 16px; }`));
    // Tak React podmienia treść `<style>{css}</style>`.
    (style.firstChild as Text).data = ".r { font-size: 3rem }";
    await waitFor(() => expect(rules(style)).toContain(`.r${ALL} { font-size: 48px; }`));
  });

  it("na komputerze niczego nie zmienia", async () => {
    renderHook(() => useDevicePreviewCss("desktop"));
    const style = addSheet(".r { font-size: 1rem }");
    await new Promise((resolve) => setTimeout(resolve));
    expect(rules(style)).toEqual([".r { font-size: 1rem; }"]);
  });
});
