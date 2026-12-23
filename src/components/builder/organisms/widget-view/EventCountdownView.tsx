// Widget "event-countdown" - odliczanie do startu wydarzenia (tryb "event":
// data z modulu events po id; tryb "custom": reczna data ISO). SSR-safe:
// serwer i pierwszy render klienta pokazuja placeholdery ("--"), tick startuje
// po montazu - zero rozjazdu hydratacji. Trzy fazy (przed, w trakcie, po)
// rozstrzyga `useEventCountdown`. i18n PL/EN, dark/light przez tokeny.
import { useTranslation } from "react-i18next";
import { eventAccentStyle } from "@/lib/builder/eventAccent";
import type { Mode, WidgetContent } from "@/lib/builder/types";
import { AppLink } from "@/components/atoms/AppLink";
import { CanvasHint } from "@/components/builder/atoms/CanvasHint";
import { ArrowRight } from "@/lib/lucide-shim";
import { pad2 } from "@/lib/events/countdown";
import "@/lib/i18n-event-widgets";
import { useEventCountdown } from "./useEventCountdown";
import { getBool, getStr, type Lang } from "./frame";

function UnitTile({ value, label, large }: { value: string; label: string; large: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span
        className={
          "flex items-center justify-center rounded-[6px] border border-border/60 bg-card font-display font-bold tabular-nums text-foreground shadow-sm " +
          (large ? "h-20 w-20 text-4xl" : "h-14 w-14 text-2xl")
        }
      >
        {value}
      </span>
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
    </div>
  );
}

export function EventCountdownView({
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
  const large = (getStr(c, "size") || "md") === "lg";
  const liveDefault = lang === "pl" ? "Wydarzenie trwa!" : "The event is live!";
  const { title, phase, parts, href, ctaLabel, phaseText, hidden, hint } = useEventCountdown(
    c,
    lang,
    { liveDefault },
  );

  const accentStyle = eventAccentStyle(c.accentColor, mode);

  // Czytelnik nie dostaje instrukcji dla redaktora: bez daty (albo po
  // wydarzeniu, gdy tak ustawiono) widget jest dla niego niewidoczny.
  if (hidden) {
    return hint ? <CanvasHint>{t(`builder.eventHints.${hint}`)}</CanvasHint> : null;
  }

  const labels =
    lang === "pl"
      ? { days: "dni", hours: "godz.", minutes: "min", seconds: "sek." }
      : { days: "days", hours: "hrs", minutes: "min", seconds: "sec" };

  const started = phase !== "before";

  return (
    <section
      className="cms-event-countdown flex flex-col items-center gap-4 text-center"
      style={accentStyle}
    >
      {hint ? <CanvasHint className="w-full">{t(`builder.eventHints.${hint}`)}</CanvasHint> : null}
      {title && !started ? <h2 className="cms-block-heading text-foreground">{title}</h2> : null}

      {started ? (
        <p role="status" className="font-display text-xl font-semibold text-brand-ink">
          {phaseText || (phase === "live" ? liveDefault : t("eventWidgets.ended", { lng: lang }))}
        </p>
      ) : (
        <div
          role="timer"
          aria-live="off"
          aria-label={title || (lang === "pl" ? "Odliczanie" : "Countdown")}
          className="flex flex-wrap items-start justify-center gap-3"
        >
          <UnitTile value={parts ? String(parts.days) : "--"} label={labels.days} large={large} />
          <UnitTile value={parts ? pad2(parts.hours) : "--"} label={labels.hours} large={large} />
          <UnitTile
            value={parts ? pad2(parts.minutes) : "--"}
            label={labels.minutes}
            large={large}
          />
          {showSeconds && (
            <UnitTile
              value={parts ? pad2(parts.seconds) : "--"}
              label={labels.seconds}
              large={large}
            />
          )}
        </div>
      )}

      {href && (ctaLabel || started) && (
        <AppLink
          href={href}
          data-icon-inherit=""
          className="cms-button inline-flex items-center gap-1.5 rounded-[6px] bg-[color:var(--speakers-accent,var(--brand))] px-4 py-2 text-sm font-semibold text-[color:var(--brand-foreground,white)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--speakers-accent,var(--brand))]/50"
        >
          {ctaLabel || t("eventWidgets.viewEvent", { lng: lang })}
          <ArrowRight aria-hidden className="h-4 w-4" />
        </AppLink>
      )}
    </section>
  );
}
