// Podgląd bloku na kanwie: to samo co na stronie, a gdy strona nic by nie
// pokazała - zdanie, które mówi, co z tym zrobić.
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { paragraph } from "@/test/blockCanvas";
import { realT } from "@/test/i18nReal";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { Block, BlockType } from "@/lib/blocks/types";
import { BlockCanvasPreview, CanvasBlocksContext } from "../BlockCanvasPreview";
import { BlockEditorProvider } from "../BlockEditorContext";

const t = realT("pl");
const hint = (type: BlockType) => t("blocks.preview.empty", { name: t(`blocks.types.${type}`) });

const show = (block: Block, document: Block[] = [block]) =>
  renderWithQueryClient(
    <BlockEditorProvider lang="pl">
      <CanvasBlocksContext.Provider value={document}>
        <BlockCanvasPreview block={block} />
      </CanvasBlocksContext.Provider>
    </BlockEditorProvider>,
  );

describe("BlockCanvasPreview", () => {
  it("rysuje blok jak strona i nie przyjmuje kliknięć w jego środku", () => {
    show({ id: "p", type: "progress", data: { label: "Zebrane środki", value: 40, max: 100 } });
    const text = screen.getByText(/Zebrane środki/);
    expect(text.closest("[data-block-preview]")).toHaveAttribute("inert");
    expect(screen.queryByText(hint("progress"))).toBeNull();
  });

  it("pusty blok mówi, że na stronie nic nie widać", () => {
    show({ id: "g", type: "gallery", data: { images: [] } });
    expect(screen.getByText(hint("gallery"))).toBeInTheDocument();
  });

  it("blok bez tekstu, ale z obrazem albo linią, nie jest pusty", () => {
    show({ id: "s", type: "separator", data: {} });
    expect(screen.queryByText(hint("separator"))).toBeNull();
  });

  it("ukryty na stronie blok redaktor nadal widzi", () => {
    show({
      id: "c",
      type: "callout",
      data: { variant: "info", text: "Tajna uwaga" },
      style: { hidden: true },
    });
    expect(screen.getByText("Tajna uwaga")).toBeInTheDocument();
  });

  it("spis treści zna nagłówki całego dokumentu", () => {
    const toc: Block = { id: "toc", type: "toc", data: {} };
    const heading: Block = { id: "h", type: "heading", data: { level: 2, text: "Metodologia" } };
    show(toc, [toc, paragraph("p", "Tekst"), heading]);
    expect(screen.getByRole("link", { name: "Metodologia", hidden: true })).toBeInTheDocument();
  });
});
