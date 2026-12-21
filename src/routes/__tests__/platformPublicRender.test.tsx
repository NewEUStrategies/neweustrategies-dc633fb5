import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { postItem, resolvedPost } from "@/test/platform/publicContentFixtures";
import type { ResolvedContent, PageData } from "@/lib/queries/public";
import type { BodyParts } from "@/lib/access/gating";
import type { MeteredUnlock, MeteringSettings } from "@/lib/access/metering";
import type { PostLayoutSettings } from "@/lib/postLayouts";
import type { GiftRedeemReason } from "@/lib/gifting/model";
import type { TocDefaults } from "@/lib/toc/settings";

const h = vi.hoisted(() => ({
  lang: "pl",
  layout: undefined as PostLayoutSettings | undefined,
  toc: {} as TocDefaults,
  allowAds: false,
  clubsEnabled: false,
  session: null as object | null,
  unlocked: null as BodyParts | null,
  password: { body: null as BodyParts | null, verify: vi.fn(), loading: false },
  meterSettings: undefined as MeteringSettings | undefined,
  metered: { body: null, meter: null, settled: false } as MeteredUnlock,
  giftCode: null as string | null,
  gifted: { body: null as BodyParts | null, reason: null as GiftRedeemReason | null },
  props: new Map<string, Record<string, unknown>>(),
  view: vi.fn(),
  unlock: vi.fn(),
  meter: vi.fn(),
  meta: vi.fn(async () => []),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: h.lang } }),
  initReactI18next: { type: "3rdParty", init() {} },
}));
vi.mock("@/lib/i18n/localeRuntime", async (o) => ({
  ...(await o<typeof import("@/lib/i18n/localeRuntime")>()),
  currentLang: () => h.lang,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: vi.fn(async () => ({ data: null, error: null })) },
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: h.session, user: null }) }));
vi.mock("@/hooks/usePostLayoutSettings", async (o) => ({
  ...(await o<typeof import("@/hooks/usePostLayoutSettings")>()),
  usePostLayoutSettings: () => ({ data: h.layout }),
}));
vi.mock("@/hooks/useUnlockedContent", () => ({
  useUnlockedContent: (...args: unknown[]) => {
    h.unlock(...args);
    return h.unlocked;
  },
}));
vi.mock("@/hooks/usePasswordUnlock", () => ({ usePasswordUnlock: () => h.password }));
vi.mock("@/hooks/useRecordPostView", () => ({
  useRecordPostView: (...args: unknown[]) => h.view(...args),
}));
vi.mock("@/hooks/useReadingTimeSettings", async () => ({
  useReadingTimeSettings: () => DEFAULT_READING_TIME_SETTINGS,
}));
vi.mock("@/lib/toc/settings", async (o) => ({
  ...(await o<typeof import("@/lib/toc/settings")>()),
  useTocDefaults: () => h.toc,
}));
vi.mock("@/lib/ads/readingMode", () => ({ useReadingAdBudget: () => () => h.allowAds }));
vi.mock("@/lib/access/metering", async (o) => ({
  ...(await o<typeof import("@/lib/access/metering")>()),
  useMeteringSettings: () => ({ data: h.meterSettings }),
  useMeteredAccess: (...args: unknown[]) => {
    h.meter(...args);
    return h.metered;
  },
}));
vi.mock("@/lib/gifting/hooks", () => ({
  useGiftCodeFromUrl: () => h.giftCode,
  useGiftRedemption: () => h.gifted,
}));
vi.mock("@/lib/seo/request", () => ({ getRequestUrl: () => "https://example.org/analizy/atom" }));
vi.mock("@/lib/customMeta", () => ({ listCustomMetaDefs: () => h.meta() }));

