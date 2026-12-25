// Publiczne renderery dla bloków kontekstowych (post-* / site-*).
import { htmlToPlainText } from "@/lib/sanitize";
// Czerpią dane z CurrentPostCtx (dla post-*) i site_settings (dla site-*).

import { useCurrentPostCtx } from "@/lib/content-model/postContext";
import { useSiteSetting } from "@/lib/useSiteSetting";
import { AppLink } from "@/components/atoms/AppLink";
import { profileHref } from "@/lib/profile/profileHref";
import { localizedPath } from "@/lib/i18n/localePath";
import { OptimizedImage } from "@/components/atoms/OptimizedImage";
import { formatDate as intlFormatDate, formatDateAttr, formatDateShort } from "@/lib/i18n/format";
import { useNowMs } from "@/lib/time/useNowMs";
import { HeaderLogoImage } from "@/components/atoms/HeaderLogoImage";
import { headerLogoSrc, type HeaderLogoConfig } from "@/lib/brand/headerLogo";
import { effectiveSiteName, parseSeoSettings, SEO_SETTINGS_KEY } from "@/lib/seo/settings";

type Lang = "pl" | "en";

/**
 * `now` PRZYCHODZI ARGUMENTEM, nie z zegara w ciele renderu.
 *
 * Stało tu `Date.now()` wołane wprost przy formacie „relative" (opcja wystawiona
 * w edytorze bloków i w schemacie). Serwer liczył więc „3 godziny temu" do
 * HTML-a, który brzeg trzyma do 24 h - a klient po hydratacji liczył inną
 * liczbę. `now === null` (SSR i pierwszy render klienta) degraduje do daty
 * ABSOLUTNEJ, która jest identyczna po obu stronach; etykieta względna
 * pojawia się dopiero po montażu.
 */
function formatDate(
  iso: string | undefined,
  format: string,
  lang: Lang,
  now: number | null,
): string {
  if (!iso) return "";
  const d = new Date(iso);
  // Data nieczytelna schodzi na ścieżkę absolutną (ta ma własną straż i daje
  // pustkę): `Intl.RelativeTimeFormat#format(NaN)` RZUCA RangeError.
  if (format === "relative" && now !== null && Number.isFinite(d.getTime())) {
    const diff = now - d.getTime();
    const day = 86_400_000;
    const rtf = new Intl.RelativeTimeFormat(lang === "en" ? "en" : "pl", { numeric: "auto" });
    if (Math.abs(diff) < day) return rtf.format(-Math.round(diff / 3_600_000), "hour");
    const days = Math.round(diff / day);
    if (Math.abs(days) < 30) return rtf.format(-days, "day");
    if (Math.abs(days) < 365) return rtf.format(-Math.round(days / 30), "month");
    return rtf.format(-Math.round(days / 365), "year");
  }
  if (format === "short") return formatDateShort(d, lang);
  return intlFormatDate(d, lang, { dateStyle: "long" });
}

export function PostTitleView({ level, lang, cls }: { level: number; lang: Lang; cls: string }) {
  const ctx = useCurrentPostCtx();
  const text =
    (lang === "en" ? ctx?.title_en : ctx?.title_pl) ?? ctx?.title_pl ?? ctx?.title_en ?? "";
  if (!text) return null;
  const Tag = `h${Math.min(Math.max(level, 1), 4)}` as "h1" | "h2" | "h3" | "h4";
  return <Tag className={cls}>{text}</Tag>;
}

export function PostDateView({
  format,
  showUpdated,
  lang,
  cls,
}: {
  format: string;
  showUpdated: boolean;
  lang: Lang;
  cls: string;
}) {
  const ctx = useCurrentPostCtx();
  // Hook BEZWARUNKOWO przed wczesnym `return` - kolejność hooków to kontrakt.
  const now = useNowMs();
  const iso = showUpdated ? (ctx?.updatedAt ?? ctx?.publishedAt) : ctx?.publishedAt;
  if (!iso) return null;
  // Dzień z ekranu w strefie serwisu - także dla „relative" (SSR i starsze
  // wpisy pokazują datę); bez zależności od zegara, więc SSR = hydratacja.
  return (
    <time className={`text-sm text-muted-foreground ${cls}`} dateTime={formatDateAttr(iso)}>
      {formatDate(iso, format, lang, now)}
    </time>
  );
}

export function PostAuthorView({
  showAvatar,
  showBio,
  lang,
  cls,
}: {
  showAvatar: boolean;
  showBio: boolean;
  lang: Lang;
  cls: string;
}) {
  const ctx = useCurrentPostCtx();
  const a = ctx?.author;
  if (!a?.name) return null;
  const bio = (lang === "en" ? a.bio_en : a.bio_pl) ?? "";
  return (
    <div className={`not-prose flex items-start gap-3 my-4 ${cls}`}>
      {showAvatar && a.avatarUrl && (
        <img
          src={a.avatarUrl}
          alt={a.name}
          className="w-10 h-10 rounded-full object-cover"
          loading="lazy"
        />
      )}
      <div className="min-w-0">
        {a.slug ? (
          // Zakodowany slug i prefiks języka treści - jak w pozostałych
          // odnośnikach do profilu autora.
          <AppLink
            href={localizedPath(profileHref({ slug: a.slug, isAuthor: true }), lang)}
            className="font-medium text-foreground hover:text-primary"
          >
            {a.name}
          </AppLink>
        ) : (
          <span className="font-medium">{a.name}</span>
        )}
        {showBio && bio && (
          <p className="text-sm text-muted-foreground m-0 mt-1 whitespace-pre-line">
            {htmlToPlainText(bio)}
          </p>
        )}
      </div>
    </div>
  );
}

