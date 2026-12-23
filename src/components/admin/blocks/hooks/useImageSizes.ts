// Wymiary plików w blokach obrazu (`width`, `height`): strona rezerwuje z nich
// miejsce, więc tekst nie przeskakuje po wczytaniu obrazu.
//
// Mierzymy dopiero, gdy redaktor coś zmienił. Samo otwarcie wpisu albo
// zaznaczenie obrazu nie może zmieniać dokumentu, a pomiar nie jest krokiem do
// cofnięcia (`amend`).
import { useEffect, useRef } from "react";
import { blocksInOrder } from "@/lib/blocks/nested";
import { mapBlocks } from "@/lib/blocks/tree";
import type { Block, BlocksDoc } from "@/lib/blocks/types";
import { parseIntrinsicSize, type IntrinsicSize } from "@/lib/media/intrinsicSize";
import { measureIntrinsicSize } from "@/lib/media/measureIntrinsicSize";
import type { BlocksHistory } from "./useBlocksHistory";

/** Adres obrazu bez zapisanych wymiarów, inaczej `""`. */
function unmeasuredUrl(block: Block): string {
  const { url, width, height } = block.data ?? {};
  return block.type === "image" && typeof url === "string" && !(width && height) ? url : "";
}

export function useImageSizes({
  doc,
  canUndo,
  amend,
}: Pick<BlocksHistory, "doc" | "canUndo" | "amend">): void {
  // Adres -> wymiary; `undefined` = pomiar trwa albo plik ich nie ma.
  const sizes = useRef(new Map<string, IntrinsicSize | undefined>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!canUndo) return;
    const known = sizes.current;
    const fill = () =>
      amend((prev: BlocksDoc) => {
        const blocks = mapBlocks(prev.blocks, (block) => {
          const size = known.get(unmeasuredUrl(block));
          return size ? { ...block, data: { ...block.data, ...size } } : block;
        });
        return blocks === prev.blocks ? prev : { ...prev, blocks };
      });
    for (const url of new Set(blocksInOrder(doc.blocks).map(unmeasuredUrl))) {
      if (!url) continue;
      if (known.has(url)) {
        if (known.get(url)) fill();
        continue;
      }
      known.set(url, undefined);
      void measureIntrinsicSize(url).then(({ size }) => {
        known.set(url, parseIntrinsicSize(size));
        if (mounted.current) fill();
      });
    }
  }, [doc, canUndo, amend]);
}
