import type * as React from "react";
// Publiczne renderery dla Phase 2 batch 6:
// breadcrumbs, reading-time, share-buttons, post-views.
// Czytają CurrentPostCtx; bez side-effectów, bezpieczne dla SSR.

import { XIcon } from "@/components/atoms/XIcon";
import { useMemo, useState, useCallback, useSyncExternalStore } from "react";
import { useCurrentPostCtx } from "@/lib/content-model/postContext";
import { useReadingTimeSettings } from "@/hooks/useReadingTimeSettings";
import { usePostViewCount } from "@/hooks/usePostViewCount";
import { computeReadingMinutes } from "@/lib/readingTime";
import { AppLink } from "@/components/atoms/AppLink";
import {
  ChevronRight,
  Home,
  Clock,
  Eye,
  // Twitter removed
  MessageCircle,
  Send,
  Mail,
  Link2,
  Check,
} from "lucide-react";
import { Facebook, Linkedin } from "@/lib/icons/brandIcons";
import { BrandIcon } from "@/components/atoms/BrandIcon";
import { cn } from "@/lib/utils";
import { uiLocale } from "@/lib/i18n/format";
import {
  CRUMB_PILL_CLASS,
  CRUMB_LINK_CLASS,
  CRUMB_CURRENT_CLASS,
  CRUMB_SEPARATOR_CLASS,
} from "@/components/Breadcrumbs";

type Lang = "pl" | "en";

const L = {
  pl: {
    home: "Strona główna",
    breadcrumbs: "Ścieżka nawigacji",
    readingTime: (m: number) => `${m} min czytania`,
    views: "wyświetleń",
    share: "Udostępnij",
    copied: "Skopiowano!",
    copy: "Kopiuj link",
  },
  en: {
    home: "Home",
    breadcrumbs: "Breadcrumb",
    readingTime: (m: number) => `${m} min read`,
    views: "views",
    share: "Share",
    copied: "Copied!",
    copy: "Copy link",
  },
} as const;

// -------- Breadcrumbs --------

interface BreadcrumbsProps {
  separator?: string;
  showHome?: boolean;
  lang?: Lang;
  cls?: string;
}

