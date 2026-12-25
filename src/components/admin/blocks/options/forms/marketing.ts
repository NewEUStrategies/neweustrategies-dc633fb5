// Opcje bloków promujących: banery, karty, cenniki, opinie, liczniki.
import {
  CAROUSEL_INTERVAL_RANGE,
  STATS_COUNTER_DURATION_RANGE,
} from "@/lib/blocks/animationRanges";
import type { BlockField, BlockFieldOption } from "../blockFields";
import { callToAction, columns, overlay } from "./shared";

const LOW: BlockFieldOption = { value: "sm", label: "heightLow" };
const SECTION_HEIGHTS: readonly BlockFieldOption[] = [
  { value: "md", label: "heightMedium" },
  { value: "lg", label: "heightTall" },
  { value: "screen", label: "heightScreen" },
];

const sectionHeight = (defaultHeight: "md" | "lg", options: readonly BlockFieldOption[]) =>
  ({
    type: "select",
    key: "height",
    label: "sectionHeight",
    default: defaultHeight,
    tab: "style",
    options,
  }) as const satisfies BlockField;

const textAlign: BlockField = {
  type: "align",
  key: "align",
  label: "textAlign",
  default: "center",
  options: ["left", "center"],
  tab: "style",
};

export const HERO: readonly BlockField[] = [
  { type: "text", key: "eyebrow", label: "eyebrow" },
  { type: "text", key: "title", label: "title" },
  { type: "textarea", key: "subtitle", label: "subtitle", rows: 3 },
  { type: "image", key: "bgImage", label: "backgroundImage" },
  ...callToAction,
  { type: "text", key: "secondaryLabel", label: "buttonText", group: "secondButton" },
  {
    type: "link",
    key: "secondaryHref",
    label: "buttonLink",
    hint: "linkHint",
    group: "secondButton",
  },
  sectionHeight("md", [LOW, ...SECTION_HEIGHTS]),
  textAlign,
  overlay(40),
];

export const VIDEO_HERO: readonly BlockField[] = [
  { type: "file", key: "src", label: "videoFile", placeholder: "https://…/film.mp4" },
  { type: "image", key: "poster", label: "poster" },
  { type: "text", key: "title", label: "title" },
  { type: "textarea", key: "subtitle", label: "subtitle", rows: 3 },
  ...callToAction,
  { type: "switch", key: "autoplay", label: "autoplay", default: true, group: "playback" },
  { type: "switch", key: "loop", label: "loop", default: true, group: "playback" },
  sectionHeight("lg", SECTION_HEIGHTS),
  textAlign,
  overlay(45),
];

export const BANNER_IMAGE: readonly BlockField[] = [
  { type: "image", key: "image", label: "image" },
  { type: "textarea", key: "alt", label: "alt", hint: "altHint", rows: 2, describes: "image" },
  { type: "text", key: "title", label: "title" },
  { type: "textarea", key: "description", label: "description", rows: 3 },
  ...callToAction,
  { type: "align", key: "position", label: "textPosition", default: "left", tab: "style" },
  {
    type: "select",
    key: "theme",
    label: "textColor",
    segments: true,
    default: "dark",
    tab: "style",
    options: [
      { value: "dark", label: "lightText" },
      { value: "light", label: "darkText" },
    ],
  },
  {
    type: "select",
    key: "aspect",
    label: "aspect",
    default: "21:9",
    tab: "style",
    options: [
      { value: "3:1", label: "aspectStrip" },
      { value: "21:9", label: "aspectCinema" },
      { value: "16:9", label: "aspectWide" },
      { value: "4:3", label: "aspectClassic" },
    ],
  },
  overlay(35),
];

export const CTA_SECTION: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
  { type: "textarea", key: "description", label: "description", rows: 3 },
  ...callToAction,
  {
    type: "select",
    key: "variant",
    label: "variant",
    default: "primary",
    tab: "style",
    options: [
      { value: "primary", label: "colorMain" },
      { value: "muted", label: "colorMuted" },
      { value: "gradient", label: "gradient" },
      { value: "outline", label: "outlined" },
    ],
  },
];

export const ICON_BOX: readonly BlockField[] = [
  { type: "icon", key: "icon", label: "icon" },
  { type: "text", key: "title", label: "title" },
  { type: "textarea", key: "description", label: "description", rows: 3 },
  { type: "link", key: "href", label: "link", hint: "linkHint" },
  {
    type: "text",
    key: "linkLabel",
    label: "linkText",
    when: (data) => Boolean(data.href),
  },
  textAlign,
];

