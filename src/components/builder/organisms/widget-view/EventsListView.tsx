// Widget "event-list" - nadchodzace/minione wydarzenia z modulu events
// (tenant-scoped RLS; kolumny wrazliwe odciete grantem). Warianty: karty
// (okladka + badge rodzaju + data + tytul + opis) i zwarta lista (blok daty +
// meta). Opcjonalnie: chip odliczania ("za X dni") i licznik RSVP. i18n PL/EN,
// dark/light przez tokeny, 6px rounding, akcent przez --speakers-accent.
//
// SSR-safe: daty formatujemy w STREFIE WYDARZENIA (events.timezone), wiec
// serwer i klient renderuja identyczny tekst niezaleznie od strefy runtime'u;
// chip odliczania zalezy od "teraz", wiec pojawia sie dopiero po montazu
// (wzorzec EventCountdownView - zero rozjazdu hydratacji).
import { useMemo, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { WidgetContent } from "@/lib/builder/types";
import { AppLink } from "@/components/atoms/AppLink";
import { OptimizedImage } from "@/components/atoms/OptimizedImage";
import { CanvasHint } from "@/components/builder/atoms/CanvasHint";
import { CalendarDays, Clock, MapPin, Users } from "@/lib/lucide-shim";
import {
  eventRsvpCountsQueryOptions,
  eventsListQueryOptions,
  type EventListRow,
} from "@/lib/builder/eventsQuery";
import { asNumInRange } from "@/lib/content-model/contentValue";
import {
  calendarDaysUntil,
  eventEndMs,
  eventPhase,
  parseCountdownTarget,
} from "@/lib/events/countdown";
import { eventKindLabel } from "@/lib/events/kinds";
import { eventDateBlock, formatEventDateTime } from "@/lib/events/timezone";
import { useNowMs } from "@/lib/time/useNowMs";
import "@/lib/i18n-event-widgets";
import { getBool, getStr, type Lang } from "./frame";

const CARD_IMAGE_SIZES = "(min-width: 1024px) 360px, (min-width: 768px) 45vw, 92vw";

function locStr(c: WidgetContent, base: string, lang: Lang): string {
  return getStr(c, `${base}_${lang}`) || getStr(c, `${base}_pl`) || getStr(c, `${base}_en`);
}

function eventTitle(row: EventListRow, lang: Lang): string {
  return lang === "pl" ? row.title_pl || row.title_en : row.title_en || row.title_pl;
}

function eventDescription(row: EventListRow, lang: Lang): string {
  const primary = lang === "pl" ? row.description_pl : row.description_en;
  return primary || row.description_pl || row.description_en || "";
}

/** Chip terminu - liczony wylacznie po montazu (nowMs != null). */
function dateChipLabel(
  row: EventListRow,
  lang: Lang,
  nowMs: number | null,
  t: TFunction,
): string | null {
  const startMs = parseCountdownTarget(row.starts_at);
  if (nowMs === null || startMs === null) return null;
  const phase = eventPhase(startMs, eventEndMs(startMs, row.ends_at), nowMs);
  if (phase === "ended") return null;
  if (phase === "live") return t("eventWidgets.live", { lng: lang });
  const days = calendarDaysUntil(startMs, nowMs);
  if (days === 0) return t("eventWidgets.today", { lng: lang });
  if (days === 1) return t("eventWidgets.tomorrow", { lng: lang });
  return lang === "pl" ? `Za ${days} dni` : `In ${days} days`;
}

function KindBadge({ kind, lang }: { kind: string; lang: Lang }) {
  return (
    <span className="inline-flex items-center rounded-[6px] bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
      {eventKindLabel(kind, lang)}
    </span>
  );
}

function CountdownChip({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-[6px] bg-[color:var(--speakers-accent,var(--brand))]/10 px-2 py-0.5 text-[10px] font-semibold text-brand-ink">
      <Clock aria-hidden className="h-3 w-3" />
      {label}
    </span>
  );
}

function RsvpChip({ going, lang }: { going: number; lang: Lang }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1 rounded-[6px] bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
      <Users aria-hidden className="h-3 w-3" />
      {t("eventWidgets.going", { count: going, lng: lang })}
    </span>
  );
}

