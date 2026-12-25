/** Shared by the generator (scripts/generate-icon-chunks.mjs) and the runtime. */

/**
 * First names of chunks 1-3. The split is alphabetical, because neighbours such
 * as `calendar-*` share most of their shapes: a chunk filled by a name hash
 * compressed 12% worse. Stable when other icons are added.
 */
const CHUNK_STARTS = ["co", "la", "sc"];

export function iconChunkIndex(name) {
  return CHUNK_STARTS.filter((start) => name >= start).length;
}

/**
 * Shapes stored as `[index, ...numbers]`: tag, then attributes in the order in
 * which the icon carries them (the order reaches the SVG markup).
 */
export const ICON_SHAPES = [
  ["circle", "cx", "cy", "r"],
  ["rect", "width", "height", "x", "y", "rx"],
  ["rect", "x", "y", "width", "height", "rx"],
  ["line", "x1", "x2", "y1", "y2"],
];
