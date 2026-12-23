// Pola powtarzające się w wielu blokach.
import type { BlockField, OptionTabId } from "../blockFields";

type Placement = Pick<BlockField, "group"> & { tab?: Exclude<OptionTabId, "content"> };

/** Napis i link przycisku; strona rysuje przycisk dopiero, gdy ma oba. */
export const callToAction: readonly BlockField[] = [
  { type: "text", key: "ctaLabel", label: "buttonText", group: "button" },
  { type: "link", key: "ctaHref", label: "buttonLink", hint: "linkHint", group: "button" },
];

/** Przyciemnienie obrazu lub filmu pod tekstem, w procentach. */
export const overlay = (defaultPercent: number): BlockField => ({
  type: "number",
  key: "overlay",
  label: "overlay",
  min: 0,
  max: 90,
  default: defaultPercent,
  tab: "style",
});

/** Liczba kolumn, którą znają siatki kart (2-6). */
export const columns = (defaultColumns: number): BlockField => ({
  type: "number",
  key: "columns",
  label: "columns",
  min: 2,
  max: 6,
  default: defaultColumns,
  tab: "style",
});

export const listOrDropdown: BlockField = {
  type: "select",
  key: "layout",
  label: "arrangement",
  segments: true,
  default: "list",
  options: [
    { value: "list", label: "list" },
    { value: "dropdown", label: "dropdown" },
  ],
};

export const gridOrList = (
  defaultLayout: "grid" | "list",
  placement: Placement = { tab: "style" },
): BlockField => ({
  type: "select",
  key: "layout",
  label: "arrangement",
  segments: true,
  default: defaultLayout,
  options: [
    { value: "grid", label: "tiles" },
    { value: "list", label: "list" },
  ],
  ...placement,
});

export const showCount: BlockField = {
  type: "switch",
  key: "showCount",
  label: "showPostCount",
  default: false,
};

export const horizontalOrVertical = (
  key: "orientation" | "layout",
  defaultValue: "horizontal" | "vertical",
): BlockField => ({
  type: "select",
  key,
  label: "arrangement",
  segments: true,
  default: defaultValue,
  tab: "style",
  options: [
    { value: "horizontal", label: "horizontal" },
    { value: "vertical", label: "vertical" },
  ],
});