interface RowProps {
  row: EventListRow;
  lang: Lang;
  showCountdown: boolean;
  showKindBadge: boolean;
  going: number | null;
  nowMs: number | null;
}

function EventCard({ row, lang, showCountdown, showKindBadge, going, nowMs }: RowProps) {
  const { t } = useTranslation();
  const title = eventTitle(row, lang);
  const description = eventDescription(row, lang);
  const countdown = showCountdown ? dateChipLabel(row, lang, nowMs, t) : null;
  return (
    <AppLink
      href={`/events/${row.slug}`}
      className="group block h-full rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--speakers-accent,var(--brand))]/50"
      aria-label={title}
    >
      <article className="flex h-full flex-col overflow-hidden rounded-[6px] border border-border/60 bg-card transition-all duration-300 hover:-translate-y-0.5 hover:border-[color:var(--speakers-accent,var(--brand))]/40 hover:shadow-md">
        {row.cover_url && (
          <div className="relative aspect-video w-full overflow-hidden bg-muted">
            <OptimizedImage
              src={row.cover_url}
              alt=""
              responsive
              sizes={CARD_IMAGE_SIZES}
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </div>
        )}
        <div className="flex flex-1 flex-col gap-2 p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {showKindBadge && <KindBadge kind={row.kind} lang={lang} />}
            {countdown && <CountdownChip label={countdown} />}
            {going !== null && going > 0 && <RsvpChip going={going} lang={lang} />}
          </div>
          <h3 className="cms-post-title font-display text-base font-semibold leading-snug text-foreground">
            {title}
          </h3>
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <CalendarDays aria-hidden className="h-3.5 w-3.5" />
            {formatEventDateTime(row.starts_at, row.timezone, lang)}
          </p>
          {row.location && (
            <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <MapPin aria-hidden className="h-3.5 w-3.5" />
              {row.location}
            </p>
          )}
          {description && (
            <p className="cms-post-excerpt line-clamp-2 text-sm text-muted-foreground">
              {description}
            </p>
          )}
        </div>
      </article>
    </AppLink>
  );
}

function EventRowItem({ row, lang, showCountdown, showKindBadge, going, nowMs }: RowProps) {
  const { t } = useTranslation();
  const title = eventTitle(row, lang);
  const dateBlock = eventDateBlock(row.starts_at, row.timezone, lang);
  const countdown = showCountdown ? dateChipLabel(row, lang, nowMs, t) : null;
  return (
    <AppLink
      href={`/events/${row.slug}`}
      className="group flex items-center gap-4 rounded-[6px] border border-border/60 bg-card p-3 transition-colors hover:border-[color:var(--speakers-accent,var(--brand))]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--speakers-accent,var(--brand))]/50"
      aria-label={title}
    >
      <div
        aria-hidden
        className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-[6px] bg-[color:var(--speakers-accent,var(--brand))]/10 text-brand-ink"
      >
        <span className="text-lg font-bold leading-none">{dateBlock ? dateBlock.day : "-"}</span>
        <span className="text-[10px] font-semibold uppercase">
          {dateBlock ? dateBlock.month : ""}
        </span>
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {showKindBadge && <KindBadge kind={row.kind} lang={lang} />}
          {countdown && <CountdownChip label={countdown} />}
          {going !== null && going > 0 && <RsvpChip going={going} lang={lang} />}
        </div>
        <h3 className="cms-post-title truncate font-display text-sm font-semibold text-foreground">
          {title}
        </h3>
        <p className="truncate text-xs text-muted-foreground">
          {formatEventDateTime(row.starts_at, row.timezone, lang)}
          {row.location ? ` · ${row.location}` : ""}
        </p>
      </div>
    </AppLink>
  );
}

