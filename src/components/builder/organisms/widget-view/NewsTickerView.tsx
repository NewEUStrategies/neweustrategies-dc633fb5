import { useRef, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import type { WidgetContent } from "@/lib/builder/types";
import { usePagePosts } from "@/lib/builder/usedPostIds";
import { AppLink } from "@/components/atoms/AppLink";
import { AuthorByline } from "@/components/molecules/AuthorByline";
import {
  hasAuthorByline,
  resolveAuthorDisplay,
  type AuthorDisplay,
} from "@/lib/builder/authorDisplay";
import type { Lang } from "@/lib/builder/postListQuery";
import { WidgetStyleSheet, WIDGET_SHEET_PRECEDENCE } from "./widgetStyleSheets";
import { rewindTicker, TICKER_BADGE_BG, TICKER_TITLE_BOX, tickerStillCss } from "./tickerWindow";
import { useMotionGate } from "@/lib/performance/motionGate";
import {
  newsTickerQueryOptions,
  newsTickerDisplayLimit,
  type TickerPost,
} from "@/lib/builder/newsTickerQuery";
import { postHref } from "@/lib/routing/postHref";

/**
 * Rozmiar tytułu wiersza pionowego tickera dla szacunku bylinu: `text-[11px]`,
 * które skala „Opcji motywu” (`data-theme-typography`) zamienia na `--tt-fs-xs`.
 */
const TICKER_TITLE_FS = "var(--tt-fs-xs, 11px)";

function bool(c: WidgetContent, key: string, dflt: boolean): boolean {
  const v = c[key];
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return v === "true" || v === "1";
  return dflt;
}
function num(c: WidgetContent, key: string, dflt: number): number {
  const v = c[key];
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() && !Number.isNaN(Number(v))) return Number(v);
  return dflt;
}
function str(c: WidgetContent, key: string, dflt = ""): string {
  const v = c[key];
  return typeof v === "string" ? v : dflt;
}

const NO_POSTS: readonly TickerPost[] = [];

export function NewsTickerView({
  c,
  lang,
  widgetId,
}: {
  c: WidgetContent;
  lang: Lang;
  widgetId?: string;
}) {
  const badge =
    str(c, `badge_${lang}`) || str(c, "badge_pl") || (lang === "pl" ? "Najnowsze" : "Latest");
  const displayLimit = newsTickerDisplayLimit(c);
  const speedSeconds = Math.max(10, Math.min(180, num(c, "speedSeconds", 40)));
  const pauseOnHover = bool(c, "pauseOnHover", true);
  const separator = str(c, "separator", "•") || "•";
  const uniqueOnPage = bool(c, "uniqueOnPage", false);
  const direction = str(c, "direction", "vertical") || "vertical";

  const { data, isLoading } = useQuery(newsTickerQueryOptions(c, lang));

  const rows = usePagePosts({
    widgetId,
    rows: data ?? NO_POSTS,
    limit: displayLimit,
    unique: uniqueOnPage,
  });

  const title = (p: TickerPost) =>
    (lang === "pl" ? p.title_pl : p.title_en) || p.title_pl || p.title_en || "-";
  // Jedna prezentacja autora na widget, nie po jednej na wiersz.
  const authorDisplay = resolveAuthorDisplay(c, lang);

  if (isLoading && !rows.length) {
    return (
      <div className="cms-meta w-full overflow-hidden rounded-md bg-card border border-border px-3 py-2">
        {lang === "pl" ? "Ładowanie najnowszych…" : "Loading latest…"}
      </div>
    );
  }
  if (!rows.length) {
    return (
      <div className="cms-meta w-full overflow-hidden rounded-md bg-card border border-border px-3 py-2">
        {lang === "pl" ? "Brak wpisów do wyświetlenia." : "No posts to display."}
      </div>
    );
  }

  if (direction === "horizontal") {
    const items = [...rows, ...rows];
    return (
      <NewsTickerMarqueeHorizontal
        badge={badge}
        separator={separator}
        durationSec={speedSeconds}
        pauseOnHover={pauseOnHover}
      >
        {items.map((p, i) => (
          // Druga kopia toru to dekoracja pętli: bez `aria-hidden` czytnik
          // ogłaszał każdy nagłówek dwa razy, a bez `inert` Tab trafiał
          // w niewidoczne duplikaty linków.
          <span
            key={`${p.id}-${i}`}
            className="inline-flex items-center gap-3 shrink-0"
            aria-hidden={i >= rows.length ? true : undefined}
            inert={i >= rows.length ? true : undefined}
          >
            <AppLink href={postHref(p)} className="cms-post-title whitespace-nowrap">
              {title(p)}
            </AppLink>
            <span aria-hidden className="text-muted-foreground/70 select-none">
              {separator}
            </span>
          </span>
        ))}
      </NewsTickerMarqueeHorizontal>
    );
  }

  return (
    <NewsTickerVertical badge={badge} durationSec={speedSeconds} pauseOnHover={pauseOnHover}>
      {rows.map((p, i) => (
        <NewsTickerVerticalItem
          key={p.id}
          post={p}
          index={i}
          title={title(p)}
          authorDisplay={authorDisplay}
        />
      ))}
    </NewsTickerVertical>
  );
}