export const FEATURE_GRID: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
  { type: "textarea", key: "subtitle", label: "subtitle", rows: 2 },
  {
    type: "list",
    key: "items",
    label: "features",
    titleKey: "title",
    fields: [
      { type: "icon", key: "icon", label: "icon" },
      { type: "text", key: "title", label: "title" },
      { type: "textarea", key: "description", label: "description", rows: 3 },
      { type: "link", key: "href", label: "link", hint: "linkHint" },
    ],
    create: () => ({ icon: "star", title: "", description: "", href: "" }),
  },
  columns(3),
  {
    type: "select",
    key: "style",
    label: "variant",
    segments: true,
    default: "card",
    tab: "style",
    options: [
      { value: "card", label: "card" },
      { value: "bordered", label: "framed" },
      { value: "minimal", label: "minimal" },
    ],
  },
];

export const PRICING_TABLE: readonly BlockField[] = [
  {
    type: "list",
    key: "plans",
    label: "plans",
    titleKey: "name",
    fields: [
      { type: "text", key: "name", label: "planName" },
      { type: "text", key: "price", label: "price", hint: "priceHint" },
      { type: "text", key: "period", label: "pricePeriod", hint: "pricePeriodHint" },
      { type: "textarea", key: "description", label: "description", rows: 2 },
      { type: "lines", key: "features", label: "planFeatures", hint: "linesHint", rows: 5 },
      { type: "text", key: "ctaLabel", label: "buttonText" },
      { type: "link", key: "ctaHref", label: "buttonLink", hint: "linkHint" },
      { type: "switch", key: "featured", label: "planFeatured", default: false },
    ],
    create: () => ({
      name: "",
      price: "",
      period: "",
      description: "",
      features: [],
      ctaLabel: "",
      ctaHref: "",
      featured: false,
    }),
  },
];

export const TESTIMONIALS: readonly BlockField[] = [
  {
    type: "list",
    key: "items",
    label: "testimonials",
    titleKey: "author",
    fields: [
      { type: "textarea", key: "quote", label: "quoteText" },
      { type: "text", key: "author", label: "personName" },
      { type: "text", key: "role", label: "personRole" },
      { type: "image", key: "avatar", label: "photo" },
      { type: "number", key: "rating", label: "stars", min: 0, max: 5, default: 0 },
    ],
    create: () => ({ quote: "", author: "", role: "", avatar: "", rating: 0 }),
  },
  {
    type: "select",
    key: "layout",
    label: "arrangement",
    segments: true,
    default: "grid",
    tab: "style",
    options: [
      { value: "grid", label: "tiles" },
      { value: "slider", label: "carousel" },
    ],
  },
];

export const TEAM_GRID: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
  {
    type: "list",
    key: "items",
    label: "people",
    titleKey: "name",
    fields: [
      { type: "text", key: "name", label: "personName" },
      { type: "text", key: "role", label: "personRole" },
      { type: "textarea", key: "bio", label: "bio", rows: 3 },
      { type: "image", key: "avatar", label: "photo" },
      { type: "link", key: "href", label: "profileLink", hint: "linkHint" },
      { type: "link", key: "social", label: "socialLink" },
    ],
    create: () => ({ name: "", role: "", bio: "", avatar: "", href: "", social: "" }),
  },
  columns(3),
  {
    type: "select",
    key: "shape",
    label: "photos",
    segments: true,
    default: "circle",
    tab: "style",
    options: [
      { value: "circle", label: "photosRound" },
      { value: "square", label: "photosPortrait" },
    ],
  },
];

export const LOGO_GRID: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
  {
    type: "list",
    key: "items",
    label: "logos",
    titleKey: "alt",
    fields: [
      { type: "image", key: "url", label: "logo" },
      { type: "text", key: "alt", label: "companyName" },
      { type: "link", key: "href", label: "link", hint: "linkHint" },
    ],
    create: () => ({ url: "", alt: "", href: "" }),
  },
  columns(5),
  { type: "switch", key: "grayscale", label: "grayscale", default: true, tab: "style" },
  { type: "switch", key: "bordered", label: "logoFrames", default: false, tab: "style" },
];

