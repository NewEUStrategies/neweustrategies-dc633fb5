// Opcje bloków z treścią układaną: pytania, zakładki, kroki, spisy, wyróżnienia.
import type { BlockField } from "../blockFields";
import { callToAction, horizontalOrVertical } from "./shared";

export const ACCORDION: readonly BlockField[] = [
  {
    type: "list",
    key: "items",
    label: "sections",
    titleKey: "title",
    fields: [
      { type: "text", key: "title", label: "title" },
      { type: "richtext", key: "body", label: "text" },
    ],
    create: () => ({ title: "", body: "" }),
  },
  { type: "switch", key: "allowMultiple", label: "allowMultiple", default: false },
];

export const TABS: readonly BlockField[] = [
  {
    type: "list",
    key: "items",
    label: "tabs",
    titleKey: "label",
    fields: [
      { type: "text", key: "label", label: "title" },
      { type: "richtext", key: "body", label: "text" },
    ],
    create: () => ({ label: "", body: "" }),
  },
  horizontalOrVertical("orientation", "horizontal"),
];

export const FAQ: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
  {
    type: "list",
    key: "items",
    label: "questions",
    titleKey: "q",
    fields: [
      { type: "text", key: "q", label: "question" },
      { type: "textarea", key: "a", label: "answer" },
    ],
    create: () => ({ q: "", a: "" }),
  },
];

export const SPOILER: readonly BlockField[] = [
  { type: "text", key: "summary", label: "summary" },
  { type: "richtext", key: "html", label: "hiddenText", rows: 6 },
  { type: "switch", key: "defaultOpen", label: "defaultOpen", default: false },
];

export const TOC: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
  {
    type: "select",
    key: "maxLevel",
    label: "tocLevels",
    segments: true,
    default: 3,
    options: [
      { value: 2, name: "H2" },
      { value: 3, name: "H2-H3" },
      { value: 4, name: "H2-H4" },
    ],
  },
  { type: "switch", key: "ordered", label: "tocNumbers", default: false, tab: "style" },
  { type: "switch", key: "sticky", label: "tocSticky", default: false, tab: "style" },
  {
    type: "select",
    key: "columns",
    label: "width",
    default: "col-1",
    tab: "style",
    options: [
      { value: "col-1", label: "oneColumn" },
      { value: "col-2", label: "twoColumns" },
      { value: "half", label: "halfWidth" },
    ],
  },
];

export const STEP_LIST: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
  {
    type: "list",
    key: "items",
    label: "steps",
    titleKey: "title",
    fields: [
      { type: "text", key: "title", label: "title" },
      { type: "textarea", key: "description", label: "description" },
    ],
    create: () => ({ title: "", description: "" }),
  },
  horizontalOrVertical("orientation", "vertical"),
  {
    type: "select",
    key: "numberStyle",
    label: "numberStyle",
    segments: true,
    default: "circle",
    tab: "style",
    options: [
      { value: "circle", label: "circle" },
      { value: "square", label: "square" },
      { value: "plain", label: "digitOnly" },
    ],
  },
];

export const TIMELINE: readonly BlockField[] = [
  {
    type: "list",
    key: "items",
    label: "events",
    titleKey: "title",
    fields: [
      { type: "text", key: "date", label: "date", hint: "freeDateHint" },
      { type: "text", key: "title", label: "title" },
      { type: "textarea", key: "description", label: "description" },
    ],
    create: () => ({ date: "", title: "", description: "" }),
  },
];

export const PROS_CONS: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
  { type: "lines", key: "pros", label: "pros", hint: "linesHint", rows: 5 },
  { type: "lines", key: "cons", label: "cons", hint: "linesHint", rows: 5 },
];

export const X_QUOTE: readonly BlockField[] = [
  { type: "textarea", key: "text", label: "shareText" },
  { type: "text", key: "via", label: "xAccount", placeholder: "example" },
  { type: "text", key: "hashtags", label: "hashtags", hint: "hashtagsHint" },
];

export const DIVIDER_TEXT: readonly BlockField[] = [
  { type: "text", key: "text", label: "text" },
  { type: "align", key: "align", label: "align", default: "center", tab: "style" },
  {
    type: "select",
    key: "lineStyle",
    label: "lineStyle",
    segments: true,
    default: "solid",
    tab: "style",
    options: [
      { value: "solid", label: "lineSolid" },
      { value: "dashed", label: "lineDashed" },
      { value: "dotted", label: "lineDotted" },
    ],
  },
];

export const LINK_PREVIEW: readonly BlockField[] = [
  { type: "textarea", key: "intro{Lang}", label: "introText", rows: 2 },
  {
    type: "list",
    key: "items",
    label: "links",
    titleKey: "label{Lang}",
    fields: [
      { type: "text", key: "label{Lang}", label: "linkText" },
      { type: "link", key: "url", label: "link", hint: "linkHint" },
      { type: "image", key: "imageSrc", label: "previewImage", hint: "previewImageHint" },
    ],
    create: () => ({ labelPl: "", labelEn: "", url: "", imageSrc: "" }),
  },
  { type: "switch", key: "preview", label: "showPreview", default: true },
  {
    type: "select",
    key: "layout",
    label: "arrangement",
    segments: true,
    default: "inline",
    tab: "style",
    options: [
      { value: "inline", label: "inSentence" },
      { value: "list", label: "list" },
    ],
  },
];

export const ALERT_BANNER: readonly BlockField[] = [
  {
    type: "select",
    key: "variant",
    label: "kind",
    default: "info",
    options: [
      { value: "info", label: "kindInfo" },
      { value: "success", label: "kindSuccess" },
      { value: "warning", label: "kindWarning" },
      { value: "danger", label: "kindDanger" },
      { value: "neutral", label: "kindNeutral" },
    ],
  },
  { type: "text", key: "title", label: "title" },
  { type: "textarea", key: "message", label: "text" },
  ...callToAction,
  { type: "switch", key: "showIcon", label: "showIcon", default: true, tab: "style" },
  { type: "switch", key: "dismissible", label: "dismissible", default: false, tab: "style" },
];
