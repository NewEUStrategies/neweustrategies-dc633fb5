// Opcje każdego bloku w lewym panelu. Lista pól (`BLOCK_FIELDS`) wystarcza prawie
// zawsze; `BLOCK_EDITORS` dokłada własną kontrolkę tam, gdzie danych nie da się
// tak opisać: arkusz wykresu, mapa, tabela porównawcza, wybór ankiety.
import type { BlockType } from "@/lib/blocks/types";
import { ChartBlock, DataMapBlock } from "../edit/DataVizBlocks";
import type { BlockEditor, BlockField } from "./blockFields";
import { ComparisonTableEditor } from "./editors/ComparisonTableEditor";
import { LiveBlogEntries } from "./editors/LiveBlogEntries";
import { PollEditor } from "./editors/PollEditor";
import * as community from "./forms/community";
import * as content from "./forms/content";
import * as layout from "./forms/layout";
import * as marketing from "./forms/marketing";
import * as media from "./forms/media";
import * as site from "./forms/site";
import * as text from "./forms/text";

export const BLOCK_FIELDS: Partial<Record<BlockType, readonly BlockField[]>> = {
  heading: text.HEADING,
  list: text.LIST,
  quote: text.QUOTE,
  pullquote: text.PULLQUOTE,
  code: text.CODE,
  callout: text.CALLOUT,
  table: text.TABLE,
  html: text.HTML,

  image: media.IMAGE,
  video: media.VIDEO,
  audio: media.AUDIO,
  cover: media.COVER,
  file: media.FILE,
  "media-text": media.MEDIA_TEXT,
  gallery: media.GALLERY,
  embed: media.EMBED,

  group: layout.GROUP,
  row: layout.STACK,
  stack: layout.STACK,
  grid: layout.GRID,
  spacer: layout.SPACER,
  separator: layout.SEPARATOR,
  button: layout.BUTTON,
  buttons: layout.BUTTONS,

  accordion: content.ACCORDION,
  tabs: content.TABS,
  faq: content.FAQ,
  spoiler: content.SPOILER,
  toc: content.TOC,
  "step-list": content.STEP_LIST,
  timeline: content.TIMELINE,
  proscons: content.PROS_CONS,
  xquote: content.X_QUOTE,
  "divider-text": content.DIVIDER_TEXT,
  "link-preview": content.LINK_PREVIEW,
  "alert-banner": content.ALERT_BANNER,

  hero: marketing.HERO,
  "video-hero": marketing.VIDEO_HERO,
  "banner-image": marketing.BANNER_IMAGE,
  "cta-section": marketing.CTA_SECTION,
  "icon-box": marketing.ICON_BOX,
  "feature-grid": marketing.FEATURE_GRID,
  "pricing-table": marketing.PRICING_TABLE,
  testimonials: marketing.TESTIMONIALS,
  "team-grid": marketing.TEAM_GRID,
  "logo-grid": marketing.LOGO_GRID,
  "image-carousel": marketing.IMAGE_CAROUSEL,
  compare: marketing.COMPARE,
  "stats-counter": marketing.STATS_COUNTER,
  progress: marketing.PROGRESS,
  countdown: marketing.COUNTDOWN,
  review: marketing.REVIEW,
  affiliate: marketing.AFFILIATE,
  "comparison-table": marketing.COMPARISON_TABLE,

  "latest-posts": site.LATEST_POSTS,
  "query-loop": site.QUERY_LOOP,
  "related-posts": site.RELATED_POSTS,
  "more-posts": site.MORE_POSTS,
  "tag-cloud": site.TAG_CLOUD,
  "categories-list": site.TAXONOMY_LIST,
  archives: site.TAXONOMY_LIST,
  calendar: site.CALENDAR,
  navigation: site.NAVIGATION,
  breadcrumbs: site.BREADCRUMBS,
  search: site.SEARCH,
  "share-buttons": site.SHARE_BUTTONS,
  "social-icons": site.SOCIAL_ICONS,
  "post-title": site.TITLE,
  "site-title": site.TITLE,
  "site-logo": site.SITE_LOGO,
  "post-date": site.POST_DATE,
  "post-author": site.POST_AUTHOR,
  "post-excerpt": site.POST_EXCERPT,
  "post-featured-image": site.POST_FEATURED_IMAGE,
  "post-terms": site.POST_TERMS,
  "post-navigation-link": site.POST_NAVIGATION_LINK,
  "reading-time": site.READING_TIME,
  "post-views": site.POST_VIEWS,
  "post-stats": site.POST_STATS,
  "post-rating": site.POST_RATING,
  "author-bio": site.AUTHOR_BIO,
  liveblog: site.LIVEBLOG,

  newsletter: community.NEWSLETTER,
  "contact-form": community.CONTACT_FORM,
  map: community.MAP,
  "login-form": community.LOGIN_FORM,
  "register-form": community.REGISTER_FORM,
  "lost-password-form": community.LOST_PASSWORD_FORM,
  "reset-password-form": community.RESET_PASSWORD_FORM,
  loginout: community.LOGIN_OUT,
};

export const BLOCK_EDITORS: Partial<Record<BlockType, BlockEditor>> = {
  chart: ChartBlock,
  "data-map": DataMapBlock,
  "comparison-table": ComparisonTableEditor,
  poll: PollEditor,
  liveblog: LiveBlogEntries,
};
