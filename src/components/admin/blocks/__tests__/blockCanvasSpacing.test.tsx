// @vitest-environment jsdom
// Odstępy i wyrównanie bloków na kanwie CMS Gutenberg = odstępy i wyrównanie na stronie.
//
// REGRESJE. (1) Wiersz kanwy dokładał własne 16 px, a „+” następne 22 px, więc 82 ze 101 typów
// bloków stały na kanwie w innej odległości od sąsiada niż we wpisie. (2) Cytat, ramka, tabela,
// kod i kontenery przyjmowały wyrównanie w opcjach, ale kanwa go nie rysowała.
//
// Odległości w pikselach zmierzono w Chromium. Tu pilnujemy tego, od czego zależą: tych samych
// klas na elemencie bloku, drogi bez dopełnień (marginesy zlewają się przez nią tak, jak we
// wpisie) i reguł, które na kanwie zastępują reguły sąsiedztwa ze strony.
import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { BlocksRenderer } from "@/components/blocks/BlocksRenderer";
import { blockAlignments } from "@/lib/blocks/alignment";
import { containerLists, withChildBlocks } from "@/lib/blocks/nested";
import type { Block, BlockType, Json } from "@/lib/blocks/types";
import { cn } from "@/lib/utils";
import { blockRow, container, mountCanvas, paragraph, separator } from "@/test/blockCanvas";
import { parseCssRules } from "@/test/cssRules";
import { INLINE_EDITORS } from "../BlockEditRenderer";

// jsdom nie mierzy elementów, a pola bloków pilnują swojej wysokości.
beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

const ADMIN_CSS = parseCssRules(readFileSync("src/admin-styles.css", "utf8"));

const DATA: Partial<Record<BlockType, Record<string, Json>>> = {
  paragraph: { html: "<p>Tekst</p>" },
  heading: { text: "Tekst", level: 2 },
  list: { items: ["Tekst"] },
  table: { rows: [["Tekst"]] },
  code: { code: "Tekst" },
  details: { summary: "Tekst", body: "Tekst" },
  columns: { count: 2 },
};
const sample = (type: BlockType, style?: Block["style"]): Block => {
  const block: Block = {
    id: "b",
    type,
    data: DATA[type] ?? { text: "Tekst", cite: "Podpis" },
    style,
  };
  return containerLists(type).reduce(
    (parent, list) => withChildBlocks(parent, list, [paragraph(`${list}-1`, "Tekst")]),
    block,
  );
};

/** Bloki, które redaktor pisze wprost na kanwie, a strona rysuje własnym kodem. */
const TYPES = (Object.keys(INLINE_EDITORS) as BlockType[]).filter(
  (type) => !["read-more", "page-break", "spacer"].includes(type),
);

/** Klasy, od których zależy odległość bloku od sąsiadów i jego wyrównanie. */
const PLACE =
  /^(?:cms-(?:block|composed)$|-?m[ytblr]?-|mx-auto|text-(?:center|right|justify)|w-full|max-w-\dxl)/;
/** `cn`: z klas, które się wykluczają (`text-center text-right`), zostaje ta, która działa. */
const place = (el: Element | null | undefined) =>
  cn(el?.className)
    .split(" ")
    .filter((name) => PLACE.test(name))
    .sort();

const onPage = (block: Block) => {
  const { container: page, unmount } = render(
    <BlocksRenderer doc={{ version: 1, blocks: [block] }} lang="pl" />,
  );
  const found = place(page.querySelector(".blocks-content")?.firstElementChild);
  unmount();
  return found;
};
/** Element bloku na kanwie - ten, którego marginesy zlewają się z marginesami sąsiadów. */
const root = (id: string) => blockRow(id).querySelector(":scope > div > div > *");

describe("element bloku na kanwie", () => {
  it.each(TYPES)("%s: te same klasy odstępu co na stronie", (type) => {
    const page = onPage(sample(type));
    mountCanvas([sample(type)]);
    // Akapit nosi klasy na opakowaniu tekstu, poziom niżej.
    const canvas = root("b");
    expect(place(canvas)).toEqual(page);
  });

  it.each(TYPES.filter((type) => blockAlignments(type).length > 0))(
    "%s: wyrównanie z opcji widać na kanwie",
    (type) => {
      for (const align of blockAlignments(type)) {
        const page = onPage(sample(type, { align }));
        const view = mountCanvas([{ ...sample(type, { align }), id: `b-${align}` }]);
        expect(view.blocks).toHaveLength(1);
        expect(place(root(`b-${align}`)), align).toEqual(page);
      }
    },
  );

  it("droga od wiersza do bloku nie zatrzymuje marginesów", () => {
    mountCanvas([sample("quote"), container("g", [sample("callout")])]);
    const stops = /^(?:p[ytb]?-|m[ytb]?-|border|overflow-|flow-root|(?:inline-)?(?:flex|grid)$)/;
    for (const id of ["b", "g"]) {
      for (let el = root(id)?.parentElement; el; el = el.parentElement) {
        if (el.matches("[data-block-flow]")) break;
        expect(
          [...el.classList].filter((name) => stops.test(name)),
          el.className,
        ).toEqual([]);
      }
    }
  });

  it("„+” między blokami nie zajmuje miejsca", () => {
    mountCanvas([paragraph("p1", "a"), separator("s")]);
    const strips = document.querySelectorAll("[data-block-canvas] [data-block-inserter]");
    expect(strips.length).toBeGreaterThanOrEqual(3);
    for (const strip of strips) expect(strip).toHaveClass("absolute");
  });
});

