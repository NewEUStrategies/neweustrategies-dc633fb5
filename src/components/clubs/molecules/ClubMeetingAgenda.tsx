// Molekuła: agenda na stronie spotkania. Uporządkowana lista, nie tabela: na
// telefonie wiersz ma się złamać, a czytnik ma podać liczbę i kolejność bloków.
//
// Czytelnik nie widzi pustej sekcji. Prowadzący widzi ją z przyciskiem, ale tylko
// wtedy, gdy baza zna już agendę (pole jest listą, a nie brakiem pola).
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ListOrdered } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClubEventEditorLazy } from "@/components/clubs/molecules/ClubEventEditorLazy";
import { clubAgendaStarts } from "@/lib/clubs/meetingAgenda";
import type { ClubEventViewRow } from "@/lib/clubs/networkTypes";
import { formatDate, uiLang } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";

export function ClubMeetingAgenda({ clubId, event }: { clubId: string; event: ClubEventViewRow }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [editing, setEditing] = useState(false);
  const { agenda, can_manage: canEdit } = event;
  if (!agenda || (agenda.length === 0 && !canEdit)) return null;

  const starts = clubAgendaStarts(agenda, event.all_day ? "" : event.starts_at);
  const total = agenda.reduce((sum, block) => sum + (block.minutes ?? 0), 0);
  // Bez godziny początku albo końca nie ma z czym porównać (`NaN`).
  const over = Math.round(total - (Date.parse(event.ends_at ?? "") - starts[0]) / 60_000);

  return (
    <section aria-labelledby="club-agenda-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="club-agenda-title" className="flex items-center gap-1.5 text-sm font-semibold">
          <ListOrdered className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {t("club.agenda.title")}
        </h2>
        {canEdit ? (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            {t(agenda.length === 0 ? "club.agenda.add" : "club.agenda.edit")}
          </Button>
        ) : null}
      </div>

      {total > 0 ? (
        <p className="text-xs text-muted-foreground">
          {t(
            agenda.every((block) => block.minutes !== null)
              ? "club.agenda.total"
              : "club.agenda.totalAtLeast",
            { value: total },
          )}
          {canEdit && over > 0 ? (
            <span className="block font-medium text-foreground">
              {t("club.agenda.overrun", { value: over })}
            </span>
          ) : null}
        </p>
      ) : null}
      {/* Rola wprost: Safari zdejmuje semantykę listy bez wypunktowania. */}
      {agenda.length > 0 ? (
        <ol
          role="list"
          className="mt-3 divide-y divide-border/60 rounded-lg border border-border/60 bg-card"
        >
          {agenda.map((block, index) => (
            <li key={index} className="flex items-baseline gap-3 px-3 py-2.5 text-sm">
              {/* Pierwszy blok nie zna godziny tylko wtedy, gdy nie zna jej żaden. */}
              {starts[0] ? (
                <span className="w-10 shrink-0 tabular-nums text-muted-foreground">
                  {starts[index]
                    ? formatDate(starts[index], lang, { hour: "2-digit", minute: "2-digit" })
                    : null}
                </span>
              ) : null}
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {pickLocalized(block, "title", lang)}
              </span>
              {block.minutes === null ? null : (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t("club.agenda.minutes", { value: block.minutes })}
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : null}

      {editing ? (
        <ClubEventEditorLazy
          clubId={clubId}
          initial={event}
          focusAgenda
          onClose={() => setEditing(false)}
        />
      ) : null}
    </section>
  );
}
