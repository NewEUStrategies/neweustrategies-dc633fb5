// Organizm: okno „Cena i zapisy" - ustawienia wydarzenia dostepne redaktorowi.
//
// OKNO NAD LISTA, NIE EKRAN STUDIA. Studio otwiera tylko administrator, a jego
// rama prowadzi do kilkudziesieciu sekcji, ktorych redaktor nie zapisze.
//
// FORMULARZ POWSTAJE Z JEDNEGO ODCZYTU i nie odswieza sie w tle: ponowny odczyt
// przy powrocie do karty zamiotlby wpisana prace. Przed nadpisaniem cudzej
// zmiany broni warunek zapisu (`saveEditorSalesSettings`), a nie odswiezanie.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AdminFormEnumRow } from "@/components/admin/molecules/AdminFormEnumRow";
import { AdminFormTextRow } from "@/components/admin/molecules/AdminFormTextRow";
import { EventStudioChoiceCard } from "@/components/admin/events/studio/EventStudioSection";
import { fetchAdminEvent, type EventRow } from "@/lib/admin/community";
import {
  EventChangedElsewhereError,
  editorSalesDirty,
  editorSalesErrors,
  editorSalesPatch,
  editorSalesWarnings,
  saveEditorSalesSettings,
} from "@/lib/events/editorSalesSettings";
import {
  EVENT_REGISTRATION_MODE_LABEL_KEYS,
  type EventRegistrationMode,
} from "@/lib/events/eventTypes";
import {
  EVENT_REGISTRATION_MODE_HINT_KEYS,
  REGISTRATION_SETTINGS_MAX_URL,
  TICKET_CURRENCIES,
  registrationSettingsDraftFromRow,
  type RegistrationSettingsDraft,
  type RegistrationSettingsField,
  type TicketCurrency,
} from "@/lib/events/registrationSettingsDraft";
import { eventDetailKeys } from "@/lib/events/useAdminEventDetail";
import { adminEventKeys } from "@/lib/events/useAdminEvents";
import { ensureI18n as ensureAdminEventsI18n } from "@/lib/i18n-admin-events";

const MODE_ORDER: readonly EventRegistrationMode[] = ["rsvp", "form", "external", "none"];