// These leaves have their own renderer suites. Here their actual props and
// placement are the contract: access, locale, attribution and layout must be
// composed consistently by the real catch-all route.
function leaf(name: string, props: Record<string, unknown>) {
  h.props.set(name, props);
  return <div data-testid={name}>{props.children as ReactNode}</div>;
}
vi.mock("@/components/PostLayoutRenderer", () => ({
  PostLayoutRenderer: (p: Record<string, unknown>) => {
    h.props.set("PostLayoutRenderer", p);
    return (
      <>
        <h1>{p.title as string}</h1>
        {p.meta as ReactNode}
        {p.categoryBadges as ReactNode}
        {p.headerActions as ReactNode}
        {p.content as ReactNode}
        {p.sidebar as ReactNode}
        {p.footer as ReactNode}
      </>
    );
  },
}));
vi.mock("@/components/content/ContentRenderer", () => ({
  ContentRenderer: (p: Record<string, unknown>) => {
    h.props.set("ContentRenderer", p);
    return (
      <article data-testid="content" dangerouslySetInnerHTML={{ __html: String(p.html ?? "") }} />
    );
  },
}));
vi.mock("@/components/pages/BuilderPageShell", () => ({
  BuilderPageShell: (p: Record<string, unknown>) => {
    h.props.set("BuilderPageShell", p);
    return (
      <>
        <h1>{p.title as string}</h1>
        {p.children as ReactNode}
        {p.footer as ReactNode}
      </>
    );
  },
}));
vi.mock("@/components/Breadcrumbs", () => ({
  Breadcrumbs: (p: Record<string, unknown>) => leaf("Breadcrumbs", p),
}));
vi.mock("@/components/molecules/PublicNotFound", () => ({
  PublicNotFound: (p: Record<string, unknown>) => leaf("PublicNotFound", p),
}));
vi.mock("@/components/share/FloatingShareBar", () => ({
  FloatingShareBar: (p: Record<string, unknown>) => leaf("FloatingShareBar", p),
}));
vi.mock("@/components/post/PostSidebarRenderer", () => ({
  PostSidebarRenderer: (p: Record<string, unknown>) => leaf("PostSidebarRenderer", p),
}));
vi.mock("@/components/post/AutoLoadNextPost", () => ({
  AutoLoadNextPost: (p: Record<string, unknown>) => leaf("AutoLoadNextPost", p),
}));
vi.mock("@/components/post/CustomMetaList", () => ({
  CustomMetaList: (p: Record<string, unknown>) => leaf("CustomMetaList", p),
}));
vi.mock("@/components/post/PostOverlayMeta", () => ({
  PostOverlayMeta: (p: Record<string, unknown>) => leaf("PostOverlayMeta", p),
}));
vi.mock("@/components/post/CategoryBadges", () => ({
  CategoryBadges: (p: Record<string, unknown>) => leaf("CategoryBadges", p),
}));
vi.mock("@/components/post/SponsoredDisclosure", () => ({
  SponsoredDisclosure: (p: Record<string, unknown>) => leaf("SponsoredDisclosure", p),
}));
vi.mock("@/components/post/SponsoredBadge", () => ({
  SponsoredBadge: (p: Record<string, unknown>) => leaf("SponsoredBadge", p),
}));
vi.mock("@/components/post/PostOrganizationCard", () => ({
  PostOrganizationCard: (p: Record<string, unknown>) => leaf("PostOrganizationCard", p),
}));
vi.mock("@/components/post/RelatedPosts", () => ({
  RelatedPosts: (p: Record<string, unknown>) => leaf("RelatedPosts", p),
}));
vi.mock("@/components/post/RelatedPostsAfterParagraph", () => ({
  RelatedPostsAfterParagraph: (p: Record<string, unknown>) => leaf("RelatedPostsAfterParagraph", p),
}));
vi.mock("@/components/pages/ContactForm", () => ({
  ContactForm: (p: Record<string, unknown>) => leaf("ContactForm", p),
}));
vi.mock("@/components/pages/ArchiveListing", () => ({
  ArchiveListing: (p: Record<string, unknown>) => leaf("ArchiveListing", p),
}));
vi.mock("@/components/Footnotes", () => ({
  FootnotesList: (p: Record<string, unknown>) => leaf("FootnotesList", p),
  FootnoteTooltips: (p: Record<string, unknown>) => leaf("FootnoteTooltips", p),
}));
vi.mock("@/components/molecules/MeterBanner", () => ({
  MeterBanner: (p: Record<string, unknown>) => leaf("MeterBanner", p),
}));
vi.mock("@/components/gifting/GiftArticleButton", () => ({
  GiftArticleButton: (p: Record<string, unknown>) => leaf("GiftArticleButton", p),
}));
vi.mock("@/components/gifting/GiftBanner", () => ({
  GiftBanner: (p: Record<string, unknown>) => leaf("GiftBanner", p),
}));
vi.mock("@/components/seo/GooglePreferredSourceBadge", () => ({
  GooglePreferredSourceBadge: (p: Record<string, unknown>) => leaf("GooglePreferredSourceBadge", p),
}));
vi.mock("@/components/post/CitationBox", () => ({
  CitationBox: (p: Record<string, unknown>) => leaf("CitationBox", p),
}));
vi.mock("@/components/post/PrintBriefHeader", () => ({
  PrintBriefHeader: (p: Record<string, unknown>) => leaf("PrintBriefHeader", p),
}));
vi.mock("@/components/post/QuoteShareBar", () => ({
  QuoteShareBar: (p: Record<string, unknown>) => leaf("QuoteShareBar", p),
}));
vi.mock("@/components/post/PostChangelog", () => ({
  PostChangelog: (p: Record<string, unknown>) => leaf("PostChangelog", p),
}));
vi.mock("@/components/post/PostFeedback", () => ({
  PostFeedback: (p: Record<string, unknown>) => leaf("PostFeedback", p),
}));
vi.mock("@/components/post/PostSeriesNav", () => ({
  PostSeriesNav: (p: Record<string, unknown>) => leaf("PostSeriesNav", p),
}));
vi.mock("@/components/post/GlossaryHighlighter", () => ({
  GlossaryHighlighter: (p: Record<string, unknown>) => leaf("GlossaryHighlighter", p),
}));
vi.mock("@/components/Paywall", () => ({
  Paywall: (p: Record<string, unknown>) => leaf("Paywall", p),
}));
vi.mock("@/components/PostFooterBars", () => ({
  PostFooterBars: (p: Record<string, unknown>) => leaf("PostFooterBars", p),
}));
vi.mock("@/components/comments/CommentsSection", () => ({
  CommentsSection: (p: Record<string, unknown>) => leaf("CommentsSection", p),
}));
vi.mock("@/components/post/PostClubDiscussionSlot", () => ({
  PostClubDiscussionSlot: (p: Record<string, unknown>) => leaf("PostClubDiscussionSlot", p),
}));
vi.mock("@/lib/clubs/useClubsModule", () => ({
  useClubsModule: () => ({ enabled: h.clubsEnabled, disabled: !h.clubsEnabled }),
}));
vi.mock("@/components/PostContentStyle", () => ({
  PostContentStyle: (p: Record<string, unknown>) => leaf("PostContentStyle", p),
}));
vi.mock("@/components/post/QuickViewInfoBar", () => ({
  QuickViewInfoBar: (p: Record<string, unknown>) => leaf("QuickViewInfoBar", p),
}));
vi.mock("@/components/audio/SidebarListenCard", () => ({
  SidebarListenCard: (p: Record<string, unknown>) => leaf("SidebarListenCard", p),
}));
vi.mock("@/components/NewsletterForm", () => ({
  NewsletterForm: (p: Record<string, unknown>) => leaf("NewsletterForm", p),
}));
vi.mock("@/components/molecules/KeyTakeaways", () => ({
  KeyTakeaways: (p: Record<string, unknown>) => leaf("KeyTakeaways", p),
}));
vi.mock("@/components/post/InlineToc", () => ({
  InlineToc: (p: Record<string, unknown>) => leaf("InlineToc", p),
}));
vi.mock("@/components/AdSlot", () => ({
  AdZone: (p: Record<string, unknown>) => leaf("AdZone", p),
}));
vi.mock("@/components/ads/MidPostAds", () => ({
  MidPostAds: (p: Record<string, unknown>) => leaf("MidPostAds", p),
}));
vi.mock("@/components/ads/FooterSlideup", () => ({
  FooterSlideup: (p: Record<string, unknown>) => leaf("FooterSlideup", p),
}));

import { Route } from "@/routes/$";
import { resolvedContentQueryOptions } from "@/lib/queries/public";
import {
  AUDIO_LAYOUTS,
  GALLERY_LAYOUTS,
  STANDARD_LAYOUTS,
  VIDEO_LAYOUTS,
  defaultPostLayoutSettings,
  type LayoutOverrides,
  type PostFormat,
} from "@/lib/postLayouts";
import { TOC_DEFAULTS } from "@/lib/toc/settings";
import { DEFAULT_READING_TIME_SETTINGS } from "@/lib/readingTime";
import { DEFAULT_METERING_SETTINGS } from "@/lib/access/metering";
import { RELATED_POSTS_DEFAULTS } from "@/lib/relatedPosts";

