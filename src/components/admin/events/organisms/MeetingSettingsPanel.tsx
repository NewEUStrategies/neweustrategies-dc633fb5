import { DateInput } from "@/components/ui/date-input";
import { TimeInput } from "@/components/ui/time-input";
// Organizm: siatka slotów i reguła giełdy spotkań 1-1.
//
// SIATKA JEST WIDOCZNA PRZED ZAPISEM. „Giełda daje 19 slotów (19 na dzień)"
// liczy się z tych samych czterech liczb, z których policzy ją Postgres - więc
// organizator widzi skutek zmiany długości spotkania NATYCHMIAST, zamiast
// zapisywać i sprawdzać metodą prób na ekranie uczestnika.
//
// BŁĘDY SĄ LISTĄ, NIE PIERWSZYM Z BRZEGU. Formularz ma dwadzieścia pól; blokada
// zapisu z jednym komunikatem naraz kazałaby klikać „Zapisz" cztery razy.
// Reguły mieszkają w `meetingsSettingsDraft` i są testowane osobno - tutaj
// zostaje wyłącznie ich pokazanie.
//
// GRUPY POKAZUJEMY TYLKO PRZY REGULE `groups`. Przy każdej innej regule baza
// i tak ignoruje przydział, a widoczne pola sugerowałyby, że coś robią.
//
// OKNO ZAPROSZEŃ JEST ZEGAREM W STREFIE GIEŁDY (pole „Strefa czasowa" wyżej,
// domyślnie strefa wydarzenia) - tej samej, w której baza liczy dzień giełdy.
// Pod każdym polem stoi nazwa strefy albo zdanie o luce/zakładce zmiany czasu
// (klasa OPS-15; dawniej pola czytała strefa przeglądarki).
//
// ZASIĘG KATALOGU JEST CZĘŚCIĄ GOTOWOŚCI. Giełda z włączonym przełącznikiem,
// stolikami i dostępnością nadal stoi pusta, gdy nikt nie włączył widoczności
// konta - a organizator nie widzi tego na żadnym innym ekranie. Przy zasadzie
// Chatham House katalogu nie ma wcale, więc zamiast liczb stoi samo zdanie.
//
// LICZBA MÓWI O WIDOCZNOŚCI, NIE O TYM, CO KTO ZOBACZY. Katalog zależy jeszcze od
// oglądającego (reguła giełdy, wgląd jego grupy w listę), a grupa partnerów jest
// zawężona już w ustawieniach startowych, więc zdanie o tym stoi pod liczbą zawsze.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AlertTriangle, Info, Loader2, Plus, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AdminFormSection } from "@/components/admin/molecules/AdminFormSection";
import { adminMeetingFailure } from "@/lib/events/adminMeetingErrors";
import { eventLocalInputHint } from "@/lib/events/eventLocalInput";
import { uiLang } from "@/lib/i18n/format";
import { ensureI18n as ensureAdminEventsI18n } from "@/lib/i18n-admin-events";
import {
  MEETING_VISIBILITIES,
  type MeetingDirectoryReach,
  type MeetingRuleGroup,
} from "@/lib/events/meetingsApi";
import {
  draftFromSettings,
  settingsInputFromDraft,
  slotsPerDay,
  validateSettingsDraft,
  type MeetingSettingsDraft,
} from "@/lib/events/meetingsSettingsDraft";
import { useMeetingSettings, useSaveMeetingSettings } from "@/lib/events/useMeetings";

/** Klucz szkicu -> zdanie w słowniku. Jedno miejsce, żeby nie sklejać napisów. */
const ERROR_LABEL: Record<string, string> = {
  timezoneRequired: "adminEventMeetings.errors.invalidTimezone",
  slotMinutesRange: "adminEventMeetings.errors.slotRange",
  breakMinutesRange: "adminEventMeetings.errors.breakRange",
  dayOrder: "adminEventMeetings.errors.dayOrder",
  dayTooShort: "adminEventMeetings.errors.dayFitsSlot",
  meetingDaysRequired: "adminEventMeetings.errors.enabledNeedsDays",
  windowOrder: "adminEventMeetings.errors.invitesWindow",
  expiryRange: "adminEventMeetings.errors.expiryRange",
  limitRange: "adminEventMeetings.errors.limitRange",
  groupsRequired: "adminEventMeetings.errors.ruleGroupsRequired",
};

