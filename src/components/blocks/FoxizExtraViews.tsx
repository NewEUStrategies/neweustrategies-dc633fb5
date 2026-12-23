// Publiczne renderery dla Phase 3 batch 8 (Foxiz/Ruby custom):
// post-stats, post-rating, loginout, more-posts.

import { useMemo, useState, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCurrentPostCtx } from "@/lib/content-model/postContext";
import { AppLink } from "@/components/atoms/AppLink";
import { OptimizedImage } from "@/components/atoms/OptimizedImage";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { morePostsBlockQueryOptions } from "@/lib/queries/blocks";
import { Clock, Eye, User, Calendar, FolderOpen, Star, LogIn, LogOut } from "lucide-react";
import { formatDate, uiLocale } from "@/lib/i18n/format";
import { postHref, type PostHrefSource } from "@/lib/routing/postHref";

type Lang = "pl" | "en";

const L = {
  pl: {
    minRead: (m: number) => `${m} min`,
    views: "wyświetleń",
    comments: "kom.",
    signIn: "Zaloguj się",
    signOut: "Wyloguj",
    rateTitle: "Oceń ten wpis",
    thanks: "Dziękujemy za ocenę!",
    avgOf: (a: string, n: number) => `${a} (${n})`,
    more: "Polecane dla Ciebie",
    by: "przez",
  },
  en: {
    minRead: (m: number) => `${m} min`,
    views: "views",
    comments: "cmt",
    signIn: "Sign in",
    signOut: "Sign out",
    rateTitle: "Rate this post",
    thanks: "Thanks for rating!",
    avgOf: (a: string, n: number) => `${a} (${n})`,
    more: "Recommended for you",
    by: "by",
  },
} as const;

// ============ Post Stats ============

interface PostStatsProps {
  items?: string[];
  separator?: string;
  lang?: Lang;
  cls?: string;
}

export function PostStatsView({ items, separator = "•", lang = "pl", cls }: PostStatsProps) {
  const ctx = useCurrentPostCtx();
  const t = L[lang];
  const list = items?.length ? items : ["date", "author", "reading"];

  const dateStr = useMemo(() => {
    const d = ctx?.publishedAt ? new Date(ctx.publishedAt) : null;
    if (!d || Number.isNaN(d.getTime())) return null;
    return formatDate(d, lang, { year: "numeric", month: "long", day: "numeric" });
  }, [ctx?.publishedAt, lang]);

  const readingMin = useMemo(() => {
    if (typeof ctx?.readingTimeMin === "number" && ctx.readingTimeMin > 0)
      return ctx.readingTimeMin;
    const text = lang === "pl" ? ctx?.excerpt_pl : ctx?.excerpt_en;
    const w = (text ?? "").trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(w / 220));
  }, [ctx?.readingTimeMin, ctx?.excerpt_pl, ctx?.excerpt_en, lang]);

  // Poza kontekstem wpisu (strona główna, archiwum bez wpisu) każda pozycja
  // byłaby zmyślona - np. „1 min" czytania liczone z pustego tekstu.
  if (!ctx) return null;

  const parts: { key: string; node: React.ReactNode }[] = [];
  for (const it of list) {
    if (it === "date" && dateStr) {
      parts.push({
        key: "date",
        node: (
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" aria-hidden /> {dateStr}
          </span>
        ),
      });
    } else if (it === "author" && ctx?.author?.name) {
      parts.push({
        key: "author",
        node: (
          <span className="inline-flex items-center gap-1.5">
            <User className="w-3.5 h-3.5" aria-hidden /> {t.by} {ctx.author.name}
          </span>
        ),
      });
    } else if (it === "category" && ctx?.categories?.[0]) {
      const c = ctx.categories[0];
      parts.push({
        key: "category",
        node: (
          <span className="inline-flex items-center gap-1.5">
            <FolderOpen className="w-3.5 h-3.5" aria-hidden /> {c.name}
          </span>
        ),
      });
    } else if (it === "reading") {
      parts.push({
        key: "reading",
        node: (
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" aria-hidden /> {t.minRead(readingMin)}
          </span>
        ),
      });
    } else if (it === "views" && Number.isFinite(ctx.viewCount)) {
      // Bez licznika w kontekście pozycja znika (jak „comments"), zamiast
      // pokazywać każdemu wpisowi „0 wyświetleń". Trasa publiczna licznika
      // jeszcze nie podaje - ma go tylko próbka podglądu buildera.
      const f = new Intl.NumberFormat(uiLocale(lang)).format(ctx.viewCount as number);
      parts.push({
        key: "views",
        node: (
          <span className="inline-flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5" aria-hidden /> {f} {t.views}
          </span>
        ),
      });
    }
    // "comments" intentionally omitted - no comments aggregate in CurrentPostCtx yet.
  }

  if (parts.length === 0) return null;

  return (
    <div
      className={`cms-meta flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground ${cls ?? ""}`}
    >
      {parts.map((p, i) => (
        <span key={p.key} className="inline-flex items-center gap-2">
          {i > 0 && (
            <span aria-hidden className="text-muted-foreground/50">
              {separator}
            </span>
          )}
          {p.node}
        </span>
      ))}
    </div>
  );
}

