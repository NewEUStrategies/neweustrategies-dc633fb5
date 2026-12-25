// @vitest-environment jsdom
// Odnośniki w tekście. „Obszar treści” i „Link Color” działały tylko w treści HTML sprzed edytorów:
// we wpisach z obu edytorów wygrywał kolor akcentu, a styl i podkreślenie nie miały reguły.
//
// Testowy DOM nie liczy kaskady, więc arkusz z ustawień sprawdzamy przez `matches` na prawdziwym
// HTML bloków. jsdom, bo happy-dom nie zna złożonych selektorów w `:is()`, `:where()` i `:not()`.
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BlocksRenderer } from "@/components/blocks/BlocksRenderer";
import { ContentAreaStyle } from "@/components/ContentAreaStyle";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import type { Block, BlockType, Json } from "@/lib/blocks/types";
import { defaultPostLayoutSettings, type PostLayoutSettings } from "@/lib/postLayouts";
import { parseCssRules } from "@/test/cssRules";

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());

const html = (element: ReactElement, settings: Partial<PostLayoutSettings> = {}): string => {
  const client = new QueryClient();
  client.setQueryData(["post-layout-settings"], { ...defaultPostLayoutSettings(), ...settings });
  return renderToStaticMarkup(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
};
const rules = (settings?: Partial<PostLayoutSettings>) =>
  parseCssRules(
    /<style[^>]*>([\s\S]*)<\/style>/.exec(html(<ContentAreaStyle />, settings))?.[1] ?? "",
  );

/** Wygląd odnośnika w spoczynku; późniejsza reguła wygrywa, bo waży tyle samo albo więcej. */
function look(link: Element, settings?: Partial<PostLayoutSettings>): Record<string, string> {
  const found: Record<string, string> = {};
  for (const rule of rules(settings)) {
    if (!rule.selectors.some((s) => !s.includes(":hover") && link.matches(s))) continue;
    for (const property of ["color", "font-weight", "font-style", "text-decoration"]) {
      const value = rule.declarations.get(property);
      if (value) found[property] = value;
    }
  }
  return found;
}

const block = (type: BlockType, data: Record<string, Json>): Block => {
  const base = BLOCK_SPECS[type].create();
  return { ...base, data: { ...base.data, ...data } };
};
function article(blocks: Block[]): HTMLElement {
  document.body.innerHTML = `<div class="article-body">${html(
    <BlocksRenderer doc={{ version: 1, blocks }} lang="pl" />,
  )}</div>`;
  return document.body;
}
const page = (inner: string, frame = "article-body"): Element => {
  document.body.innerHTML = `<div class="${frame}">${inner}</div>`;
  return document.querySelector("a")!;
};
const LINK = '<a href="https://example.com">odnośnik</a>';

describe("odnośnik w tekście", () => {
  it.each([
    ["akapit", block("paragraph", { html: `<p>Tekst ${LINK}</p>` })],
    ["lista", block("list", { items: [`Punkt ${LINK}`] })],
    ["blok HTML", block("html", { html: `<p>Tekst ${LINK}</p>` })],
    ["odpowiedź FAQ", block("accordion", { items: [{ title: "Pytanie", body: LINK }] })],
  ])("bloki, %s: kolor, styl i podkreślenie z panelu", (_name, sample) => {
    const link = article([sample]).querySelector('a[href="https://example.com"]')!;
    expect(look(link)).toEqual({
      color: "var(--own-color, var(--pc-link))",
      "font-weight": "var(--gc-link-weight, 600)",
      "font-style": "var(--gc-link-style, inherit)",
      "text-decoration": "var(--gc-link-decoration, underline)",
    });
  });

  it.each([
    ["widget tekstowy", `<div class="cms-elementor-richtext"><p>${LINK}</p></div>`, "article-body"],
    ["odpowiedź akordeonu", `<div class="cms-widget-richtext">${LINK}</div>`, "article-body"],
    ["akapit edytowany w kanwie", `<div class="ProseMirror"><p>${LINK}</p></div>`, "article-body"],
    ["strona główna", `<div class="cms-elementor-richtext">${LINK}</div>`, "home-body"],
  ])("%s wygląda tak samo", (_name, inner, frame) => {
    expect(look(page(inner, frame)).color).toBe("var(--own-color, var(--pc-link))");
  });

  it("we fragmencie z kolorem nadanym w tekście bierze ten kolor i zostaje podkreślony", () => {
    const link = page(
      `<div class="cms-elementor-richtext"><span style="font-weight: 700; color: #fff">${LINK}</span></div>`,
    );
    expect(look(link)).toMatchObject({
      color: "inherit",
      "text-decoration": "var(--gc-link-decoration, underline)",
    });
  });

  it("przycisk, karta, przypis i link poza treścią strony trzymają własny wygląd", () => {
    const body = article([
      block("buttons", { items: [{ label: "Czytaj", href: "/o-nas", variant: "default" }] }),
      block("file", { url: "https://example.com/raport.pdf", label: "Raport" }),
      block("paragraph", { html: "<p>Tekst[fn]Źródło[/fn]</p>" }),
    ]);
    const links = [...body.querySelectorAll("a")];
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const link of links) expect(look(link), link.outerHTML.slice(0, 120)).toEqual({});
    expect(look(page(`<div class="cms-elementor-richtext">${LINK}</div>`, "stopka"))).toEqual({});
  });
});

