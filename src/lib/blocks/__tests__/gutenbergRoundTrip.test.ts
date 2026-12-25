// Widok kodu i schowek obiecują, że wklejenie markupu odtwarza treść. Bramka
// idzie po rejestrze: nowy typ bloku wchodzi do niej sam, bez wpisu na listę.
import { describe, expect, it } from "vitest";
import { blocksToGutenberg, parseGutenberg } from "@/lib/blocks/gutenberg";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import type { Block, BlockStyle, BlockType, Json } from "@/lib/blocks/types";

const TYPES = Object.keys(BLOCK_SPECS) as BlockType[];

/** Identyfikatory są nowe po wklejeniu, na każdym poziomie. */
function withoutIds(value: Json): Json {
  if (Array.isArray(value)) return value.map(withoutIds);
  if (value === null || typeof value !== "object") return value;
  const isBlock = typeof value.type === "string" && value.data !== undefined && "id" in value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !(isBlock && key === "id"))
      .map(([key, item]) => [key, withoutIds(item)]),
  );
}
const comparable = (blocks: Block[]): Json =>
  withoutIds(JSON.parse(JSON.stringify(blocks)) as Json);

const roundTrip = (blocks: Block[]) =>
  parseGutenberg(blocksToGutenberg({ version: 1, blocks })).blocks;

function expectLossless(...blocks: Block[]) {
  expect(comparable(roundTrip(blocks))).toEqual(comparable(blocks));
}

/** Znaki, które potrafią rozbić komentarz, znacznik, encję albo shortcode. */
const AWKWARD = 'R&D "a" <b>x</b> --> a -- b\n[su_box]c[/su_box] &amp; żółć \u00a0 [fn]p[/fn]';

function filled(value: Json, content: string): Json {
  if (typeof value === "string") return content;
  if (typeof value === "number") return value + 7;
  if (typeof value === "boolean") return !value;
  if (Array.isArray(value)) return value.map((item) => filled(item, content));
  if (value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, filled(item, content)]),
  );
}

const block = (type: BlockType, data: Record<string, Json>, style?: BlockStyle): Block => ({
  id: `t-${type}`,
  type,
  data,
  ...(style ? { style } : {}),
});

