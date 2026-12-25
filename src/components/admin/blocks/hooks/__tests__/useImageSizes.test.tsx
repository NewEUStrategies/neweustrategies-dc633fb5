// Wymiary obrazów dopisują się po zmianie w dokumencie - nigdy przy samym
// otwarciu wpisu i nigdy jako osobny krok do cofnięcia.
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Block, BlocksDoc } from "@/lib/blocks/types";
import { useImageSizes } from "../useImageSizes";

const measure = vi.hoisted(() => vi.fn());
vi.mock("@/lib/media/measureIntrinsicSize", () => ({ measureIntrinsicSize: measure }));

const image = (id: string, data: Block["data"]): Block => ({ id, type: "image", data });
const doc = (...blocks: Block[]): BlocksDoc => ({ version: 1, blocks });

function setup(start: BlocksDoc, canUndo: boolean) {
  const now = { doc: start };
  const amend = vi.fn((change: (prev: BlocksDoc) => BlocksDoc) => {
    now.doc = change(now.doc);
  });
  const view = renderHook(
    (props: { doc: BlocksDoc; canUndo: boolean }) => useImageSizes({ ...props, amend }),
    { initialProps: { doc: start, canUndo } },
  );
  return { now, amend, ...view };
}

beforeEach(() => {
  measure.mockReset();
  measure.mockResolvedValue({ size: "1200x800" });
});

describe("useImageSizes", () => {
  it("samo otwarcie wpisu niczego nie mierzy ani nie zapisuje", () => {
    const { amend } = setup(doc(image("a", { url: "/a.jpg" })), false);
    expect(measure).not.toHaveBeenCalled();
    expect(amend).not.toHaveBeenCalled();
  });

  it("po zmianie mierzy każdy adres raz i uzupełnia wszystkie jego bloki", async () => {
    const group: Block = {
      id: "g",
      type: "group",
      data: { children: [image("b", { url: "/a.jpg" })] as never },
    };
    const start = doc(image("a", { url: "/a.jpg", alt: "Opis" }), group);
    const { now, rerender } = setup(start, true);
    await waitFor(() => expect(now.doc).not.toBe(start));
    expect(now.doc.blocks[0].data).toMatchObject({ alt: "Opis", width: 1200, height: 800 });
    expect(JSON.stringify(now.doc.blocks[1])).toContain('"width":1200');
    rerender({ doc: now.doc, canUndo: true });
    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("zapisane wymiary zostają, a plik bez rozmiaru niczego nie dopisuje", async () => {
    measure.mockResolvedValue({ size: null });
    const start = doc(
      image("a", { url: "/a.jpg", width: 10, height: 5 }),
      image("b", { url: "/rysunek.svg" }),
    );
    const { now } = setup(start, true);
    await act(async () => {});
    expect(measure.mock.calls).toEqual([["/rysunek.svg"]]);
    expect(now.doc).toBe(start);
  });

  it("po zamknięciu edytora spóźniony pomiar nie rusza dokumentu", async () => {
    let finish: (result: { size: string }) => void = () => {};
    measure.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { amend, unmount } = setup(doc(image("a", { url: "/a.jpg" })), true);
    unmount();
    await act(async () => finish({ size: "1200x800" }));
    expect(amend).not.toHaveBeenCalled();
  });
});
