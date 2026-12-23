// @vitest-environment jsdom
// Odstępy treści z bloków: każdy blok stoi od sąsiadów w odstępie akapitu, a odstępy artykułu
// (akapit, śródtytuł, lista, cytat) nie wchodzą do środka gotowych kart, hero i formularzy.
//
// Testowy DOM nie liczy kaskady, więc reguły wszystkich źródeł (`styles.css`, `ContentAreaStyle`
// z ustawień i arkusz rozmiarów motywu) sprawdzamy na prawdziwym HTML renderera przez `matches`.
// jsdom, bo happy-dom nie zna złożonych selektorów w `:is()`, `:where()` i `:not()`.
import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BlocksRenderer } from "@/components/blocks/BlocksRenderer";
import { ContentAreaStyle } from "@/components/ContentAreaStyle";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import type { Block, BlockType, Json } from "@/lib/blocks/types";
import { newBlockId, toJson } from "@/lib/content-model/json";
import { FONT_SIZES_DEFAULTS, fontSizesToCss } from "@/lib/theme/fontSizes";
import { parseCssRules, specificity, specificityAbove } from "@/test/cssRules";

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());

const text = (html: string): Block => ({ id: newBlockId(), type: "paragraph", data: { html } });
const PHOTO = { url: "https://cdn.example.com/a.jpg", alt: "Zdjęcie" };
/** Pusty blok nie rysuje się na stronie, więc próbki dostają treść. */
const CONTENT = {
  image: PHOTO,
  heading: { text: "Śródtytuł" },
  table: { rows: [["Kraj", "Wynik"]] },
  gallery: { images: [PHOTO] },
  accordion: { items: [{ title: "Pytanie", body: "Odpowiedź" }] },
  buttons: { items: [{ label: "Czytaj", href: "/o-nas", variant: "default" }] },
  hero: { title: "Tytuł", subtitle: "Opis" },
  "cta-section": { title: "Tytuł", description: "Opis" },
  "icon-box": { title: "Tytuł", description: "Opis" },
  faq: { title: "Pytania", items: [{ q: "Pytanie", a: "Odpowiedź" }] },
  "feature-grid": {
    title: "Zalety",
    items: [{ icon: "zap", title: "Tytuł", description: "Opis" }],
  },
} satisfies Partial<Record<BlockType, Json>>;

const sample = (type: BlockType, data: Record<string, Json> = {}): Block => {
  const block = BLOCK_SPECS[type].create();
  const content = type in CONTENT ? CONTENT[type as keyof typeof CONTENT] : {};
  return { ...block, data: { ...block.data, ...content, ...data } };
};

const html = (element: ReactElement): string =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>{element}</QueryClientProvider>,
  );

const RULES = parseCssRules(
  [
    readFileSync("src/styles.css", "utf8"),
    /<style[^>]*>([\s\S]*)<\/style>/.exec(html(<ContentAreaStyle />))?.[1] ?? "",
    fontSizesToCss(FONT_SIZES_DEFAULTS),
  ].join("\n"),
);

function mount(blocks: Block[]): HTMLElement {
  document.body.innerHTML = html(<BlocksRenderer doc={{ version: 1, blocks }} lang="pl" />);
  return document.querySelector<HTMLElement>(".blocks-content")!;
}

/** Wartości podanych własności z reguł treści, które trafiają w element. */
function values(element: Element, ...properties: string[]): string[] {
  return RULES.flatMap((rule) => {
    if (!rule.selectors.some((s) => /blocks-content|cms-flow/.test(s) && element.matches(s))) {
      return [];
    }
    return properties.flatMap((property) => rule.declarations.get(property) ?? []);
  });
}

const positive = (list: string[]) => list.filter((value) => value !== "0" && value !== "0px");
const before = (element: Element) => positive(values(element, "margin-top", "margin-block"));
const after = (element: Element) => positive(values(element, "margin-bottom", "margin-block"));

/** Sąsiednie bloki, między którymi żadna reguła nie stawia odstępu. */
function stuck(parent: Element): string[] {
  const children = [...parent.children];
  return children.slice(1).flatMap((next, i) => {
    const previous = children[i]!;
    return [...after(previous), ...before(next)].length
      ? []
      : [`${name(previous)} + ${name(next)}`];
  });
}
const name = (element: Element) =>
  element.getAttribute("data-block-type") ?? `${element.tagName}.${element.className.slice(0, 40)}`;

