// Builder widget `trending-now` ("Warte przeczytania" / "Worth reading").
//
// Jeden wiersz w formie pigułki: pomarańczowy badge po lewej, a po prawej
// szklana karta z inline'owym numerem, tytułem, awatarem i imieniem autora.
// Dane pochodzą z tego samego zapytania co `news-ticker`, więc prefetch,
// cache i de-duplikacja wpisów na stronie działają identycznie.
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Flame } from "lucide-react";
import type { WidgetContent } from "@/lib/builder/types";
import { usePagePosts } from "@/lib/builder/usedPostIds";
import { AppLink } from "@/components/atoms/AppLink";
import { AuthorByline } from "@/components/molecules/AuthorByline";
import { hasAuthorByline, resolveAuthorDisplay } from "@/lib/builder/authorDisplay";
import type { Lang } from "@/lib/builder/postListQuery";
import { asBool, asNum, asStr } from "@/lib/content-model/contentValue";
import { WIDGET_SHEET_PRECEDENCE } from "./widgetStyleSheets";
import { rewindTicker, TICKER_BADGE_BG, TICKER_TITLE_BOX, tickerStillCss } from "./tickerWindow";
import { useMotionGate } from "@/lib/performance/motionGate";
import {
  newsTickerQueryOptions,
  newsTickerDisplayLimit,
  type TickerPost,
} from "@/lib/builder/newsTickerQuery";
import { postHref } from "@/lib/routing/postHref";

/** Rozmiar tytułu wiersza (`text-[15px]`) - szacunek bylinu przed pomiarem. */
const TRENDING_TITLE_PX = 15;

function readStr(c: WidgetContent, key: string, dflt = ""): string {
  return asStr(c[key]) || dflt;
}

/** Hold-then-advance keyframes: every card rests, then slides up by one row. */
export function buildTrendingKeyframes(slots: number, animName: string): string {
  if (slots < 2) return "";
  const steps = slots - 1;
  const transition = 100 / (slots * steps);
  const hold = 100 / slots - transition;
  let frames = "";
  for (let i = 0; i < steps; i += 1) {
    const start = i * ((100 - transition) / steps);
    const end = start + Math.max(0, hold);
    const y = -((i * 100) / slots);
    frames += `${start.toFixed(2)}%,${end.toFixed(2)}%{transform:translate3d(0,${y.toFixed(2)}%,0)}`;
  }
  frames += `100%{transform:translate3d(0,${(-((steps * 100) / slots)).toFixed(2)}%,0)}`;
  return `@keyframes ${animName}{0%{transform:translate3d(0,0,0)}${frames}}${tickerStillCss("[data-trending-now]")}`;
}

const NO_POSTS: readonly TickerPost[] = [];

