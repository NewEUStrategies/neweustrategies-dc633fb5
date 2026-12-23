// Opcje bloków tekstowych. Samą treść pisze się w kanwie, więc nie ma jej tutaj.
import type { BlockField } from "../blockFields";

export const HEADING: readonly BlockField[] = [
  {
    type: "select",
    key: "level",
    label: "level",
    hint: "levelHint",
    segments: true,
    default: 2,
    options: [
      { value: 2, label: "h2" },
      { value: 3, label: "h3" },
      { value: 4, label: "h4" },
      { value: 5, label: "h5" },
    ],
  },
  { type: "color", key: "color", label: "color", tab: "style" },
  { type: "switch", key: "inToc", label: "inToc", default: true, tab: "advanced", group: "toc" },
  {
    type: "text",
    key: "anchor",
    label: "anchor",
    hint: "anchorHint",
    tab: "advanced",
    group: "toc",
  },
];

export const LIST: readonly BlockField[] = [
  {
    type: "select",
    key: "ordered",
    label: "listType",
    segments: true,
    default: false,
    options: [
      { value: false, label: "listBullets" },
      { value: true, label: "listNumbers" },
    ],
    // Lista wklejona z Worda pamięta typ przy każdej pozycji.
    clears: ["itemsOrdered"],
  },
  {
    type: "number",
    key: "start",
    label: "listStart",
    min: 0,
    default: 1,
    when: (data) => data.ordered === true,
  },
];

export const QUOTE: readonly BlockField[] = [
  { type: "text", key: "cite", label: "author" },
  {
    type: "select",
    key: "variant",
    label: "variant",
    default: "default",
    tab: "style",
    options: [
      { value: "default", label: "quoteLine" },
      { value: "plain", label: "quoteMark" },
      { value: "card", label: "card" },
      { value: "minimal", label: "minimal" },
    ],
  },
  { type: "palette", key: "colorPalette", label: "color", tab: "style" },
];

export const PULLQUOTE: readonly BlockField[] = [{ type: "text", key: "cite", label: "author" }];

export const CODE: readonly BlockField[] = [
  { type: "text", key: "lang", label: "codeLang", hint: "codeLangHint", placeholder: "ts" },
];

export const CALLOUT: readonly BlockField[] = [
  {
    type: "select",
    key: "variant",
    label: "kind",
    default: "info",
    options: [
      { value: "info", label: "kindInfo" },
      { value: "warning", label: "kindWarning" },
      { value: "success", label: "kindSuccess" },
      { value: "danger", label: "kindDanger" },
    ],
  },
];

export const TABLE: readonly BlockField[] = [
  { type: "switch", key: "header", label: "headerRow", default: false },
];

export const HTML: readonly BlockField[] = [
  { type: "textarea", key: "html", label: "html", hint: "htmlHint", rows: 14, mono: true },
];