describe("ustawienia z panelu", () => {
  const link = () => page(`<div class="blocks-content"><p>${LINK}</p></div>`);
  const token = (settings: Partial<PostLayoutSettings>, scope: string, name: string) =>
    rules(settings)
      .filter((rule) => rule.selectors.includes(scope))
      .map((rule) => rule.declarations.get(name))
      .find(Boolean);

  it.each([
    ["normal", "inherit", "inherit"],
    ["bold", "600", "inherit"],
    ["italic", "inherit", "italic"],
    ["bold-italic", "600", "italic"],
  ])("styl „%s”", (hyperlink_style, weight, slant) => {
    expect(look(link(), { hyperlink_style })).toMatchObject({
      "font-weight": `var(--gc-link-weight, ${weight})`,
      "font-style": `var(--gc-link-style, ${slant})`,
    });
  });

  it("podkreślenie da się wyłączyć", () => {
    expect(look(link(), { hyperlink_underline: false })["text-decoration"]).toBe(
      "var(--gc-link-decoration, none)",
    );
  });

  it("własny kolor wygrywa z „Link Color”, a pusty oddaje mu głos w obu trybach", () => {
    expect(token({}, ":root", "--pc-link")).toBe("var(--gc-link, var(--brand))");
    expect(token({}, ".dark", "--pc-link")).toBe("var(--gc-link, var(--brand))");
    const own = { hyperlink_color: "#0a4", hyperlink_color_dark: "#8f8" };
    expect(token(own, ":root", "--pc-link")).toBe("#0a4");
    expect(token(own, ".dark", "--pc-link")).toBe("#8f8");
    expect(token({ hyperlink_color: "#0a4" }, ".dark", "--pc-link")).toBe("#0a4");
  });

  it("wartość, która nie jest kolorem, nie wchodzi do arkusza", () => {
    const bad = { hyperlink_color: "red;} body{display:none", underline_color: "url(x)" };
    expect(token(bad, ":root", "--pc-link")).toBe("var(--gc-link, var(--brand))");
    expect(token(bad, ":root", "--pc-underline")).toBe("currentColor");
  });

  it("pasek przed podpisem obrazu działa także w bloku obrazu", () => {
    const figure = article([
      block("image", { url: "https://cdn.example.com/a.jpg", alt: "Zdjęcie", caption: "Podpis" }),
    ]).querySelector("figcaption")!;
    const border = (settings: Partial<PostLayoutSettings>) =>
      rules(settings).some(
        (rule) =>
          rule.declarations.has("border-left") && rule.selectors.some((s) => figure.matches(s)),
      );
    expect(border({ image_caption_left_border: true })).toBe(true);
    expect(border({ image_caption_left_border: false })).toBe(false);
  });
});