export function PostExcerptView({
  showMore,
  lang,
  cls,
}: {
  showMore: boolean;
  lang: Lang;
  cls: string;
}) {
  const ctx = useCurrentPostCtx();
  const text = (lang === "en" ? ctx?.excerpt_en : ctx?.excerpt_pl) ?? "";
  if (!text) return null;
  return (
    <p className={`text-muted-foreground ${cls}`}>
      {text}
      {showMore && ctx?.slug && (
        <>
          {" "}
          <AppLink href={ctx.href ?? `/post/${ctx.slug}`} className="text-primary hover:underline">
            {lang === "en"
              ? `Read the full analysis: ${ctx.title_en ?? ctx.title_pl ?? ""}`.trim()
              : `Przeczytaj całą analizę: ${ctx.title_pl ?? ctx.title_en ?? ""}`.trim()}
          </AppLink>
        </>
      )}
    </p>
  );
}

export function PostFeaturedImageView({
  aspect,
  rounded,
  cls,
}: {
  aspect: string;
  rounded: boolean;
  cls: string;
}) {
  const ctx = useCurrentPostCtx();
  if (!ctx?.coverUrl) return null;
  const r = rounded ? "rounded-lg" : "";
  return (
    <figure
      className={`not-prose my-4 overflow-hidden ${r} ${cls}`}
      style={{ aspectRatio: aspect.replace("/", " / ") }}
    >
      <OptimizedImage
        src={ctx.coverUrl}
        alt={ctx.title_pl ?? ctx.title_en ?? ""}
        className="w-full h-full object-cover"
        responsive
        sizes="(max-width: 768px) 100vw, 1024px"
      />
    </figure>
  );
}

export function PostTermsView({ taxonomy, cls }: { taxonomy: "categories" | "tags"; cls: string }) {
  const ctx = useCurrentPostCtx();
  const items = taxonomy === "tags" ? (ctx?.tags ?? []) : (ctx?.categories ?? []);
  if (items.length === 0) return null;
  const prefix = taxonomy === "tags" ? "/tag/" : "/category/";
  return (
    <ul role="list" className={`not-prose flex flex-wrap gap-2 list-none p-0 ${cls}`}>
      {items.map((it) => (
        <li key={it.slug}>
          <AppLink
            href={`${prefix}${it.slug}`}
            className="inline-flex items-center px-2 py-1 rounded-[6px] bg-muted text-xs hover:bg-brand hover:text-brand-foreground transition-colors"
          >
            {taxonomy === "tags" ? `#${it.name}` : it.name}
          </AppLink>
        </li>
      ))}
    </ul>
  );
}

interface SiteGeneral {
  site_name?: string;
  tagline?: string;
  /** Pola starszych wierszy; żaden ekran ich już nie zapisuje. */
  name?: string;
  logo_url?: string;
}

/**
 * Nazwa serwisu dla bloków: pole „Nazwa serwisu" z ustawień ogólnych (to samo,
 * które czyta nagłówek), a bez niego nazwa marki z ustawień SEO.
 */
function useSiteName(): string {
  const general = useSiteSetting<SiteGeneral>("general", {});
  const seo = useSiteSetting<Record<string, unknown>>(SEO_SETTINGS_KEY, {});
  return (
    general.site_name?.trim() || general.name?.trim() || effectiveSiteName(parseSeoSettings(seo))
  );
}

export function SiteTitleView({ level, cls }: { level: number; cls: string }) {
  const text = useSiteName();
  const Tag = `h${Math.min(Math.max(level, 1), 4)}` as "h1" | "h2" | "h3" | "h4";
  return (
    <Tag className={cls}>
      <AppLink href="/" className="hover:text-primary no-underline">
        {text}
      </AppLink>
    </Tag>
  );
}

export function SiteTaglineView({ cls }: { cls: string }) {
  const s = useSiteSetting<SiteGeneral>("general", {});
  if (!s.tagline) return null;
  return <p className={`text-muted-foreground ${cls}`}>{s.tagline}</p>;
}

/** Logo z Wygląd → Opcje motywu → Logo - to samo, które rysuje reszta serwisu. */
export function SiteLogoView({ width, cls }: { width: number; cls: string }) {
  const { logo } = useSiteSetting<{ logo?: HeaderLogoConfig }>("theme_options", {});
  const legacyUrl = useSiteSetting<SiteGeneral>("general", {}).logo_url;
  const name = useSiteName();
  // Blok ma do 480 px, więc pełne logo wygrywa ze znakiem mobilnym.
  const lockup: HeaderLogoConfig | undefined =
    logo?.main || logo?.main_dark
      ? { main: logo.main, main_dark: logo.main_dark, intrinsic: logo.intrinsic }
      : logo;
  if (!headerLogoSrc(lockup, false) && !legacyUrl) return null;
  const w = Math.min(480, Math.max(32, width));
  return (
    <AppLink href="/" className={`not-prose inline-block max-w-full ${cls}`} aria-label={name}>
      <span className="block max-w-full" style={{ width: w }}>
        <HeaderLogoImage
          logo={lockup}
          alt={name}
          className="h-auto w-full"
          loading="eager"
          fallback={<img src={legacyUrl} alt={name} className="h-auto w-full" loading="eager" />}
        />
      </span>
    </AppLink>
  );
}
