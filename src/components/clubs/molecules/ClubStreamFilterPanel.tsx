// Zawartość warstwy „Filtry" - dociągana przy pierwszym otwarciu, bo większość
// wizyt w klubie kończy się na czytaniu bez jednego zawężenia.
//
// Wybór działa OD RAZU, bez „Zastosuj": strumień pod warstwą zmienia się
// w trakcie, a „Gotowe" tylko ją zamyka.
import { useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link2, MailOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ClubSegmented, HUB_CONTROL } from "@/components/clubs/atoms/ClubHubPrimitives";
import { clubThreadKindIcon } from "@/components/clubs/atoms/ClubThreadKindIcon";
import { ClubGroupBar } from "@/components/clubs/molecules/ClubGroupTree";
import type { ClubStreamFilterState } from "@/components/clubs/molecules/ClubStreamFilters";
import { ClubThreadTopicBar } from "@/components/clubs/molecules/ClubThreadTopicBar";
import { CLUB_THREAD_KINDS } from "@/lib/clubs/types";

const HEADING = "mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        HUB_CONTROL,
        "transition-colors",
        active
          ? "border-primary/40 bg-primary/10 text-primary"
          : "border-border/60 bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** Podpis sekcji jest zarazem nazwą grupy dla czytnika ekranu. */
function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className={HEADING} aria-hidden="true">
        {label}
      </p>
      <div className="flex flex-wrap gap-1">{children}</div>
    </div>
  );
}

export function ClubStreamFilterPanel({
  state,
  onClear,
  onDone,
}: {
  state: ClubStreamFilterState;
  /** `null` = nic nie jest włączone, więc nie ma czego czyścić. */
  onClear: (() => void) | null;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const doneRef = useRef<HTMLButtonElement | null>(null);

  return (
    <>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {state.groups.length > 0 ? (
          <div className="lg:hidden">
            <p className={HEADING} aria-hidden="true">
              {t("club.groups")}
            </p>
            <ClubGroupBar
              groups={state.groups}
              activeGroupId={state.groupId}
              onGroupChange={state.onGroupChange}
            />
          </div>
        ) : null}

        {state.threadFilters ? (
          <>
            <Section label={t("club.filters.kindHeading")}>
              <FilterChip active={state.kind === null} onClick={() => state.onKindChange(null)}>
                {t("club.allKinds")}
              </FilterChip>
              {CLUB_THREAD_KINDS.map((value) => {
                const active = state.kind === value;
                const Icon = clubThreadKindIcon(value);
                return (
                  <FilterChip
                    key={value}
                    active={active}
                    // Ponowne kliknięcie zdejmuje zawężenie - użytkownik szuka
                    // powrotu tam, gdzie przed chwilą kliknął.
                    onClick={() => state.onKindChange(active ? null : value)}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t(`club.kind.${value}`)}</span>
                  </FilterChip>
                );
              })}
            </Section>

            <Section label={t("club.filters.stateHeading")}>
              <FilterChip
                active={state.anchoredOnly}
                onClick={() => state.onAnchoredOnlyChange(!state.anchoredOnly)}
              >
                <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t("club.filters.anchorOnly")}</span>
              </FilterChip>
              {state.canFilterUnread ? (
                <FilterChip
                  active={state.unreadOnly}
                  onClick={() => state.onUnreadOnlyChange(!state.unreadOnly)}
                >
                  <MailOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t("club.filters.unreadOnly")}</span>
                </FilterChip>
              ) : null}
            </Section>

            <ClubThreadTopicBar
              threads={state.threads}
              catalog={state.catalog}
              value={state.topic}
              onChange={state.onTopicChange}
            />

            <div>
              <p className={HEADING} aria-hidden="true">
                {t("club.filters.sortHeading")}
              </p>
              <ClubSegmented
                value={state.sort}
                options={state.sorts.map((value) => ({ value, label: t(`club.sort.${value}`) }))}
                onChange={state.onSortChange}
                ariaLabel={t("club.filters.sortHeading")}
              />
            </div>
          </>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border/60 px-3 py-2">
        {onClear !== null ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onClear();
              // Przycisk czyszczenia znika razem z ostatnim zawężeniem.
              doneRef.current?.focus();
            }}
          >
            {t("club.filters.clear")}
          </Button>
        ) : null}
        <Button ref={doneRef} type="button" size="sm" className="ml-auto" onClick={onDone}>
          {t("club.filters.done")}
        </Button>
      </div>
    </>
  );
}
