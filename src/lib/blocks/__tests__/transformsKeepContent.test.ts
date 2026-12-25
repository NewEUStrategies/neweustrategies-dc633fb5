// Menu „Przekształć w" proponuje tylko cele, które przyjmą całą treść bloku.
// Bramka idzie po wszystkich parach typów, więc nowy cel wchodzi do niej sam.
import { describe, expect, it } from "vitest";
import { blocksToPlainText } from "@/lib/blocks/clipboard";
import { inlineHtmlToText } from "@/lib/blocks/inlineHtml";
import { getTransformTargets, transformBlock } from "@/lib/blocks/transforms";
import type { Block, BlockType, Json } from "@/lib/blocks/types";

const block = (type: BlockType, data: Record<string, Json>): Block => ({ id: "t", type, data });
const NOTE = '[fn]Zob. <a href="https://x.test/r">raport</a>.[/fn]';
const targets = (type: BlockType, data: Record<string, Json>) =>
  getTransformTargets(block(type, data));
const allText = (blocks: Block[]) => JSON.stringify(blocks.map((item) => item.data));

const SOURCES: Block[] = [
  block("paragraph", { html: "Alfa <strong>beta</strong><br>gamma" }),
  block("heading", { level: 3, text: "Alfa <em>beta</em> gamma", anchor: "alfa" }),
  block("list", { ordered: true, items: ["Alfa", "beta", "gamma"], levels: [1, 2, 1] }),
  block("quote", { text: "Alfa\nbeta", cite: "gamma" }),
  block("pullquote", { text: "Alfa beta", cite: "gamma" }),
  block("callout", { variant: "info", text: "Alfa beta gamma" }),
  block("details", { summary: "Alfa", body: "beta\ngamma" }),
  block("code", { lang: "ts", code: "Alfa beta\ngamma" }),
  block("html", { html: "<h2>Alfa</h2><ul><li>beta</li><li>gamma</li></ul>" }),
];

describe("przekształcenia zachowują treść", () => {
  it.each(SOURCES.map((source) => [source.type, source] as const))(
    "%s: każde słowo trafia do każdego proponowanego celu",
    (_type, source) => {
      for (const to of getTransformTargets(source)) {
        const text = allText(transformBlock(source, to) ?? []);
        for (const word of ["Alfa", "beta", "gamma"]) {
          expect(text, `${source.type} -> ${to}`).toContain(word);
        }
      }
    },
  );

  it("autor cytatu wraca po zmianie na cytat wyróżniony i z powrotem", () => {
    const quote = block("quote", { text: "Słowa", cite: "Jan" });
    const [pull] = transformBlock(quote, "pullquote") ?? [];
    expect(transformBlock(pull, "quote")?.[0].data).toEqual({ text: "Słowa", cite: "Jan" });
  });

  it("przypis przechodzi w całości albo cel nie jest proponowany", () => {
    const source = { html: `Teza${NOTE} dalej` };
    expect(targets("paragraph", source).sort()).toEqual(["heading", "html", "list", "quote"]);
    for (const to of targets("paragraph", source)) {
      expect(allText(transformBlock(block("paragraph", source), to) ?? [])).toContain(
        JSON.stringify(NOTE).slice(1, -1),
      );
    }
    expect(transformBlock(block("paragraph", source), "callout")).toBeNull();
  });

  it("przypis w cytacie i przy autorze nie traci linku po zmianie na akapit", () => {
    const quote = block("quote", { text: `Słowa${NOTE}`, cite: `Jan${NOTE}` });
    expect(transformBlock(quote, "paragraph")?.[0].data.html).toBe(`Słowa${NOTE}<br>Jan${NOTE}`);
    expect(getTransformTargets(quote)).not.toContain("pullquote");
  });

  it("blok z linkiem albo wzmianką firmy nie proponuje pól zwykłego tekstu", () => {
    const link = { html: '<a href="/raport">Raport</a>' };
    expect(targets("paragraph", link).sort()).toEqual(["heading", "html", "list"]);
    const mention = {
      html: '<span data-nes-entity="e1" data-nes-entity-kind="company">NES</span>',
    };
    expect(targets("paragraph", { html: "Raport" })).toContain("callout");
    expect(targets("paragraph", mention)).not.toContain("callout");
    expect(allText(transformBlock(block("paragraph", mention), "heading") ?? [])).toContain("e1");
  });

  it("kod HTML z tabelą, obrazem albo ramką zostaje kodem HTML", () => {
    for (const html of ["<table><tr><td>a</td></tr></table>", '<p>a</p><img src="/a.jpg">']) {
      expect(targets("html", { html })).toEqual([]);
    }
  });

  it("lista i nagłówek zamienione na kod HTML zachowują poziomy, numerację i kotwicę", () => {
    const list = block("list", {
      ordered: true,
      items: ["a", "b", "c"],
      levels: [1, 2, 1],
      itemsOrdered: [true, false, true],
      start: 3,
    });
    const [html] = transformBlock(list, "html") ?? [];
    expect(html.data.html).toBe('<ol start="3"><li>a<ul><li>b</li></ul></li><li>c</li></ol>');
    expect(transformBlock(html, "list")?.[0].data).toEqual(list.data);
    const heading = block("heading", { level: 3, text: "Tytuł", anchor: "tytul" });
    expect(transformBlock(heading, "html")?.[0].data.html).toBe('<h3 id="tytul">Tytuł</h3>');
  });
});

describe("nierówność w tekście nie jest znacznikiem", () => {
  const text = "Wzrost < 5% i spadek > 3%";

  it("przechodzi przez przekształcenia, schowek i podglądy tekstu", () => {
    const quote = block("quote", { text, cite: "" });
    expect(transformBlock(quote, "callout")?.[0].data.text).toBe(text);
    expect(blocksToPlainText([quote])).toBe(`"${text}"`);
    expect(inlineHtmlToText(text)).toBe(text);
  });
});