export const IMAGE_CAROUSEL: readonly BlockField[] = [
  {
    type: "list",
    key: "items",
    label: "images",
    titleKey: "alt",
    fields: [
      { type: "image", key: "url", label: "image" },
      { type: "textarea", key: "alt", label: "alt", hint: "altHint", rows: 2, describes: "url" },
      { type: "text", key: "caption", label: "caption" },
      { type: "link", key: "href", label: "link", hint: "linkHint" },
    ],
    create: () => ({ url: "", alt: "", caption: "", href: "" }),
  },
  { type: "switch", key: "autoplay", label: "autoSlide", default: false, group: "playback" },
  {
    type: "number",
    key: "interval",
    label: "slideSeconds",
    min: CAROUSEL_INTERVAL_RANGE.min,
    max: CAROUSEL_INTERVAL_RANGE.max,
    default: CAROUSEL_INTERVAL_RANGE.fallback,
    per: 1000,
    step: 0.5,
    precision: 1,
    group: "playback",
    when: (data) => data.autoplay === true,
  },
  {
    type: "select",
    key: "aspect",
    label: "aspect",
    default: "16:9",
    tab: "style",
    options: [
      { value: "21:9", label: "aspectCinema" },
      { value: "16:9", label: "aspectWide" },
      { value: "4:3", label: "aspectClassic" },
      { value: "1:1", label: "aspectSquare" },
    ],
  },
];

export const COMPARE: readonly BlockField[] = [
  { type: "image", key: "before", label: "imageBefore" },
  { type: "text", key: "labelBefore", label: "captionBefore" },
  { type: "image", key: "after", label: "imageAfter" },
  { type: "text", key: "labelAfter", label: "captionAfter" },
];

export const STATS_COUNTER: readonly BlockField[] = [
  {
    type: "list",
    key: "items",
    label: "numbers",
    titleKey: "label",
    fields: [
      { type: "text", key: "value", label: "number", placeholder: "120" },
      { type: "text", key: "suffix", label: "suffix", placeholder: "%" },
      { type: "text", key: "label", label: "description" },
    ],
    create: () => ({ value: "", suffix: "", label: "" }),
  },
  {
    type: "number",
    key: "duration",
    label: "countSeconds",
    min: STATS_COUNTER_DURATION_RANGE.min,
    max: STATS_COUNTER_DURATION_RANGE.max,
    default: STATS_COUNTER_DURATION_RANGE.fallback,
    per: 1000,
    step: 0.1,
    precision: 1,
    tab: "style",
  },
];

export const PROGRESS: readonly BlockField[] = [
  { type: "text", key: "label", label: "label" },
  { type: "number", key: "value", label: "percent", min: 0, max: 100, default: 0 },
  { type: "switch", key: "showValue", label: "showPercent", default: true },
  {
    type: "select",
    key: "color",
    label: "color",
    default: "primary",
    tab: "style",
    options: [
      { value: "primary", label: "colorMain" },
      { value: "success", label: "colorGreen" },
      { value: "warning", label: "colorAmber" },
      { value: "danger", label: "colorRed" },
    ],
  },
];

export const COUNTDOWN: readonly BlockField[] = [
  { type: "date", key: "targetAt", label: "countdownTo", time: true, hint: "siteTimeHint" },
  { type: "text", key: "label", label: "countdownLabel" },
  { type: "text", key: "expiredText", label: "countdownExpired" },
];

const reviewScale = (data: Parameters<NonNullable<BlockField["when"]>>[0]) =>
  Number(data.scale) || 10;

export const REVIEW: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
  { type: "textarea", key: "summary", label: "reviewSummary" },
  {
    type: "select",
    key: "scale",
    label: "reviewScale",
    segments: true,
    default: 10,
    options: [
      { value: 5, name: "0-5" },
      { value: 10, name: "0-10" },
    ],
  },
  {
    type: "list",
    key: "criteria",
    label: "criteria",
    titleKey: "label",
    fields: [
      { type: "text", key: "label", label: "criterion" },
      {
        type: "number",
        key: "score",
        label: "score",
        min: 0,
        max: reviewScale,
        step: 0.5,
        precision: 1,
        default: 0,
      },
    ],
    create: () => ({ label: "", score: 0 }),
  },
  ...callToAction,
];

export const AFFILIATE: readonly BlockField[] = [
  { type: "text", key: "title", label: "productName" },
  { type: "textarea", key: "description", label: "description", rows: 3 },
  { type: "image", key: "image", label: "image" },
  { type: "text", key: "price", label: "price" },
  { type: "text", key: "currency", label: "currency", placeholder: "PLN" },
  { type: "text", key: "store", label: "store" },
  {
    type: "number",
    key: "rating",
    label: "stars",
    min: 0,
    max: 5,
    step: 0.1,
    precision: 1,
    default: 0,
  },
  ...callToAction,
  { type: "switch", key: "sponsored", label: "sponsored", hint: "sponsoredHint", default: true },
];

export const COMPARISON_TABLE: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
];
