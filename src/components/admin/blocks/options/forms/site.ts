// Opcje bloków, które pokazują dane serwisu i bieżącego wpisu.
import { PROFILE_CARD_DEFAULTS } from "@/components/ui/profile-card";
import type { BlockField, BlockFieldOption } from "../blockFields";
import { gridOrList, horizontalOrVertical, listOrDropdown, showCount } from "./shared";

const showImage: BlockField = {
  type: "switch",
  key: "showImage",
  label: "showImage",
  default: true,
  tab: "style",
};
const showExcerpt = (shown: boolean): BlockField => ({
  type: "switch",
  key: "showExcerpt",
  label: "showExcerpt",
  default: shown,
  tab: "style",
});
const heading: BlockField = { type: "text", key: "heading", label: "title" };

export const LATEST_POSTS: readonly BlockField[] = [
  { type: "category", key: "category", label: "category" },
  { type: "number", key: "count", label: "postCount", min: 1, max: 50, default: 5 },
  gridOrList("list"),
  showImage,
  showExcerpt(false),
];

export const QUERY_LOOP: readonly BlockField[] = [
  { type: "category", key: "categorySlug", label: "category" },
  { type: "number", key: "limit", label: "postCount", min: 1, max: 24, default: 6 },
  {
    type: "select",
    key: "orderBy",
    label: "order",
    segments: true,
    default: "date",
    options: [
      { value: "date", label: "orderNewest" },
      { value: "title", label: "orderAlphabet" },
    ],
  },
  gridOrList("grid"),
  showImage,
  showExcerpt(true),
  { type: "switch", key: "showDate", label: "showDate", default: true, tab: "style" },
];

export const RELATED_POSTS: readonly BlockField[] = [
  heading,
  {
    type: "select",
    key: "strategy",
    label: "choosePosts",
    default: "category",
    options: [
      { value: "category", label: "sameCategory" },
      { value: "tag", label: "sameTags" },
      { value: "author", label: "sameAuthor" },
      { value: "latest", label: "newest" },
    ],
  },
  { type: "number", key: "limit", label: "postCount", min: 1, max: 12, default: 3 },
  {
    type: "select",
    key: "layout",
    label: "arrangement",
    segments: true,
    default: "grid",
    tab: "style",
    options: [
      { value: "grid", label: "tiles" },
      { value: "list", label: "list" },
      { value: "compact", label: "titlesOnly" },
    ],
  },
];

export const MORE_POSTS: readonly BlockField[] = [
  heading,
  {
    type: "select",
    key: "strategy",
    label: "choosePosts",
    default: "latest",
    options: [
      { value: "latest", label: "newest" },
      { value: "trending", label: "mostRead" },
      { value: "category", label: "sameCategory" },
    ],
  },
  { type: "number", key: "limit", label: "postCount", min: 2, max: 12, default: 4 },
];

export const TAG_CLOUD: readonly BlockField[] = [
  { type: "number", key: "count", label: "tagCount", min: 1, max: 200, default: 30 },
  showCount,
];

export const TAXONOMY_LIST: readonly BlockField[] = [listOrDropdown, showCount];

export const CALENDAR: readonly BlockField[] = [{ type: "month", key: "month", label: "month" }];

export const NAVIGATION: readonly BlockField[] = [
  { type: "menu", key: "menuKey", label: "menu", hint: "menuHint" },
  horizontalOrVertical("layout", "horizontal"),
];

export const BREADCRUMBS: readonly BlockField[] = [
  { type: "text", key: "separator", label: "separator", default: "/" },
  { type: "switch", key: "showHome", label: "startFromHome", default: true },
];

export const SEARCH: readonly BlockField[] = [
  { type: "text", key: "placeholder", label: "searchPrompt" },
  { type: "text", key: "buttonLabel", label: "buttonText" },
  {
    type: "text",
    key: "action",
    label: "resultsPage",
    hint: "resultsPageHint",
    placeholder: "/search",
    tab: "advanced",
  },
];

const BUTTON_LOOK: readonly BlockFieldOption[] = [
  { value: "filled", label: "buttonFilled" },
  { value: "outline", label: "buttonOutline" },
  { value: "ghost", label: "buttonGhost" },
];

export const SHARE_BUTTONS: readonly BlockField[] = [
  {
    type: "checks",
    key: "networks",
    label: "shareWays",
    default: ["facebook", "x", "linkedin", "copy"],
    options: [
      { value: "facebook", name: "Facebook" },
      { value: "x", name: "X" },
      { value: "linkedin", name: "LinkedIn" },
      { value: "whatsapp", name: "WhatsApp" },
      { value: "telegram", name: "Telegram" },
      { value: "email", name: "E-mail" },
      { value: "copy", label: "copyLink" },
    ],
  },
  {
    type: "select",
    key: "variant",
    label: "buttonStyle",
    default: "filled",
    tab: "style",
    options: BUTTON_LOOK,
  },
];