export function EventSalesSettingsDialog({
  event,
  onClose,
}: {
  /** Wydarzenie z listy; `null` = okno zamkniete. */
  event: { id: string; title: string } | null;
  onClose: () => void;
}) {
  ensureAdminEventsI18n();
  const { t } = useTranslation();
  const eventId = event?.id ?? "";

  const rowQ = useQuery({
    queryKey: ["admin-event-sales-settings", eventId] as const,
    queryFn: () => fetchAdminEvent(eventId),
    enabled: eventId !== "",
    // Kazde otwarcie czyta od nowa, a otwarty formularz juz nie.
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  return (
    <Dialog open={event !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="event-dialog-compact max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("adminEvents.list.salesSettings.title")}</DialogTitle>
          <DialogDescription>{event?.title ?? ""}</DialogDescription>
        </DialogHeader>

        {rowQ.isFetching ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            {t("adminEvents.list.salesSettings.loading")}
          </p>
        ) : rowQ.isError || !rowQ.data ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center text-sm">
            <p>{t("adminEvents.list.salesSettings.loadFailed")}</p>
            <Button variant="outline" size="sm" onClick={() => void rowQ.refetch()}>
              {t("adminEvents.list.salesSettings.retry")}
            </Button>
          </div>
        ) : (
          <SalesSettingsForm
            // Nowy odczyt = nowy formularz, takze gdy odpowiedz przyszla zanim
            // zdazyl sie narysowac stan wczytywania.
            key={rowQ.dataUpdatedAt}
            row={rowQ.data}
            onClose={onClose}
            onReload={() => void rowQ.refetch()}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SalesSettingsForm({
  row,
  onClose,
  onReload,
}: {
  row: EventRow;
  onClose: () => void;
  onReload: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const saved = useMemo(() => registrationSettingsDraftFromRow({ ...row }), [row]);
  const [draft, setDraft] = useState<RegistrationSettingsDraft>(saved);
  const [touched, setTouched] = useState(false);

  const errors = editorSalesErrors(draft);
  const warnings = editorSalesWarnings(draft, row.format);
  const externalUrlRejected = errors.some((error) => error.field === "externalRegistrationUrl");

  const set = <K extends keyof RegistrationSettingsDraft>(
    key: K,
    value: RegistrationSettingsDraft[K],
  ) => setDraft((previous) => ({ ...previous, [key]: value }));

  const errorFor = (field: RegistrationSettingsField): string | null => {
    if (!touched) return null;
    const found = errors.find((error) => error.field === field);
    return found === undefined ? null : t(found.messageKey);
  };

  const save = useMutation({
    mutationFn: saveEditorSalesSettings,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminEventKeys.all });
      void qc.invalidateQueries({ queryKey: eventDetailKeys.one(row.id) });
      toast.success(t("adminEvents.list.salesSettings.saved"));
      onClose();
    },
    onError: (error) => {
      if (error instanceof EventChangedElsewhereError) {
        toast.error(t("adminEvents.list.salesSettings.changedElsewhere"));
        onReload();
        return;
      }
      toast.error(t("adminEvents.list.salesSettings.saveFailed"));
    },
  });

  const submit = () => {
    setTouched(true);
    if (errors.length > 0) return;
    save.mutate({
      eventId: row.id,
      loadedUpdatedAt: row.updated_at,
      patch: editorSalesPatch(draft),
    });
  };

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-medium">
          {t("adminEvents.studio.registrationSettings.mode")}
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {MODE_ORDER.map((mode) => (
            <EventStudioChoiceCard
              key={mode}
              id={`event-sales-mode-${mode}`}
              name="event-sales-mode"
              checked={draft.registrationMode === mode}
              label={t(EVENT_REGISTRATION_MODE_LABEL_KEYS[mode])}
              description={t(
                // Pola formularza uklada administrator w studiu.
                mode === "form"
                  ? "adminEvents.list.salesSettings.formHint"
                  : EVENT_REGISTRATION_MODE_HINT_KEYS[mode],
              )}
              onSelect={() => set("registrationMode", mode)}
            />
          ))}
        </div>
        {draft.registrationMode === "external" || externalUrlRejected ? (
          <AdminFormTextRow
            id="event-sales-external-url"
            label={t("adminEvents.studio.registrationSettings.externalUrlLabel")}
            value={draft.externalRegistrationUrl}
            type="url"
            maxLength={REGISTRATION_SETTINGS_MAX_URL}
            hint={t("adminEvents.list.salesSettings.urlHint")}
            error={errorFor("externalRegistrationUrl")}
            onValueChange={(value) => set("externalRegistrationUrl", value)}
          />
        ) : null}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)]">
        <AdminFormTextRow
          id="event-sales-price"
          label={t("adminEvents.studio.registrationSettings.priceLabel")}
          value={draft.ticketPrice}
          inputMode="decimal"
          hint={t("adminEvents.list.salesSettings.priceHint")}
          error={errorFor("ticketPrice")}
          onValueChange={(value) => set("ticketPrice", value)}
        />
        <AdminFormEnumRow<TicketCurrency>
          id="event-sales-currency"
          label={t("adminEvents.studio.registrationSettings.currencyLabel")}
          value={draft.ticketCurrency}
          options={TICKET_CURRENCIES}
          labelFor={(currency) => currency}
          onValueChange={(value) => set("ticketCurrency", value)}
        />
      </div>

      <AdminFormTextRow
        id="event-sales-join-url"
        label={t("adminEvents.list.salesSettings.joinUrlLabel")}
        value={draft.joinUrl}
        type="url"
        maxLength={REGISTRATION_SETTINGS_MAX_URL}
        hint={t("adminEvents.list.salesSettings.joinUrlHint")}
        error={errorFor("joinUrl")}
        onValueChange={(value) => set("joinUrl", value)}
      />

      {warnings.length === 0 ? null : (
        <ul className="space-y-1 text-xs text-brand-ink dark:text-brand">
          {warnings.map((warning) => (
            <li key={warning}>{t(warning)}</li>
          ))}
        </ul>
      )}

      <DialogFooter className="gap-2 sm:space-x-0">
        <Button type="button" variant="outline" onClick={onClose}>
          {t("adminEvents.list.salesSettings.cancel")}
        </Button>
        <Button
          type="submit"
          disabled={
            save.isPending || !editorSalesDirty(draft, saved) || (touched && errors.length > 0)
          }
        >
          {t(
            save.isPending
              ? "adminEvents.list.salesSettings.saving"
              : "adminEvents.list.salesSettings.save",
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}