function groupName(group: MeetingRuleGroup, lang: "pl" | "en"): string {
  return lang === "en" ? group.name_en || group.name_pl : group.name_pl || group.name_en;
}

/**
 * Ważne zdanie o giełdzie. Pomarańcz niosą ikona, ramka i tło, a napis zostaje
 * w kolorze tekstu: marka na jasnym tle ma kontrast ok. 2:1 i zdanie, które
 * tłumaczy pustą giełdę, byłoby bledsze od zwykłych podpowiedzi.
 */
function ExchangeNotice({
  icon: Icon = AlertTriangle,
  lines,
}: {
  icon?: LucideIcon;
  lines: readonly string[];
}) {
  return (
    <div className="flex items-start gap-1.5 rounded-[6px] border border-brand/40 bg-brand/5 p-3 text-xs text-foreground">
      <Icon
        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-ink dark:text-brand"
        aria-hidden="true"
      />
      <div className="space-y-1">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </div>
  );
}

/** Dlaczego reszty nie widać. Zero pomijamy: „0 osób nie ma konta" nic nie wnosi. */
function ReachReasons({ reach }: { reach: MeetingDirectoryReach }) {
  const { t } = useTranslation();
  const reasons = [
    { key: "reachAccountHidden", count: reach.accountHidden },
    { key: "reachOptedOut", count: reach.optedOut },
    { key: "reachNoAccount", count: reach.noAccount },
  ].filter(({ count }) => count > 0);
  if (reasons.length === 0) return null;
  return (
    <ul className="mt-1 space-y-1 pl-4">
      {reasons.map(({ key, count }) => (
        <li key={key}>{t(`adminEventMeetings.settings.${key}`, { count })}</li>
      ))}
    </ul>
  );
}