function NewsTickerVerticalItem({
  post,
  index,
  title,
  authorDisplay,
}: {
  post: TickerPost;
  index: number;
  title: string;
  authorDisplay: AuthorDisplay;
}) {
  const displayName = post.author_display_name?.trim() ?? "";
  // Obramowana ramka autora istnieje TYLKO razem z bylinem (ten sam warunek co
  // w molekule) - ukryty autor nie zostawia pustej kreski z odstępem. Bez
  // zdjęcia byline to samo nazwisko, które na mobile jest schowane, więc
  // ramka chowa się razem z nim.
  const showAuthor = hasAuthorByline(displayName, authorDisplay);
  const frameVisibility = authorDisplay.showAvatar ? "flex" : "hidden sm:flex";

  return (
    <AppLink
      href={postHref(post)}
      data-author-title-scope={showAuthor ? "" : undefined}
      // Rozmiar tytułu wiersza (klasa niżej) dla szacunku bylinu przed
      // pomiarem - HTML z serwera ma ten sam rozmiar co strona po hydratacji.
      style={showAuthor ? ({ "--abl-title-fs": TICKER_TITLE_FS } as CSSProperties) : undefined}
      className="group flex h-11 shrink-0 flex-wrap content-start items-center gap-x-2.5 overflow-hidden px-4 pr-5 transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      title={title}
    >
      {/* Autor, który nie mieści się obok tytułu, zawija się pod wiersz i znika. */}
      <span className="flex h-11 min-w-0 items-center gap-2.5" style={TICKER_TITLE_BOX}>
        <span className="shrink-0 text-[10px] font-bold text-[var(--brand)] opacity-60">
          {String(index + 1).padStart(2, "0")}
        </span>
        <span
          data-title-root
          className="min-w-0 line-clamp-2 text-[11px] font-semibold leading-tight tracking-tight text-foreground transition-colors group-hover:text-[var(--brand-ink)]"
        >
          {title}
        </span>
      </span>
      {showAuthor ? (
        <span
          className={`${frameVisibility} shrink-0 items-center gap-2 border-l border-border pl-3`}
        >
          <AuthorByline
            name={displayName}
            avatarUrl={post.author_avatar_url}
            display={authorDisplay}
            nameClassName="hidden sm:inline whitespace-nowrap"
          />
        </span>
      ) : null}
    </AppLink>
  );
}