describe("odstęp między blokami", () => {
  it.each([
    "image",
    "table",
    "gallery",
    "hero",
    "accordion",
    "buttons",
    "columns",
    "group",
  ] as const)("%s stoi od akapitów w odstępie akapitu", (type) => {
    const root = mount([text("Przed"), sample(type), text("Po")]);
    expect(root.children).toHaveLength(3);
    expect(stuck(root)).toEqual([]);
  });

  it("tekst w kolumnach i w grupie rozdziela ten sam odstęp", () => {
    const children = [text("Pierwszy"), text("Drugi"), sample("image"), text("Trzeci")];
    const root = mount([
      sample("columns", { left: toJson(children), right: toJson(children) }),
      sample("group", { children: toJson(children) }),
    ]);
    const flows = [...root.querySelectorAll(".cms-flow")];
    expect(flows).toHaveLength(3);
    for (const flow of flows) {
      expect(flow.children).toHaveLength(4);
      expect(stuck(flow)).toEqual([]);
    }
  });

  it("wiersz, stos i siatka mają własny odstęp, więc nie dostają drugiego", () => {
    const children = toJson([sample("image"), sample("image")]);
    const root = mount(
      (["row", "stack", "grid"] as const).map((type) => sample(type, { children })),
    );
    for (const box of root.children) {
      expect(box.className).toMatch(/\bgap-/);
      expect(box.className).not.toContain("cms-flow");
      expect(before(box.children[1]!)).toEqual([]);
    }
  });

  it("pierwszy i ostatni blok nie odsuwają treści od krawędzi", () => {
    const root = mount([sample("image"), sample("table")]);
    expect(values(root.firstElementChild!, "margin-top")).toContain("0");
    expect(values(root.lastElementChild!, "margin-bottom")).toContain("0");
  });

  it("odstęp pod śródtytułem należy do śródtytułu", () => {
    const root = mount([sample("heading"), sample("image")]);
    expect(root.firstElementChild!.tagName).toMatch(/^H[2-4]$/);
    expect(values(root.lastElementChild!, "margin-top")).toContain("0");
  });
});

describe("odstępy artykułu w środku bloku", () => {
  const spaced = (root: Element, selector: string) =>
    [...root.querySelectorAll(selector)].filter(
      (element) => [...before(element), ...after(element)].length > 0,
    );

  it.each(["hero", "cta-section", "icon-box", "faq", "feature-grid"] as const)(
    "%s sam rozstawia tytuł i opis",
    (type) => {
      const root = mount([sample(type)]);
      const texts = root.querySelectorAll("h1, h2, h3, h4, p, ul, ol, blockquote");
      expect(texts.length).toBeGreaterThan(0);
      expect(spaced(root, ".cms-composed :is(h1, h2, h3, h4, p, ul, ol, blockquote)")).toEqual([]);
    },
  );

  it("tekst artykułu dalej ma swoje odstępy - także formatowany w gotowym bloku", () => {
    document.body.innerHTML = `<div class="blocks-content">
      <h2>Śródtytuł</h2><p>Akapit</p><ul><li>Punkt</li></ul><blockquote>Cytat</blockquote>
      <div class="cms-block cms-composed"><div class="prose"><h3>Tytuł</h3><p>Akapit</p></div></div>
    </div>`;
    const texts = document.querySelectorAll("h2, h3, p, ul, blockquote");
    expect(spaced(document.body, "h2, h3, p, ul, blockquote")).toHaveLength(texts.length);
  });
});

// REGRESJA: kontrakt list miał większą wagę niż reguła z ustawienia „Listy”, więc pod listą we
// wpisie stało zawsze 0,85em, a lista zagnieżdżona dostawała odstęp listy głównej.
describe("odstęp listy", () => {
  /** Niewarstwowa deklaracja o największej wadze; przy równej wadze - późniejsza. */
  const strongest = (element: Element, ...names: string[]) =>
    RULES.filter(({ context }) => context.length === 0)
      .flatMap(({ selectors, declarations }) =>
        names.flatMap((name) => {
          const value = declarations.get(name);
          return value === undefined
            ? []
            : selectors
                .filter((selector) => element.matches(selector))
                .map((selector) => ({ weight: specificity(selector), value }));
        }),
      )
      .reduce((best, rule) => (specificityAbove(best.weight, rule.weight) ? best : rule)).value;

  const mountLists = () => {
    const root = mount([
      text("Akapit"),
      sample("list", { items: ["Punkt", "Podpunkt"], levels: [1, 2] }),
    ]);
    return root.querySelectorAll(".cms-content-list");
  };

  it("pod listą obowiązuje ustawienie „Listy”", () => {
    const [list] = mountLists();
    expect(strongest(list, "margin-bottom", "margin-block")).toBe(
      "0.85em var(--cms-list-gap, 0.85em)",
    );
    expect(strongest(list, "--cms-list-gap")).toBe("var(--sp-list)");
  });

  it("lista w liście zostaje przy swojej pozycji", () => {
    const [, nested] = mountLists();
    expect(nested.parentElement?.tagName).toBe("LI");
    expect(strongest(nested, "margin-bottom", "margin-block")).toBe("0.4rem 0.15rem");
  });
});
