// Widget "event-countdown-card" - premium karta wydarzenia z okladka, meta
// (data, liczba uczestnikow), odliczaniem i CTA. Tryb "event": dane z modulu
// events po id (cover_url + realne liczniki RSVP); tryb "custom": reczne dane.
// SSR-safe: serwer i pierwszy render klienta pokazuja placeholdery ("--"),
// tick startuje po montazu - zero rozjazdu hydratacji. i18n PL/EN, dark/light
// przez tokeny motywu, 6px rounding, animacje respektuja prefers-reduced-motion.
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { eventAccentStyle } from "@/lib/builder/eventAccent";
import type { Mode, WidgetContent } from "@/lib/builder/types";
import { safeUrl } from "@/lib/sanitize";
import { AppLink } from "@/components/atoms/AppLink";
import { CanvasHint } from "@/components/builder/atoms/CanvasHint";
import { CalendarDays, Clock, Users, MapPin, ArrowRight } from "@/lib/lucide-shim";
import { eventRsvpCountsQueryOptions } from "@/lib/builder/eventsQuery";
import { isStartingSoon, pad2 } from "@/lib/events/countdown";
import "@/lib/i18n-event-widgets";
import { locStr, useEventCountdown } from "./useEventCountdown";
import { getBool, getNum, getStr, type Lang } from "./frame";
import { asOneOf } from "@/lib/content-model/contentValue";
import { cardWidth } from "@/lib/content-model/tileGrid";
import { formatEventDateTime } from "@/lib/events/timezone";

/** Rozmiary kafelka odliczania. `size` jest wspolne z widgetem event-countdown. */
export const COUNTDOWN_CARD_SIZES = ["md", "lg"] as const;
export type CountdownCardSize = (typeof COUNTDOWN_CARD_SIZES)[number];

/** Skala kafelka. Rosnie wysokosc, cyfra i etykieta - proporcje zostaja. */
const TILE_SCALE: Readonly<Record<CountdownCardSize, { box: string; label: string }>> = {
  md: { box: "h-14 min-w-[3.25rem] text-2xl", label: "text-[11px]" },
  lg: { box: "h-20 min-w-[4rem] text-4xl", label: "text-xs" },
};

function UnitTile({
  value,
  label,
  animate,
  size,
}: {
  value: string;
  label: string;
  animate: boolean;
  size: CountdownCardSize;
}) {
  const scale = TILE_SCALE[size];
  return (
    <div className="flex min-w-0 flex-col items-center gap-1">
      <span
        className={
          `flex w-full items-center justify-center rounded-[6px] border border-border/60 bg-background/80 font-display font-bold tabular-nums text-foreground shadow-sm ${scale.box} ` +
          (animate ? "transition-transform duration-300 motion-safe:group-hover:scale-[1.04]" : "")
        }
      >
        {value}
      </span>
      <span className={`${scale.label} font-medium uppercase tracking-wider text-muted-foreground`}>
        {label}
      </span>
    </div>
  );
}