let qc: QueryClient;
beforeEach(() => {
  vi.clearAllMocks();
  h.props.clear();
  h.lang = "pl";
  h.layout = defaultPostLayoutSettings();
  h.toc = TOC_DEFAULTS;
  h.allowAds = false;
  h.clubsEnabled = false;
  h.session = null;
  h.unlocked = null;
  h.password.body = null;
  h.meterSettings = undefined;
  h.metered = { body: null, meter: null, settled: false };
  h.giftCode = null;
  h.gifted = { body: null, reason: null };
  qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } },
  });
  qc.setQueryData(["public", "related-posts-config"], {
    ...RELATED_POSTS_DEFAULTS,
    enabled: false,
  });
  vi.spyOn(Route, "useParams").mockReturnValue({ _splat: "analizy/atom" });
});
afterEach(() => {
  cleanup();
  qc.clear();
  vi.restoreAllMocks();
});
function mount(data: ResolvedContent | null) {
  qc.setQueryData(resolvedContentQueryOptions(["analizy", "atom"]).queryKey, data);
  const Component = Route.options.component!;
  return render(
    <QueryClientProvider client={qc}>
      <Component />
    </QueryClientProvider>,
  );
}
function page(overrides: Partial<PageData> = {}): ResolvedContent {
  return {
    kind: "page",
    item: {
      ...postItem(),
      content_pl: "<p>Treść strony</p>",
      content_en: "<p>Page body</p>",
      ...overrides,
    },
    access: null,
    parentPageId: "root",
    crumbs: resolvedPost().crumbs,
  };
}
function article() {
  return resolvedPost({
    item: postItem({ content_pl: "<p>Pełna analiza</p>", content_en: "<p>Complete analysis</p>" }),
  });
}
function prop(name: string): Record<string, unknown> {
  const p = h.props.get(name);
  expect(p, `${name} must render`).toBeDefined();
  return p!;
}

it.each(["page", "post"])("keeps %s widget context stable through unrelated renders", (kind) => {
  const data = kind === "page" ? page() : article();
  const view = mount(data);
  const initial = prop("ContentRenderer").currentPostCtx;
  const Component = Route.options.component!;
  const rerender = () =>
    view.rerender(
      <QueryClientProvider client={qc}>
        <Component />
      </QueryClientProvider>,
    );
  h.allowAds = true;
  rerender();
  expect(prop("ContentRenderer").currentPostCtx).toBe(initial);
  h.lang = "en";
  rerender();
  expect(prop("ContentRenderer").currentPostCtx).not.toBe(initial);
});

