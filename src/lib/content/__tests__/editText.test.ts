// Punktowe zmiany treści: link, adres, zdanie - w każdym edytorze.
import { describe, expect, it } from "vitest";
import type { BlocksDoc } from "@/lib/blocks/types";
import type { BuilderDocument } from "@/lib/builder/types";
import {
  editDocText,
  linkableTexts,
  linkPhrase,
  replaceHref,
  replaceText,
  richTexts,
} from "../editText";
import { findText } from "../textRange";

const body = (html: string) =>
  Object.assign(document.createElement("section"), { innerHTML: html });

describe("findText", () => {
  it("znajduje zdanie pocięte znacznikami, twardą spacją i miękkim łącznikiem", () => {
    const root = body("<p>Wstęp. Rada <b>przy\u00adjęła</b>\u00a0plan\n  obrony. Koniec.</p>");
    expect(findText(root, "Rada przyjęła plan obrony.")?.toString()).toBe(
      "Rada przy\u00adjęła\u00a0plan\n  obrony.",
    );
  });

  it("akapity nie zlewają się w jedno słowo, a urwany cytat z analizy pasuje początkiem", () => {
    const root = body("<p>Ala.</p><p>Kot ma dom.</p>");
    expect(findText(root, "Ala. Kot")).not.toBeNull();
    expect(findText(root, "Kot ma…")?.toString()).toBe("Kot ma");
    expect(findText(root, "AlaKot")).toBeNull();
  });

  it("woli dokładną wielkość liter, ale bez niej też znajduje", () => {
    const root = body("<p>nato i NATO</p>");
    expect(findText(root, "NATO")?.startOffset).toBe(7);
    expect(findText(root, "Nato")?.startOffset).toBe(0);
  });

  it("pominięte miejsce przerywa dopasowanie", () => {
    const root = body('<p>plan <a href="/x">obrony</a> Europy</p>');
    expect(findText(root, "plan obrony", { skip: "a" })).toBeNull();
    expect(findText(root, "obrony", { skip: "a" })).toBeNull();
    expect(findText(root, "Europy", { skip: "a" })).not.toBeNull();
  });
});

describe("linkPhrase", () => {
  it("stawia link na słowach i zachowuje formatowanie", () => {
    expect(linkPhrase("budżet obronny", "/a")("<p>Nowy budżet <em>obronny</em> UE.</p>")).toBe(
      '<p>Nowy <a href="/a">budżet <em>obronny</em></a> UE.</p>',
    );
  });

  it("omija nagłówek i istniejący link, bierze następne wystąpienie", () => {
    expect(linkPhrase("NATO", "/a")('<h2>NATO</h2><p><a href="/b">NATO</a> i NATO</p>')).toBe(
      '<h2>NATO</h2><p><a href="/b">NATO</a> i <a href="/a">NATO</a></p>',
    );
  });

  it("nie łączy słów z dwóch akapitów", () => {
    expect(linkPhrase("plan obrony", "/a")("<p>plan</p><p>obrony</p>")).toBeNull();
  });

  it("adres trafia do atrybutu, nie do znaczników", () => {
    expect(linkPhrase("plan", '/a"><img src=x>')("<p>plan</p>")).toBe(
      '<p><a href="/a&quot;><img src=x>">plan</a></p>',
    );
  });
});

describe("replaceHref i replaceText", () => {
  it("zmienia adres każdego takiego linku", () => {
    expect(
      replaceHref(
        "/stary",
        "/nowy",
      )('<a href="/stary">a</a> <a href="/stary">b</a> <a href="/c">c</a>'),
    ).toBe('<a href="/nowy">a</a> <a href="/nowy">b</a> <a href="/c">c</a>');
    expect(replaceHref("/brak", "/nowy")('<a href="/c">c</a>')).toBeNull();
  });

  it("podmienia zdanie jako tekst, nie jako HTML", () => {
    expect(replaceText("Zdanie długie.", "A < B.")("<p>Raz. Zdanie długie. Dwa.</p>")).toBe(
      "<p>Raz. A &lt; B. Dwa.</p>",
    );
  });

  it("nie rusza zdania z linkiem albo pogrubieniem", () => {
    expect(replaceText("Zdanie długie.", "Krótkie.")("<p>Zdanie <b>długie</b>.</p>")).toBeNull();
  });
});

describe("editDocText", () => {
  const blocks = {
    version: 1,
    meta: { inlineEntities: { x: { html: "<p>NATO</p>" } } },
    blocks: [
      { id: "1", type: "heading", data: { text: "NATO", level: 2 } },
      { id: "2", type: "list", data: { items: ["Unia", "NATO"] } },
      { id: "3", type: "paragraph", data: { html: "<p>NATO</p>" } },
    ],
  } as unknown as BlocksDoc;

  it("zmienia pierwsze pole z HTML-em, a resztę zostawia tymi samymi obiektami", () => {
    const next = editDocText(blocks, "pl", linkPhrase("NATO", "/a"));
    expect(next?.blocks[1].data.items).toEqual(["Unia", '<a href="/a">NATO</a>']);
    expect(next?.blocks[0]).toBe(blocks.blocks[0]);
    expect(next?.blocks[2]).toBe(blocks.blocks[2]);
    expect(blocks.blocks[1].data.items).toEqual(["Unia", "NATO"]);
  });

  it("bez trafienia zwraca `null`", () => {
    expect(editDocText(blocks, "pl", linkPhrase("Grenlandia", "/a"))).toBeNull();
  });

  it("w builderze zmienia tylko wybrany język i nigdy zwykłego tekstu", () => {
    const doc = {
      version: 1,
      sections: [
        {
          id: "s",
          widgets: [
            {
              id: "w",
              type: "text",
              content: { title_pl: "NATO", html_en: "<p>NATO</p>", html_pl: "<p>NATO</p>" },
              advanced: { note: "<p>NATO</p>" },
            },
          ],
        },
      ],
    } as unknown as BuilderDocument;
    const next = editDocText(doc, "pl", linkPhrase("NATO", "/a"));
    expect(JSON.parse(JSON.stringify(next)).sections[0].widgets[0]).toMatchObject({
      content: {
        title_pl: "NATO",
        html_en: "<p>NATO</p>",
        html_pl: '<p><a href="/a">NATO</a></p>',
      },
      advanced: { note: "<p>NATO</p>" },
    });
    expect(richTexts(doc, "en")).toEqual(["<p>NATO</p>"]);
  });
});

it("linkableTexts: bez nagłówków i tekstu istniejących linków", () => {
  expect(linkableTexts('<h2>Tytuł</h2><p>Plan <a href="/x">obrony</a> Europy</p>')).toEqual([
    "Plan ",
    " Europy",
  ]);
});
