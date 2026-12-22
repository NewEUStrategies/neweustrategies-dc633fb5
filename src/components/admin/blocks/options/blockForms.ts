// Opcje każdego bloku w lewym panelu. Lista pól (`BLOCK_FIELDS`) wystarcza prawie
// zawsze; `BLOCK_EDITORS` jest dla bloków, których danych nie da się tak opisać
// (arkusz wykresu, mapa) i dla formularzy jeszcze nieprzeniesionych na pola.
import type { BlockType } from "@/lib/blocks/types";
import { AffiliateBlock } from "../edit/Affiliate";
import { ArchivesBlock } from "../edit/Archives";
import { CalendarBlock } from "../edit/Calendar";
import { CategoriesListBlock } from "../edit/CategoriesList";
import { CompareBlock } from "../edit/Compare";
import { PostAuthorBlock, PostDateBlock, PostExcerptBlock, PostFeaturedImageBlock, PostTermsBlock, PostTitleBlock, SiteLogoBlock, SiteTaglineBlock, SiteTitleBlock } from "../edit/ContextBlocks";
import { BannerImageBlock, ComparisonTableBlock, StepListBlock, VideoHeroBlock } from "../edit/ConversionBlocks";
import { AlertBannerBlock, DividerTextBlock, FeatureGridBlock, LogoGridBlock, TeamGridBlock } from "../edit/DataSocialBlocks";
import { ChartBlock, DataMapBlock } from "../edit/DataVizBlocks";
import { FaqBlock } from "../edit/Faq";
import { LoginOutBlock, MorePostsBlock, PostRatingBlock, PostStatsBlock } from "../edit/FoxizExtraBlocks";
import { AccordionBlock, CountdownBlock, ProgressBlock, TabsBlock } from "../edit/InteractiveBlocks";
import { LatestPostsBlock } from "../edit/LatestPosts";
import { LinkPreviewBlock } from "../edit/LinkPreviewBlock";
import { LiveBlogBlock } from "../edit/LiveBlog";
import { LoginFormBlock } from "../edit/LoginForm";
import { LostPasswordFormBlock } from "../edit/LostPasswordForm";
import { ContactFormBlock, CtaSectionBlock, HeroBlock, ImageCarouselBlock, MapBlock } from "../edit/MarketingBlocks";
import { NavigationBlock, PostNavigationLinkBlock, QueryLoopBlock } from "../edit/NavLoopBlocks";
import { NewsletterBlock } from "../edit/Newsletter";
import { PollBlockEdit } from "../edit/Poll";
import { AuthorBioBlock, RelatedPostsBlock } from "../edit/PostContextBlocks";
import { BreadcrumbsBlock, PostViewsBlock, ReadingTimeBlock, ShareButtonsBlock } from "../edit/PostUtilityBlocks";
import { IconBoxBlock, PricingTableBlock, StatsCounterBlock, TestimonialsBlock, TimelineBlock } from "../edit/PresentationBlocks";
import { ProsConsBlock } from "../edit/ProsCons";
import { RegisterFormBlock } from "../edit/RegisterForm";
import { ResetPasswordFormBlock } from "../edit/ResetPasswordForm";
import { ReviewBlock } from "../edit/Review";
import { SearchBlock } from "../edit/Search";
import { SocialIconsBlock } from "../edit/SocialIcons";
import { SpoilerBlock } from "../edit/Spoiler";
import { TagCloudBlock } from "../edit/TagCloud";
import { TocBlock } from "../edit/Toc";
import { XQuoteBlock } from "../edit/XQuote";
import type { BlockEditor, BlockField } from "./blockFields";
import * as layout from "./forms/layout";
import * as media from "./forms/media";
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
};

export const BLOCK_EDITORS: Partial<Record<BlockType, BlockEditor>> = {
  accordion: AccordionBlock,
  affiliate: AffiliateBlock,
  "alert-banner": AlertBannerBlock,
  archives: ArchivesBlock,
  "author-bio": AuthorBioBlock,
  "banner-image": BannerImageBlock,
  breadcrumbs: BreadcrumbsBlock,
  calendar: CalendarBlock,
  "categories-list": CategoriesListBlock,
  chart: ChartBlock,
  compare: CompareBlock,
  "comparison-table": ComparisonTableBlock,
  "contact-form": ContactFormBlock,
  countdown: CountdownBlock,
  "cta-section": CtaSectionBlock,
  "data-map": DataMapBlock,
  "divider-text": DividerTextBlock,
  faq: FaqBlock,
  "feature-grid": FeatureGridBlock,
  hero: HeroBlock,
  "icon-box": IconBoxBlock,
  "image-carousel": ImageCarouselBlock,
  "latest-posts": LatestPostsBlock,
  "link-preview": LinkPreviewBlock,
  liveblog: LiveBlogBlock,
  "login-form": LoginFormBlock,
  loginout: LoginOutBlock,
  "logo-grid": LogoGridBlock,
  "lost-password-form": LostPasswordFormBlock,
  map: MapBlock,
  "more-posts": MorePostsBlock,
  navigation: NavigationBlock,
  newsletter: NewsletterBlock,
  poll: PollBlockEdit,
  "post-author": PostAuthorBlock,
  "post-date": PostDateBlock,
  "post-excerpt": PostExcerptBlock,
  "post-featured-image": PostFeaturedImageBlock,
  "post-navigation-link": PostNavigationLinkBlock,
  "post-rating": PostRatingBlock,
  "post-stats": PostStatsBlock,
  "post-terms": PostTermsBlock,
  "post-title": PostTitleBlock,
  "post-views": PostViewsBlock,
  "pricing-table": PricingTableBlock,
  progress: ProgressBlock,
  proscons: ProsConsBlock,
  "query-loop": QueryLoopBlock,
  "reading-time": ReadingTimeBlock,
  "register-form": RegisterFormBlock,
  "related-posts": RelatedPostsBlock,
  "reset-password-form": ResetPasswordFormBlock,
  review: ReviewBlock,
  search: SearchBlock,
  "share-buttons": ShareButtonsBlock,
  "site-logo": SiteLogoBlock,
  "site-tagline": SiteTaglineBlock,
  "site-title": SiteTitleBlock,
  "social-icons": SocialIconsBlock,
  spoiler: SpoilerBlock,
  "stats-counter": StatsCounterBlock,
  "step-list": StepListBlock,
  tabs: TabsBlock,
  "tag-cloud": TagCloudBlock,
  "team-grid": TeamGridBlock,
  testimonials: TestimonialsBlock,
  timeline: TimelineBlock,
  toc: TocBlock,
  "video-hero": VideoHeroBlock,
  xquote: XQuoteBlock,
};
