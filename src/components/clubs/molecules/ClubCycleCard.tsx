// Molekuła: pełna karta cyklu na stronie harmonogramu - bieżącego,
// zaplanowanego i zamkniętego. Pytanie przewodnie stoi w całości, bo to jest
// jedyne miejsce, w którym czytelnik widzi je bez skracania.
import { useId, useRef, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HUB_SURFACE } from "@/components/clubs/atoms/ClubHubPrimitives";
import { ClubStatusPill, type ClubStatusTone } from "@/components/clubs/atoms/ClubStatusPill";
import { ClubCycleConsent } from "@/components/clubs/molecules/ClubCycleConsent";
import {
  isCycleOverdue,
  localToday,
  type ClubCycle,
  type ClubCycleDocument,
  type ClubCyclePerson,
  type ClubCycleStatus,
} from "@/lib/clubs/cycleTypes";
import { documentHref } from "@/lib/clubs/workspaceTypes";
import { formatDateOnly, uiLang } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { cn } from "@/lib/utils";

const TONES: Record<ClubCycleStatus, ClubStatusTone> = {
  planned: "neutral",
  active: "active",
  synthesis: "active",
  closed: "done",
};

/** Skrót miesiąca, bo na telefonie obok stoi stan cyklu i przyciski. */
const DAY = { day: "numeric", month: "short", year: "numeric" } as const;

const LINK =
  "inline-flex min-h-9 items-center underline underline-offset-2 [overflow-wrap:anywhere] hover:no-underline";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function PersonFact({ label, person }: { label: string; person: ClubCyclePerson | null }) {
  const { t } = useTranslation();
  if (person === null) return null;
  return (
    <Fact label={label}>
      {/* Osoba ukryta w spisie: prowadzący wie, że rola czeka, bez nazwiska. */}
      {person.name ?? t("club.cycle.proposed")}
      {person.confirmed ? null : (
        <span className="text-xs text-muted-foreground"> · {t("club.cycle.pending")}</span>
      )}
    </Fact>
  );
}

function DocumentFact({ label, document }: { label: string; document: ClubCycleDocument | null }) {
  const { i18n } = useTranslation();
  if (document === null) return null;
  const title = pickLocalized(document, "title", uiLang(i18n.language));
  const href = documentHref(document);
  return (
    <Fact label={label}>
      {href === null ? (
        title
      ) : (
        <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
          {title}
        </a>
      )}
    </Fact>
  );
}

export function ClubCycleCard({
  clubId,
  clubSlug,
  cycle,
  onEdit,
  onDelete,
}: {
  clubId: string;
  clubSlug: string;
  cycle: ClubCycle;
  /** Bez tych funkcji karta jest do czytania. */
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const title = pickLocalized(cycle, "title", lang);
  const titleId = useId();
  const cardRef = useRef<HTMLElement>(null);

  return (
    <article
      ref={cardRef}
      // Cel fokusu po odpowiedzi na rolę: czytnik czyta wtedy tytuł cyklu.
      tabIndex={-1}
      aria-labelledby={titleId}
      data-testid="club-cycle-card"
      className={cn(HUB_SURFACE, "p-3 sm:p-4")}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <ClubStatusPill
          label={t(`club.cycle.status.${cycle.status}`)}
          tone={TONES[cycle.status]}
          className="text-xs"
        />
        {isCycleOverdue(cycle, localToday()) ? (
          <span className="font-medium text-foreground">{t("club.schedule.overdue")}</span>
        ) : null}
        <span className="min-w-0 flex-1">
          {t("club.cycle.dates", {
            from: formatDateOnly(cycle.starts_on, lang, DAY),
            to: formatDateOnly(cycle.ends_on, lang, DAY),
          })}
        </span>
        {onEdit !== undefined ? (
          <Button
            size="icon"
            variant="ghost"
            onClick={onEdit}
            aria-label={`${t("club.cycle.edit")}: ${title}`}
          >
            <Pencil aria-hidden="true" />
          </Button>
        ) : null}
        {onDelete !== undefined ? (
          <Button
            size="icon"
            variant="ghost"
            onClick={onDelete}
            aria-label={`${t("club.eventForm.delete")}: ${title}`}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      <h3
        id={titleId}
        className="mt-2 text-base font-semibold leading-snug [overflow-wrap:anywhere]"
      >
        {title}
      </h3>
      <p className="mt-2 text-xs text-muted-foreground">{t("club.cycle.question")}</p>
      <p className="leading-relaxed [overflow-wrap:anywhere]">
        {pickLocalized(cycle, "question", lang)}
      </p>

      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        <PersonFact label={t("club.cycle.moderator")} person={cycle.moderator} />
        <PersonFact label={t("club.cycle.rapporteur")} person={cycle.rapporteur} />
        <DocumentFact label={t("club.cycle.briefing")} document={cycle.briefing} />
        {cycle.event !== null ? (
          <Fact label={t("club.cycle.event")}>
            <Link
              to="/club/$clubSlug/e/$eventSlug"
              params={{ clubSlug, eventSlug: cycle.event.slug }}
              className={LINK}
            >
              {pickLocalized(cycle.event, "title", lang)}
            </Link>
          </Fact>
        ) : null}
        {cycle.thread !== null ? (
          <Fact label={t("club.cycle.thread")}>
            <Link
              to="/club/$clubSlug/t/$threadSlug"
              params={{ clubSlug, threadSlug: cycle.thread.slug }}
              className={LINK}
            >
              {cycle.thread.title}
            </Link>
          </Fact>
        ) : null}
        <DocumentFact label={t("club.cycle.outcome")} document={cycle.outcome} />
      </dl>

      {/* Brak wyniku po zamknięciu jest informacją o klubie, nie luką. Ten sam
          tekst stoi, gdy szkic istnieje, ale członkowie jeszcze go nie widzą. */}
      {cycle.status === "closed" && cycle.outcome === null ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("club.cycle.outcomeMissing")}</p>
      ) : null}

      <ClubCycleConsent
        clubId={clubId}
        cycle={cycle}
        homeRef={cardRef}
        className="mt-3 border-t border-border/60 pt-3"
      />
    </article>
  );
}