describe("odstęp wpisany w opcjach", () => {
  const spaced = (id: string, style: Block["style"]): Block => ({ ...paragraph(id, id), style });
  const wrapper = (id: string) => blockRow(id).parentElement as HTMLElement;

  it("zastępuje margines bloku, a sąsiad oddaje swój", () => {
    mountCanvas([paragraph("a", "a"), spaced("b", { marginTop: 40, marginBottom: 10 })]);
    expect(wrapper("a").dataset.blockSpacing).toBe("yield");
    expect(wrapper("b").dataset.blockSpacing).toBe("top bottom");
    expect(wrapper("b").style.marginTop).toBe("40px");
    expect(wrapper("b").style.marginBottom).toBe("10px");
  });

  it("zero też jest odstępem", () => {
    mountCanvas([paragraph("a", "a"), spaced("b", { marginTop: 0 })]);
    expect(wrapper("a").dataset.blockSpacing).toBe("yield");
    expect(wrapper("b").style.marginTop).toBe("0px");
  });

  it("„+” staje w połowie odstępu, który widać", () => {
    mountCanvas([
      paragraph("a", "a"),
      spaced("b", { marginTop: 40, marginBottom: 10 }),
      spaced("c", { marginTop: 60 }),
      paragraph("d", "d"),
    ]);
    const gap = (id: string) => wrapper(id).style.getPropertyValue("--block-gap");
    expect(["a", "b", "c", "d"].map(gap)).toEqual(["40px", "60px", "", ""]);
  });

  it("podgląd bloku nie dolicza odstępu drugi raz", () => {
    mountCanvas([{ ...separator("s"), style: { marginTop: 40, marginBottom: 40 } }]);
    const view = blockRow("s").querySelector("[data-block-preview]");
    expect(view?.querySelector("[data-block-spacing], [style*='margin']")).toBeNull();
  });
});

describe("reguły kanwy", () => {
  /** Reguły odstępu, które trafiają w dany element. */
  const spacing = (el: Element | null, side: "top" | "bottom") =>
    ADMIN_CSS.filter(({ selectors }) =>
      selectors.some(
        (selector) => /data-block-(?:flow|view|type)/.test(selector) && el?.matches(selector),
      ),
    )
      .map(
        ({ declarations }) =>
          declarations.get(`margin-${side}`) ?? declarations.get("margin-block"),
      )
      .filter(Boolean)
      .at(-1);

  it("blok bez własnych odstępów stoi od sąsiadów w odstępie akapitu", () => {
    mountCanvas([paragraph("p", "a"), sample("callout"), paragraph("q", "b")]);
    expect(spacing(root("b"), "top")).toBe("var(--cms-paragraph-spacing)");
    expect(spacing(root("b"), "bottom")).toBe("var(--cms-paragraph-spacing)");
  });

  it("pierwszy, ostatni i stojący pod nagłówkiem nie odsuwają się od krawędzi", () => {
    mountCanvas([
      container("g", [sample("table"), paragraph("p", "a"), { ...sample("code"), id: "k" }]),
    ]);
    expect(spacing(root("b"), "top")).toBe("0");
    expect(spacing(root("k"), "bottom")).toBe("0");
    mountCanvas([
      { ...sample("heading"), id: "h" },
      { ...sample("table"), id: "t" },
    ]);
    expect(spacing(root("t"), "top")).toBe("0");
  });

  it("nagłówek i cytat biorą odstępy z rozmiarów czcionek", () => {
    mountCanvas([paragraph("p", "a"), { ...sample("heading"), id: "h" }, sample("quote")]);
    expect(spacing(root("h"), "top")).toBe("var(--sp-heading-top)");
    expect(spacing(root("h"), "bottom")).toBe("var(--sp-heading-bottom)");
    expect(spacing(root("b"), "top")).toBe("var(--sp-blockquote)");
  });

  it("w rzędzie, stosie i siatce o odległości decyduje kontener", () => {
    const boxes = [sample("callout"), { ...sample("callout"), id: "b2" }];
    for (const type of ["row", "stack", "grid"] as const) {
      mountCanvas([
        container(
          `c-${type}`,
          boxes.map((box) => ({ ...box, id: `${type}-${box.id}` })),
          type,
        ),
      ]);
      expect(spacing(root(`${type}-b2`), "top")).toBeUndefined();
    }
    mountCanvas([container("g", boxes)]);
    expect(spacing(root("b2"), "top")).toBe("var(--cms-paragraph-spacing)");
  });
});
