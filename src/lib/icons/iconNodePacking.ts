// Format of `chunks/icons-N.json` (written by scripts/generate-icon-chunks.mjs):
// each part is the bare path string (a `<path>` whose only attribute is `d`),
// `[shape, ...numbers]` for a shape listed in `ICON_SHAPES`, or a `[tag, attrs]`
// tuple without a React key. This rebuilds exactly the node the chunks used to
// carry: same tags, same attributes in the same order and the index key
// `String(i)` last, so SSR and client SVG markup is unchanged.
import type { IconNode } from "lucide-react";
import { ICON_SHAPES } from "./iconChunkIndex.js";

const SVG_TAGS = ["circle", "ellipse", "g", "line", "path", "polygon", "polyline", "rect"];

/** The icon node stored in a chunk, or `null` when the entry has an unknown shape. */
export function unpackIconNode(value: unknown): IconNode | null {
  if (!Array.isArray(value)) return null;
  const node: IconNode = [];
  for (const [index, part] of value.entries()) {
    const key = String(index);
    if (typeof part === "string") {
      node.push(["path", { d: part, key }]);
      continue;
    }
    if (!Array.isArray(part)) return null;
    const [first, ...numbers] = part;
    const [tag, ...names] = ICON_SHAPES[first] ?? [];
    if (tag !== undefined && names.length === numbers.length) {
      const attrs = Object.fromEntries(names.map((name, i) => [name, String(numbers[i])]));
      node.push([tag, { ...attrs, key }] as IconNode[number]);
    } else if (
      part.length === 2 &&
      SVG_TAGS.includes(first) &&
      part[1] !== null &&
      typeof part[1] === "object"
    ) {
      node.push([first, { ...part[1], key }]);
    } else {
      return null;
    }
  }
  return node;
}
