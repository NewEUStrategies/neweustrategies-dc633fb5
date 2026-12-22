// Pasek cyklu nad strumieniem klubu: jedna zwarta linia z pytaniem przewodnim.
//
// Reszta (osoby, materiały, archiwum, edycja) stoi na stronie harmonogramu.
// Klub bez cyklu, błąd odczytu i baza bez tych funkcji nie rysują NIC: pasek
// jest dodatkiem do strumienia, więc jego brak nie ma prawa zająć miejsca.
import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import { HUB_SURFACE } from "@/components/clubs/atoms/ClubHubPrimitives";
import { ClubCycleConsent } from "@/components/clubs/molecules/ClubCycleConsent";
import { isCycleOverdue, localToday, pickCurrentCycle } from "@/lib/clubs/cycleTypes";
import { useClubCycles } from "@/lib/clubs/useClubCycles";
import { formatDateOnly, uiLang } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { cn } from "@/lib/utils";

export function ClubCycleStrip({
  clubId,
  clubSlug,
  streamReady,
  className,
}: {
  clubId: string;
  clubSlug: string;
  /**
   * Czy strumień pod paskiem ma już treść. Pasek wchodzi w tym samym kadrze,
   * w którym szkielet ustępuje kartom, więc nie przesuwa niczego, co czytelnik
   * już widzi. Potem zostaje, także gdy zmiana filtra wróci do szkieletu.
   */
  streamReady: boolean;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const cyclesQ = useClubCycles(clubId);
  const [released, setReleased] = useState(streamReady);
  if (streamReady && !released) setReleased(true);
  const linkRef = useRef<HTMLAnchorElement>(null);

  const cycle = pickCurrentCycle(cyclesQ.data?.rows ?? []);
  if (cycle === null || !released) return null;

  const today = localToday();
  const question = pickLocalized(cycle, "question", lang);
  const until = formatDateOnly(cycle.ends_on, lang, {
    day: "numeric",
    month: "short",
    // Rok tylko wtedy, gdy nie jest oczywisty - na telefonie liczy się miejsce.
    ...(cycle.ends_on.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });

  return (
    <section
      aria-label={t("club.cycle.title")}
      data-testid="club-cycle-strip"
      className={cn(HUB_SURFACE, className)}
    >
      <Link
        ref={linkRef}
        to="/club/$clubSlug/schedule"
        params={{ clubSlug }}
        className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm leading-5 transition-colors hover:bg-muted/40"
      >
        {/* Telefon: dwie linie. Od `sm`: jedna z wielokropkiem. Całe pytanie
            zostaje w dokumencie, a w pełnym układzie stoi w harmonogramie. */}
        <p
          title={question}
          className="line-clamp-2 min-w-0 flex-1 text-ellipsis sm:block sm:whitespace-nowrap"
        >
          <span className="font-semibold">{t("club.cycle.strip.label")}</span>
          <span className="text-muted-foreground">
            {" · "}
            {cycle.status === "planned" ? `${t("club.cycle.status.planned")} · ` : ""}
            {isCycleOverdue(cycle, today) ? (
              <span className="font-medium text-foreground">{t("club.schedule.overdue")}</span>
            ) : (
              t("club.cycle.strip.until", { date: until })
            )}
            {" · "}
          </span>
          {question}
        </p>
        {/* Kolumna strumienia ma około 500 px - słowa tego odnośnika zabrałyby
            pytaniu co trzeci znak, więc widzi je czytnik, a oko strzałkę. */}
        <span className="sr-only">{t("club.cycle.toSchedule")}</span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
      <ClubCycleConsent
        clubId={clubId}
        cycle={cycle}
        homeRef={linkRef}
        compact
        className="border-t border-border/60 px-3 py-2"
      />
    </section>
  );
}