export const SOCIAL_ICONS: readonly BlockField[] = [
  {
    type: "list",
    key: "items",
    label: "profiles",
    titleKey: "platform",
    fields: [
      {
        type: "select",
        key: "platform",
        label: "service",
        default: "rss",
        options: [
          { value: "facebook", name: "Facebook" },
          { value: "x", name: "X" },
          { value: "instagram", name: "Instagram" },
          { value: "youtube", name: "YouTube" },
          { value: "linkedin", name: "LinkedIn" },
          { value: "spotify", name: "Spotify" },
          { value: "tiktok", name: "TikTok" },
          { value: "github", name: "GitHub" },
          { value: "mail", name: "E-mail" },
          { value: "rss", name: "RSS" },
        ],
      },
      { type: "link", key: "url", label: "address" },
    ],
    create: () => ({ platform: "facebook", url: "" }),
  },
  {
    type: "select",
    key: "size",
    label: "size",
    segments: true,
    default: "md",
    tab: "style",
    options: [
      { value: "sm", label: "sizeSmall" },
      { value: "md", label: "sizeMedium" },
      { value: "lg", label: "sizeLarge" },
    ],
  },
  { type: "align", key: "align", label: "align", default: "left", tab: "style" },
];

const titleLevel: BlockField = {
  type: "select",
  key: "level",
  label: "level",
  hint: "titleLevelHint",
  segments: true,
  default: 1,
  options: [
    { value: 1, name: "H1" },
    { value: 2, name: "H2" },
    { value: 3, name: "H3" },
    { value: 4, name: "H4" },
  ],
};

export const TITLE: readonly BlockField[] = [titleLevel];

export const POST_DATE: readonly BlockField[] = [
  {
    type: "select",
    key: "format",
    label: "dateFormat",
    default: "long",
    options: [
      { value: "long", label: "dateLong" },
      { value: "short", label: "dateShort" },
      { value: "relative", label: "dateRelative" },
    ],
  },
  { type: "switch", key: "showUpdated", label: "showUpdated", default: false },
];

export const POST_AUTHOR: readonly BlockField[] = [
  { type: "switch", key: "showAvatar", label: "showPhoto", default: true },
  { type: "switch", key: "showBio", label: "showBio", default: false },
];

export const POST_EXCERPT: readonly BlockField[] = [
  { type: "switch", key: "showMore", label: "showReadMore", default: false },
];

export const POST_FEATURED_IMAGE: readonly BlockField[] = [
  {
    type: "select",
    key: "aspect",
    label: "aspect",
    default: "16/9",
    options: [
      { value: "16/9", label: "aspectWide" },
      { value: "3/2", label: "aspectPhoto" },
      { value: "4/3", label: "aspectClassic" },
      { value: "1/1", label: "aspectSquare" },
    ],
  },
  { type: "switch", key: "rounded", label: "rounded", default: true },
];

export const POST_TERMS: readonly BlockField[] = [
  {
    type: "select",
    key: "taxonomy",
    label: "whatToShow",
    segments: true,
    default: "categories",
    options: [
      { value: "categories", label: "categories" },
      { value: "tags", label: "tags" },
    ],
  },
];

export const SITE_LOGO: readonly BlockField[] = [
  { type: "number", key: "width", label: "widthPx", min: 32, max: 480, default: 120 },
];

export const POST_NAVIGATION_LINK: readonly BlockField[] = [
  {
    type: "select",
    key: "direction",
    label: "whatToShow",
    segments: true,
    default: "next",
    options: [
      { value: "prev", label: "previousPost" },
      { value: "next", label: "nextPost" },
    ],
  },
  { type: "switch", key: "showTitle", label: "showPostTitle", default: true },
];

export const READING_TIME: readonly BlockField[] = [
  { type: "text", key: "prefix", label: "textBefore" },
  { type: "number", key: "wpm", label: "readingPace", min: 60, max: 600, default: 220 },
];

export const POST_VIEWS: readonly BlockField[] = [
  { type: "text", key: "suffix", label: "textAfter" },
];

export const POST_STATS: readonly BlockField[] = [
  {
    type: "checks",
    key: "items",
    label: "whatToShow",
    default: ["date", "author", "reading"],
    options: [
      { value: "date", label: "date" },
      { value: "author", label: "author" },
      { value: "category", label: "category" },
      { value: "reading", label: "readingTime" },
      { value: "views", label: "views" },
      { value: "comments", label: "comments" },
    ],
  },
  { type: "text", key: "separator", label: "separator", default: "•", tab: "style" },
];

export const POST_RATING: readonly BlockField[] = [
  { type: "text", key: "label", label: "label" },
  {
    type: "select",
    key: "max",
    label: "starCount",
    segments: true,
    default: 5,
    options: [
      { value: 5, name: "5" },
      { value: 10, name: "10" },
    ],
  },
];

export const LIVEBLOG: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
  { type: "switch", key: "reverseChronological", label: "newestFirst", default: true },
  { type: "switch", key: "autoRefresh", label: "liveUpdates", default: true },
];

