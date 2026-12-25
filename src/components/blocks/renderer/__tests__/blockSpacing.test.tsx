// @vitest-environment node
// Odstęp wpisany w opcjach bloku zastępuje zwykły odstęp treści po OBU stronach styku.
//
// Marginesy sąsiadów się zlewają (wygrywa większy), więc blok przed własnym odstępem musi oddać
// swój margines. Arkusz publiczny nie używa `:has()`, dlatego sąsiada oznacza renderer
// (`data-block-spacing="yield"`), a reguły w `styles.css` czytają tylko ten znacznik.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { BlocksRenderer } from "@/components/blocks/BlocksRenderer";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import type { Block, BlockStyle, BlockType } from "@/lib/blocks/types";
import { newBlockId, toJson } from "@/lib/content-model/json";

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());

const text = (html: string, style?: BlockStyle): Block => ({
  id: newBlockId(),
  type: "paragraph",
  data: { html },
  ...(style && { style }),
});
const sample = (type: BlockType): Block => BLOCK_SPECS[type].create();

/** Znaczniki odstępu w kolejności dokumentu: `treść` -> wartość atrybutu. */
function markers(blocks: Block[]): string[] {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <BlocksRenderer doc={{ version: 1, blocks }} lang="pl" />
    </QueryClientProvider>,
  );
  return [...html.matchAll(/data-block-spacing="([^"]*)"/g)].map((m) => m[1] ?? "");
}

describe("odstęp bloku", () => {
  it("bez wartości w opcjach nie zostawia śladu w dokumencie", () => {
    expect(markers([text("a"), text("b"), sample("accordion")])).toEqual([]);
  });

  it("własny odstęp z góry oznacza też blok przed nim", () => {
    expect(markers([text("a"), text("b", { marginTop: 4 }), text("c")])).toEqual(["yield", "top"]);
  });

  it("dwa własne odstępy na jednym styku zostają oba - liczy się większy", () => {
    expect(
      markers([text("a", { marginBottom: 8 }), text("b", { marginTop: 4, marginBottom: 0 })]),
    ).toEqual(["bottom", "top bottom"]);
  });

  it("zero to wartość, a nie brak wartości", () => {
    expect(markers([text("a"), text("b", { marginTop: 0 })])).toEqual(["yield", "top"]);
  });

  it("ukryty blok nie bierze udziału w styku", () => {
    expect(
      markers([text("a"), text("x", { hidden: true, marginTop: 90 }), text("b", { marginTop: 4 })]),
    ).toEqual(["yield", "top"]);
  });

  it("działa też w kontenerze i przed blokiem, którego korzeniem jest komponent", () => {
    const group: Block = {
      ...sample("group"),
      data: { children: toJson([sample("accordion"), text("b", { marginTop: 4 })]) },
    };
    expect(markers([group])).toEqual(["yield", "top"]);
  });

  it("reguły arkusza czytają dokładnie te znaczniki", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const used = new Set(
      [...css.matchAll(/data-block-spacing~="([^"]+)"/g)].map((m) => m[1] ?? ""),
    );
    expect([...used].sort()).toEqual(["bottom", "top", "yield"]);
  });
});
