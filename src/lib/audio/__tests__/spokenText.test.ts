// Tekst nagrania: to, co czytelnik widzi na stronie, w tej samej kolejności.
import { describe, expect, it } from "vitest";
import type { Block, BlockType, Json } from "@/lib/blocks/types";
import { blocksToSpokenText } from "../spokenText";

let id = 0;
const block = (type: BlockType, data: Record<string, Json>, hidden = false): Block => ({
  id: `b${(id += 1)}`,
  type,
  data,
  ...(hidden ? { style: { hidden: true } } : {}),
});
const spoken = (...blocks: Block[]) => blocksToSpokenText({ version: 1, blocks });

describe("blocksToSpokenText", () => {
  it("czyta akapity z HTML-em, bez znaczników i bez rozrywania słów", () => {
    expect(
      spoken(
        block("paragraph", { html: "<p>Unia <strong>Euro</strong>pejska &amp; świat</p>" }),
        block("html", { html: "<ul><li>Jeden</li><li>Dwa</li></ul><style>p{}</style>" }),
      ),
    ).toBe("Unia Europejska & świat. Jeden Dwa.");
  });

  it("nagłówek i pozycja listy dostają kropkę, a zdanie z własną nie", () => {
    expect(
      spoken(
        block("heading", { text: "Wnioski" }),
        block("list", { items: ["Pierwszy", { text: "Drugi?" }] }),
        block("quote", { text: "Koniec.", cite: "Autor" }),
      ),
    ).toBe("Wnioski. Pierwszy. Drugi? Koniec.");
  });

  it("pomija ukryte bloki, przypisy i to, czego nie da się przeczytać", () => {
    expect(
      spoken(
        block("paragraph", { html: "Szkic" }, true),
        block("paragraph", { html: "Teza[fn]Źródło: raport[/fn]" }),
        block("image", { url: "https://example.org/a.png", alt: "Wykres" }),
        block("code", { code: "const a = 1;" }),
      ),
    ).toBe("Teza.");
  });

  it("wchodzi do kontenerów oraz bloków z pozycjami", () => {
    const inner = block("paragraph", { html: "W kolumnie" }) as unknown as Json;
    expect(
      spoken(
        block("columns", { left: [inner], right: [] }),
        block("faq", { items: [{ q: "Pytanie?", a: "Odpowiedź" }] }),
        block("accordion", { items: [{ title: "Sekcja", body: "<p>Treść</p>" }] }),
        block("tabs", { items: [{ label: "Karta", body: "Opis" }] }),
        block("spoiler", { summary: "Więcej", html: "<p>Szczegół</p>" }),
      ),
    ).toBe("W kolumnie. Pytanie? Odpowiedź. Sekcja. Treść. Karta. Opis. Więcej. Szczegół.");
  });

  it("dokument pusty albo uszkodzony daje pusty tekst", () => {
    expect(blocksToSpokenText(null)).toBe("");
    expect(blocksToSpokenText({ version: 1 } as never)).toBe("");
    expect(spoken({ id: "x", type: "paragraph" } as Block)).toBe("");
  });
});
