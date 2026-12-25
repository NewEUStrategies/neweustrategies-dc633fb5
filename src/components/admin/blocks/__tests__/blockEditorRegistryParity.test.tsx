// Każdy blok z biblioteki da się edytować: pisze się w nim w kanwie albo ma opcje
// po lewej. TypeScript tego nie pilnuje, bo obie mapy są częściowe.
import "../edit/__tests__/blockEditMatrix.shared";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { BLOCK_SPECS, IMPLEMENTED_BLOCKS, RETIRED_BLOCKS } from "@/lib/blocks/registry";
import type { Block, BlockType } from "@/lib/blocks/types";
import { BlockEditRenderer, INLINE_EDITORS, isPreviewedBlock } from "../BlockEditRenderer";
import { BLOCK_EDITORS, BLOCK_FIELDS } from "../options/blockForms";
import { renderEditor } from "../edit/__tests__/blockEditMatrix.shared";

const canvas = (block: Block) => renderEditor(BlockEditRenderer, block).container;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("rejestr bloków a edytor", () => {
  it("bez własnych ustawień jest tylko hasło serwisu - jego treść żyje w ustawieniach strony", () => {
    const uneditable = IMPLEMENTED_BLOCKS.filter(
      (type) =>
        isPreviewedBlock(type) &&
        (BLOCK_FIELDS[type] ?? []).length === 0 &&
        BLOCK_EDITORS[type] === undefined,
    );
    expect(uneditable).toEqual(["site-tagline"]);
  });

  it("nie ma edytora ani formularza dla typu, którego nie da się wstawić", () => {
    const known = new Set<string>([...IMPLEMENTED_BLOCKS, ...RETIRED_BLOCKS]);
    const orphans = [INLINE_EDITORS, BLOCK_FIELDS, BLOCK_EDITORS]
      .flatMap((map) => Object.keys(map))
      .filter((type) => !known.has(type));
    expect(orphans).toEqual([]);
  });

  it.each(RETIRED_BLOCKS)("%s: kanwa mówi, że wycofany blok nie działa na stronie", (type) => {
    expect(canvas(BLOCK_SPECS[type].create())).toHaveTextContent("bez działania na stronie");
  });

  it.each(IMPLEMENTED_BLOCKS)("%s: kanwa rysuje blok, a nie atrapę z nazwą typu", (type) => {
    expect(canvas(BLOCK_SPECS[type].create())).not.toHaveTextContent(`[${type}]`);
  });

  it.each(["typ-z-przyszlosci", "constructor"])("nieznany typ „%s” jest podpisany", (type) => {
    expect(canvas({ id: "x", type: type as BlockType, data: {} })).toHaveTextContent(`[${type}]`);
  });
});
