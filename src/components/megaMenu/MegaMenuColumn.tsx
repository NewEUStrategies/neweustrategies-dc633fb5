// Kolumna mega menu - JEDEN renderer dla układu klasycznego, „showcase"
// i mobilnego.
//
// Każdy układ miał kiedyś własną kopię i gubił inne elementy (kartę wyróżnioną,
// wpisy kategorii, opisy, ikony), mimo że panel pozwala ustawić je zawsze.
// Różni się wyłącznie rysunek listy linków (`LINK_LISTS`).
import type { ComponentType } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-public";
import { AppLink } from "@/components/atoms/AppLink";
import { LinkOrText } from "@/components/atoms/LinkOrText";
import { CanvasHint } from "@/components/builder/atoms/CanvasHint";
import { GridCard } from "@/components/ui/grid-card";
import { realHref } from "@/lib/content/linkAddress";
import { buildImageSrcSet } from "@/lib/cropSizes";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { MegaMenuArrowIcon, resolveMegaMenuIcon } from "@/lib/megaMenu/showcaseIcons";
import { megaMenuCategoryQueryOptions } from "@/lib/queries/megaMenu";
import { safeImageUrl } from "@/lib/sanitizePure";

// Menu thumbnails render at most ~320px wide - without srcset they downloaded
// full-resolution covers, which is what made hover-opened menus feel sluggish.
const MENU_THUMB_WIDTHS = [160, 320, 480] as const;

export type MegaMenuLang = "pl" | "en";

interface MegaMenuLink {
  label_pl?: string;
  label_en?: string;
  href?: string;
  desc_pl?: string;
  desc_en?: string;
  /** Nazwa z `MEGA_MENU_ICONS`. */
  icon?: string;
}

type FeaturedAspectRatio = "16/10" | "16/9" | "4/3" | "1/1" | "3/4";

export interface MegaMenuFeatured {
  image?: string;
  title_pl?: string;
  title_en?: string;
  excerpt_pl?: string;
  excerpt_en?: string;
  href?: string;
  cta_pl?: string;
  cta_en?: string;
  /** Focal point X (0-100). Default 50. */
  focalX?: number;
  /** Focal point Y (0-100). Default 50. */
  focalY?: number;
  /** Aspect ratio of the image frame. Default 16/10. */
  aspectRatio?: FeaturedAspectRatio;
  /** Placeholder background tint while the image loads (CSS color). */
  placeholderColor?: string;
}

type MegaMenuColumnKind = "links" | "category";

export interface MegaMenuColumn {
  kind?: MegaMenuColumnKind;
  title_pl?: string;
  title_en?: string;
  /** Optional target for the column heading (set via the editor's page picker). */
  href?: string;
  links?: MegaMenuLink[];
  featured?: MegaMenuFeatured | null;
  /** When kind === "category": slug of the category to show recent posts from. */
  categorySlug?: string;
  /** When kind === "category": number of posts (1-8). Default 4. */
  postCount?: number;
  /** When kind === "category": URL of the "See all" link (defaults to /category/<slug>). */
  viewAllHref?: string;
}

export type MegaMenuColumnLook = "classic" | "showcase" | "mobile";

interface ResolvedLink {
  label: string;
  desc: string;
  href: string;
  Icon: ReturnType<typeof resolveMegaMenuIcon>;
}

function resolveLinks(col: MegaMenuColumn, lang: MegaMenuLang): ResolvedLink[] {
  return (Array.isArray(col.links) ? col.links : [])
    .filter(Boolean)
    .map((l) => ({
      label: pickLocalized(l, "label", lang),
      desc: pickLocalized(l, "desc", lang),
      href: realHref(l.href),
      Icon: resolveMegaMenuIcon(l.icon),
    }))
    .filter((l) => l.label.length > 0);
}

export function MegaMenuColumnView({
  col,
  lang,
  look,
}: {
  col: MegaMenuColumn;
  lang: MegaMenuLang;
  look: MegaMenuColumnLook;
}) {
  if ((col.kind ?? "links") === "category") return <CategoryColumn col={col} lang={lang} />;
  const links = resolveLinks(col, lang);
  const LinkList = LINK_LISTS[look];
  const featured = col.featured;
  return (
    <div className={look === "mobile" ? "space-y-2" : "min-w-0 space-y-3"}>
      <ColumnHeading title={pickLocalized(col, "title", lang)} href={col.href} lang={lang} />
      {links.length > 0 && <LinkList links={links} />}
      {featured && (featured.image || featured.title_pl || featured.title_en) && (
        <FeaturedCard featured={featured} lang={lang} />
      )}
    </div>
  );
}