// ============ Post Rating (reader rating) ============

interface PostRatingProps {
  max?: number;
  label?: string;
  lang?: Lang;
  cls?: string;
}

interface AggregatedRating {
  avg: number;
  count: number;
}

/** Edytor oferuje 5 albo 10 gwiazdek; import/JSON może podać cokolwiek skończonego. */
const RATING_MAX_LIMIT = 10;

export function PostRatingView({ max = 5, label, lang = "pl", cls }: PostRatingProps) {
  const ctx = useCurrentPostCtx();
  const t = L[lang];
  // Skala całkowita 1..10: `max: 1e6` z importu tworzył milion przycisków.
  const scale = Number.isFinite(max) ? Math.min(RATING_MAX_LIMIT, Math.max(1, Math.round(max))) : 5;
  const postId = ctx?.id ?? null;
  const storageKey = postId ? `post-rating:${postId}` : null;
  const [hover, setHover] = useState<number | null>(null);
  const [mine, setMine] = useState<number | null>(null);
  const [agg, setAgg] = useState<AggregatedRating | null>(null);

  useEffect(() => {
    if (!storageKey) return;
    try {
      const v = Number(window.localStorage.getItem(storageKey));
      // Tylko ocena z bieżącej skali - śmieć w storage dawał `NaN`
      // i podziękowanie bez żadnej zaznaczonej gwiazdki.
      if (Number.isInteger(v) && v >= 1 && v <= scale) setMine(v);
    } catch {
      /* noop */
    }
  }, [storageKey, scale]);

  const rate = useCallback(
    (n: number) => {
      if (!storageKey) return;
      const previous = mine;
      setMine(n);
      try {
        window.localStorage.setItem(storageKey, String(n));
      } catch {
        /* noop */
      }
      // Local aggregate update for instant feedback; canonical persistence
      // requires a dedicated reactions table - out of scope for this block.
      // Zmiana zdania tego samego czytelnika ZASTĘPUJE jego głos - wcześniej
      // każde kliknięcie dokładało głos („3.0 (2)" od jednej osoby).
      setAgg((a) => {
        const count = a?.count ?? 0;
        const sum = (a?.avg ?? 0) * count;
        if (previous !== null && count > 0) return { avg: (sum - previous + n) / count, count };
        return { avg: (sum + n) / (count + 1), count: count + 1 };
      });
    },
    [storageKey, mine],
  );

  const stars = Array.from({ length: scale }, (_, i) => i + 1);
  const displayed = hover ?? mine ?? Math.round(agg?.avg ?? 0);
  const heading = label && label.trim() ? label : t.rateTitle;

  return (
    <div className={`inline-flex flex-col gap-1.5 ${cls ?? ""}`}>
      <div className="text-sm font-medium text-foreground">{heading}</div>
      <div
        className="inline-flex items-center gap-0.5"
        role="radiogroup"
        aria-label={heading}
        onMouseLeave={() => setHover(null)}
      >
        {stars.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={mine === n}
            aria-label={`${n}/${scale}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => rate(n)}
            className="p-0.5 transition-transform hover:scale-110"
          >
            <Star
              className={`w-5 h-5 ${n <= displayed ? "fill-yellow-400 text-yellow-400" : "text-muted-foreground/40"}`}
              aria-hidden
            />
          </button>
        ))}
        {agg ? (
          <span className="ml-2 text-xs text-muted-foreground tabular-nums">
            {t.avgOf(agg.avg.toFixed(1), agg.count)}
          </span>
        ) : null}
      </div>
      {mine !== null ? <span className="text-xs text-muted-foreground">{t.thanks}</span> : null}
    </div>
  );
}

// ============ LoginOut ============

interface LoginOutProps {
  loginHref?: string;
  showAvatar?: boolean;
  lang?: Lang;
  cls?: string;
}

export function LoginOutView({
  loginHref = "/auth",
  showAvatar = true,
  lang = "pl",
  cls,
}: LoginOutProps) {
  const t = L[lang];
  // Tożsamość czytamy z jedynego AuthProvider (__root.tsx). getUser() +
  // własny onAuthStateChange na każdy mount widgetu duplikował ruch do Auth API.
  const { user } = useAuth();
  const email = user?.email ?? null;
  const meta = (user?.user_metadata ?? {}) as {
    avatar_url?: string;
    display_name?: string;
    name?: string;
  };
  const avatar = meta.avatar_url ?? null;
  const name = meta.display_name ?? meta.name ?? null;

  const onSignOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const baseCls =
    "inline-flex items-center gap-2 text-sm font-medium px-3 py-1.5 rounded-md border border-border hover:bg-muted transition-colors";

  if (!email) {
    return (
      <AppLink href={loginHref} className={`${baseCls} ${cls ?? ""}`}>
        <LogIn className="w-4 h-4" aria-hidden />
        <span>{t.signIn}</span>
      </AppLink>
    );
  }

  const initial = (name ?? email).charAt(0).toUpperCase();

  return (
    <div className={`inline-flex items-center gap-2 ${cls ?? ""}`}>
      {showAvatar ? (
        avatar ? (
          <img
            src={avatar}
            alt={name ?? email}
            loading="lazy"
            decoding="async"
            className="w-7 h-7 rounded-full object-cover border border-border"
          />
        ) : (
          <span className="w-7 h-7 rounded-full bg-muted text-foreground inline-flex items-center justify-center text-xs font-semibold">
            {initial}
          </span>
        )
      ) : null}
      <span className="text-sm text-foreground hidden sm:inline truncate max-w-[160px]">
        {name ?? email}
      </span>
      <button type="button" onClick={onSignOut} className={baseCls}>
        <LogOut className="w-4 h-4" aria-hidden />
        <span>{t.signOut}</span>
      </button>
    </div>
  );
}

// ============ More Posts (promo strip) ============

interface MorePostsProps {
  limit?: number;
  strategy?: "latest" | "trending" | "category";
  heading?: string;
  lang?: Lang;
  cls?: string;
}

/** `slug` i opcjonalny `parent_page` (adres kanoniczny karty) - z `PostHrefSource`. */
interface PostLite extends PostHrefSource {
  id: string;
  title_pl: string | null;
  title_en: string | null;
  cover_image_url: string | null;
  published_at: string | null;
  parent_page_id: string | null;
}

export function MorePostsView({
  limit = 4,
  strategy = "latest",
  heading,
  lang = "pl",
  cls,
}: MorePostsProps) {
  const ctx = useCurrentPostCtx();
  const t = L[lang];
  const lim = Math.min(Math.max(limit, 2), 12);

  // react-query z kluczem zależnym tylko od wejść bloku + kontekstu wpisu -
  // prefetch SSR (blocks.ts) renderuje sekcję również dla crawlerów.
  const { data } = useQuery(
    morePostsBlockQueryOptions({
      strategy,
      limit,
      categorySlug: strategy === "category" ? (ctx?.categories?.[0]?.slug ?? null) : null,
    }),
  );
  const posts: PostLite[] = (data ?? []).filter((p) => p.id !== ctx?.id).slice(0, lim);

  if (posts.length === 0) return null;

  const h = heading && heading.trim() ? heading : t.more;

  return (
    <section
      className={`rounded-lg border border-border bg-muted/20 p-4 ${cls ?? ""}`}
      aria-label={h}
    >
      <h3 className="text-sm font-semibold uppercase tracking-wide text-foreground mb-3">{h}</h3>
      <ul role="list" className="not-prose grid grid-cols-2 md:grid-cols-4 gap-3">
        {posts.map((p) => {
          const title =
            (lang === "pl" ? p.title_pl : p.title_en) ?? p.title_pl ?? p.title_en ?? p.slug;
          // Adres kanoniczny z rodzica osadzonego w wierszu; tryb `trending`
          // (funkcja SQL bez sluga strony) zostaje przy `/post/<slug>`.
          const href = postHref(p);
          return (
            <li key={p.id}>
              <AppLink href={href} className="group block">
                <div className="aspect-[4/3] w-full overflow-hidden rounded-md bg-muted">
                  {p.cover_image_url ? (
                    // Miniatura maluje się na ~150-290 px (siatka 2/4 kolumn) -
                    // responsywny srcSet zamiast pełnowymiarowej okładki wpisu.
                    <OptimizedImage
                      src={p.cover_image_url}
                      alt={title}
                      responsive
                      sizes="(min-width: 768px) 200px, 45vw"
                      className="w-full h-full object-cover transition-transform group-hover:scale-105"
                    />
                  ) : null}
                </div>
                <div className="mt-2 text-xs font-medium text-foreground line-clamp-2 group-hover:text-primary transition-colors">
                  {title}
                </div>
              </AppLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
