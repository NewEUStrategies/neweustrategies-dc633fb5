// Molekuła: formularz cyklu pracy (dodanie i edycja). Ładowany przez `lazy()`
// ze strony harmonogramu, montowany dopiero po otwarciu.
//
// Zapis wysyła wyłącznie zmienione pola - reguła i jej powód są w
// `lib/clubs/cycleForm`.
import { useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ClubCycleDocumentField } from "@/components/clubs/molecules/ClubCycleDocumentField";
import { ClubCyclePicker } from "@/components/clubs/molecules/ClubCyclePicker";
import { ClubEnumSelect } from "@/components/clubs/molecules/ClubEnumSelect";
import {
  buildClubCycleUpsert,
  clubCycleDraft,
  clubCycleErrorKey,
  clubCycleFormErrors,
  CYCLE_HIDDEN_PERSON,
  firstInvalidCycleField,
  hasCycleChanges,
  isLinkPending,
  withCurrentOption,
  type ClubCycleDraft,
  type ClubCycleErrorField,
  type ClubCycleOption,
  type CycleDocumentRole,
  type CycleLinkDraft,
} from "@/lib/clubs/cycleForm";
import {
  CLUB_CYCLE_STATUSES,
  type ClubCycle,
  type ClubCycleEvent,
  type ClubCyclePerson,
} from "@/lib/clubs/cycleTypes";
import { useClubMembers, useClubThreads } from "@/lib/clubs/useClubs";
import { useUpsertClubCycle } from "@/lib/clubs/useClubCycles";
import { useClubEvents } from "@/lib/clubs/useClubWorkspace";
import { formatDate, uiLang } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";

const FORM_ID = "club-cycle-form";

/** Fokus na polu, które wymaga poprawki; okno samo przewija się do niego. */
const focusField = (key: string): void => document.getElementById(`club-cycle-${key}`)?.focus();