const inline: BlockField["when"] = (data) => data.authorSource === "inline";
const profile: BlockField["when"] = (data) => data.variant === "profile";

/** Rozmiar karty profilu; te same zakresy przyjmuje `ProfileCard`. */
const cardSize = (
  key: "imageSize" | "overlap" | "cardMaxWidth" | "socialSize",
  label: BlockField["label"],
  min: number,
  max: number,
  defaultSize: number,
): BlockField => ({
  type: "number",
  key,
  label,
  min,
  max,
  default: defaultSize,
  tab: "style",
  group: "profileCard",
  when: profile,
});

export const AUTHOR_BIO: readonly BlockField[] = [
  {
    type: "select",
    key: "authorSource",
    label: "person",
    segments: true,
    default: "existing",
    options: [
      { value: "existing", label: "personFromBase" },
      { value: "inline", label: "personTyped" },
    ],
  },
  {
    type: "person",
    key: "authorId",
    label: "author",
    when: (data) => data.authorSource !== "inline",
  },
  {
    type: "object",
    key: "inlineAuthor",
    label: "person",
    when: inline,
    fields: [
      { type: "text", key: "name", label: "personName" },
      { type: "text", key: "jobTitle", label: "personRole" },
      { type: "text", key: "company", label: "company" },
      { type: "image", key: "avatarUrl", label: "photo" },
      { type: "textarea", key: "bio_{lang}", label: "bio" },
      { type: "text", key: "slug", label: "profileSlug", hint: "profileSlugHint" },
    ],
  },
  {
    type: "object",
    key: "inlineAuthor",
    label: "person",
    group: "contact",
    when: inline,
    fields: [
      { type: "text", key: "contactEmail", label: "email" },
      { type: "text", key: "phone", label: "phone" },
      { type: "link", key: "websiteUrl", label: "website" },
      { type: "link", key: "xUrl", label: "xProfile" },
      { type: "link", key: "linkedinUrl", label: "linkedinProfile" },
      { type: "link", key: "facebookUrl", label: "facebookProfile" },
      { type: "link", key: "instagramUrl", label: "instagramProfile" },
      { type: "link", key: "spotifyUrl", label: "spotifyProfile" },
      {
        type: "list",
        key: "customSocials",
        label: "otherLinks",
        titleKey: "label",
        fields: [
          { type: "text", key: "label", label: "name" },
          { type: "link", key: "url", label: "address" },
          { type: "image", key: "iconUrl", label: "icon" },
        ],
        create: () => ({ label: "", url: "", iconUrl: "" }),
      },
    ],
  },
  {
    type: "select",
    key: "variant",
    label: "look",
    default: "card",
    tab: "style",
    options: [
      { value: "card", label: "card" },
      { value: "split", label: "authorSplit" },
      { value: "inline", label: "authorInline" },
      { value: "minimal", label: "minimal" },
      { value: "profile", label: "authorProfile" },
    ],
  },
  { type: "switch", key: "showAvatar", label: "showPhoto", default: true, tab: "style" },
  { type: "switch", key: "showSocial", label: "showSocial", default: true, tab: "style" },
  { type: "switch", key: "showPostsCount", label: "showPostCount", default: true, tab: "style" },
  cardSize("imageSize", "photoSize", 200, 720, PROFILE_CARD_DEFAULTS.imageSize),
  cardSize("overlap", "photoOverlap", 0, 200, PROFILE_CARD_DEFAULTS.overlap),
  cardSize("cardMaxWidth", "cardWidth", 480, 1600, PROFILE_CARD_DEFAULTS.maxWidth),
  cardSize("socialSize", "socialSize", 28, 72, PROFILE_CARD_DEFAULTS.socialSize),
  {
    type: "select",
    key: "socialStyle",
    label: "socialLook",
    segments: true,
    default: PROFILE_CARD_DEFAULTS.socialStyle,
    options: [
      { value: "solid", label: "buttonFilled" },
      { value: "outline", label: "buttonOutline" },
    ],
    tab: "style",
    group: "profileCard",
    when: profile,
  },
  {
    type: "select",
    key: "shadow",
    label: "shadow",
    default: PROFILE_CARD_DEFAULTS.shadow,
    options: [
      { value: "none", label: "none" },
      { value: "sm", label: "sizeSmall" },
      { value: "md", label: "sizeMedium" },
      { value: "lg", label: "sizeLarge" },
      { value: "xl", label: "sizeHuge" },
    ],
    tab: "style",
    group: "profileCard",
    when: profile,
  },
  {
    type: "align",
    key: "mobileAlign",
    label: "phoneAlign",
    default: PROFILE_CARD_DEFAULTS.align,
    options: ["left", "center"],
    tab: "style",
    group: "profileCard",
    when: profile,
  },
  {
    type: "switch",
    key: "animate",
    label: "animate",
    default: PROFILE_CARD_DEFAULTS.animate,
    tab: "style",
    group: "profileCard",
    when: profile,
  },
];
