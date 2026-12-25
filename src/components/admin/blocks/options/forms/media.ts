// Opcje obrazów, wideo, dźwięku i plików.
import type { BlockField } from "../blockFields";

const credits: readonly BlockField[] = [
  { type: "text", key: "caption", label: "caption", group: "credits" },
  { type: "text", key: "source", label: "source", group: "credits" },
  { type: "link", key: "sourceUrl", label: "sourceUrl", group: "credits" },
];

const playback: readonly BlockField[] = [
  {
    type: "switch",
    key: "autoplay",
    label: "autoplay",
    hint: "autoplayHint",
    default: false,
    group: "playback",
  },
  { type: "switch", key: "muted", label: "muted", default: false, group: "playback" },
  { type: "switch", key: "loop", label: "loop", default: false, group: "playback" },
];

export const IMAGE: readonly BlockField[] = [
  // Wymiary należą do pliku: nowy plik mierzy `useImageSizes`.
  { type: "image", key: "url", label: "image", clears: ["width", "height"] },
  { type: "textarea", key: "alt", label: "alt", hint: "altHint", rows: 2, describes: "url" },
  { type: "link", key: "href", label: "link", hint: "linkHint" },
  ...credits,
  {
    type: "select",
    key: "size",
    label: "size",
    segments: true,
    default: "full",
    tab: "style",
    options: [
      { value: "small", label: "sizeSmall" },
      { value: "medium", label: "sizeMedium" },
      { value: "full", label: "sizeFull" },
    ],
  },
  {
    type: "align",
    key: "align",
    label: "align",
    default: "center",
    tab: "style",
    // Obraz na całą szerokość nie ma się do czego wyrównać.
    when: (data) => data.size === "small" || data.size === "medium",
  },
  { type: "switch", key: "rounded", label: "rounded", default: true, tab: "style" },
  { type: "switch", key: "shadow", label: "shadow", default: false, tab: "style" },
];

export const VIDEO: readonly BlockField[] = [
  { type: "file", key: "url", label: "videoFile", placeholder: "https://…/film.mp4" },
  { type: "image", key: "poster", label: "poster" },
  { type: "file", key: "captionsUrl", label: "subtitles", placeholder: "https://…/napisy.vtt" },
  ...playback,
  ...credits,
  {
    type: "select",
    key: "aspect",
    label: "aspect",
    default: "16:9",
    tab: "style",
    options: [
      { value: "16:9", label: "aspectWide" },
      { value: "4:3", label: "aspectClassic" },
      { value: "1:1", label: "aspectSquare" },
      { value: "9:16", label: "aspectPortrait" },
    ],
  },
];

export const AUDIO: readonly BlockField[] = [
  { type: "file", key: "url", label: "audioFile", placeholder: "https://…/nagranie.mp3" },
  { type: "image", key: "cover", label: "coverImage" },
  { type: "switch", key: "download", label: "showDownload", default: false },
  ...playback,
  ...credits,
];

export const COVER: readonly BlockField[] = [
  { type: "image", key: "url", label: "backgroundImage" },
  { type: "text", key: "title", label: "title" },
  {
    type: "number",
    key: "overlay",
    label: "overlay",
    min: 0,
    max: 100,
    default: 50,
    tab: "style",
  },
  {
    type: "number",
    key: "minHeight",
    label: "height",
    min: 120,
    max: 800,
    default: 360,
    tab: "style",
  },
];

export const FILE: readonly BlockField[] = [
  { type: "file", key: "url", label: "file", placeholder: "https://…/raport.pdf" },
  { type: "text", key: "label", label: "fileName" },
  { type: "switch", key: "showButton", label: "showDownload", default: true },
];

export const MEDIA_TEXT: readonly BlockField[] = [
  { type: "image", key: "url", label: "image" },
  { type: "textarea", key: "text", label: "text", rows: 8 },
  {
    type: "select",
    key: "mediaPosition",
    label: "imageSide",
    segments: true,
    default: "left",
    tab: "style",
    options: [
      { value: "left", label: "onLeft" },
      { value: "right", label: "onRight" },
    ],
  },
];

export const GALLERY: readonly BlockField[] = [
  {
    type: "list",
    key: "images",
    label: "images",
    titleKey: "alt",
    fields: [
      { type: "image", key: "url", label: "image" },
      { type: "textarea", key: "alt", label: "alt", hint: "altHint", rows: 2, describes: "url" },
    ],
    create: () => ({ url: "", alt: "" }),
  },
];

export const EMBED: readonly BlockField[] = [
  { type: "text", key: "url", label: "embedUrl", hint: "embedHint", placeholder: "https://…" },
];