export function TrendingNowView({
  c,
  lang,
  widgetId,
}: {
  c: WidgetContent;
  lang: Lang;
  widgetId?: string;
}) {
  const { t } = useTranslation();
  const badge = readStr(c, `badge_${lang}`) || readStr(c, "badge_pl") || t("trendingTicker.badge");
  const displayLimit = newsTickerDisplayLimit(c);
  const intervalSec = Math.max(2, Math.min(60, asNum(c.intervalSec, 5)));
  const pauseOnHover = asBool(c.pauseOnHover, true);
  // Historyczny select „Autor” tego widgetu: autor schowany nim w dokumencie
  // zostaje schowany (wspólna kontrolka panelu zapisuje ten klucz spójnie).
  const showAuthor = asBool(c.showAuthor, true);
  const authorDisplay = resolveAuthorDisplay(c, lang);
  // Bez zdjęcia byline to samo nazwisko, schowane na mobile - ramka razem z nim.
  const authorFrameVisibility = authorDisplay.showAvatar ? "flex" : "hidden sm:flex";
  const showIndex = asBool(c.showIndex, true);
  const uniqueOnPage = asBool(c.uniqueOnPage, false);

  const { data, isLoading } = useQuery(newsTickerQueryOptions(c, lang));

  const rows = usePagePosts({
    widgetId,
    rows: data ?? NO_POSTS,
    limit: displayLimit,
    unique: uniqueOnPage,
  });

  // Bramka ruchu (P3.5): nieskończona rotacja jest w HTML z SSR, więc tor
  // nosi `data-motion-loop` (pauza do pierwszej interakcji albo punktu ciszy);
  // hook uzbraja bramkę na stronie bez innych konsumentów.
  useMotionGate(rows.length > 1);

  if ((isLoading && !rows.length) || !rows.length) {
    return (
      <div className="cms-meta w-full overflow-hidden rounded-full border border-border bg-card px-4 py-2">
        {/* Napisy ze słownika, nie ternary po języku: rozgałęzienie w kodzie
            omija bramkę parytetu PL/EN i zamyka drogę do trzeciego języka
            (bramka `check:i18n-hardcoded`). `lng` przypięte do języka widgetu,
            bo widok buildera renderuje się też serwerowo. */}
        {t(isLoading ? "common.loading" : "common.noPosts", { lng: lang })}
      </div>
    );
  }

  const track = rows.length > 1 ? [...rows, rows[0]] : rows;
  const durationSec = Math.max(2, rows.length * intervalSec);
  // Klatki zależą WYŁĄCZNIE od liczby kafelków w torze, więc nazwa animacji
  // idzie z tej liczby, nie z `useId()`. Dwie instancje o tej samej długości
  // listy dzielą wtedy jeden arkusz-zasób React 19 (`href` + `precedence`),
  // wypisywany raz na dokument zamiast raz na instancję.
  const animName = `nes-trending-now-${track.length}`;
  const keyframes = rows.length > 1 ? buildTrendingKeyframes(track.length, animName) : "";

  const title = (p: TickerPost) =>
    (lang === "pl" ? p.title_pl : p.title_en) || p.title_pl || p.title_en || "-";

  return (
    <div
      data-trending-now
      role="marquee"
      aria-label={badge}
      // W wąskiej kolumnie etykieta staje nad oknem z wpisem.
      className="flex w-full flex-wrap overflow-hidden rounded-2xl border border-border bg-card"
      style={{
        fontFamily: "var(--font-display)",
        boxShadow: "0 18px 40px -28px color-mix(in oklab, var(--foreground) 60%, transparent)",
      }}
    >
      <span
        data-icon-inherit=""
        className="flex grow flex-wrap items-center justify-center gap-x-2 py-2 text-center text-[13px] font-black uppercase tracking-[0.14em] text-brand-foreground"
        style={{ background: TICKER_BADGE_BG, paddingInline: "min(1.25rem, 5%)" }}
      >
        <Flame className="h-4 w-4 shrink-0" aria-hidden />
        <span>{badge}</span>
      </span>

      <div
        className="relative h-12 min-w-0 overflow-hidden"
        style={{ flex: "999 1 14rem" }}
        onBlur={rewindTicker}
      >
        <div
          className="flex flex-col"
          data-motion-loop={keyframes ? "" : undefined}
          style={
            keyframes
              ? { animation: `${animName} ${durationSec}s cubic-bezier(.65,0,.35,1) infinite` }
              : undefined
          }
          onMouseEnter={(e) => {
            if (pauseOnHover) e.currentTarget.style.animationPlayState = "paused";
          }}
          onMouseLeave={(e) => {
            if (pauseOnHover) e.currentTarget.style.animationPlayState = "running";
          }}
        >
          {track.map((p, i) => {
            const authorName = p.author_display_name?.trim() ?? "";
            // Obramowana ramka autora istnieje TYLKO razem z bylinem - ukryty
            // autor nie zostawia pustej kreski z odstępem.
            const withAuthor = showAuthor && hasAuthorByline(authorName, authorDisplay);
            return (
              <AppLink
                key={`${p.id}-${i}`}
                href={postHref(p)}
                title={title(p)}
                aria-hidden={i >= rows.length ? true : undefined}
                tabIndex={i >= rows.length ? -1 : undefined}
                data-author-title-scope={withAuthor ? "" : undefined}
                style={
                  withAuthor
                    ? ({ "--abl-title-fs": `${TRENDING_TITLE_PX}px` } as CSSProperties)
                    : undefined
                }
                className="group flex h-12 shrink-0 flex-wrap content-start items-center gap-x-3 overflow-hidden px-5 transition-colors hover:bg-muted/40"
              >
                {/* Autor, który nie mieści się obok tytułu, zawija się pod wiersz i znika. */}
                <span className="flex h-12 min-w-0 items-center gap-3" style={TICKER_TITLE_BOX}>
                  {showIndex ? (
                    <span className="shrink-0 text-[15px] font-bold tabular-nums text-[var(--brand)]">
                      {String((i % rows.length) + 1).padStart(2, "0")}
                    </span>
                  ) : null}
                  <span
                    data-title-root
                    className="min-w-0 line-clamp-2 text-[15px] font-bold leading-tight tracking-tight text-foreground transition-colors group-hover:text-[var(--brand-ink)]"
                  >
                    {title(p)}
                  </span>
                </span>
                {withAuthor ? (
                  <span
                    className={`${authorFrameVisibility} shrink-0 items-center gap-2 border-l border-border pl-3`}
                  >
                    <AuthorByline
                      name={authorName}
                      avatarUrl={p.author_avatar_url}
                      display={authorDisplay}
                      nameClassName="hidden whitespace-nowrap sm:inline"
                    />
                  </span>
                ) : null}
              </AppLink>
            );
          })}
        </div>
        {keyframes ? (
          <style
            href={animName}
            precedence={WIDGET_SHEET_PRECEDENCE}
            dangerouslySetInnerHTML={{ __html: keyframes }}
          />
        ) : null}
      </div>
    </div>
  );
}
