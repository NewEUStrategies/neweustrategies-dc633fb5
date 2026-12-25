// @vitest-environment happy-dom
//
// Dwa silniki, jeden wynik: strona z serwera (walker allowlisty) i ta sama
// strona po nawigacji w przeglądarce (DOMPurify) nie mogą się różnić kolorem,
// wyrównaniem ani zachowaniem linku. Każdy przypadek idzie przez OBA silniki.
import { describe, expect, it } from "vitest";
import { linkAddress } from "../content/linkAddress";
import { safeUrl, sanitizeHtml } from "../sanitize";
import { ssrSanitizeHtml } from "../ssrSanitizeHtml";

function both(html: string): string {
  const browser = sanitizeHtml(html);
  expect(ssrSanitizeHtml(html), "serwer = przeglądarka").toBe(browser);
  return browser;
}

const styled = (css: string) => `<p style="${css}">x</p>`;

describe("style treści: kolor, zakreślenie, wyrównanie", () => {
  it.each([
    ["color: #c0392b", "color: #c0392b"],
    ["color: var(--primary)", "color: var(--primary)"],
    ["background-color: #fff59d; color: inherit", "background-color: #fff59d"],
    ["text-align: center", "text-align: center"],
    ["TEXT-ALIGN:RIGHT;COLOR:#ABCDEF", "text-align: right; color: #ABCDEF"],
    ["color:#111;color:#222", "color: #222"],
    ["color:#111;color:url(//zly)", "color: #111"],
    ["position:fixed;text-align:justify;z-index:9", "text-align: justify"],
  ])("%s", (css, expected) => {
    expect(both(styled(css))).toBe(styled(expected));
  });

  it.each([
    "color: url(//zly/px)",
    "background-color: url('javascript:alert(1)')",
    "background: #fff url(//zly/px)",
    "background-image: url(//zly/px)",
    "color: expression(alert(1))",
    "color: var(--x, url(//zly))",
    "color: var(--x, red)",
    "color: var(--x); }",
    "color: #fff !important",
    "color: attr(title)",
    "color: #ggg",
    "co/**/lor: #fff",
    "color: #fff /* x",
    "col\\6f r: #fff",
    "color: \\23 fff",
    "text-align: -moz-center",
    "text-align: center center",
    "behavior: url(x.htc)",
    "-moz-binding: url(//zly)",
    "--x: #fff",
    "position: fixed; inset: 0",
    "color",
    ":",
    "",
  ])("odrzuca %s", (css) => {
    const out = both(styled(css));
    expect(out).not.toMatch(/url|expression|javascript|\\|\/\*|position|!/i);
    if (!/^color: var\(--x\); }$/.test(css)) expect(out).toBe("<p>x</p>");
  });

  it("encje w atrybucie są dekodowane przed sprawdzeniem", () => {
    expect(both(styled("color:&#117;rl(//zly)"))).toBe("<p>x</p>");
    expect(both(styled("color:&#35;fff"))).toBe(styled("color: #fff"));
  });

  it("wartość nie wychodzi z atrybutu", () => {
    expect(both(`<p style='color:#fff"onmouseover="alert(1)'>x</p>`)).toBe("<p>x</p>");
  });
});

describe("linki w treści", () => {
  it("adres spoza serwisu dopełnia się tak samo jak w polach edytora", () => {
    for (const typed of [
      "example.org",
      "www.example.org/a?b#c",
      "żółw.pl",
      "a.pl:8080/x",
      "redakcja@example.org",
      "//example.org/x",
      " https://example.org ",
      "/kontakt",
      "#mapa",
      "?rok=2026",
      "tel:+48123",
    ]) {
      expect(safeUrl(typed, "")).toBe(linkAddress(typed));
    }
  });

  it("sama nazwa albo plik to nie adres spoza serwisu", () => {
    for (const typed of ["jankowalski", "raport.pdf", "dane.zip?wersja=2"]) {
      expect(safeUrl(typed, "")).toBe("");
    }
  });

  it.each([
    // Zestaw dopisywany przez dawny edytor każdemu linkowi.
    [
      '<a href="/analizy/raport" target="_blank" rel="noopener noreferrer nofollow">x</a>',
      '<a href="/analizy/raport">x</a>',
    ],
    // Ten sam zestaw na zewnątrz zostaje: opłacony link może go potrzebować.
    [
      '<a href="https://example.org" target="_blank" rel="noopener noreferrer nofollow">x</a>',
      '<a href="https://example.org" target="_blank" rel="noopener noreferrer nofollow">x</a>',
    ],
    ['<a href="/x" rel="nofollow">x</a>', '<a href="/x" rel="nofollow">x</a>'],
    ['<a href="/x">x</a>', '<a href="/x">x</a>'],
    [
      '<a href="/plik.pdf" target="_blank">x</a>',
      '<a href="/plik.pdf" target="_blank" rel="noopener">x</a>',
    ],
    ['<a href="/x" target="ramka">x</a>', '<a href="/x">x</a>'],
    ['<p target="_blank">x</p>', "<p>x</p>"],
    ['<a href="www.example.org/a">x</a>', '<a href="https://www.example.org/a">x</a>'],
    ['<a href="redakcja@example.org">x</a>', '<a href="mailto:redakcja@example.org">x</a>'],
    ['<a href="podstrona">x</a>', "<a>x</a>"],
    ['<a href="#wnioski">x</a>', '<a href="#wnioski">x</a>'],
    ['<a href="jav&#9;ascript:alert(1)">x</a>', "<a>x</a>"],
    ['<a href="data:text/html,x" target="_blank">x</a>', '<a target="_blank" rel="noopener">x</a>'],
  ])("%s", (html, expected) => {
    expect(both(html)).toBe(expected);
  });
});
