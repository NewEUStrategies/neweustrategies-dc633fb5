// Publiczne renderery dla Phase 2 batch 7: author-bio, related-posts.
import { htmlToPlainText } from "@/lib/sanitize";
import { externalHref } from "@/lib/content/linkAddress";
import { tileGrid } from "@/lib/content-model/tileGrid";
// Korzystają z CurrentPostCtx (author, categories, tags); dociąganie danych
// idzie przez react-query (blocks.ts), więc prefetch SSR w loaderze $.tsx
// renderuje powiązane wpisy również dla crawlerów.

import { useMemo, type ComponentType, type SVGProps } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  authorPostsCountQueryOptions,
  authorProfileByIdQueryOptions,
  relatedPostsBlockQueryOptions,
} from "@/lib/queries/blocks";
import {
  useCurrentPostCtx,
  type CurrentPostAuthor,
  type CustomAuthorSocial,
} from "@/lib/content-model/postContext";
import { AppLink } from "@/components/atoms/AppLink";
import { profileHref as buildProfileHref } from "@/lib/profile/profileHref";
import { localizedPath } from "@/lib/i18n/localePath";
import { OptimizedImage } from "@/components/atoms/OptimizedImage";
import { LEGACY_AVATAR_RESPONSIVE_WIDTHS } from "@/lib/cropSizes";
import { ProfileCard, type ProfileCardStyle } from "@/components/ui/profile-card";

import { formatDate, formatDateAttr } from "@/lib/i18n/format";
import { postHref, type PostHrefSource } from "@/lib/routing/postHref";
import { User, Mail, Phone, Globe, Music, Link as LinkIcon } from "lucide-react";
import { Linkedin, Facebook, Instagram } from "@/lib/icons/brandIcons";
import { BrandIcon } from "@/components/atoms/BrandIcon";

// X (dawniej Twitter) - własny logotyp. Lucide nie zawiera ikony X.
const XIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
    <path d="M18.244 2H21.5l-7.51 8.583L23 22h-6.938l-5.44-6.62L4.28 22H1.02l8.036-9.187L1 2h7.084l4.926 6.02L18.244 2Zm-2.43 18h1.858L7.29 4H5.316l10.498 16Z" />
  </svg>
);

type Lang = "pl" | "en";

// Forma licznika z reguł CLDR: „22 wpisy", ale „12 wpisów" i „0 wpisów" -
// samo `n < 5` myliło zero i każdą dziesiątkę powyżej dwudziestu.
const PL_PLURAL = new Intl.PluralRules("pl-PL");
const PL_POSTS: Record<string, string> = { one: "wpis", few: "wpisy" };

const L = {
  pl: {
    about: "O autorze",
    posts: (n: number) => `${n} ${PL_POSTS[PL_PLURAL.select(n)] ?? "wpisów"}`,
    related: "Powiązane wpisy",
    viewProfile: "Zobacz profil",
    contact: "Kontakt",
    website: "Strona internetowa",
    authorLinks: "Linki autora",
  },
  en: {
    about: "About the author",
    posts: (n: number) => `${n} ${n === 1 ? "post" : "posts"}`,
    related: "Related posts",
    viewProfile: "View profile",
    contact: "Contact",
    website: "Website",
    authorLinks: "Author links",
  },
} as const;

// -------- Author bio --------

interface AuthorBioProps {
  showAvatar?: boolean;
  showSocial?: boolean;
  showPostsCount?: boolean;
  variant?: "card" | "inline" | "minimal" | "split" | "profile";
  lang?: Lang;
  cls?: string;
  /** Explicit author id - overrides the author from the current post context. */
  authorId?: string;
  /** Fully materialized author - used by the admin preview to avoid fetching. */
  authorOverride?: CurrentPostAuthor | null;
  /**
   * Ustawienia prezentacji wariantu „profile". Te same klucze wystawia panel
   * widgetu `author-profile-card` w builderze - patrz lib/content-model/profileCardStyle.
   */
  profileStyle?: ProfileCardStyle;
}