export function EventCountdownCardView({
  c,
  lang,
  mode = "light",
}: {
  c: WidgetContent;
  lang: Lang;
  mode?: Mode;
}) {
  const { t } = useTranslation();
  const showSeconds = getBool(c, "showSeconds", true);
  const showAttendees = getBool(c, "showAttendees", true);
  const showCountdown = getBool(c, "showCountdown", true);
  const showLocation = getBool(c, "showLocation", true);
  const enableAnimations = getBool(c, "enableAnimations", true);
  // Edytor odliczania oferuje rozmiar md/lg takze dla wariantu kartowego -
  // wczesniej kafelki mialy sztywna wysokosc, wiec wybor nic nie zmienial.
  const tileSize = asOneOf<CountdownCardSize>(c.size, COUNTDOWN_CARD_SIZES, "md");
  const manualImage = safeUrl(getStr(c, "image"), "");
  const manualAttendees = Math.max(0, Math.round(getNum(c, "attendees", 0)));
  const liveDefault = lang === "pl" ? "Wydarzenie trwa!" : "Event started!";
  const { eventId, eventRow, title, startMs, nowMs, phase, parts, href, ...state } =
    useEventCountdown(c, lang, { liveDefault, ticking: showCountdown });
  const rsvpQ = useQuery({
    ...eventRsvpCountsQueryOptions(eventId ? [eventId] : []),
    enabled: !!eventId && showAttendees,
  });

  const image = manualImage || safeUrl(eventRow?.cover_url ?? "", "");
  const attendees = rsvpQ.data?.get(eventId)?.going ?? manualAttendees;
  const liveHint =
    locStr(c, "doneHint", lang) ||
    (lang === "pl" ? "Dołącz teraz, aby wziąć udział" : "Join now to participate");
  const location = locStr(c, "location", lang) || (eventRow?.location ?? "");

  if (state.hidden || startMs === null) {
    return state.hint ? <CanvasHint>{t(`builder.eventHints.${state.hint}`)}</CanvasHint> : null;
  }

  const soon = showCountdown && nowMs !== null && isStartingSoon(startMs, nowMs);
  // Data w STREFIE WYDARZENIA. Projekt frontu wskazywal ten widget wprost:
  // "EventCountdownCardView IGNORUJE timezone calkowicie". Samo odliczanie jest
  // od strefy niezalezne (liczy sie na milisekundach absolutnych), ale ETYKIETA
  // daty juz nie: 1 lipca 23:30 w Warszawie to 1 lipca w Warszawie i 30 czerwca
  // w Londynie, a widget deklaruje date wydarzenia, nie date u widza.
  //
  // Tryb `custom` nie ma wydarzenia, wiec nie ma i strefy - `eventTimeZone`
  // oddaje wtedy strefe domyslna serwisu, i to jest kontrakt tego modulu:
  // brak strefy znaczy strefa biura, nie strefa maszyny.
  // Opcje formatu zostaja TE SAME co przed poprawka (dzien dwucyfrowy, miesiac
  // skrocony, rok liczbowy) - poprawiamy STREFE, a nie wyglad karty. Zmiana
  // formatu na `dateStyle` byla by cicha zmiana projektu graficznego przy okazji
  // naprawy defektu, a to dwie rozne decyzje.
  const dateLabel = formatEventDateTime(
    new Date(startMs).toISOString(),
    eventRow?.timezone ?? null,
    lang,
    {
      day: "2-digit",
      month: "short",
      year: "numeric",
    },
  );
  const labels =
    lang === "pl"
      ? { days: "dni", hours: "godz.", minutes: "min", seconds: "sek." }
      : { days: "days", hours: "hrs", minutes: "min", seconds: "sec" };

  const defaultCta =
    phase === "ended"
      ? t("eventWidgets.viewEvent", { lng: lang })
      : phase === "live"
        ? lang === "pl"
          ? "Dołącz do wydarzenia"
          : "Join event"
        : lang === "pl"
          ? "Zarezerwuj miejsce"
          : "Reserve your spot";

  const accentStyle = eventAccentStyle(c.accentColor, mode);

  const units = [
    { value: parts ? String(parts.days) : "--", label: labels.days },
    { value: parts ? pad2(parts.hours) : "--", label: labels.hours },
    { value: parts ? pad2(parts.minutes) : "--", label: labels.minutes },
    ...(showSeconds ? [{ value: parts ? pad2(parts.seconds) : "--", label: labels.seconds }] : []),
  ];

  return (
    <section
      style={{ ...accentStyle, ...cardWidth("28rem") }}
      className={
        "cms-event-countdown-card group flex flex-col overflow-hidden rounded-[6px] border border-border/60 bg-card shadow-sm " +
        (enableAnimations
          ? "transition-all duration-300 motion-safe:hover:-translate-y-1.5 motion-safe:hover:shadow-lg"
          : "")
      }
    >
      {state.hint ? (
        <CanvasHint className="m-3">{t(`builder.eventHints.${state.hint}`)}</CanvasHint>
      ) : null}
      {image ? (
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
          <img
            src={image}
            alt={title || (lang === "pl" ? "Wydarzenie" : "Event")}
            loading="lazy"
            decoding="async"
            className={
              "h-full w-full object-cover " +
              (enableAnimations
                ? "transition-transform duration-500 motion-safe:group-hover:scale-105"
                : "")
            }
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-t from-[color:var(--brand-ink,#01112F)]/70 via-transparent to-transparent"
          />
          {soon ? (
            <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-[6px] bg-[color:var(--speakers-accent,var(--brand))] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[color:var(--brand-foreground,white)] shadow-sm">
              <Clock aria-hidden className="h-3 w-3" />
              {lang === "pl" ? "Już wkrótce!" : "Starts soon!"}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-4 p-5">
        <div className="space-y-2">
          {title ? <h3 className="cms-block-heading text-foreground">{title}</h3> : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays aria-hidden className="h-3.5 w-3.5" />
              {dateLabel}
            </span>
            {showAttendees && attendees > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                <Users aria-hidden className="h-3.5 w-3.5" />
                {t("eventWidgets.attendees", { count: attendees, lng: lang })}
              </span>
            ) : null}
            {showLocation && location ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin aria-hidden className="h-3.5 w-3.5" />
                {location}
              </span>
            ) : null}
          </div>
        </div>

        {phase === "ended" || (phase === "live" && showCountdown) ? (
          <div className="rounded-[6px] border border-border/60 bg-muted/40 p-4 text-center">
            <p role="status" className="font-display text-lg font-semibold text-foreground">
              {state.phaseText ||
                (phase === "live" ? liveDefault : t("eventWidgets.ended", { lng: lang }))}
            </p>
            {phase === "live" ? (
              <p className="mt-1 text-xs text-muted-foreground">{liveHint}</p>
            ) : null}
          </div>
        ) : !showCountdown ? null : (
          <div className="space-y-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <Clock aria-hidden className="h-3.5 w-3.5" />
              {lang === "pl" ? "Start za:" : "Event starts in:"}
            </p>
            <div
              role="timer"
              aria-live="off"
              aria-label={title || (lang === "pl" ? "Odliczanie" : "Countdown")}
              className="grid gap-2"
              style={{ gridTemplateColumns: `repeat(${units.length}, minmax(0, 1fr))` }}
            >
              {units.map((unit) => (
                <UnitTile
                  key={unit.label}
                  value={unit.value}
                  label={unit.label}
                  animate={enableAnimations}
                  size={tileSize}
                />
              ))}
            </div>
          </div>
        )}

        {href ? (
          <AppLink
            href={href}
            // Bez tych dwóch znaczników napis brał kolor linków (barwę tła),
            // a strzałka kolor ikon.
            data-icon-inherit=""
            className={
              "cms-button inline-flex w-full items-center justify-center gap-1.5 rounded-[6px] bg-[color:var(--speakers-accent,var(--brand))] px-4 py-2.5 text-sm font-semibold text-[color:var(--brand-foreground,white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--speakers-accent,var(--brand))]/50 " +
              (enableAnimations
                ? "transition-transform duration-200 hover:opacity-90 motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98]"
                : "hover:opacity-90")
            }
          >
            {state.ctaLabel || defaultCta}
            <ArrowRight aria-hidden className="h-4 w-4" />
          </AppLink>
        ) : null}
      </div>
    </section>
  );
}