describe("public catch-all composition", () => {
  it.each(["layout-1", "layout-13"])("places quick-view actions coherently in %s", (layout) => {
    h.layout!.quick_view_info = true;
    h.layout!.show_citation = true;
    const data = article();
    data.item.layout_overrides = { layout };
    data.item.seo_canonical_url = "https://example.org/original-analysis";
    mount(data);
    expect(prop("QuickViewInfoBar").trailing === undefined).toBe(layout === "layout-13");
    expect(prop("CitationBox").url).toBe("https://example.org/original-analysis");
    expect(prop("PrintBriefHeader").url).toBe("https://example.org/original-analysis");
  });
  it.each([
    ["en", { en: { version: 1, blocks: [] } }],
    ["en", { pl: { version: 1, blocks: [] } }],
    ["pl", { en: { version: 1, blocks: [] } }],
    ["pl", {}],
  ] as const)("passes the available blocks document to the %s renderer (%j)", (lang, blocks) => {
    h.lang = lang;
    const data = article();
    data.item.editor = "blocks";
    data.item.blocks_data = JSON.parse(JSON.stringify(blocks));
    mount(data);
    const expected = "en" in blocks ? blocks.en : "pl" in blocks ? blocks.pl : null;
    expect(prop("ContentRenderer").blocksDoc).toEqual(expected);
    expect(prop("ContentRenderer").lang).toBe(lang);
  });
  it("keeps the inherited header on builder pages without an override", () => {
    mount(page({ editor: "builder", header_override: null }));
    expect(prop("BuilderPageShell").headerOverride).toBeNull();
  });
  it("renders a real not-found surface for absent content", () => {
    mount(null);
    expect(screen.getByTestId("PublicNotFound")).toBeTruthy();
  });
  it.each(["pl", "en"])(
    "passes %s content and canonical attribution to every post surface",
    async (lang) => {
      h.lang = lang;
      h.allowAds = true;
      Object.assign(h.layout!, {
        show_citation: true,
        show_quote_share: true,
        auto_load_next_post: true,
        show_bottom_newsletter: true,
        show_prev_next: true,
        wide_align_max_width: 1234,
      });
      h.toc = { ...TOC_DEFAULTS, showInBody: true };
      const data = article();
      data.item.takeaways_pl = ["Punkt"];
      data.item.takeaways_en = ["Point"];
      data.author = {
        id: "author-1",
        slug: "anna",
        display_name: "Anna Public",
        first_name: "Anna",
        last_name: "Public",
        avatar_url: "/avatar-base.png",
        bio_pl: "Publiczne bio",
        bio_en: "Public bio",
        author_profile: {
          avatar_url: "/avatar-profile.png",
          job_title: "Researcher",
          company: "Institute",
          bio_pl: "Starsze bio",
          bio_en: "Older bio",
          website_url: "https://example.org",
          x_url: "https://x.com/example",
          linkedin_url: "https://linkedin.com/example",
          facebook_url: "https://facebook.com/example",
          instagram_url: "https://instagram.com/example",
          spotify_url: "https://spotify.com/example",
          custom_socials: [],
        },
      };
      const neighbor = {
        id: "next",
        slug: "next",
        title_pl: "Następny",
        title_en: "Next",
        published_at: data.item.published_at,
      };
      qc.setQueryData(["public", "adjacent-posts", data.item.id, data.item.published_at], {
        prev: neighbor,
        next: neighbor,
      });
      mount(data);
      await waitFor(() =>
        expect(prop("ContentRenderer").currentPostCtx).toMatchObject({
          breadcrumbs: expect.any(Array),
        }),
      );
      expect(screen.getByTestId("content").textContent).toBe(
        lang === "en" ? "Complete analysis" : "Pełna analiza",
      );
      expect(prop("ContentRenderer")).toMatchObject({
        lang,
        stream: true,
        eagerFirstImage: false,
        postId: data.item.id,
      });
      expect(prop("ContentRenderer").currentPostCtx).toMatchObject({
        kind: "post",
        author: { avatarUrl: "/avatar-profile.png", name: "Anna Public", bio_pl: "Publiczne bio" },
        categories: [{ slug: "analizy", name: lang === "en" ? "Analyses" : "Analizy" }],
      });
      expect(prop("PostSidebarRenderer")).toMatchObject({
        suppressToc: true,
        suppressAds: false,
        listen: { authorEmail: null },
      });
      expect(prop("PostFooterBars")).toMatchObject({
        prev: { parent_path: "post", title: lang === "en" ? "Next" : "Następny" },
      });
      expect(prop("CitationBox")).toMatchObject({
        url: "https://example.org/analizy/atom",
        authors: [{ firstName: "Anna", lastName: "Nowak", displayName: "Anna Nowak" }],
      });
      expect(h.view).toHaveBeenCalledWith(data.item.id, "author-1");
      await waitFor(() => expect(h.meta).toHaveBeenCalled());
    },
  );
  it.each(["pl", "en"])("uses fallback names, locale and neighbor titles in %s", (lang) => {
    h.lang = lang;
    h.layout!.show_prev_next = true;
    h.layout!.quick_view_info = false;
    const data = article();
    data.item.title_pl = lang === "pl" ? "" : "Fallback PL";
    data.item.title_en = lang === "en" ? "" : "Fallback EN";
    data.item.content_pl = lang === "pl" ? null : "<p>PL fallback</p>";
    data.item.content_en = lang === "en" ? null : "<p>EN fallback</p>";
    data.item.cover_image_url = null;
    data.item.read_minutes = null;
    data.author = {
      id: "author-1",
      slug: null,
      display_name: null,
      first_name: "Anna",
      last_name: "Nowak",
      avatar_url: "/base.png",
      bio_pl: null,
      bio_en: null,
      author_profile: null,
    };
    data.categories = [
      {
        slug: "a",
        name_pl: lang === "pl" ? "" : "PL",
        name_en: lang === "en" ? "" : "EN",
        color: null,
      },
    ];
    qc.setQueryData(["public", "adjacent-posts", data.item.id, data.item.published_at], {
      prev: { slug: "p", title_pl: "", title_en: "Previous EN" },
      next: { slug: "n", title_pl: "Next PL", title_en: "" },
    });
    mount(data);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      lang === "pl" ? "Fallback EN" : "Fallback PL",
    );
    expect(prop("ContentRenderer")).toMatchObject({
      eagerFirstImage: true,
      currentPostCtx: { author: { name: "Anna Nowak", avatarUrl: "/base.png" } },
    });
    expect(prop("PostFooterBars")).toMatchObject({
      prev: { title: "Previous EN" },
      next: { title: "Next PL" },
    });
  });
  it("survives legacy sparse metadata without inventing author information", () => {
    const data = article();
    data.author = {
      id: "a",
      slug: null,
      display_name: null,
      first_name: null,
      last_name: null,
      avatar_url: null,
      bio_pl: null,
      bio_en: null,
      author_profile: null,
    };
    data.tags = [];
    data.categories = [];
    data.item.excerpt_pl = null;
    data.item.excerpt_en = null;
    data.item.published_at = null;
    mount(data);
    expect(prop("ContentRenderer").currentPostCtx).toMatchObject({
      author: { name: undefined, avatarUrl: undefined },
    });
    expect(prop("PostSidebarRenderer").listen).toMatchObject({
      author: null,
      authorHref: null,
      authorAvatarUrl: null,
    });
    expect(prop("PostFooterBars").author).toMatchObject({ display_name: null });
  });
  it.each(["standard", "audio", "video", "gallery"] as const)(
    "adapts listen controls to format %s",
    (format) => {
      const data = article();
      data.item.layout_overrides = { format };
      mount(data);
      expect(prop("PostLayoutRenderer").format).toBe(format);
      expect(prop("PostSidebarRenderer").listen === null).toBe(
        format === "audio" || format === "video",
      );
    },
  );
  it("keeps editorial actions in the header and flags sponsored content without categories", () => {
    const data = article();
    data.item.layout_overrides = { layout: "layout-13" };
    data.item.is_sponsored = true;
    data.categories = [];
    mount(data);
    expect(prop("PostLayoutRenderer").headerActions).toBeTruthy();
    expect(screen.getByTestId("SponsoredBadge")).toBeTruthy();
    expect(prop("PostOverlayMeta").readMinutes).toBeNull();
  });
  it.each(["end", "after_paragraph", "sidebar"] as const)(
    "honors the related-content position %s",
    async (position) => {
      qc.setQueryData(["public", "related-posts-config"], { ...RELATED_POSTS_DEFAULTS, position });
      mount(article());
      // Oba wejścia rekomendacji są w trasie leniwe (`$.tsx`), więc pierwszy
      // render zwraca fallback Suspense - atrapa pojawia się dopiero po
      // rozwiązaniu importu. Czekamy na TĘ, która ma się zamontować; jej
      // obecność jest jednocześnie dowodem, że mikrozadania importów zostały
      // przemielone, więc brak drugiej można już sprawdzić synchronicznie.
      // Pozycja „sidebar" nie montuje żadnego z nich (sidebar ma własną
      // atrapę renderera), więc nie ma tam na co czekać.
      const oczekiwany =
        position === "end"
          ? "RelatedPosts"
          : position === "after_paragraph"
            ? "RelatedPostsAfterParagraph"
            : null;
      if (oczekiwany) await waitFor(() => expect(h.props.get(oczekiwany)).toBeDefined());
      expect(!!h.props.get("RelatedPosts")).toBe(position === "end");
      expect(!!h.props.get("RelatedPostsAfterParagraph")).toBe(position === "after_paragraph");
    },
  );
  it.each(["default", "full_width", "landing", "archive_listing", "contact"])(
    "composes the %s page template",
    (template) => {
      mount(page({ template_type: template, header_override: "hidden" }));
      expect(screen.getByTestId("content").textContent).toBe("Treść strony");
      expect(prop("ContentRenderer")).toMatchObject({
        postId: undefined,
        currentPostCtx: { kind: "page", author: null },
      });
      expect(!!h.props.get("ContactForm")).toBe(template === "contact");
      expect(!!h.props.get("ArchiveListing")).toBe(template === "archive_listing");
    },
  );
  it.each([true, false])("keeps builder page headings coherent (own H1: %s)", (own) => {
    const doc = {
      version: 1,
      sections: [
        {
          id: "hero",
          kind: "section",
          children: [
            {
              id: "c",
              kind: "column",
              span: { desktop: 12 },
              children: [
                {
                  id: "h",
                  kind: "widget",
                  type: "heading",
                  content: { text: "Hero", tag: own ? "h1" : "h2" },
                },
              ],
            },
          ],
        },
      ],
    };
    mount(page({ editor: "builder", builder_data: doc, header_override: "hidden" }));
    expect(prop("BuilderPageShell")).toMatchObject({
      headerOverride: "hidden",
      hasOwnTopHeading: own,
    });
    expect(prop("ContentRenderer").stream).toBe(true);
  });
  it("renders a safe content fallback when layout settings are unavailable", () => {
    h.layout = undefined;
    mount(article());
    expect(screen.getByTestId("content").textContent).toBe("Pełna analiza");
  });
});

