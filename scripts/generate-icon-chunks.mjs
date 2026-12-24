// Split the existing SVG data registry; never import the lucide barrel.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { ICON_SHAPES, iconChunkIndex } from "../src/lib/icons/iconChunkIndex.js";

const root = new URL("../src/lib/icons/", import.meta.url);
const source = readFileSync(new URL("lucideIconNodes.generated.ts", root), "utf8");
const data = (name) => {
  const line = source.split("\n").find((value) => value.startsWith(`export const ${name}:`));
  if (!line) throw new Error(`Missing icon registry ${name}`);
  return JSON.parse(line.slice(line.indexOf(" = ") + 3, line.lastIndexOf("}") + 1));
};
const nodes = data("LUCIDE_ICON_NODES");
const aliases = data("LUCIDE_ICON_ALIASES");
const chunks = Array.from({ length: 4 }, () => ({}));
/**
 * Chunks carry SVG data only: `unpackIconNode` restores the React index keys at
 * load time. A `<path>` whose only attribute is `d` is stored as the bare path
 * string and a shape from `ICON_SHAPES` as its index and numbers (same markup).
 */
const pack = ([tag, { key: _key, ...attrs }]) => {
  const names = Object.keys(attrs).join();
  if (tag === "path" && names === "d") return attrs.d;
  const shape = ICON_SHAPES.findIndex(([t, ...rest]) => t === tag && rest.join() === names);
  const values = Object.values(attrs);
  return shape >= 0 && values.every((value) => String(Number(value)) === value)
    ? [shape, ...values.map(Number)]
    : [tag, attrs];
};
for (const [name, node] of Object.entries(nodes)) {
  chunks[iconChunkIndex(name)][name] = node.map(pack);
}
for (const [name, canonical] of Object.entries(aliases)) {
  if (nodes[canonical]) chunks[iconChunkIndex(name)][name] = canonical;
}
mkdirSync(new URL("chunks/", root), { recursive: true });
// A module with one parsed string, not a JSON file: Vite turns every key of an
// imported JSON file into a named export, which carried each icon name twice.
chunks.forEach((chunk, index) => {
  const json = JSON.stringify(chunk);
  if (/['\\]/.test(json)) throw new Error("Icon data needs escaping");
  writeFileSync(
    new URL(`chunks/icons-${index}.ts`, root),
    `export default JSON.parse('${json}') as Record<string, unknown>;\n`,
  );
});

writeFileSync(
  new URL("iconNames.generated.json", root),
  `${JSON.stringify(Object.keys(nodes).sort())}\n`,
);
