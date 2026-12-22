// Molekuła: lista bloków agendy w formularzu spotkania.
//
// Kolejność zmieniają przyciski, nie przeciąganie: działają tak samo z klawiatury,
// dotykiem i z czytnikiem. Przeniesiony wiersz jest wkładany w nowe miejsce drzewa
// i traci fokus, a usunięty znika razem z nim, więc fokus wraca po każdej zmianie.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  agendaFieldId,
  CLUB_AGENDA_MAX_BLOCKS,
  CLUB_AGENDA_OUTLINE,
  type ClubAgendaDraft,
} from "@/lib/clubs/agendaForm";

const ADD_ID = "club-agenda-add";

const FIELDS = [
  ["title_pl", "club.eventForm.titlePl"],
  ["title_en", "club.eventForm.titleEn"],
  ["minutes", "club.agenda.length"],
] as const;

export function ClubAgendaField({
  draft,
  autoFocus,
  onChange,
}: {
  draft: ClubAgendaDraft;
  autoFocus?: boolean;
  onChange: (draft: ClubAgendaDraft) => void;
}) {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!autoFocus) return;
    rootRef.current?.focus();
    rootRef.current?.closest("section")?.scrollIntoView();
  }, [autoFocus]);

  useEffect(() => {
    document.getElementById(focusRef.current)?.focus();
    focusRef.current = "";
  });

  const change = (next: ClubAgendaDraft, focusId: string) => {
    focusRef.current = focusId;
    onChange(next);
  };

  const add = () => {
    const key = Math.max(-1, ...draft.map((block) => block.key)) + 1;
    change(
      [...draft, { key, title_pl: "", title_en: "", minutes: "" }],
      agendaFieldId(key, "title_pl"),
    );
  };

  const insertOutline = () =>
    change(
      CLUB_AGENDA_OUTLINE.map(([part, minutes], key) => ({
        key,
        title_pl: t(`club.agenda.outline.${part}`, { lng: "pl" }),
        title_en: t(`club.agenda.outline.${part}`, { lng: "en" }),
        minutes: `${minutes}`,
      })),
      agendaFieldId(0, "group"),
    );

  const move = (index: number, to: number, name: string) => {
    const next = [...draft];
    next.splice(to, 0, ...next.splice(index, 1));
    // Na końcu listy klikany przycisk gaśnie, a wyłączony nie utrzyma fokusu.
    const down = to === 0 || (to > index && to < draft.length - 1);
    setMessage(t("club.agenda.moved", { name, number: to + 1, total: draft.length }));
    change(next, agendaFieldId(draft[index].key, down ? "down" : "up"));
  };

  const remove = (index: number) => {
    const neighbour = draft[index + 1] ?? draft[index - 1];
    change(
      draft.filter((_, position) => position !== index),
      neighbour ? agendaFieldId(neighbour.key, "remove") : ADD_ID,
    );
  };

  return (
    <div ref={rootRef} tabIndex={-1} className="grid gap-3 outline-none">
      <p className="text-xs text-muted-foreground">{t("club.agenda.hint")}</p>
      {draft.length > 0 ? (
        <ol role="list" className="grid gap-3">
          {draft.map((block, index) => {
            const label = t("club.agenda.block", { number: index + 1 });
            const name = block.title_pl.trim() || block.title_en.trim() || label;
            const headId = agendaFieldId(block.key, "head");
            return (
              <li key={block.key}>
                <div
                  id={agendaFieldId(block.key, "group")}
                  role="group"
                  aria-labelledby={headId}
                  tabIndex={-1}
                  className="rounded-lg border border-border/60 p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span id={headId} className="text-xs font-semibold text-muted-foreground">
                      {label}
                    </span>
                    <span className="flex gap-1">
                      <Button
                        id={agendaFieldId(block.key, "up")}
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={index === 0}
                        aria-label={t("club.agenda.moveUp", { name })}
                        onClick={() => move(index, index - 1, name)}
                      >
                        <ArrowUp aria-hidden="true" />
                      </Button>
                      <Button
                        id={agendaFieldId(block.key, "down")}
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={index === draft.length - 1}
                        aria-label={t("club.agenda.moveDown", { name })}
                        onClick={() => move(index, index + 1, name)}
                      >
                        <ArrowDown aria-hidden="true" />
                      </Button>
                      <Button
                        id={agendaFieldId(block.key, "remove")}
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${t("club.eventForm.delete")}: ${name}`}
                        onClick={() => remove(index)}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </span>
                  </div>
                  <div className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                    {FIELDS.map(([field, text]) => {
                      const id = agendaFieldId(block.key, field);
                      const minutes = field === "minutes";
                      // Jeden tytuł jest konieczny, a drugi język go zastępuje.
                      const needed = field === "title_pl" && block.title_en.trim() === "";
                      return (
                        <div key={field} className={minutes ? "w-28" : "min-w-0"}>
                          <Label htmlFor={id}>{t(text)}</Label>
                          <Input
                            id={id}
                            {...(minutes
                              ? { type: "number", min: 1, max: 480 }
                              : {
                                  maxLength: 200,
                                  required: needed,
                                  pattern: needed ? ".*\\S.*" : undefined,
                                })}
                            value={block[field]}
                            onChange={(event) =>
                              onChange(
                                draft.map((row) =>
                                  row === block ? { ...row, [field]: event.target.value } : row,
                                ),
                              )
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          id={ADD_ID}
          type="button"
          size="sm"
          variant="outline"
          disabled={draft.length >= CLUB_AGENDA_MAX_BLOCKS}
          onClick={add}
        >
          <Plus aria-hidden="true" />
          {t("club.agenda.addBlock")}
        </Button>
        {draft.length === 0 ? (
          <Button type="button" size="sm" variant="outline" onClick={insertOutline}>
            {t("club.agenda.insertOutline")}
          </Button>
        ) : null}
      </div>
      <p className="sr-only" aria-live="polite">
        {message}
      </p>
    </div>
  );
}