describe("access decisions in the rendered public route", () => {
  const protectedArticle = (mode: "paid" | "members" | "password") => {
    const data = article();
    data.item.content_pl = null;
    data.item.content_en = null;
    data.access = {
      id: "rule",
      entity_type: "post",
      entity_id: data.item.id,
      mode,
      teaser_pl: "Teaser",
      teaser_en: "Teaser",
      plan_ids: [],
      metering_policy: "inherit",
      one_time_price_cents: null,
      one_time_currency: null,
    };
    return data;
  };
  it.each(["paid", "members", "password"] as const)(
    "never renders a missing protected body for %s access",
    (mode) => {
      const data = protectedArticle(mode);
      mount(data);
      expect(screen.queryByTestId("content")).toBeNull();
      expect(prop("Paywall")).toMatchObject({ rule: { mode } });
      expect(h.unlock).toHaveBeenCalledWith("post", data.item.id, mode !== "password");
    },
  );
  it.each(["member", "anonymous", "registration-required"])(
    "only attempts metering for eligible %s readers",
    (kind) => {
      h.meterSettings = {
        ...DEFAULT_METERING_SETTINGS,
        anon_monthly_limit: kind === "anonymous" ? 2 : 0,
      };
      h.session = kind === "member" ? {} : null;
      const data = protectedArticle("paid");
      mount(data);
      expect(h.meter).toHaveBeenCalledWith("post", data.item.id, kind !== "registration-required");
    },
  );
  it("uses unlocked content and meter feedback without a paywall", () => {
    h.metered = {
      body: {
        content_pl: "<p>Meter granted</p>",
        content_en: null,
        blocks_data: null,
        builder_data: null,
      },
      settled: true,
      meter: {
        granted: true,
        consumed: true,
        used: 1,
        monthlyLimit: 3,
        remaining: 2,
        requiresRegistration: false,
        showCounter: true,
      },
    };
    mount(protectedArticle("paid"));
    expect(screen.getByTestId("content").textContent).toBe("Meter granted");
    expect(screen.getByTestId("MeterBanner")).toBeTruthy();
  });
  it.each(["ok", "expired", "exhausted", "invalid"] as const)(
    "renders the resolved gift outcome %s",
    (reason) => {
      h.giftCode = "gift-code";
      h.gifted.reason = reason;
      if (reason === "ok")
        h.gifted.body = {
          content_pl: "<p>Gift granted</p>",
          content_en: null,
          builder_data: null,
          blocks_data: null,
        };
      mount(protectedArticle("paid"));
      expect(prop("GiftBanner").variant).toBe(reason === "ok" ? "gifted" : reason);
      expect(!!screen.queryByTestId("content")).toBe(reason === "ok");
    },
  );

  // Blok „Dyskusja w klubie": wyłączony moduł klubów nie zostawia śladu, a kto
  // nie może przeczytać tekstu, nie dostaje zaproszenia do rozmowy o nim.
  describe("dyskusja w klubie pod artykułem", () => {
    it("moduł klubów wyłączony: nie ma miejsca na blok", () => {
      mount(article());
      expect(screen.queryByTestId("PostClubDiscussionSlot")).toBeNull();
      expect(screen.getByTestId("CommentsSection")).toBeTruthy();
    });

    it.each(["pl", "en"])("moduł włączony: blok stoi tuż przed komentarzami (%s)", (lang) => {
      h.lang = lang;
      h.clubsEnabled = true;
      const data = article();
      mount(data);
      expect(prop("PostClubDiscussionSlot")).toMatchObject({
        postId: data.item.id,
        title: lang === "en" ? data.item.title_en : data.item.title_pl,
        lang,
        canStart: true,
      });
      expect(
        screen
          .getByTestId("PostClubDiscussionSlot")
          .nextElementSibling?.contains(screen.getByTestId("CommentsSection")),
      ).toBe(true);
    });

    it.each(["paid", "members", "password"] as const)(
      "wpis za bramką %s: lista tak, zaproszenie nie",
      (mode) => {
        h.clubsEnabled = true;
        mount(protectedArticle(mode));
        expect(prop("PostClubDiscussionSlot").canStart).toBe(false);
      },
    );

    it("wpis na hasło po odblokowaniu nadal bez zaproszenia", () => {
      h.clubsEnabled = true;
      h.password.body = {
        content_pl: "<p>Odblokowane hasłem</p>",
        content_en: null,
        builder_data: null,
        blocks_data: null,
      };
      mount(protectedArticle("password"));
      expect(screen.getByTestId("content").textContent).toBe("Odblokowane hasłem");
      expect(prop("PostClubDiscussionSlot").canStart).toBe(false);
    });

    it("odblokowany wpis płatny zaprasza jak publiczny", () => {
      h.clubsEnabled = true;
      h.unlocked = {
        content_pl: "<p>Treść dla uprawnionych</p>",
        content_en: null,
        builder_data: null,
        blocks_data: null,
      };
      mount(protectedArticle("paid"));
      expect(prop("PostClubDiscussionSlot").canStart).toBe(true);
    });

    it("strona, która nie jest wpisem, nigdy nie dostaje bloku", () => {
      h.clubsEnabled = true;
      mount(page());
      expect(screen.queryByTestId("PostClubDiscussionSlot")).toBeNull();
    });
  });

  // Odsłuch (karta mobilna + `listen` sidebaru, czyli TTS i wgrana narracja)
  // nie może ani wydać treści zza bramki, ani wisieć jako zepsuty przycisk:
  // `/api/public/post-tts` oddaje 404 dla wpisu na hasło (zawsze) i dla
  // nieuprawnionego czytelnika, a `audio_url_*` to treść wpisu w formie audio.
  describe("odsłuch artykułu a bramka treści", () => {
    const NARRATION = {
      pl: "https://media.example.com/narracja-pl.mp3",
      en: "https://media.example.com/narration-en.mp3",
    };
    const unlockedBody = (html: string): BodyParts => ({
      content_pl: html,
      content_en: null,
      builder_data: null,
      blocks_data: null,
    });
    const withNarration = <T extends ReturnType<typeof article>>(data: T): T => {
      data.item.audio_url_pl = NARRATION.pl;
      data.item.audio_url_en = NARRATION.en;
      return data;
    };

    it.each(["pl", "en"])("wpis PUBLICZNY słucha jak dotąd (%s)", (lang) => {
      h.lang = lang;
      const data = withNarration(article());
      mount(data);
      const audioUrl = lang === "en" ? NARRATION.en : NARRATION.pl;
      expect(prop("SidebarListenCard")).toMatchObject({
        postId: data.item.id,
        audioUrl,
        variant: "full-width",
      });
      expect(prop("PostSidebarRenderer").listen).toMatchObject({
        postId: data.item.id,
        audioUrl,
        playable: true,
      });
    });

    it.each(["paid", "members", "password"] as const)(
      "zablokowany wpis %s: bez karty odsłuchu i bez narracji w sidebarze",
      (mode) => {
        mount(withNarration(protectedArticle(mode)));
        expect(prop("Paywall")).toMatchObject({ rule: { mode } });
        expect(screen.queryByTestId("SidebarListenCard")).toBeNull();
        // Wizytówka autora zostaje (ten sam obiekt), karta odsłuchu i narracja nie.
        expect(prop("PostSidebarRenderer").listen).toMatchObject({
          postId: expect.any(String),
          playable: false,
          audioUrl: null,
        });
      },
    );

    it("wpis na HASŁO po odblokowaniu hasłem nadal bez odsłuchu (TTS nie dostaje dowodu)", () => {
      h.password.body = unlockedBody("<p>Odblokowane hasłem</p>");
      mount(withNarration(protectedArticle("password")));
      expect(screen.getByTestId("content").textContent).toBe("Odblokowane hasłem");
      expect(h.props.get("Paywall")).toBeUndefined();
      expect(screen.queryByTestId("SidebarListenCard")).toBeNull();
      expect(prop("PostSidebarRenderer").listen).toMatchObject({ playable: false, audioUrl: null });
    });

    it("zalogowany czytelnik wpisu na HASŁO: bez licznika, bez odsłuchu", () => {
      h.session = {};
      h.meterSettings = { ...DEFAULT_METERING_SETTINGS, anon_monthly_limit: 2 };
      const data = protectedArticle("password");
      mount(data);
      expect(h.meter).toHaveBeenCalledWith("post", data.item.id, false);
      expect(prop("Paywall")).toMatchObject({ rule: { mode: "password" }, meterApplies: false });
      expect(screen.queryByTestId("SidebarListenCard")).toBeNull();
      expect(prop("PostSidebarRenderer").listen).toMatchObject({ playable: false, audioUrl: null });
    });

    it.each(["paid", "members"] as const)(
      "UPRAWNIONY czytelnik wpisu %s po odblokowaniu treści słucha (TTS i narracja)",
      (mode) => {
        h.unlocked = unlockedBody("<p>Treść dla uprawnionych</p>");
        const data = withNarration(protectedArticle(mode));
        mount(data);
        expect(screen.getByTestId("content").textContent).toBe("Treść dla uprawnionych");
        expect(prop("SidebarListenCard")).toMatchObject({
          postId: data.item.id,
          audioUrl: NARRATION.pl,
        });
        expect(prop("PostSidebarRenderer").listen).toMatchObject({
          postId: data.item.id,
          audioUrl: NARRATION.pl,
          playable: true,
        });
      },
    );
  });
});