export function MeetingSettingsPanel({
  eventId,
  chathamHouse = false,
}: {
  eventId: string;
  chathamHouse?: boolean;
}) {
  ensureAdminEventsI18n();
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const settingsQ = useMeetingSettings(eventId);
  const save = useSaveMeetingSettings(eventId);

  const [draft, setDraft] = useState<MeetingSettingsDraft | null>(null);
  const [newDay, setNewDay] = useState("");

  // Szkic powstaje z odpowiedzi RPC dokładnie raz na wydarzenie: przeładowanie
  // go przy każdym odświeżeniu cache skasowałoby wpisane, jeszcze niezapisane
  // wartości w środku edycji.
  useEffect(() => {
    if (settingsQ.data === undefined) return;
    setDraft(draftFromSettings(settingsQ.data));
  }, [settingsQ.data, eventId]);

  const errors = useMemo(() => (draft === null ? [] : validateSettingsDraft(draft)), [draft]);
  const perDay = draft === null ? 0 : slotsPerDay(draft);

  // AWARIA IDZIE PRZED WCZYTYWANIEM - i to jest cala roznica.
  //
  // Straz wczytywania brzmiala `settingsQ.isLoading || draft === null`, a szkic
  // powstaje WYLACZNIE z `settingsQ.data`. Gdy PIERWSZY odczyt padal, danych
  // nigdy nie bylo, `draft` zostawal `null` - i panel krecil kolkiem BEZ KONCA,
  // a gałąź awarii nizej byla w tym scenariuszu NIEOSIAGALNA. Organizator
  // czekal i odswiezal zamiast zglosic awarie. Odwrocenie kolejnosci naprawia
  // to bez zadnego nowego stanu: awaria ma pierwszenstwo, bo jest
  // rozstrzygnieciem, a wczytywanie tylko jego brakiem.
  if (settingsQ.error !== null) {
    // PARAMETRY ODMOWY IDA DO ZDANIA, nie tylko do toasta. Slownik ma
    // `invalidTimezone: "Nieznana strefa czasowa: {{timezone}}."`, wiec bez
    // `params` uzytkownik czytal zdanie z pusta dziura i nie dowiadywal sie,
    // ktora strefa jest zla - mimo ze baza to powiedziala.
    const failure = adminMeetingFailure(settingsQ.error);
    return <p className="text-sm text-destructive">{t(failure.key, failure.params)}</p>;
  }

  if (settingsQ.isLoading || draft === null) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        {t("adminEventMeetings.settings.loading")}
      </div>
    );
  }

  // Po dwoch strazach wyzej dane sa juz w cache; ta trzecia istnieje dla
  // kompilatora, ktory nie widzi zwiazku miedzy `draft` a `settingsQ.data`.
  const settings = settingsQ.data;
  if (settings === undefined) return null;

  const reach = chathamHouse ? null : settings.directoryReach;

  const patch = (next: Partial<MeetingSettingsDraft>) =>
    setDraft((prev) => (prev === null ? prev : { ...prev, ...next }));
  const windowHint = (field: "invitesOpenAt" | "invitesCloseAt"): string =>
    eventLocalInputHint(t, lang, draft[field], draft.timezone, draft.savedTimes[field] ?? null) ??
    "";

  const addDay = () => {
    const day = newDay.trim();
    if (day.length === 0 || draft.meetingDays.includes(day)) return;
    patch({ meetingDays: [...draft.meetingDays, day].sort() });
    setNewDay("");
  };

  const toggleGroup = (side: "requesterGroupIds" | "inviteeGroupIds", id: string) => {
    const current = draft[side];
    patch({
      [side]: current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    } as Partial<MeetingSettingsDraft>);
  };

  const submit = () => {
    if (errors.length > 0) return;
    save.mutate(settingsInputFromDraft(eventId, draft), {
      onSuccess: () => toast.success(t("adminEventMeetings.toasts.settingsSaved")),
      onError: (error) => {
        const failure = adminMeetingFailure(error);
        toast.error(t(failure.key, failure.params));
      },
    });
  };

  return (
    <section className="space-y-6">
      <header>
        <h2 className="font-display text-lg">{t("adminEventMeetings.settings.title")}</h2>
        <p className="mt-1 max-w-2xl text-xs leading-snug text-muted-foreground">
          {t("adminEventMeetings.settings.subtitle")}
        </p>
      </header>

      <div className="flex items-start justify-between gap-4 rounded-lg border border-border/60 p-3">
        <div>
          <Label htmlFor="meetings-enabled" className="text-sm">
            {t("adminEventMeetings.settings.enabledLabel")}
          </Label>
          <p className="mt-1 max-w-xl text-xs leading-snug text-muted-foreground">
            {t("adminEventMeetings.settings.enabledHint")}
          </p>
        </div>
        <Switch
          id="meetings-enabled"
          checked={draft.isEnabled}
          onCheckedChange={(next) => patch({ isEnabled: next })}
        />
      </div>

      {chathamHouse ? (
        <ExchangeNotice icon={Info} lines={[t("adminEventMeetings.settings.chathamNotice")]} />
      ) : null}

      <AdminFormSection
        title={t("adminEventMeetings.settings.gridSection")}
        hint={t("adminEventMeetings.settings.dayHint")}
        columns={2}
      >
        <div className="space-y-1.5">
          <Label htmlFor="slot-minutes">{t("adminEventMeetings.settings.slotMinutesLabel")}</Label>
          <Input
            id="slot-minutes"
            inputMode="numeric"
            value={draft.slotMinutes}
            onChange={(event) => patch({ slotMinutes: event.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            {t("adminEventMeetings.settings.slotMinutesHint")}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="break-minutes">
            {t("adminEventMeetings.settings.breakMinutesLabel")}
          </Label>
          <Input
            id="break-minutes"
            inputMode="numeric"
            value={draft.breakMinutes}
            onChange={(event) => patch({ breakMinutes: event.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            {t("adminEventMeetings.settings.breakMinutesHint")}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="day-start">{t("adminEventMeetings.settings.dayStartLabel")}</Label>
          <TimeInput
            id="day-start"
            type="time"
            value={draft.dayStartTime}
            onChange={(event) => patch({ dayStartTime: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="day-end">{t("adminEventMeetings.settings.dayEndLabel")}</Label>
          <TimeInput
            id="day-end"
            type="time"
            value={draft.dayEndTime}
            onChange={(event) => patch({ dayEndTime: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="meeting-timezone">{t("adminEventMeetings.settings.timezoneLabel")}</Label>
          <Input
            id="meeting-timezone"
            value={draft.timezone}
            onChange={(event) => patch({ timezone: event.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            {t("adminEventMeetings.settings.timezoneHint")}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="expiry-hours">{t("adminEventMeetings.settings.expiryHoursLabel")}</Label>
          <Input
            id="expiry-hours"
            inputMode="numeric"
            value={draft.inviteExpiresAfterHours}
            onChange={(event) => patch({ inviteExpiresAfterHours: event.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            {t("adminEventMeetings.settings.expiryHoursHint")}
          </p>
        </div>
      </AdminFormSection>

      <AdminFormSection
        title={t("adminEventMeetings.settings.daysLabel")}
        hint={t("adminEventMeetings.settings.daysHint")}
      >
        <div className="flex flex-wrap items-center gap-2">
          {draft.meetingDays.length === 0 ? (
            <span className="text-xs text-muted-foreground">
              {t("adminEventMeetings.settings.daysEmpty")}
            </span>
          ) : (
            draft.meetingDays.map((day) => (
              <Badge key={day} variant="secondary" className="gap-1 text-[11px]">
                {day}
                <button
                  type="button"
                  aria-label={`${t("adminEventMeetings.tables.deleteAction")} ${day}`}
                  onClick={() =>
                    patch({ meetingDays: draft.meetingDays.filter((value) => value !== day) })
                  }
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </Badge>
            ))
          )}
        </div>
        <div className="flex items-center gap-2">
          <DateInput
            type="date"
            value={newDay}
            className="max-w-[12rem]"
            onChange={(event) => setNewDay(event.target.value)}
            aria-label={t("adminEventMeetings.settings.daysLabel")}
          />
          <Button type="button" size="sm" variant="outline" onClick={addDay}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
            {t("adminEventMeetings.settings.daysLabel")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {t("adminEventMeetings.settings.gridPreview", {
            slots: perDay * draft.meetingDays.length,
            perDay,
          })}
        </p>
      </AdminFormSection>

      <AdminFormSection title={t("adminEventMeetings.settings.windowSection")} columns={2}>
        <div className="space-y-1.5">
          <Label htmlFor="invites-open">{t("adminEventMeetings.settings.opensAtLabel")}</Label>
          <DateInput
            id="invites-open"
            type="datetime-local"
            value={draft.invitesOpenAt}
            aria-describedby="invites-open-zone"
            onChange={(event) => patch({ invitesOpenAt: event.target.value })}
          />
          <p id="invites-open-zone" className="text-xs text-muted-foreground">
            {windowHint("invitesOpenAt")}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("adminEventMeetings.settings.opensAtHint")}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="invites-close">{t("adminEventMeetings.settings.closesAtLabel")}</Label>
          <DateInput
            id="invites-close"
            type="datetime-local"
            value={draft.invitesCloseAt}
            aria-describedby="invites-close-zone"
            onChange={(event) => patch({ invitesCloseAt: event.target.value })}
          />
          <p id="invites-close-zone" className="text-xs text-muted-foreground">
            {windowHint("invitesCloseAt")}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("adminEventMeetings.settings.closesAtHint")}
          </p>
        </div>
      </AdminFormSection>

      <AdminFormSection title={t("adminEventMeetings.settings.limitsSection")} columns={2}>
        <div className="space-y-1.5">
          <Label htmlFor="max-invites">{t("adminEventMeetings.settings.maxInvitesLabel")}</Label>
          <Input
            id="max-invites"
            inputMode="numeric"
            placeholder={t("adminEventMeetings.settings.unlimited")}
            value={draft.maxInvitesPerPerson}
            onChange={(event) => patch({ maxInvitesPerPerson: event.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            {t("adminEventMeetings.settings.maxInvitesHint")}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="max-daily">{t("adminEventMeetings.settings.maxDailyLabel")}</Label>
          <Input
            id="max-daily"
            inputMode="numeric"
            placeholder={t("adminEventMeetings.settings.unlimited")}
            value={draft.maxMeetingsPerDay}
            onChange={(event) => patch({ maxMeetingsPerDay: event.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            {t("adminEventMeetings.settings.maxDailyHint")}
          </p>
        </div>
      </AdminFormSection>

      <AdminFormSection title={t("adminEventMeetings.settings.ruleSection")}>
        <div className="space-y-1.5">
          <Label htmlFor="meeting-visibility">
            {t("adminEventMeetings.settings.visibilityLabel")}
          </Label>
          <Select
            value={draft.visibility}
            onValueChange={(value) =>
              patch({ visibility: value as MeetingSettingsDraft["visibility"] })
            }
          >
            <SelectTrigger id="meeting-visibility" className="max-w-md">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MEETING_VISIBILITIES.map((rule) => (
                <SelectItem key={rule} value={rule}>
                  {t(`eventMeetings.visibility.${rule}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {t(`eventMeetings.visibilityHints.${draft.visibility}`)}
          </p>
        </div>

        {draft.visibility !== "groups" ? null : (
          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["requesterGroupIds", "requesterGroupsLabel"],
                ["inviteeGroupIds", "inviteeGroupsLabel"],
              ] as const
            ).map(([side, labelKey]) => (
              <div key={side} className="space-y-2 rounded-lg border border-border/60 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t(`adminEventMeetings.settings.${labelKey}`)}
                </p>
                {settings.available_groups.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {t("adminEventMeetings.settings.groupsHint")}
                  </p>
                ) : (
                  settings.available_groups.map((group) => (
                    <label
                      key={`${side}-${group.group_id}`}
                      className="flex items-start gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={draft[side].includes(group.group_id)}
                        onChange={() => toggleGroup(side, group.group_id)}
                      />
                      <span>
                        {groupName(group, lang)}
                        {group.can_meet ? null : (
                          <span className="ml-2 inline-flex items-center gap-1 text-xs text-brand-ink dark:text-brand">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            {t("adminEventMeetings.settings.groupCannotMeetBadge")}
                          </span>
                        )}
                      </span>
                    </label>
                  ))
                )}
              </div>
            ))}
          </div>
        )}
      </AdminFormSection>

      <AdminFormSection title={t("adminEventMeetings.settings.introSection")} columns={2}>
        <div className="space-y-1.5">
          <Label htmlFor="intro-pl">{t("adminEventMeetings.settings.introPlLabel")}</Label>
          <Textarea
            id="intro-pl"
            rows={3}
            value={draft.introPl}
            onChange={(event) => patch({ introPl: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="intro-en">{t("adminEventMeetings.settings.introEnLabel")}</Label>
          <Textarea
            id="intro-en"
            rows={3}
            value={draft.introEn}
            onChange={(event) => patch({ introEn: event.target.value })}
          />
        </div>
      </AdminFormSection>

      <AdminFormSection title={t("adminEventMeetings.settings.readinessSection")}>
        <ul className="space-y-1 text-xs text-muted-foreground">
          <li>
            {t("adminEventMeetings.settings.readinessTables", { count: settings.tables_count })}
          </li>
          <li>
            {t("adminEventMeetings.settings.readinessSeats", { count: settings.seats_count })}
          </li>
          <li>
            {t("adminEventMeetings.settings.readinessParticipants", {
              count: settings.participants_count,
            })}
          </li>
          <li>
            {t("adminEventMeetings.settings.readinessAvailability", {
              count: settings.with_availability_count,
            })}
          </li>
          {reach === null ? null : (
            <li>
              {t("adminEventMeetings.settings.readinessReach", {
                listed: reach.listed,
                eligible: reach.eligible,
              })}
              <ReachReasons reach={reach} />
              {/* Przy zerze widocznych mówi o tym ostrzeżenie niżej. */}
              {reach.listed > 0 ? (
                <p className="mt-1">{t("adminEventMeetings.settings.directoryNarrowed")}</p>
              ) : null}
            </li>
          )}
        </ul>
        {settings.with_availability_count > 0 ? null : (
          <ExchangeNotice lines={[t("adminEventMeetings.settings.readinessNoAvailability")]} />
        )}
        {settings.tables_count > 0 ? null : (
          <ExchangeNotice lines={[t("adminEventMeetings.settings.readinessNoTables")]} />
        )}
        {reach !== null && reach.eligible > 0 && reach.listed === 0 ? (
          <ExchangeNotice
            lines={[
              t("adminEventMeetings.settings.readinessNobodyListed"),
              // Rada o widoczności konta pomaga tylko osobom, które mają konto
              // i trzymają je ukryte. Bez konta albo po wypisaniu się nic nie zmieni.
              ...(reach.accountHidden > 0
                ? [t("adminEventMeetings.settings.readinessVisibilityOff")]
                : []),
            ]}
          />
        ) : null}
      </AdminFormSection>

      {errors.length === 0 ? null : (
        <ul className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
          {errors.map((key) => (
            <li key={key}>{t(ERROR_LABEL[key] ?? "adminEventMeetings.errors.unknown")}</li>
          ))}
        </ul>
      )}

      <div className="flex justify-end">
        <Button onClick={submit} disabled={errors.length > 0 || save.isPending}>
          {t("adminEventMeetings.settings.saveAction")}
        </Button>
      </div>
    </section>
  );
}