export function BreadcrumbsView({
  separator = "/",
  showHome = true,
  lang = "pl",
  cls,
}: BreadcrumbsProps) {
  const ctx = useCurrentPostCtx();
  const t = L[lang];
  // Zależność to tablica z kontekstu (stabilna), nie `?? []` tworzone w każdym
  // renderze - inaczej memo liczyło się od nowa przy każdym renderze.
  const crumbs = ctx?.breadcrumbs;

  const items = useMemo(() => {
    const trail = (crumbs ?? []).filter((crumb) => crumb.href !== "/");
    return showHome ? [{ label: t.home, href: "/" }, ...trail] : trail;
  }, [showHome, crumbs, t.home]);

  if (items.length === 0) return null;

  return (
    <nav aria-label={t.breadcrumbs} className={cn("min-w-0", cls)}>
      <ol role="list" className={cn("not-prose", CRUMB_PILL_CLASS)}>
        {items.map((c, i) => {
          const last = i === items.length - 1;
          const isHomeIcon = i === 0 && showHome;
          return (
            <li key={`${c.label}-${i}`} className="inline-flex min-w-0 items-center gap-1.5">
              {i > 0 &&
                (separator === "/" ? (
                  <ChevronRight className={CRUMB_SEPARATOR_CLASS} aria-hidden />
                ) : (
                  <span aria-hidden className="shrink-0 text-muted-foreground/60">
                    {separator}
                  </span>
                ))}
              {!last && c.href ? (
                <AppLink
                  href={c.href}
                  className={cn(CRUMB_LINK_CLASS, "min-w-0 truncate")}
                  title={isHomeIcon ? c.label : undefined}
                >
                  {isHomeIcon ? (
                    <>
                      <Home className="size-4 shrink-0" aria-hidden />
                      <span className="sr-only">{c.label}</span>
                    </>
                  ) : (
                    <span className="truncate">{c.label}</span>
                  )}
                </AppLink>
              ) : (
                <span
                  aria-current={last ? "page" : undefined}
                  className={last ? CRUMB_CURRENT_CLASS : "min-w-0 truncate"}
                >
                  {c.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// -------- Reading time --------

interface ReadingTimeProps {
  wpm?: number;
  prefix?: string;
  lang?: Lang;
  cls?: string;
}

export function ReadingTimeView({ wpm, prefix = "", lang = "pl", cls }: ReadingTimeProps) {
  const ctx = useCurrentPostCtx();
  // Parametry z /admin/reading-time; jawne `wpm` ustawione na bloku w CMS
  // nadal wygrywa jako świadomy override tego jednego widgetu.
  const settings = useReadingTimeSettings();
  const t = L[lang];

  const minutes = useMemo(() => {
    if (!settings.enabled) return null;
    // ctx.readingTimeMin jest liczony w $.tsx tym samym rdzeniem (jedno
    // źródło prawdy) - fallback poniżej działa tylko poza stroną wpisu.
    if (typeof ctx?.readingTimeMin === "number" && ctx.readingTimeMin > 0)
      return ctx.readingTimeMin;
    const text = lang === "pl" ? ctx?.excerpt_pl : ctx?.excerpt_en;
    if (!(text ?? "").trim()) return null;
    const effective = wpm ? { ...settings, wpm_pl: wpm, wpm_en: wpm } : settings;
    const m = computeReadingMinutes({ extraText: text }, lang, effective);
    return m > 0 ? m : null;
  }, [settings, ctx?.readingTimeMin, ctx?.excerpt_pl, ctx?.excerpt_en, lang, wpm]);

  if (minutes == null) return null;

  return (
    <span
      className={`cms-meta inline-flex items-center gap-1.5 text-muted-foreground ${cls ?? ""}`}
    >
      <Clock className="w-3.5 h-3.5" aria-hidden />
      {prefix ? <span>{prefix}</span> : null}
      <span>{t.readingTime(minutes)}</span>
    </span>
  );
}

// -------- Post views --------

interface PostViewsProps {
  suffix?: string;
  lang?: Lang;
  cls?: string;
}

export function PostViewsView({ suffix, lang = "pl", cls }: PostViewsProps) {
  const t = L[lang];
  const count = usePostViewCount(true);
  if (count === null) return null;
  const formatted = new Intl.NumberFormat(uiLocale(lang)).format(count);
  return (
    <span
      className={`cms-meta inline-flex items-center gap-1.5 text-muted-foreground ${cls ?? ""}`}
    >
      <Eye className="w-3.5 h-3.5" aria-hidden />
      <span className="tabular-nums">{formatted}</span>
      <span>{suffix && suffix.trim() ? suffix : t.views}</span>
    </span>
  );
}

// -------- Share buttons --------

type Network = "facebook" | "x" | "linkedin" | "whatsapp" | "telegram" | "email" | "copy";

const NETWORK_META: Record<
  Network,
  { label: string; Icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  facebook: { label: "Facebook", Icon: Facebook, color: "bg-[#1877F2] text-white" },
  x: { label: "X", Icon: XIcon, color: "bg-foreground text-background" },
  linkedin: { label: "LinkedIn", Icon: Linkedin, color: "bg-[#0A66C2] text-white" },
  whatsapp: { label: "WhatsApp", Icon: MessageCircle, color: "bg-[#25D366] text-white" },
  telegram: { label: "Telegram", Icon: Send, color: "bg-[#229ED9] text-white" },
  email: { label: "Email", Icon: Mail, color: "bg-muted text-foreground" },
  copy: { label: "Copy", Icon: Link2, color: "bg-muted text-foreground" },
};

// Adres strony dla przycisków udostępniania. Serwer go nie zna, a React 19 nie
// łata różnic atrybutów przy hydratacji - adres przeczytany z `window` w ciele
// renderu zostawiał w DOM-ie serwerowe `sharer.php?u=` (pusto). Migawka
// serwera (pusta) obowiązuje więc także w hydratacji, a adres przeglądarki
// wchodzi zaraz po niej; zwykły render kliencki czyta go od razu.
const noLocationEvents = () => () => {};
const readPageUrl = () => window.location.href;
const serverPageUrl = () => "";

interface ShareProps {
  networks?: string[];
  variant?: "filled" | "outline" | "ghost";
  lang?: Lang;
  cls?: string;
}

export function ShareButtonsView({ networks, variant = "filled", lang = "pl", cls }: ShareProps) {
  const ctx = useCurrentPostCtx();
  const t = L[lang];
  const [copied, setCopied] = useState(false);

  const list = (networks?.length ? networks : ["facebook", "x", "linkedin", "copy"]).filter(
    (n): n is Network => n in NETWORK_META,
  );

  const url = useSyncExternalStore(noLocationEvents, readPageUrl, serverPageUrl);
  const title =
    (lang === "pl" ? ctx?.title_pl : ctx?.title_en) ?? ctx?.title_pl ?? ctx?.title_en ?? "";

  const buildHref = useCallback(
    (n: Network): string => {
      const u = encodeURIComponent(url);
      const txt = encodeURIComponent(title);
      switch (n) {
        case "facebook":
          return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
        case "x":
          return `https://twitter.com/intent/tweet?url=${u}&text=${txt}`;
        case "linkedin":
          return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
        case "whatsapp":
          return `https://wa.me/?text=${txt}%20${u}`;
        case "telegram":
          return `https://t.me/share/url?url=${u}&text=${txt}`;
        case "email":
          return `mailto:?subject=${txt}&body=${u}`;
        default:
          return "#";
      }
    },
    [url, title],
  );

  const onCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* noop */
    }
  }, [url]);

  const variantCls = (active: string): string => {
    if (variant === "outline")
      return "bg-transparent border border-border text-foreground hover:bg-muted";
    if (variant === "ghost")
      return "bg-transparent text-muted-foreground hover:text-foreground hover:bg-muted";
    return `${active} border border-transparent hover:opacity-90`;
  };

  return (
    <div
      className={`flex flex-wrap items-center gap-2 ${cls ?? ""}`}
      role="group"
      aria-label={t.share}
    >
      <span className="text-sm font-medium text-foreground mr-1">{t.share}:</span>
      {list.map((n) => {
        const meta = NETWORK_META[n];
        const { Icon } = meta;
        const brandName: Record<Network, string> = {
          facebook: "facebook",
          x: "x",
          linkedin: "linkedin",
          whatsapp: "whatsapp",
          telegram: "telegram",
          email: "email",
          copy: "copy",
        };
        // `cms-button` i `data-icon-inherit`: kolor linków i ikon z ustawień
        // globalnych nie zastępuje koloru etykiety na tle marki.
        const className = `cms-button inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-xs font-medium transition-colors ${variantCls(meta.color)}`;
        if (n === "copy") {
          return (
            <button
              key={n}
              type="button"
              onClick={onCopy}
              className={className}
              data-icon-inherit=""
              aria-label={copied ? t.copied : t.copy}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
              <span>{copied ? t.copied : t.copy}</span>
            </button>
          );
        }
        return (
          <a
            key={n}
            href={buildHref(n)}
            target="_blank"
            rel="noopener noreferrer"
            className={className}
            data-icon-inherit=""
            aria-label={`${t.share} ${meta.label}`}
          >
            <BrandIcon
              name={brandName[n]}
              fallback={Icon}
              className="w-3.5 h-3.5"
              alt={meta.label}
            />
            <span>{meta.label}</span>
          </a>
        );
      })}
    </div>
  );
}