export function EventsListView({ c, lang }: { c: WidgetContent; lang: Lang }) {
  const { t } = useTranslation();
  const heading = locStr(c, "heading", lang);
  const emptyText =
    locStr(c, "emptyText", lang) ||
    (lang === "pl" ? "Brak zaplanowanych wydarzeń." : "No scheduled events.");
  const variantRaw = getStr(c, "variant") || "cards";
  const variant: "cards" | "list" = variantRaw === "list" ? "list" : "cards";
  const columns = Math.round(asNumInRange(c.columns, 3, 2, 4));
  const showCountdown = getBool(c, "showCountdown", true);
  const showKindBadge = getBool(c, "showKindBadge", true);
  const showRsvpCount = getBool(c, "showRsvpCount", false);
  const accent = getStr(c, "accentColor");

  const eventsQ = useQuery(eventsListQueryOptions(c, lang));
  const rows = useMemo(() => eventsQ.data ?? [], [eventsQ.data]);

  // "Teraz" dopiero po montazu - chip odliczania nie moze rozjechac hydratacji
  // (SSR renderuje karty bez chipa, klient dokleja go po pierwszym renderze).
  const nowMs = useNowMs(60_000);

  // Liczniki RSVP celowo BEZ ramienia prefetchu SSR: klucz zalezy od id
  // pobranych wierszy, wiec nie da sie go wyliczyc statycznie z tresci -
  // chipy doladowuja sie po hydratacji (invalidacja live dziala przez
  // WIDGET_LIVE_QUERY_PREFIXES).
  const rsvpQ = useQuery({
    ...eventRsvpCountsQueryOptions(rows.map((r) => r.id)),
    enabled: showRsvpCount && rows.length > 0,
  });
  const goingOf = (id: string): number | null =>
    showRsvpCount ? (rsvpQ.data?.get(id)?.going ?? 0) : null;

  // Blad odczytu to nie „brak wydarzen": gosc nie dostaje falszywej informacji
  // (sekcja znika do nastepnego udanego odczytu), a redaktor widzi przyczyne.
  if (eventsQ.isError && !eventsQ.data) {
    return <CanvasHint>{t("builder.eventHints.loadFailed")}</CanvasHint>;
  }

  const accentStyle: CSSProperties | undefined = accent
    ? { ["--speakers-accent" as string]: accent }
    : undefined;

  const gridClass =
    columns === 2
      ? "sm:grid-cols-2"
      : columns === 4
        ? "sm:grid-cols-2 lg:grid-cols-4"
        : "sm:grid-cols-2 lg:grid-cols-3";

  return (
    <section className="cms-event-list space-y-5" style={accentStyle}>
      {heading ? <h2 className="cms-block-heading text-foreground">{heading}</h2> : null}

      {eventsQ.isLoading ? (
        <div
          aria-hidden
          className={
            variant === "cards" ? `grid grid-cols-1 gap-4 sm:gap-5 ${gridClass}` : "space-y-2"
          }
        >
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={
                "animate-pulse rounded-[6px] bg-muted/60 " +
                (variant === "cards" ? "h-56" : "h-[72px]")
              }
            />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-[6px] border border-dashed border-border/70 p-10 text-center text-sm text-muted-foreground">
          {emptyText}
        </p>
      ) : variant === "cards" ? (
        <div className={`grid grid-cols-1 gap-4 sm:gap-5 ${gridClass}`}>
          {rows.map((row) => (
            <EventCard
              key={row.id}
              row={row}
              lang={lang}
              showCountdown={showCountdown}
              showKindBadge={showKindBadge}
              going={goingOf(row.id)}
              nowMs={nowMs}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <EventRowItem
              key={row.id}
              row={row}
              lang={lang}
              showCountdown={showCountdown}
              showKindBadge={showKindBadge}
              going={goingOf(row.id)}
              nowMs={nowMs}
            />
          ))}
        </div>
      )}
    </section>
  );
}