// ===========================================================================
// WIERSZE I DOPASOWANIA, KTÓRYCH NIE WIDAĆ NA SZCZĘŚLIWEJ ŚCIEŻCE.
// ===========================================================================
//
// Komentarze po polsku - jak w pozostałych plikach testowych tras w tym
// katalogu (`publicCatchAllRoute`, `publicResolverRoute`, `checkoutCancelRoute`).
//
// Każdy przypadek niżej karmi TĘ SAMĄ kompozycję kształtem, którego fixture
// szczęśliwej ścieżki nie ma: dopasowaniem bez segmentu, wpisem bez powiązań,
// wpisem bez daty publikacji i wierszem bez jawnego formatu. Wszystkie cztery
// prowadzą do zapasów (`?? ""`, `?? []`, `?? null`, `?? "standard"`), których
// dotąd nie odwiedzał żaden test - a to one stoją między takim wierszem
// a wywróceniem najruchliwszej trasy serwisu.
describe("trasa łapiąca wszystko - wejścia brzegowe kompozycji", () => {
  it("dopasowanie BEZ pola `_splat` oddaje ekran „nie ma takiej strony”, a nie rzut", () => {
    // Trasa `/$` łapie także pusty ogon adresu, a router NIE wstawia wtedy
    // parametru `_splat` w ogóle. `splatToSegments` przyjmuje string i woła na
    // nim `.split`, więc bez zapasu `?? ""` komponent najruchliwszej trasy
    // serwisu wywracałby się na TypeError - zamiast pokazać powierzchnię 404.
    vi.spyOn(Route, "useParams").mockReturnValue({});
    qc.setQueryData(resolvedContentQueryOptions([]).queryKey, null);
    const Component = Route.options.component!;
    render(
      <QueryClientProvider client={qc}>
        <Component />
      </QueryClientProvider>,
    );

    expect(screen.getByTestId("PublicNotFound")).toBeTruthy();
    expect(screen.queryByTestId("content")).toBeNull();
  });

  it("wpis BEZ kategorii i tagów daje puste listy, a nie `undefined` w kontekście", () => {
    // Wiersz bez powiązań (świeżo utworzony wpis, obcięta projekcja) idzie
    // prosto do `.map(...)` w kontekście targetowania reklam i w kontekście
    // widgetów. Gdyby zapasy `?? []` zniknęły, cała strona wpisu wywracałaby
    // się na TypeError - i to na warstwie, która jest wyłącznie dodatkiem.
    mount(resolvedPost({ categories: undefined, tags: undefined, item: postItem() }));

    expect(prop("PostSidebarRenderer").adContent).toEqual({ categorySlugs: [], tagSlugs: [] });
    expect(prop("ContentRenderer").currentPostCtx).toMatchObject({ tags: [], categories: [] });
  });

  // ADRESY KANONICZNE LICZONE NA STRONIE WPISU. Stopka linkowała sąsiadów przez
  // `/post/<slug>` (301 i dwa odczyty bazy), a ładuje oba odnośniki
  // z wyprzedzeniem - koszt płaciło KAŻDE wyświetlenie wpisu z włączoną stopką.
  // Ścieżka strony-rodzica bieżącego wpisu jest już w danych loadera (okruszki),
  // więc sąsiad pod TĄ SAMĄ stroną dostaje adres kanoniczny bez odczytu.
  describe("adresy kanoniczne z okruszków loadera", () => {
    /** Sąsiad w kształcie wiersza `adjacentPostsQueryOptions`. */
    const sasiad = (slug: string, parentPageId: string) => ({
      slug,
      title_pl: `Wpis ${slug}`,
      title_en: `Post ${slug}`,
      parent_page_id: parentPageId,
    });
    function zSasiadami(data: ResolvedContent, prev: unknown, next: unknown): void {
      h.layout!.show_prev_next = true;
      qc.setQueryData(["public", "adjacent-posts", data.item.id, data.item.published_at], {
        prev,
        next,
      });
      mount(data);
    }

    it("sąsiad pod TĄ SAMĄ stroną-rodzicem dostaje jej ścieżkę; pod inną zostaje przy /post/", () => {
      // Fikstura: wpis `atom` pod stroną `page-1` o pełnej ścieżce `analizy`.
      zSasiadami(article(), sasiad("wczesniejszy", "page-1"), sasiad("pozniejszy", "page-inna"));

      expect(prop("PostFooterBars")).toMatchObject({
        prev: { slug: "wczesniejszy", parent_path: "analizy" },
        next: { slug: "pozniejszy", parent_path: "post" },
      });
    });

    it.each([
      ["najwyższego poziomu: jego slug", { slug: "raporty", parent_id: null }, "raporty"],
      ["zagnieżdżony: /post/", { slug: "energia", parent_id: "page-9" }, "post"],
      ["niewidoczny dla gościa: /post/", null, "post"],
    ])(
      "sąsiad pod INNĄ stroną-rodzicem z osadzenia - rodzic %s",
      (_nazwa, parentPage, oczekiwana) => {
        // Rodzic sąsiada przyszedł osadzeniem w odczycie sąsiadów
        // (`adjacentPostsQueryOptions`); adres kanoniczny daje tylko strona
        // najwyższego poziomu - ta sama reguła co listy (`postCanonicalHref`).
        zSasiadami(
          article(),
          { ...sasiad("wczesniejszy", "page-inna"), parent_page: parentPage },
          sasiad("pozniejszy", "page-1"),
        );

        expect(prop("PostFooterBars")).toMatchObject({
          prev: { slug: "wczesniejszy", parent_path: oczekiwana },
          // Ten sam rodzic co bieżący wpis: nadal pełna ścieżka z okruszków.
          next: { slug: "pozniejszy", parent_path: "analizy" },
        });
      },
    );

    it("sąsiad pod TĄ SAMĄ stroną: ścieżka z okruszków wygrywa z osadzeniem", () => {
      // Osadzenie wyraża tylko stronę najwyższego poziomu, okruszki - pełną
      // ścieżkę; dla tego samego rodzica rozstrzygają okruszki.
      const data = article();
      data.parentPageId = "page-2";
      zSasiadami(
        data,
        { ...sasiad("wczesniejszy", "page-2"), parent_page: { slug: "atom", parent_id: "page-1" } },
        null,
      );

      expect(prop("PostFooterBars")).toMatchObject({
        prev: { slug: "wczesniejszy", parent_path: "analizy/atom" },
      });
    });

    it("rodzic ZAGNIEŻDŻONY: sąsiad dostaje pełną ścieżkę, której osadzenie w zapytaniu nie wyrazi", () => {
      const data = article();
      data.parentPageId = "page-2";
      zSasiadami(data, sasiad("wczesniejszy", "page-2"), sasiad("pozniejszy", "page-1"));

      expect(prop("PostFooterBars")).toMatchObject({
        prev: { parent_path: "analizy/atom" },
        // `page-1` JEST w okruszkach (przodek), ale nie jest rodzicem bieżącego
        // wpisu - o ścieżce sąsiada rozstrzyga wyłącznie ten sam rodzic.
        next: { parent_path: "post" },
      });
    });

    it.each([
      ["brak okruszka strony-rodzica", { crumbs: [] }],
      [
        "okruszek rodzica bez ścieżki",
        {
          crumbs: [
            {
              id: "page-1",
              slug: "analizy",
              title_pl: "Analizy",
              title_en: "Analyses",
              depth: 1,
              full_path: "",
            },
          ],
        },
      ],
    ])("%s: sąsiedzi i własny adres zostają jak dotąd", (_nazwa, nadpisanie) => {
      const data = resolvedPost({ ...nadpisanie, item: article().item });
      zSasiadami(data, sasiad("wczesniejszy", "page-1"), sasiad("pozniejszy", "page-1"));

      expect(prop("PostFooterBars")).toMatchObject({
        prev: { parent_path: "post" },
        next: { parent_path: "post" },
      });
      expect(prop("ContentRenderer").currentPostCtx).toMatchObject({ kind: "post", slug: "atom" });
      expect((prop("ContentRenderer").currentPostCtx as { href?: string }).href).toBeUndefined();
    });

    it("kontekst wpisu niesie WŁASNY adres kanoniczny: ścieżka rodzica + slug", () => {
      mount(article());
      // Ten sam adres, pod którym wpis został rozwiązany (`_splat` trasy
      // i adres w boksie cytowania): `/analizy/atom`.
      expect(prop("ContentRenderer").currentPostCtx).toMatchObject({
        kind: "post",
        slug: "atom",
        href: "/analizy/atom",
      });
    });

    it("kontekst STRONY nie dostaje adresu - widgety strony linkują jak dotąd", () => {
      // Kształt jak z produkcji: loader strony niesie `parentPageId` równe id
      // SAMEJ strony, a `page_breadcrumbs()` zawsze zawiera tę stronę z pełną
      // ścieżką. Okruszek rodzica więc ISTNIEJE i ma ścieżkę - o braku adresu
      // rozstrzyga wyłącznie warunek „to wpis" w `$.tsx`. Z `parentPageId`,
      // którego nie ma w okruszkach, test przechodziłby także bez tego warunku,
      // a strona `/analizy` dostałaby nieistniejący adres `/analizy/atom`.
      const dane = { ...page(), parentPageId: "page-1" };
      expect(dane.crumbs.find((c) => c.id === dane.parentPageId)?.full_path).toBeTruthy();
      mount(dane);
      const ctx = prop("ContentRenderer").currentPostCtx as { kind: string; href?: string };
      expect(ctx.kind).toBe("page");
      expect(ctx.href).toBeUndefined();
    });
  });

  it("wpis BEZ daty publikacji nie pyta o sąsiadów, choć `show_prev_next` jest włączone", () => {
    // `published_at` jest w bazie kolumną dopuszczającą NULL (wpis zdjęty
    // z publikacji, import bez daty). Zapas `?? null` jest jedynym powodem,
    // dla którego zapytanie o sąsiadów zostaje WYŁĄCZONE
    // (`enabled: !!postId && !!publishedAt`) - bez niego do klucza zapytania
    // wszedłby `undefined`, zapytanie ruszyłoby i poszłoby po `published_at`
    // porównywane z niczym, czyli po dwa skany na każdą taką stronę.
    h.layout!.show_prev_next = true;
    const data = resolvedPost({ item: postItem({ published_at: null }) });
    mount(data);

    expect(prop("PostFooterBars")).toMatchObject({ prev: null, next: null });
    expect(qc.getQueryData(["public", "adjacent-posts", data.item.id, null])).toBeUndefined();
  });

  it("wiersz BEZ jawnego formatu wybiera `standard` w OBU miejscach naraz", () => {
    // `$.tsx` niesie ten sam łańcuch zapasów trzy razy: w loaderze
    // (`buildCoverPreload` - preload okładki), w decyzji o niezwlekaniu
    // z pierwszym obrazem (`coverAboveBody`) i w wyborze layoutu wpisu.
    // Komentarz nad `coverAboveBody` mówi wprost, że to MA BYĆ ta sama reguła.
    // Gdyby któraś kopia zgubiła `?? "standard"`, loader preloadowałby okładkę,
    // której renderer nie maluje na gorąco (albo odwrotnie) - czyli DWA
    // pobrania najcięższego zasobu strony na ścieżce krytycznej.
    mount(resolvedPost({ item: postItem({ post_format: undefined }) }));

    expect(prop("PostLayoutRenderer").format).toBe("standard");
    // `eagerFirstImage: false` znaczy „okładka jest nad treścią", czyli
    // `rendersCover` policzone z formatu `standard` - ta sama decyzja, którą
    // w loaderze podejmuje `buildCoverPreload`.
    expect(prop("ContentRenderer").eagerFirstImage).toBe(false);
  });
});