function NewsTickerVertical({
  badge,
  durationSec,
  pauseOnHover,
  children,
}: {
  badge: string;
  durationSec: number;
  pauseOnHover: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  // Bramka ruchu (P3.5): nieskończony przesuw jest w HTML z SSR, więc tor i
  // „ping" etykiety noszą `data-motion-loop` (pauza do pierwszej interakcji
  // albo punktu ciszy); hook uzbraja bramkę na stronie bez innych konsumentów.
  useMotionGate();
  const items = Array.isArray(children) ? children : [children];
  const count = items.length;
  // Duplicate the first item at the end for a seamless vertical loop.
  const first = items[0];
  const trackItems = [...items, first];
  const m = trackItems.length; // N + 1
  // Nazwa animacji z LICZBY KLATEK, nie z `useId()`: treść tych klatek
  // zależy wyłącznie od `m`, więc dwie instancje o tej samej długości
  // listy mogą dzielić jeden arkusz. Dzięki temu blok jedzie jako zasób
  // React 19 (`href` + `precedence`) i wypisuje się raz na dokument.
  const animName = `nes-news-ticker-v-${m}`;

  const keyframes = buildVerticalKeyframes(m, animName);

  return (
    <div
      ref={ref}
      data-news-ticker="vertical"
      // W wąskiej kolumnie etykieta staje nad oknem z wpisem.
      className="flex w-full flex-wrap overflow-hidden rounded-xl border border-border bg-card shadow-sm"
      role="marquee"
      aria-label={badge}
    >
      <div
        className="relative z-30 flex grow items-center justify-center gap-2 px-4 py-2 text-center text-[10px] font-black uppercase tracking-[0.18em] text-brand-foreground"
        style={{ background: TICKER_BADGE_BG, boxShadow: "4px 0 12px rgba(0,0,0,0.08)" }}
      >
        <span aria-hidden className="relative flex h-1.5 w-1.5 items-center justify-center">
          <span
            data-motion-loop=""
            className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-40"
          />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
        </span>
        <span>{badge}</span>
      </div>

      <div
        className="relative h-11 min-w-0 overflow-hidden bg-muted/20"
        style={{ flex: "999 1 14rem" }}
        onBlur={rewindTicker}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-2 bg-gradient-to-b from-foreground/5 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-2 bg-gradient-to-t from-foreground/5 to-transparent" />

        <div
          className="flex flex-col"
          data-motion-loop=""
          style={{
            animation: `${animName} ${durationSec}s cubic-bezier(0.65, 0, 0.35, 1) infinite`,
            animationPlayState: "running",
          }}
          onMouseEnter={(e) => {
            if (pauseOnHover) e.currentTarget.style.animationPlayState = "paused";
          }}
          onMouseLeave={(e) => {
            if (pauseOnHover) e.currentTarget.style.animationPlayState = "running";
          }}
        >
          {trackItems.map((child, i) => (
            // Duplikat pierwszego wpisu domyka pętlę - `inert` zdejmuje jego
            // link z kolejności Tab (samo `aria-hidden` go tam zostawiało).
            <div
              key={`${i}`}
              aria-hidden={i === count ? true : undefined}
              inert={i === count ? true : undefined}
            >
              {child}
            </div>
          ))}
        </div>
        <style
          href={animName}
          precedence={WIDGET_SHEET_PRECEDENCE}
          dangerouslySetInnerHTML={{
            __html: keyframes,
          }}
        />
      </div>
    </div>
  );
}

// Poziomy pasek ma klatki NIEZALEŻNE od treści, więc nazwa animacji jest
// stała, a arkusz jedzie jako zasób React 19 - jeden na dokument, nawet
// przy kilku paskach na stronie.
const NEWS_TICKER_H_ANIM = "nes-news-ticker-h";
const NEWS_TICKER_H_CSS = `
@keyframes ${NEWS_TICKER_H_ANIM} {
  0% { transform: translate3d(0,0,0); }
  100% { transform: translate3d(-50%,0,0); }
}
${tickerStillCss('[data-news-ticker="horizontal"]')}
`;

function buildVerticalKeyframes(m: number, animName: string): string {
  if (m < 2) return "";
  const slot = 100 / m;
  const transition = 100 / (m * (m - 1));
  const hold = slot - transition;

  let steps = "";
  for (let i = 0; i < m - 1; i++) {
    const start = i * (slot + transition);
    const end = start + hold;
    const y = -((i * 100) / m);
    steps += `${start.toFixed(2)}%, ${end.toFixed(2)}% { transform: translate3d(0, ${y.toFixed(2)}%, 0); }\n`;
  }
  // Final duplicate item at 100% so the loop snaps back to the first item seamlessly.
  const finalY = -(((m - 1) * 100) / m);
  steps += `100% { transform: translate3d(0, ${finalY.toFixed(2)}%, 0); }\n`;

  return `
    @keyframes ${animName} {
      0% { transform: translate3d(0, 0, 0); }
      ${steps}
    }
    ${tickerStillCss('[data-news-ticker="vertical"]')}
  `;
}

function NewsTickerMarqueeHorizontal({
  badge,
  durationSec,
  pauseOnHover,
  children,
}: {
  badge: string;
  separator: string;
  durationSec: number;
  pauseOnHover: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  // Bramka ruchu (P3.5) - jak w pionowym torze wyżej.
  useMotionGate();

  return (
    <div
      ref={ref}
      data-news-ticker="horizontal"
      className="flex w-full flex-wrap overflow-hidden rounded-md border border-border bg-card"
      role="marquee"
      aria-label={badge}
    >
      <div className="flex grow items-center justify-center bg-brand px-3 py-2 text-center text-[11px] font-bold uppercase tracking-wider text-brand-foreground">
        {badge}
      </div>
      <div
        className="relative min-w-0 overflow-hidden"
        style={{ flex: "999 1 12rem" }}
        onBlur={rewindTicker}
      >
        <div
          className="flex w-max items-center gap-4 py-2 pl-4"
          data-motion-loop=""
          style={{
            animation: `${NEWS_TICKER_H_ANIM} ${durationSec}s linear infinite`,
            animationPlayState: "running",
          }}
          onMouseEnter={(e) => {
            if (pauseOnHover) e.currentTarget.style.animationPlayState = "paused";
          }}
          onMouseLeave={(e) => {
            if (pauseOnHover) e.currentTarget.style.animationPlayState = "running";
          }}
        >
          {children}
        </div>
        <WidgetStyleSheet name={NEWS_TICKER_H_ANIM} css={NEWS_TICKER_H_CSS} />
      </div>
    </div>
  );
}
