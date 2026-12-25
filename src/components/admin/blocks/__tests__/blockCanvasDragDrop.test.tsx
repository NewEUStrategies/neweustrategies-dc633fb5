// Przestawianie bloków przeciąganiem. happy-dom nie liczy układu, więc gestu nie
// da się tu wykonać: prawdziwy `DndContext` stoi w drzewie, a test woła jego
// `onDragEnd` z wynikiem, który policzyłaby biblioteka.
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DndContextProps } from "@dnd-kit/core";
import { container, mountCanvas, paragraph } from "@/test/blockCanvas";

type Drop = { active: { id: string }; over: { id: string } | null };

const dnd = vi.hoisted(() => ({ ends: [] as ((drop: Drop) => void)[] }));

vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      dnd.ends.push(props.onDragEnd as unknown as (drop: Drop) => void);
      return <actual.DndContext {...props} />;
    },
  };
});

/** Kontekst dokumentu rysuje się pierwszy, a kontenera za nim. */
const DOCUMENT = 0;
const CONTAINER = 1;

beforeEach(() => {
  dnd.ends.length = 0;
});

function mount() {
  return mountCanvas([
    paragraph("p1", "alfa"),
    container("g1", [paragraph("c1", "a"), paragraph("c2", "b")]),
    paragraph("p2", "beta"),
  ]);
}

const drop = (level: number, id: string, over: string | null) =>
  act(() => dnd.ends[level]({ active: { id }, over: over === null ? null : { id: over } }));

describe("upuszczenie bloku", () => {
  it.each([
    [DOCUMENT, "p2", "p1", "p2 p1 g1[c1 c2]"],
    [CONTAINER, "c2", "c1", "p1 g1[c2 c1] p2"],
  ])("na poziomie %i przestawia %s na miejsce %s", (level, id, over, outline) => {
    const canvas = mount();
    drop(level, id, over);
    expect(canvas.outline).toBe(outline);
    expect(canvas.writes.map((write) => write.immediate)).toEqual([true]);
  });

  it.each([
    ["na siebie", DOCUMENT, "p1", "p1"],
    ["poza listę", DOCUMENT, "p1", null],
    ["na blok, którego już nie ma", DOCUMENT, "p1", "usunięty"],
    ["kontenera na jego dziecko", DOCUMENT, "g1", "c1"],
    ["dziecka na blok z innego poziomu", CONTAINER, "c1", "p1"],
  ])("%s niczego nie zmienia", (_name, level, id, over) => {
    const canvas = mount();
    drop(level, id, over);
    expect(canvas.writes).toEqual([]);
  });
});