// P1.4: JEDEN `data-lcp-candidate` NA STRONĘ. Na wpisie kandydatem jest ALBO
// okładka nad treścią (`coverLcpCandidate` dla `PostLayoutRenderer`, znacznik na
// jej `<img>`), ALBO dokument buildera w treści (`lcpOwner` dla `ContentRenderer`)
// - nigdy oba i nigdy żaden, gdy okładka jest malowana (loader bootu wpisu
// w trybie `lcp` bez znacznika startował po pierwszej klatce, przed okładką).
// Liście są tu atrapami z propsami, więc test czyta decyzję prawdziwej trasy;
// znacznik na `<img>` sprawdza `PostLayoutRenderer.test.tsx`, a brak kandydata
// treści przy `lcpOwner={false}` - testy renderera buildera.
describe("kandydat LCP wpisu: okładka ALBO treść, nigdy oba", () => {
  const STORAGE_COVER = "https://proj.supabase.co/storage/v1/object/public/media/cover.jpg";
  const DATA_COVER = "data:image/png;base64,iVBORw0KGgo=";
  const SETS: Record<PostFormat, readonly { id: string; cover: string; header: string }[]> = {
    standard: STANDARD_LAYOUTS,
    video: VIDEO_LAYOUTS,
    audio: AUDIO_LAYOUTS,
    gallery: GALLERY_LAYOUTS,
  };
  type Case = readonly [
    name: string,
    item: {
      post_format: PostFormat;
      layout_overrides: LayoutOverrides | null;
      cover: string | null;
    },
    coverIsCandidate: boolean,
  ];
  const cases: Case[] = [
    // Każdy preset każdego formatu wybrany override'em wpisu.
    ...(Object.keys(SETS) as PostFormat[]).flatMap((format) =>
      SETS[format].map((preset): Case => [
        `${format}/${preset.id}`,
        { post_format: format, layout_overrides: { layout: preset.id }, cover: STORAGE_COVER },
        preset.cover !== "none" && preset.header !== "no-cover",
      ]),
    ),
    // Domyślne układy z ustawień globalnych (bez override'u).
    ...(Object.keys(SETS) as PostFormat[]).map((format): Case => [
      `${format}/domyślny`,
      { post_format: format, layout_overrides: null, cover: STORAGE_COVER },
      true,
    ]),
    // `layout-9` istnieje wyłącznie w zestawie standardowym: w wideo/galerii
    // `findLayout` spada na pierwszy preset (z okładką) - po obu stronach tak samo.
    [
      "video/layout-9 -> video-1",
      { post_format: "video", layout_overrides: { layout: "layout-9" }, cover: STORAGE_COVER },
      true,
    ],
    [
      "gallery/layout-9 -> gallery-1",
      { post_format: "gallery", layout_overrides: { layout: "layout-9" }, cover: STORAGE_COVER },
      true,
    ],
    // Format z override'u wygrywa nad kolumną (ten sam łańcuch co renderer).
    [
      "override formatu standard -> layout-9",
      {
        post_format: "video",
        layout_overrides: { format: "standard", layout: "layout-9" },
        cover: STORAGE_COVER,
      },
      false,
    ],
    // Okładka `data:` jest malowana (bez preloadu), więc to ona jest kandydatem.
    ["okładka data:", { post_format: "standard", layout_overrides: null, cover: DATA_COVER }, true],
    ["bez okładki", { post_format: "standard", layout_overrides: null, cover: null }, false],
    ["pusta okładka", { post_format: "standard", layout_overrides: null, cover: "" }, false],
  ];

  it.each(cases)("%s", (_name, item, coverIsCandidate) => {
    mount(
      resolvedPost({
        item: postItem({
          post_format: item.post_format,
          layout_overrides: item.layout_overrides,
          cover_image_url: item.cover,
        }),
      }),
    );

    expect(prop("PostLayoutRenderer").coverLcpCandidate).toBe(coverIsCandidate);
    expect(prop("ContentRenderer").lcpOwner).toBe(!coverIsCandidate);
    // Bez okładki pierwszy obraz treści nie może być leniwy (ten sam przypadek).
    expect(prop("ContentRenderer").eagerFirstImage).toBe(!coverIsCandidate);
  });

  it("strona (nie wpis): kandydata wyznacza wyłącznie treść", () => {
    mount(page());

    expect(h.props.has("PostLayoutRenderer")).toBe(false);
    expect(prop("ContentRenderer").lcpOwner).toBe(true);
  });
});