describe("zapis Gutenberga odtwarza każdy typ bloku", () => {
  it.each(TYPES)("%s z domyślnymi danymi", (type) => {
    expectLossless(BLOCK_SPECS[type].create());
  });

  it.each(TYPES)("%s z wypełnionymi polami i ustawieniami", (type) => {
    const base = BLOCK_SPECS[type].create();
    const style: BlockStyle = { align: "center", marginTop: 12, hidden: true };
    for (const content of ["Zwykły tekst", "https://example.com/plik.jpg?a=1&b=2", AWKWARD]) {
      const data = filled(base.data, content) as Record<string, Json>;
      expectLossless({ ...base, data, style });
    }
  });

  it.each(TYPES)("%s bez danych i z polem spoza rejestru", (type) => {
    expectLossless(block(type, {}), block(type, { obce: { a: [1, null, "x"] } }));
  });

  it("bloki z realną treścią", () => {
    expectLossless(
      block("paragraph", {
        html: 'Zdanie z <a href="/x">linkiem</a> i <strong>akcentem</strong>.',
      }),
      block("paragraph", { html: "<p>Z własnym znacznikiem</p>" }, { hidden: true }),
      block("paragraph", { html: "<p>Pierwszy</p><p>Drugi</p>" }, { align: "right" }),
      block("heading", { level: 3, text: "Tom & <em>Jerry</em>", anchor: "tom", color: "#112233" }),
      block("list", {
        ordered: true,
        items: ["Raz <strong>dwa</strong>", "a & b", "głębiej", "", "powrót"],
        levels: [1, 2, 3, 2, 1],
        itemsOrdered: [true, false, true, false, true],
        start: 4,
      }),
      block("quote", { text: "Wers 1\nWers 2", cite: "Jan", variant: "card", colorPalette: "x" }),
      block("code", { lang: "ts", code: "if (a < b) {\n\treturn `&amp;`;\n}\n" }),
      block("verse", { text: "  Litwo\n    ojczyzno moja" }),
      block("image", {
        url: "/a.jpg?w=1&h=2",
        alt: 'Opis "x"',
        caption: "Podpis",
        href: "/cel",
        source: "Reuters",
        width: 1200,
        align: "left",
      }),
      block("gallery", {
        images: [
          { url: "/a.jpg", alt: "A" },
          { url: "/b.jpg", alt: "", w: 1 },
        ],
      }),
      block("video", { url: "/v.mp4", poster: "/p.jpg", caption: "Film", loop: true }),
      block("audio", { url: "/a.mp3", caption: "Nagranie" }),
      block("file", { url: "/r.pdf", label: "Raport", showButton: false }),
      block("buttons", {
        items: [
          { label: "A", href: "/a", variant: "default" },
          { label: "B", href: "", variant: "ghost" },
        ],
        align: "center",
      }),
      block("table", {
        rows: [
          ["Kraj", "PKB"],
          ["Polska", "5 < 6"],
        ],
        header: true,
        aligns: [],
      }),
      block("html", { html: "<!-- wp:paragraph --><p>x</p><!-- /wp:paragraph -->" }),
      block("html", { html: '<iframe src="https://youtu.be/dQw4w9WgXcQ"></iframe>' }),
      block("spoiler", { summary: "Więcej", html: "<ul><li>a</li></ul>", defaultOpen: true }),
      block("faq", { title: "FAQ", items: [{ q: "Czy?", a: "<p>Tak --> </p>" }] }),
      block("embed", { url: "https://youtu.be/dQw4w9WgXcQ" }),
    );
  });

  it("kontenery z blokami w środku, także w sobie nawzajem", () => {
    const text = (html: string) => ({ ...block("paragraph", { html }), style: { hidden: true } });
    const nest = (...blocks: Block[]) => JSON.parse(JSON.stringify(blocks)) as Json;
    expectLossless(
      block("group", {
        layout: "group",
        background: "#fff",
        padding: 24,
        children: nest(
          text("A"),
          block("group", { children: nest(text("B"), block("faq", { items: [] })), padding: 0 }),
        ),
      }),
      block("columns", {
        left: nest(text("L"), block("columns", { left: nest(text("LL")), right: [] })),
        right: nest(block("quote", { text: "R", cite: "" })),
        ratio: "2:1",
      }),
      block("grid", { children: nest(text("x"), text("y")), columns: 2 }),
    );
  });

  it("w WordPressie markup zostaje czytelny: zwykłe bloki nie niosą naszych dopisków", () => {
    const markup = blocksToGutenberg({
      version: 1,
      blocks: [
        block("paragraph", { html: "Tekst" }),
        block("heading", { level: 2, text: "Tytuł", anchor: "" }),
        block("list", { ordered: false, items: ["a"] }),
        block("quote", { text: "Q", cite: "" }),
        block("image", { url: "/a.jpg", alt: "", caption: "", href: "" }),
        block("button", { label: "K", href: "/k", variant: "default" }),
        block("table", { rows: [["a"]], header: false }),
      ],
    });
    // Tabela czyta się z WordPressa jako kod HTML, więc jako jedyna podaje swój typ.
    expect(markup.match(/"nes":/g)).toHaveLength(1);
    expect(markup).toContain('"nes":{"type":"table"');
  });

  it("wyrównany akapit niesie klasę WordPressa i wraca taki sam", () => {
    const centered = block("paragraph", { html: "<p>Tekst</p>" }, { align: "center" });
    expect(blocksToGutenberg({ version: 1, blocks: [centered] })).toContain(
      '<p class="has-text-align-center">Tekst</p>',
    );
    expectLossless(centered, { ...centered, style: { align: "justify" } });
  });

  it("treść poprawiona ręcznie w skopiowanym kodzie wygrywa z zapisem ustawień", () => {
    const markup = blocksToGutenberg({
      version: 1,
      blocks: [block("quote", { text: "Stary", cite: "Jan", variant: "card" }, { hidden: true })],
    });
    const [edited] = parseGutenberg(markup.replace("Stary", "Nowy")).blocks;
    expect(edited.data).toEqual({ text: "Nowy", cite: "Jan", variant: "card" });
    expect(edited.style).toEqual({ hidden: true });
  });

  it("obcy albo uszkodzony zapis zostaje kodem HTML, a nie blokiem bez widoku", () => {
    const [foreign] = parseGutenberg('<!-- wp:nes/nie-ma {"data":{"a":1}} /-->').blocks;
    expect(foreign.type).toBe("html");
    expect(foreign.data.html).toContain("nes/nie-ma");
  });
});

describe("dawny zapis widoku kodu nadal się wczytuje", () => {
  it("podwójny znacznik akapitu, przycisk i kod sprzed zmiany formatu", () => {
    const old = [
      "<!-- wp:paragraph -->\n<p><p>Tajne</p></p>\n<!-- /wp:paragraph -->",
      '<!-- wp:buttons -->\n<div class="wp-block-buttons"><div class="wp-block-button"><a class="wp-block-button__link" href="/x">Klik</a></div></div>\n<!-- /wp:buttons -->',
      '<!-- wp:heading {"level":3,"anchor":"a"} -->\n<h3 id="a">A &amp; B</h3>\n<!-- /wp:heading -->',
    ].join("\n\n");
    expect(parseGutenberg(old).blocks.map(({ type, data }) => ({ type, data }))).toEqual([
      { type: "paragraph", data: { html: "Tajne" } },
      { type: "button", data: { label: "Klik", href: "/x", variant: "default" } },
      { type: "heading", data: { level: 3, text: "A & B", anchor: "a" } },
    ]);
  });
});