export function ClubCycleDialog({
  clubId,
  initial,
  fallbackFocusRef,
  onClose,
}: {
  clubId: string;
  /** `null` = nowy cykl. */
  initial: ClubCycle | null;
  /** Cel fokusu, gdy zapis przeniósł kartę i przycisku otwierającego już nie ma. */
  fallbackFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [draft, setDraft] = useState<ClubCycleDraft>(() => clubCycleDraft(initial));
  // Błędy pól dopiero po próbie zapisu: puste pole nowego cyklu to nie pomyłka.
  const [attempted, setAttempted] = useState(false);
  const [links, setLinks] = useState<Record<CycleDocumentRole, CycleLinkDraft | null>>({
    briefing: null,
    outcome: null,
  });
  const [heldBy, setHeldBy] = useState<CycleDocumentRole | null>(null);
  const [opener] = useState(() => document.activeElement);
  const save = useUpsertClubCycle(clubId);
  const membersQ = useClubMembers({ clubId, status: "active", limit: 100 });
  const threadsQ = useClubThreads({ clubId, sort: "new" });
  const eventsQ = useClubEvents({ clubId, limit: 100 });

  const set = <K extends keyof ClubCycleDraft>(key: K, value: ClubCycleDraft[K]): void =>
    setDraft((current) => ({ ...current, [key]: value }));

  const errors = attempted ? clubCycleFormErrors(draft) : {};
  const errorLine = (key: ClubCycleErrorField | undefined, id: string) =>
    key === undefined ? null : (
      <p id={id} role="alert" className="text-xs text-destructive">
        {t(`club.cycle.error.${key}`)}
      </p>
    );

  const submit = (): void => {
    if (save.isPending) return;
    setAttempted(true);
    // Na telefonie błędne pole stoi kilka ekranów nad przyciskiem zapisu.
    const invalid = firstInvalidCycleField(draft);
    if (invalid !== null) return focusField(invalid);
    // Wpisany, a niedodany link przepadłby razem z zamknięciem okna.
    const waiting = (["briefing", "outcome"] as const).find((role) => isLinkPending(links[role]));
    setHeldBy(waiting ?? null);
    if (waiting !== undefined) return focusField(`${waiting}-title`);
    const input = buildClubCycleUpsert(draft, initial);
    if (!hasCycleChanges(input)) {
      onClose();
      return;
    }
    save.mutate(input, {
      onSuccess: () => {
        toast.success(t("club.cycle.form.saved"));
        onClose();
      },
    });
  };

  const linkField = (role: CycleDocumentRole) => ({
    link: links[role],
    onLinkChange: (link: CycleLinkDraft | null) => {
      setLinks((current) => ({ ...current, [role]: link }));
      setHeldBy(null);
    },
    held: heldBy === role,
  });

  const members: readonly ClubCycleOption[] = (membersQ.data?.rows ?? []).map((row) => ({
    value: row.user_id,
    label: row.display_name,
  }));
  const people = (person: ClubCyclePerson | null): readonly ClubCycleOption[] =>
    withCurrentOption(
      members,
      person === null
        ? null
        : {
            value: person.user_id ?? CYCLE_HIDDEN_PERSON,
            label: person.name ?? t("club.cycle.proposed"),
          },
    );

  // Data w nazwie, bo spotkania klubu często noszą ten sam tytuł.
  const eventOption = (
    row: Pick<ClubCycleEvent, "id" | "title_pl" | "title_en" | "starts_at">,
  ) => ({
    value: row.id,
    label: [
      pickLocalized(row, "title", lang),
      row.starts_at === null
        ? ""
        : formatDate(row.starts_at, lang, { day: "numeric", month: "short", year: "numeric" }),
    ]
      .filter((part) => part !== "")
      .join(" · "),
  });

  const threads = withCurrentOption(
    (threadsQ.data?.pages ?? [])
      .flatMap((page) => page.rows)
      .map((row) => ({ value: row.id, label: row.title })),
    initial?.thread ? { value: initial.thread.id, label: initial.thread.title } : null,
  );
  const events = withCurrentOption(
    (eventsQ.data ?? []).map(eventOption),
    initial?.event ? eventOption(initial.event) : null,
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        data-club-fields=""
        className="max-h-[92vh] overflow-y-auto sm:max-w-2xl"
        onCloseAutoFocus={(event) => {
          if (opener?.isConnected === true) return;
          event.preventDefault();
          fallbackFocusRef.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {t(initial === null ? "club.cycle.form.createTitle" : "club.cycle.form.editTitle")}
          </DialogTitle>
          <DialogDescription>{t("club.cycle.form.lead")}</DialogDescription>
        </DialogHeader>

        <form
          id={FORM_ID}
          noValidate
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {(["titlePl", "titleEn"] as const).map((key) => (
            <div key={key} className="min-w-0 space-y-1.5">
              <Label htmlFor={`club-cycle-${key}`}>{t(`club.cycle.form.${key}`)}</Label>
              <Input
                id={`club-cycle-${key}`}
                maxLength={200}
                aria-invalid={errors.title !== undefined}
                aria-describedby={errors.title ? "club-cycle-title-error" : undefined}
                value={draft[key]}
                onChange={(event) => set(key, event.target.value)}
              />
            </div>
          ))}
          {errors.title ? (
            <div className="sm:col-span-2">{errorLine(errors.title, "club-cycle-title-error")}</div>
          ) : null}

          {(["questionPl", "questionEn"] as const).map((key) => (
            <div key={key} className="min-w-0 space-y-1.5">
              <Label htmlFor={`club-cycle-${key}`}>{t(`club.cycle.form.${key}`)}</Label>
              <Textarea
                id={`club-cycle-${key}`}
                rows={3}
                maxLength={400}
                aria-invalid={errors.question !== undefined}
                aria-describedby={errors.question ? "club-cycle-question-error" : undefined}
                value={draft[key]}
                onChange={(event) => set(key, event.target.value)}
              />
            </div>
          ))}
          <div className="space-y-1 sm:col-span-2">
            {errorLine(errors.question, "club-cycle-question-error")}
            <p className="text-xs text-muted-foreground">{t("club.cycle.form.languageHint")}</p>
          </div>

          {(["startsOn", "endsOn"] as const).map((key) => (
            <div key={key} className="min-w-0 space-y-1.5">
              <Label htmlFor={`club-cycle-${key}`}>{t(`club.cycle.form.${key}`)}</Label>
              <DateInput
                id={`club-cycle-${key}`}
                type="date"
                aria-invalid={errors.dates !== undefined}
                aria-describedby={errors.dates ? "club-cycle-dates-error" : undefined}
                value={draft[key]}
                onChange={(event) => set(key, event.target.value)}
              />
            </div>
          ))}
          {errors.dates ? (
            <div className="sm:col-span-2">{errorLine(errors.dates, "club-cycle-dates-error")}</div>
          ) : null}

          <div className="sm:col-span-2">
            <ClubEnumSelect
              id="club-cycle-status"
              label={t("club.cycle.form.status")}
              value={draft.status}
              options={CLUB_CYCLE_STATUSES}
              i18nPrefix="club.cycle.status"
              onChange={(status) => set("status", status)}
            />
          </div>

          <ClubCyclePicker
            id="club-cycle-moderator"
            label={t("club.cycle.form.moderator")}
            value={draft.moderatorId}
            options={people(initial?.moderator ?? null)}
            onChange={(value) => set("moderatorId", value)}
          />
          <ClubCyclePicker
            id="club-cycle-rapporteur"
            label={t("club.cycle.form.rapporteur")}
            value={draft.rapporteurId}
            options={people(initial?.rapporteur ?? null)}
            onChange={(value) => set("rapporteurId", value)}
          />
          <p className="text-xs text-muted-foreground sm:col-span-2">
            {t("club.cycle.form.consentHint")}
          </p>

          <ClubCyclePicker
            id="club-cycle-event"
            label={t("club.cycle.form.event")}
            value={draft.eventId}
            options={events}
            onChange={(value) => set("eventId", value)}
          />
          <ClubCyclePicker
            id="club-cycle-thread"
            label={t("club.cycle.form.thread")}
            value={draft.threadId}
            options={threads}
            onChange={(value) => set("threadId", value)}
          />
          <ClubCycleDocumentField
            clubId={clubId}
            role="briefing"
            current={initial?.briefing ?? null}
            value={draft.briefingId}
            onChange={(value) => set("briefingId", value)}
            {...linkField("briefing")}
          />
          <div className="min-w-0 space-y-2">
            <ClubCycleDocumentField
              clubId={clubId}
              role="outcome"
              current={initial?.outcome ?? null}
              value={draft.outcomeId}
              onChange={(value) => set("outcomeId", value)}
              {...linkField("outcome")}
            />
            <p className="text-xs text-muted-foreground">{t("club.cycle.form.chathamReminder")}</p>
          </div>
        </form>

        {save.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {t(`club.cycle.error.${clubCycleErrorKey(save.error)}`)}
          </p>
        ) : null}
        <DialogFooter className="gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("club.eventForm.cancel")}
          </Button>
          <Button type="submit" form={FORM_ID} disabled={save.isPending}>
            {t("club.eventForm.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