export function AuthorBioView({
  showAvatar = true,
  showSocial = true,
  showPostsCount = true,
  variant = "card",
  lang = "pl",
  cls,
  authorId,
  authorOverride,
  profileStyle,
}: AuthorBioProps) {
  const ctx = useCurrentPostCtx();
  const t = L[lang];
  const { data: fetched } = useQuery({
    ...authorProfileByIdQueryOptions(authorId ?? ""),
    enabled: !authorOverride && !!authorId,
  });
  // Wybrana osoba, której profilu jeszcze nie ma albo nie jest publiczny, NIE
  // spada na autora wpisu: notka podpisywała się przez chwilę innym człowiekiem.
  const author: CurrentPostAuthor | null = authorOverride
    ? authorOverride
    : fetched
      ? {
          id: fetched.id,
          name: fetched.display_name ?? undefined,
          slug: fetched.slug ?? undefined,
          avatarUrl: fetched.avatar_url ?? undefined,
          bio_pl: fetched.bio_pl ?? undefined,
          bio_en: fetched.bio_en ?? undefined,
          jobTitle: fetched.job_title ?? undefined,
          contactEmail: undefined,
          xUrl: fetched.twitter_url ?? undefined,
          twitterUrl: fetched.twitter_url ?? undefined,
          linkedinUrl: fetched.linkedin_url ?? undefined,
          facebookUrl: fetched.facebook_url ?? undefined,
          instagramUrl: fetched.instagram_url ?? undefined,
          spotifyUrl: fetched.spotify_url ?? undefined,
          websiteUrl: fetched.website_url ?? undefined,
        }
      : authorId
        ? null
        : (ctx?.author ?? null);
  const { data: postsCountData } = useQuery({
    ...authorPostsCountQueryOptions(author?.id ?? ""),
    enabled: showPostsCount && !!author?.id,
  });
  const postsCount = postsCountData ?? null;

  // Bez placeholderów: jeśli autor nie jest ustawiony, blok znika (nie mrugają
  // przykładowe dane na produkcji).
  if (!author?.name) return null;

  const bio = htmlToPlainText(
    (lang === "en" ? author.bio_en : author.bio_pl) ?? author.bio_pl ?? author.bio_en ?? "",
  );
  // Zakodowany slug i prefiks języka treści - te same pomocniki co reszta
  // aplikacji, więc bio na stronie EN nie prowadzi do profilu PL.
  const profileHref = author.slug
    ? localizedPath(buildProfileHref({ slug: author.slug, isAuthor: true }), lang)
    : null;

  type IconCmp = ComponentType<SVGProps<SVGSVGElement>>;
  interface SocialItem {
    key: string;
    href: string;
    label: string;
    Icon?: IconCmp;
    iconUrl?: string;
  }
  const { contactEmail, phone } = author;
  const links: SocialItem[] = [
    { key: "x", href: author.xUrl ?? author.twitterUrl, label: "X", Icon: XIcon },
    { key: "linkedin", href: author.linkedinUrl, label: "LinkedIn", Icon: Linkedin },
    { key: "facebook", href: author.facebookUrl, label: "Facebook", Icon: Facebook },
    { key: "instagram", href: author.instagramUrl, label: "Instagram", Icon: Instagram },
    { key: "spotify", href: author.spotifyUrl, label: "Spotify", Icon: Music },
    { key: "website", href: author.websiteUrl, label: t.website, Icon: Globe },
    // Własne linki - ikona wgrana przez redakcję, a bez niej ogólny znak linku.
    ...(author.customSocials ?? []).map(({ url, label, iconUrl }: CustomAuthorSocial, i) => ({
      key: `custom-${i}`,
      href: url,
      label: label || url,
      Icon: iconUrl ? undefined : LinkIcon,
      iconUrl,
    })),
  ].flatMap(({ href, ...item }) => {
    const address = externalHref(href);
    return address ? [{ ...item, href: address }] : [];
  });
  const socials: SocialItem[] = [
    ...(contactEmail
      ? [{ key: "email", href: `mailto:${contactEmail}`, label: contactEmail, Icon: Mail }]
      : []),
    ...(phone
      ? [{ key: "phone", href: `tel:${phone.replace(/\s+/g, "")}`, label: phone, Icon: Phone }]
      : []),
    ...links,
  ];

  const isSplit = variant === "split";
  const avatarSize =
    variant === "card"
      ? "w-24 h-24"
      : variant === "inline"
        ? "w-16 h-16"
        : isSplit
          ? "w-full aspect-square max-w-[220px]"
          : "w-11 h-11";
  // Ujednolicone zaokrąglenie 6px dla wszystkich wariantów (avatar + social).
  const avatarShape = "rounded-[6px]";
  const avatar = showAvatar ? (
    author.avatarUrl ? (
      <OptimizedImage
        src={author.avatarUrl}
        alt={author.name}
        className={`${avatarShape} object-cover w-full h-full ${isSplit ? "shadow-sm" : "ring-2 ring-border"}`}
        responsive
        // Awatar bez zmian (decyzja właściciela 2026-10-08): dawna drabina i adres absolutny.
        responsiveWidths={LEGACY_AVATAR_RESPONSIVE_WIDTHS}
        sizes={isSplit ? "220px" : "96px"}
      />
    ) : (
      <div
        className={`w-full h-full ${avatarShape} bg-muted flex items-center justify-center text-muted-foreground ${isSplit ? "shadow-sm" : "ring-2 ring-border"}`}
      >
        <User className="w-1/2 h-1/2" aria-hidden />
      </div>
    )
  ) : null;

  const socialIcons = showSocial && socials.length > 0 && (
    <div className="flex items-center gap-1.5 flex-wrap">
      {socials.map(({ key, href, label, Icon, iconUrl }) => (
        <a
          key={key}
          href={href}
          target={href.startsWith("mailto:") || href.startsWith("tel:") ? undefined : "_blank"}
          rel={href.startsWith("mailto:") || href.startsWith("tel:") ? undefined : "noreferrer"}
          aria-label={label}
          title={label}
          className="inline-flex items-center justify-center w-8 h-8 rounded-[6px] border border-border text-muted-foreground hover:text-foreground hover:border-foreground/40 hover:bg-muted transition-colors overflow-hidden"
        >
          {iconUrl ? (
            <img
              src={iconUrl}
              alt=""
              width={14}
              height={14}
              className="object-contain"
              loading="lazy"
            />
          ) : Icon ? (
            <BrandIcon name={key} fallback={Icon} width={14} height={14} aria-hidden alt="" />
          ) : (
            <LinkIcon width={14} height={14} aria-hidden />
          )}
        </a>
      ))}
    </div>
  );

  const displayNameEl = profileHref ? (
    <AppLink href={profileHref} className="hover:text-primary transition-colors">
      {author.name}
    </AppLink>
  ) : (
    <>{author.name}</>
  );

  // Wariant „profile": kwadratowy portret + karta nachodząca na zdjęcie.
  // Rysuje go ta sama molekuła, co widget `author-profile-card` w builderze,
  // więc oba edytory i strona publiczna pokazują identyczny układ.
  if (variant === "profile") {
    return (
      <ProfileCard
        className={cls}
        name={author.name}
        title={author.jobTitle}
        description={bio || undefined}
        imageUrl={showAvatar ? author.avatarUrl : undefined}
        socials={showSocial ? socials : []}
        socialsLabel={t.authorLinks}
        profileHref={profileHref}
        eyebrow={t.about}
        meta={showPostsCount && postsCount !== null ? t.posts(postsCount) : undefined}
        {...profileStyle}
      />
    );
  }

  if (variant === "minimal") {
    return (
      <div className={`not-prose flex items-center gap-3 ${cls ?? ""}`}>
        {showAvatar && <div className={`${avatarSize} shrink-0`}>{avatar}</div>}
        <div className="min-w-0">
          <div
            className="text-foreground font-semibold leading-tight"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {displayNameEl}
          </div>
          {author.jobTitle && (
            <div className="text-xs text-muted-foreground">{author.jobTitle}</div>
          )}
          {showPostsCount && postsCount !== null && (
            <div className="text-[11px] text-muted-foreground mt-0.5">{t.posts(postsCount)}</div>
          )}
        </div>
      </div>
    );
  }

  if (variant === "inline") {
    return (
      <div className={`not-prose flex items-start gap-4 py-4 ${cls ?? ""}`}>
        {showAvatar && <div className={`${avatarSize} shrink-0`}>{avatar}</div>}
        <div className="flex-1 min-w-0 space-y-1.5">
          <div
            className="text-base font-semibold text-foreground leading-tight"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {displayNameEl}
          </div>
          {author.jobTitle && (
            <div className="text-xs uppercase tracking-wide text-muted-foreground">
              {author.jobTitle}
            </div>
          )}
          {bio && (
            <p className="text-sm text-muted-foreground m-0 line-clamp-2 whitespace-pre-line">
              {bio}
            </p>
          )}
          <div className="flex items-center gap-3 pt-1">
            {socialIcons}
            {showPostsCount && postsCount !== null && (
              <span className="text-[11px] text-muted-foreground">{t.posts(postsCount)}</span>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (variant === "split") {
    const contactHref = author.contactEmail ? `mailto:${author.contactEmail}` : null;
    return (
      <aside
        className={`not-prose overflow-hidden rounded-[7px] border border-border bg-card shadow-sm ${cls ?? ""}`}
      >
        <div className="flex flex-wrap">
          {showAvatar && (
            <div
              className="flex items-center justify-center bg-primary/90 p-6"
              style={{ flex: "1 1 10rem" }}
            >
              <div className={avatarSize}>{avatar}</div>
            </div>
          )}
          <div className="min-w-0 p-5 md:p-6 space-y-3" style={{ flex: "2 1 20rem" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                className="text-lg md:text-xl font-bold text-primary m-0 leading-tight"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {displayNameEl}
              </h3>
              {author.jobTitle && (
                <span className="inline-flex items-center rounded-[6px] bg-primary/10 text-primary px-3 py-1 text-[11px] font-semibold uppercase tracking-wide">
                  {author.jobTitle}
                </span>
              )}
            </div>
            {bio && (
              <p className="text-sm text-muted-foreground m-0 leading-relaxed line-clamp-3 whitespace-pre-line">
                {bio}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {contactHref && (
                <a
                  href={contactHref}
                  className="border border-transparent cms-button inline-flex items-center gap-2 rounded-[6px] bg-primary text-primary-foreground px-4 py-2 text-xs font-semibold hover:bg-primary/90 transition-colors"
                >
                  <Mail width={14} height={14} aria-hidden />
                  {t.contact}
                </a>
              )}
              {profileHref && (
                <AppLink
                  href={profileHref}
                  className="cms-button inline-flex items-center gap-2 rounded-[6px] border border-primary text-primary px-4 py-2 text-xs font-semibold hover:bg-primary/10 transition-colors"
                >
                  <User width={14} height={14} aria-hidden />
                  {t.viewProfile}
                </AppLink>
              )}
            </div>
            {(socialIcons || (showPostsCount && postsCount !== null)) && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                {socialIcons ?? <span />}
                {showPostsCount && postsCount !== null && (
                  <span className="text-[11px] text-muted-foreground">{t.posts(postsCount)}</span>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>
    );
  }

  // card
  return (
    <aside
      className={`not-prose rounded-2xl border border-border bg-card p-6 shadow-sm ${cls ?? ""}`}
    >
      <div className="flex items-start gap-5">
        {showAvatar && <div className={`${avatarSize} shrink-0`}>{avatar}</div>}
        <div className="flex-1 min-w-0">
          <div className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
            {t.about}
          </div>
          <div
            className="text-2xl font-bold text-foreground leading-tight mt-1"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {displayNameEl}
          </div>
          {author.jobTitle && (
            <div className="text-sm text-muted-foreground mt-0.5">{author.jobTitle}</div>
          )}
          {bio && (
            <p className="text-sm text-foreground/80 mt-3 m-0 leading-relaxed whitespace-pre-line">
              {bio}
            </p>
          )}
          <div className="mt-4 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              {showPostsCount && postsCount !== null && <span>{t.posts(postsCount)}</span>}
              {profileHref && (
                <AppLink href={profileHref} className="text-primary hover:underline font-medium">
                  {t.viewProfile} →
                </AppLink>
              )}
            </div>
            {socialIcons}
          </div>
        </div>
      </div>
    </aside>
  );
}

// -------- Related posts --------

interface RelatedPostsProps {
  limit?: number;
  strategy?: "category" | "tag" | "author" | "latest";
  layout?: "grid" | "list" | "compact";
  heading?: string;
  lang?: Lang;
  cls?: string;
}

/** `slug` i opcjonalny `parent_page` (adres kanoniczny karty) - z `PostHrefSource`. */
interface RelatedRow extends PostHrefSource {
  id: string;
  title_pl: string | null;
  title_en: string | null;
  cover_image_url: string | null;
  published_at: string | null;
}

/** Tytuł w języku strony, a bez tłumaczenia drugi język (jak `PostTitleView`). */
function relatedTitle(p: RelatedRow, lang: Lang): string {
  const [primary, secondary] = lang === "en" ? [p.title_en, p.title_pl] : [p.title_pl, p.title_en];
  if (primary?.trim()) return primary;
  return secondary?.trim() ? secondary : "";
}

export function RelatedPostsView({
  limit = 3,
  strategy = "category",
  layout = "grid",
  heading,
  lang = "pl",
  cls,
}: RelatedPostsProps) {
  const ctx = useCurrentPostCtx();
  const t = L[lang];

  const currentId = ctx?.id ?? null;
  const categorySlugs = useMemo(
    () => (ctx?.categories ?? []).map((c) => c.slug),
    [ctx?.categories],
  );
  const tagSlugs = useMemo(() => (ctx?.tags ?? []).map((tg) => tg.slug), [ctx?.tags]);
  const authorId = ctx?.author?.id ?? null;

  const { data } = useQuery(
    relatedPostsBlockQueryOptions({
      currentId,
      strategy,
      categorySlugs,
      tagSlugs,
      authorId,
      limit,
    }),
  );
  const posts: RelatedRow[] = data ?? [];

  if (posts.length === 0) return null;

  const title = heading?.trim() || t.related;

  if (layout === "compact") {
    return (
      <section className={`not-prose ${cls ?? ""}`} aria-label={title}>
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3">
          {title}
        </h3>
        <ul role="list" className="flex flex-col gap-2 list-none m-0 p-0">
          {posts.map((p) => {
            const tt = relatedTitle(p, lang);
            return (
              <li key={p.id}>
                <AppLink href={postHref(p)} className="text-sm text-foreground hover:text-primary">
                  {tt}
                </AppLink>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  const isGrid = layout === "grid";

  return (
    <section className={`not-prose ${cls ?? ""}`} aria-label={title}>
      <h3 className="font-serif text-xl font-semibold text-foreground mb-4">{title}</h3>
      <ul
        role="list"
        {...(isGrid && tileGrid(3))}
        className={`${isGrid ? "grid" : "flex flex-col"} gap-5 list-none m-0 p-0`}
      >
        {posts.map((p) => {
          const tt = relatedTitle(p, lang);
          const href = postHref(p);
          return (
            <li key={p.id} className={isGrid ? "flex flex-col gap-2" : "flex gap-4 items-start"}>
              {p.cover_image_url && (
                <AppLink
                  href={href}
                  className={
                    isGrid
                      ? "block overflow-hidden rounded-lg"
                      : "block overflow-hidden rounded-lg shrink-0 w-32"
                  }
                  style={{ aspectRatio: "4 / 3" }}
                >
                  <OptimizedImage
                    src={p.cover_image_url}
                    alt={tt}
                    className="w-full h-full object-cover"
                    responsive
                    sizes={isGrid ? "(max-width: 768px) 100vw, 400px" : "128px"}
                  />
                </AppLink>
              )}
              <div className={isGrid ? "" : "flex-1 min-w-0"}>
                <h4 className="font-serif text-base leading-tight m-0">
                  <AppLink href={href} className="text-foreground hover:text-primary">
                    {tt}
                  </AppLink>
                </h4>
                {p.published_at && (
                  <time
                    className="text-xs text-muted-foreground mt-1 block"
                    dateTime={formatDateAttr(p.published_at)}
                  >
                    {formatDate(p.published_at, lang, { dateStyle: "medium" })}
                  </time>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