function ClassicLinks({ links }: { links: ResolvedLink[] }) {
  return (
    <ul className="space-y-1.5">
      {links.map(({ label, desc, href, Icon }, i) => (
        <li key={i}>
          <LinkOrText
            href={href}
            className="flex gap-2 rounded-md px-2 py-2.5 -mx-2 hover:bg-muted transition"
          >
            {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
            <span className="min-w-0">
              <span className="block text-sm font-medium text-foreground leading-tight">
                {label}
              </span>
              {desc && <span className="block text-xs text-muted-foreground mt-0.5">{desc}</span>}
            </span>
          </LinkOrText>
        </li>
      ))}
    </ul>
  );
}

function MobileLinks({ links }: { links: ResolvedLink[] }) {
  return (
    <ul className="space-y-0.5">
      {links.map(({ label, desc, href, Icon }, i) => (
        <li key={i}>
          <LinkOrText
            href={href}
            className="flex gap-2 py-2.5 text-foreground transition hover:text-brand-ink"
          >
            {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
            <span className="min-w-0">
              <span className="block text-sm leading-tight">{label}</span>
              {desc && <span className="mt-0.5 block text-xs text-muted-foreground">{desc}</span>}
            </span>
          </LinkOrText>
        </li>
      ))}
    </ul>
  );
}

/** Linki z opisem jako karty, krótkie jako zwarte wiersze ze strzałką. */
function ShowcaseLinks({ links }: { links: ResolvedLink[] }) {
  const cards = links.filter((l) => l.desc.length > 0);
  const rows = links.filter((l) => l.desc.length === 0);
  return (
    <>
      {cards.length > 0 && (
        <div className="grid gap-2.5">
          {cards.map((l, i) => (
            <ShowcaseCard key={i} link={l} />
          ))}
        </div>
      )}
      {rows.length > 0 && (
        <div className="grid gap-0.5 rounded-[6px] border border-border/60 p-1">
          {rows.map((l, i) => (
            <ShowcaseRow key={i} link={l} />
          ))}
        </div>
      )}
    </>
  );
}

function ShowcaseCard({ link: { label, desc, href, Icon } }: { link: ResolvedLink }) {
  return (
    <LinkOrText as="div" href={href} className="group block">
      <GridCard seed={label} className="h-full">
        <div className="flex items-start gap-3 p-3.5">
          {Icon && (
            <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-border bg-background text-brand-ink transition-colors group-hover:border-brand/60">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          <span className="min-w-0">
            <span className="block text-sm font-semibold leading-tight text-foreground">
              {label}
            </span>
            <span className="mt-1 block text-xs leading-snug text-muted-foreground">{desc}</span>
          </span>
        </div>
      </GridCard>
    </LinkOrText>
  );
}

function ShowcaseRow({ link: { label, href, Icon } }: { link: ResolvedLink }) {
  return (
    <LinkOrText
      href={href}
      className="group flex items-center gap-2.5 rounded-[6px] px-2 py-2 text-sm text-foreground transition-colors hover:bg-muted"
    >
      {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
      {href && (
        <MegaMenuArrowIcon
          className="h-3.5 w-3.5 shrink-0 -translate-x-1 text-muted-foreground opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100"
          aria-hidden="true"
        />
      )}
    </LinkOrText>
  );
}

const LINK_LISTS: Record<MegaMenuColumnLook, ComponentType<{ links: ResolvedLink[] }>> = {
  classic: ClassicLinks,
  showcase: ShowcaseLinks,
  mobile: MobileLinks,
};

/**
 * Category column: Foxiz-style "Category Mega Menu" - fetches recent posts
 * from the chosen category and renders a 2-column thumbnail grid with title.
 */
function CategoryColumn({ col, lang }: { col: MegaMenuColumn; lang: MegaMenuLang }) {
  const { t } = useTranslation();
  const slug = (col.categorySlug ?? "").trim();
  const limit = Math.min(Math.max(Number(col.postCount) || 4, 1), 8);
  const title = pickLocalized(col, "title", lang);
  const viewAll = realHref(col.viewAllHref) || `/category/${slug}`;

  const { data, isLoading, isError, isPlaceholderData } = useQuery(
    megaMenuCategoryQueryOptions(slug, limit, lang),
  );

  const heading = title || data?.catName || "";

  if (!slug) return <CanvasHint>{t("builder.canvasHint.megaMenuCategory")}</CanvasHint>;
  // Bez tego po usunięciu kategorii zostawał nagłówek i „Zobacz” do strony 404.
  if (data && !isPlaceholderData && !data.catName && data.posts.length === 0) {
    return <CanvasHint>{t("builder.canvasHint.megaMenuCategoryGone", { slug })}</CanvasHint>;
  }

  return (
    <div className="min-w-0 space-y-3">
      {heading && (
        <div className="flex items-center justify-between">
          <ColumnHeading title={heading} href={col.href} lang={lang} />
          <AppLink
            href={viewAll}
            className="text-[10px] font-semibold text-brand-ink hover:underline uppercase tracking-wider"
          >
            {t("megaMenu.viewAll")} →
          </AppLink>
        </div>
      )}
      {isLoading && (
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: limit }).map((_, i) => (
            <div key={i} className="space-y-1.5">
              <div className="aspect-[4/3] rounded-md bg-muted animate-pulse" />
              <div className="h-3 rounded bg-muted animate-pulse" />
              <div className="h-3 w-2/3 rounded bg-muted animate-pulse" />
            </div>
          ))}
        </div>
      )}
      {!isLoading && data && data.posts.length > 0 && (
        <ul className="grid grid-cols-2 gap-3">
          {data.posts.map((p) => (
            <li key={p.id}>
              <AppLink href={p.href} className="group block space-y-1.5">
                <div className="aspect-[4/3] rounded-md overflow-hidden bg-muted">
                  {p.cover ? (
                    <img
                      src={safeImageUrl(p.cover)}
                      srcSet={
                        buildImageSrcSet(safeImageUrl(p.cover), MENU_THUMB_WIDTHS) || undefined
                      }
                      sizes="(max-width: 768px) 45vw, 200px"
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : null}
                </div>
                <div className="text-xs font-semibold text-foreground leading-snug line-clamp-3 group-hover:text-brand-ink transition">
                  {p.title}
                </div>
              </AppLink>
            </li>
          ))}
        </ul>
      )}
      {!isLoading && data && data.posts.length === 0 && (
        <div className="text-xs text-muted-foreground italic">{t("megaMenu.emptyCategory")}</div>
      )}
      {isError && <CanvasHint>{t("builder.canvasHint.loadFailed")}</CanvasHint>}
    </div>
  );
}

/** Allowed aspect ratios; used for legacy normalization. */
const ALLOWED_RATIOS: ReadonlyArray<FeaturedAspectRatio> = ["16/10", "16/9", "4/3", "1/1", "3/4"];

/**
 * Normalize a (possibly legacy / partial / malformed) MegaMenuFeatured into a
 * safe shape with focalX/focalY/aspectRatio/placeholderColor defaults applied.
 * Accepts numeric strings (e.g. "50") and clamps out-of-range values.
 */
export function normalizeFeatured(
  raw: MegaMenuFeatured | null | undefined,
): Required<Pick<MegaMenuFeatured, "focalX" | "focalY" | "aspectRatio">> & MegaMenuFeatured {
  const src: MegaMenuFeatured = raw ?? {};
  const fx = clamp01(toNum(src.focalX, 50));
  const fy = clamp01(toNum(src.focalY, 50));
  const ratio: FeaturedAspectRatio =
    src.aspectRatio && ALLOWED_RATIOS.includes(src.aspectRatio) ? src.aspectRatio : "16/10";
  const placeholderColor =
    typeof src.placeholderColor === "string" && src.placeholderColor.trim()
      ? src.placeholderColor
      : undefined;
  return { ...src, focalX: fx, focalY: fy, aspectRatio: ratio, placeholderColor };
}

function FeaturedCard({ featured, lang }: { featured: MegaMenuFeatured; lang: MegaMenuLang }) {
  const f = normalizeFeatured(featured);
  const title = pickLocalized(f, "title", lang);
  const excerpt = pickLocalized(f, "excerpt", lang);
  const cta = pickLocalized(f, "cta", lang);
  const href = realHref(f.href);
  const img = safeImageUrl(f.image ?? "");
  const aspectCls =
    f.aspectRatio === "16/9"
      ? "aspect-[16/9]"
      : f.aspectRatio === "4/3"
        ? "aspect-[4/3]"
        : f.aspectRatio === "1/1"
          ? "aspect-square"
          : f.aspectRatio === "3/4"
            ? "aspect-[3/4]"
            : "aspect-[16/10]";
  const placeholderStyle = f.placeholderColor ? { background: f.placeholderColor } : undefined;
  return (
    <LinkOrText
      as="div"
      href={href}
      className="block group rounded-lg overflow-hidden border border-border hover:border-brand transition"
    >
      {img && (
        <div className={`${aspectCls} overflow-hidden bg-muted relative`} style={placeholderStyle}>
          <img
            src={img}
            srcSet={buildImageSrcSet(img, MENU_THUMB_WIDTHS) || undefined}
            alt=""
            loading="lazy"
            decoding="async"
            sizes="(max-width: 768px) 90vw, 320px"
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            style={{ objectPosition: `${f.focalX}% ${f.focalY}%` }}
          />
        </div>
      )}
      <div className="p-3 space-y-1">
        {title && <div className="text-sm font-bold text-foreground leading-tight">{title}</div>}
        {excerpt && <div className="text-xs text-muted-foreground line-clamp-2">{excerpt}</div>}
        {cta && <div className="text-xs font-semibold text-brand-ink pt-1">{cta} →</div>}
      </div>
    </LinkOrText>
  );
}

function toNum(v: unknown, fallback: number): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 50;
  if (n < 0) return 0;
  if (n > 100) return 100;
  return n;
}

/** Nagłówek kolumny; jest linkiem, gdy redaktor wskazał stronę. */
function ColumnHeading({
  title,
  href,
  lang,
}: {
  title: string;
  href?: string;
  lang: MegaMenuLang;
}) {
  if (!title) return null;
  const cls = "text-[11px] font-bold tracking-widest uppercase text-muted-foreground";
  const target = realHref(href);
  if (!target) return <h4 className={cls}>{title}</h4>;
  return (
    <h4 className={cls}>
      <AppLink
        href={target}
        className="rounded-sm transition hover:text-brand-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={lang === "pl" ? `Przejdź do sekcji ${title}` : `Go to the ${title} section`}
      >
        {title}
      </AppLink>
    </h4>
  );
}
