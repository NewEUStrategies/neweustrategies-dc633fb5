// Opcje układu: kontenery, odstęp, separator i przyciski.
import type { BlockField } from "../blockFields";

const box = (padding: number): readonly BlockField[] => [
  { type: "color", key: "background", label: "background", tab: "style" },
  {
    type: "number",
    key: "padding",
    label: "padding",
    min: 0,
    max: 120,
    default: padding,
    tab: "style",
  },
];

export const GROUP: readonly BlockField[] = [
  {
    type: "select",
    key: "layout",
    label: "layout",
    default: "group",
    options: [
      { value: "group", label: "layoutPlain" },
      { value: "stack", label: "layoutStack" },
      { value: "row", label: "layoutRow" },
      { value: "grid", label: "layoutGrid" },
    ],
    tab: "style",
  },
  ...box(16),
];

export const STACK: readonly BlockField[] = box(0);

export const GRID: readonly BlockField[] = [
  { type: "number", key: "columns", label: "columns", min: 1, max: 6, default: 3, tab: "style" },
  ...box(0),
];

export const SPACER: readonly BlockField[] = [
  {
    type: "number",
    key: "height",
    label: "height",
    min: 4,
    max: 400,
    default: 40,
    tab: "style",
  },
];

export const SEPARATOR: readonly BlockField[] = [
  {
    type: "select",
    key: "variant",
    label: "variant",
    default: "line",
    options: [
      { value: "line", label: "line" },
      { value: "wide", label: "lineFading" },
      { value: "dots", label: "dots" },
    ],
    tab: "style",
  },
];

const BUTTON_STYLE: BlockField = {
  type: "select",
  key: "variant",
  label: "variant",
  default: "default",
  options: [
    { value: "default", label: "buttonFilled" },
    { value: "outline", label: "buttonOutline" },
    { value: "ghost", label: "buttonGhost" },
  ],
};

const BUTTON_CONTENT: readonly BlockField[] = [
  { type: "text", key: "label", label: "buttonText" },
  { type: "link", key: "href", label: "link", hint: "linkHint" },
];

export const BUTTON: readonly BlockField[] = [...BUTTON_CONTENT, { ...BUTTON_STYLE, tab: "style" }];

export const BUTTONS: readonly BlockField[] = [
  {
    type: "list",
    key: "items",
    label: "buttons",
    titleKey: "label",
    fields: [...BUTTON_CONTENT, BUTTON_STYLE],
    create: () => ({ label: "", href: "", variant: "default" }),
  },
  { type: "align", key: "align", label: "align", default: "left", tab: "style" },
];
