import { DateInput } from "@/components/ui/date-input";
// Organizm: kody rejestracyjne wydarzenia (Swapcard „Registration codes").
// Lista + okno tworzenia/edycji. Rabat liczy baza i nasza kasa (kod NIE jedzie
// do pola kodów Stripe) - panel zapisuje tylko definicję kodu.
//
// OKNO WAŻNOŚCI JEST ZEGAREM W STREFIE WYDARZENIA (klasa OPS-15, F12/F15), jak
// terminy biletów w zakładce obok: strefa przychodzi od rodzica (`timezone`),
// tabela pokazuje okno w tej strefie, a pod polami daty stoi „Godzina
// w strefie …" albo zdanie o luce/zakładce zmiany czasu.
//
// KOD KWOTOWY JEST „OD BILETU". Kasa zapisu grupowego i pakiet zdejmują kwotę
// z KAŻDEGO miejsca (najwyżej do ceny miejsca), a jedno zamówienie zużywa
// jedno użycie kodu. Kolumna działania i podpowiedzi formularza mówią to
// wprost - organizator widział dotąd samo „-50.00 PLN" i nie miał jak
// sprawdzić, od czego ta kwota schodzi.
//
// REGUŁA KUMULACJI (TIX-13a) STOI PRZY RABACIE. Kod może nie łączyć się
// z fazą sprzedaży i zniżką z planu albo mieć górny limit łącznego rabatu -
// kolumna działania mówi o tym wprost, a okno pokazuje oba pola tylko wtedy,
// gdy kod nalicza rabat i baza zna już te kolumny (`stackingAvailable`).
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Copy, Pencil, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { normalizeCouponCode } from "@/lib/billing/coupons";
import { browserPublicOrigin } from "@/lib/http/host";
import { fetchEventTickets } from "@/lib/events/registrationsApi";
import {
  emptyEventCodeDraft,
  eventCodeDraftIssue,
  eventCodeRegistrationUrl,
  eventCodeRowToDraft,
  eventCodeStatus,
  useDeleteEventCode,
  useEventCodes,
  useSaveEventCode,
  useToggleEventCode,
  type EventCodeDraft,
  type EventCodeRow,
  type EventCodeTimeField,
} from "@/lib/events/eventCodesApi";
import { eventLocalInputHint } from "@/lib/events/eventLocalInput";
import { eventTimeZone, formatEventDateTime } from "@/lib/events/timezone";
import type { UiLang } from "@/lib/i18n/format";
import { ensureI18n as ensureAdminEventsI18n } from "@/lib/i18n-admin-events";
import "@/lib/i18n-admin-event-codes";

interface Props {
  eventId: string;
  eventSlug: string;
  /** Strefa wydarzenia (`events.timezone`) - okno ważności kodu jest zegarem w niej. */
  timezone: string | null;
}

/** Chwila z bazy w strefie wydarzenia; brak terminu to „-", nie „Invalid Date". */
function fmtDate(iso: string | null, zone: string, lang: UiLang): string {
  const text = formatEventDateTime(iso, zone, lang, { dateStyle: "medium", timeStyle: "short" });
  return text === "" ? "-" : text;
}

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error(text);
  }
}

export function EventCodesPanel({ eventId, eventSlug, timezone }: Props) {
  const { t, i18n } = useTranslation();
  const lang: UiLang = i18n.language.startsWith("en") ? "en" : "pl";
  const zone = eventTimeZone({ timezone });
  const codesQ = useEventCodes(eventId);
  const ticketsQ = useQuery({
    queryKey: ["admin", "event-tickets-for-codes", eventId],
    queryFn: () => fetchEventTickets(eventId),
  });
  const toggle = useToggleEventCode(eventId);
  const del = useDeleteEventCode(eventId);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<{ row: EventCodeRow | null } | null>(null);

  // Bez odpowiedzi listy nie wiemy, czy baza zna reguły kumulacji - nowy kod
  // nie wysyła ich wtedy wcale (zapis nie może paść na nieznanej kolumnie).
  const stackingAvailable = codesQ.data?.stackingAvailable === true;
  const rows = useMemo(() => {
    const q = search.trim().toUpperCase();
    return (codesQ.data?.rows ?? []).filter(
      (r) => q === "" || r.code.includes(q) || (r.name ?? "").toUpperCase().includes(q),
    );
  }, [codesQ.data, search]);

  const effect = (r: EventCodeRow): string => {
    const parts: string[] = [];
    if (r.appliesDiscount) {
      parts.push(
        r.discountKind === "percent"
          ? `-${r.discountPercent ?? 0}%`
          : t("eventCodes.effect.perTicket", {
              amount: `-${((r.discountCents ?? 0) / 100).toFixed(2)} ${r.currency ?? ""}`.trim(),
            }),
      );
    }
    if (r.appliesDiscount && r.stacking !== null) {
      if (!r.stacking.stacksWithPromotions) parts.push(t("eventCodes.effect.noStacking"));
      if (r.stacking.maxTotalDiscountPercent !== null) {
        parts.push(
          t("eventCodes.effect.maxTotal", { percent: r.stacking.maxTotalDiscountPercent }),
        );
      }
    }
    if (r.revealsHidden) parts.push(t("eventCodes.effect.reveal"));
    parts.push(
      r.ticketTypeIds.length > 0
        ? t("eventCodes.effect.specific", { count: r.ticketTypeIds.length })
        : t("eventCodes.effect.all"),
    );
    return parts.join(" · ");
  };

  return (
    <section className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">{t("eventCodes.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("eventCodes.lead")}</p>
        </div>
        <Button type="button" onClick={() => setEditing({ row: null })}>
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          {t("eventCodes.create")}
        </Button>
      </header>
      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t("eventCodes.search")}
        aria-label={t("eventCodes.search")}
        className="max-w-xs"
      />
      {rows.length === 0 ? (
        <p className="rounded-[6px] border border-border bg-muted/30 p-6 text-sm text-muted-foreground">
          {t("eventCodes.empty")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-[6px] border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
              <tr>
                {(
                  [
                    "code",
                    "status",
                    "effect",
                    "uses",
                    "validFrom",
                    "validUntil",
                    "actions",
                  ] as const
                ).map((c) => (
                  <th key={c} className="px-3 py-2 font-semibold">
                    {t(`eventCodes.cols.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const url = eventCodeRegistrationUrl(browserPublicOrigin(), eventSlug, r.code);
                return (
                  <tr key={r.id} className="border-t border-border">
                    <td className="px-3 py-2">
                      <span className="font-mono font-semibold">{r.code}</span>
                      {r.name && (
                        <span className="block text-xs text-muted-foreground">{r.name}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant="outline">
                        {t(`eventCodes.status.${eventCodeStatus(r)}`)}
                      </Badge>
                    </td>
                    <td className="px-3 py-2">{effect(r)}</td>
                    <td className="px-3 py-2">
                      {r.redemptionsCount}/{r.maxRedemptions ?? "∞"}
                    </td>
                    <td className="px-3 py-2">{fmtDate(r.validFrom, zone, lang)}</td>
                    <td className="px-3 py-2">{fmtDate(r.validUntil, zone, lang)}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        <Switch
                          checked={r.active}
                          aria-label={
                            r.active
                              ? t("eventCodes.actions.deactivate")
                              : t("eventCodes.actions.activate")
                          }
                          onCheckedChange={(active) => toggle.mutate({ id: r.id, active })}
                        />
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={t("eventCodes.edit")}
                          onClick={() => setEditing({ row: r })}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={t("eventCodes.actions.copyUrl")}
                          onClick={() => void copy(url, t("eventCodes.toasts.copied"))}
                        >
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={t("eventCodes.actions.delete")}
                          onClick={() =>
                            del.mutate(r.id, {
                              onSuccess: () => toast.success(t("eventCodes.toasts.deleted")),
                              onError: () => toast.error(t("eventCodes.toasts.error")),
                            })
                          }
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {editing !== null && (
        <EventCodeDialog
          eventId={eventId}
          eventSlug={eventSlug}
          zone={zone}
          row={editing.row}
          stackingAvailable={stackingAvailable}
          tickets={(ticketsQ.data ?? []).map((tk) => ({
            id: tk.id,
            name: lang === "en" ? tk.name_en || tk.name_pl : tk.name_pl || tk.name_en,
            currency: tk.currency,
          }))}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

interface DialogProps {
  eventId: string;
  eventSlug: string;
  /** Strefa wydarzenia, już zwalidowana (`eventTimeZone`). */
  zone: string;
  row: EventCodeRow | null;
  /** Czy baza zna reguły kumulacji - decyduje o polach NOWEGO kodu. */
  stackingAvailable: boolean;
  tickets: { id: string; name: string; currency: string }[];
  onClose: () => void;
}

function EventCodeDialog({
  eventId,
  eventSlug,
  zone,
  row,
  stackingAvailable,
  tickets,
  onClose,
}: DialogProps) {
  ensureAdminEventsI18n();
  const { t, i18n } = useTranslation();
  const uiLang: UiLang = i18n.language.startsWith("en") ? "en" : "pl";
  const save = useSaveEventCode(eventId);
  const [d, setD] = useState<EventCodeDraft>(() =>
    row
      ? eventCodeRowToDraft(row, zone)
      : emptyEventCodeDraft(tickets[0]?.currency ?? "PLN", zone, stackingAvailable),
  );
  const [issue, setIssue] = useState<string | null>(null);
  const set = <K extends keyof EventCodeDraft>(k: K, v: EventCodeDraft[K]) =>
    setD((prev) => ({ ...prev, [k]: v }));
  const timeHint = (field: EventCodeTimeField): string | undefined =>
    eventLocalInputHint(t, uiLang, d[field], d.timeZone, d.savedTimes[field] ?? null);

  const submit = () => {
    const problem = eventCodeDraftIssue(d);
    if (problem !== null) {
      setIssue(t(`eventCodes.issues.${problem}`));
      return;
    }
    setIssue(null);
    save.mutate(
      { id: row?.id ?? null, draft: d },
      {
        onSuccess: () => {
          toast.success(t("eventCodes.toasts.saved"));
          onClose();
        },
        onError: () => toast.error(t("eventCodes.toasts.error")),
      },
    );
  };

  const url = eventCodeRegistrationUrl(
    browserPublicOrigin(),
    eventSlug,
    normalizeCouponCode(d.code),
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{row ? t("eventCodes.edit") : t("eventCodes.create")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ec-code">{t("eventCodes.form.code")}</Label>
              <Input
                id="ec-code"
                value={d.code}
                maxLength={64}
                onChange={(e) => set("code", normalizeCouponCode(e.target.value))}
                className="font-mono uppercase"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ec-name">{t("eventCodes.form.name")}</Label>
              <Input id="ec-name" value={d.name} onChange={(e) => set("name", e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ec-desc">{t("eventCodes.form.description")}</Label>
            <Textarea
              id="ec-desc"
              rows={2}
              value={d.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="ec-from">{t("eventCodes.form.validFrom")}</Label>
              <DateInput
                id="ec-from"
                type="datetime-local"
                value={d.validFrom}
                aria-describedby="ec-from-zone"
                onChange={(e) => set("validFrom", e.target.value)}
              />
              <p id="ec-from-zone" className="text-xs text-muted-foreground">
                {timeHint("validFrom")}
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ec-until">{t("eventCodes.form.validUntil")}</Label>
              <DateInput
                id="ec-until"
                type="datetime-local"
                value={d.validUntil}
                aria-describedby="ec-until-zone"
                onChange={(e) => set("validUntil", e.target.value)}
              />
              <p id="ec-until-zone" className="text-xs text-muted-foreground">
                {timeHint("validUntil")}
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ec-qty">{t("eventCodes.form.quantity")}</Label>
              <Input
                id="ec-qty"
                inputMode="numeric"
                value={d.quantity}
                onChange={(e) => set("quantity", e.target.value)}
              />
              <p className="text-xs text-muted-foreground">{t("eventCodes.form.quantityHint")}</p>
            </div>
          </div>

          <div className="space-y-3 rounded-[6px] border border-border p-3">
            <label className="flex items-center justify-between gap-3 text-sm font-medium">
              {t("eventCodes.form.applyDiscount")}
              <Switch
                checked={d.appliesDiscount}
                onCheckedChange={(v) => set("appliesDiscount", v)}
              />
            </label>
            {d.appliesDiscount && (
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="flex gap-1 sm:col-span-3">
                  {(["percent", "fixed"] as const).map((k) => (
                    <Button
                      key={k}
                      type="button"
                      size="sm"
                      variant={d.discountKind === k ? "default" : "outline"}
                      onClick={() => set("discountKind", k)}
                    >
                      {k === "percent"
                        ? t("eventCodes.form.percentOff")
                        : t("eventCodes.form.amountOff")}
                    </Button>
                  ))}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ec-amount">{t("eventCodes.form.amount")}</Label>
                  <Input
                    id="ec-amount"
                    inputMode="decimal"
                    value={d.amount}
                    onChange={(e) => set("amount", e.target.value)}
                  />
                  {d.discountKind === "fixed" && (
                    <p className="text-xs text-muted-foreground">
                      {t("eventCodes.form.amountPerTicketHint")}
                    </p>
                  )}
                </div>
                {d.discountKind === "fixed" && (
                  <div className="space-y-1">
                    <Label htmlFor="ec-cur">{t("eventCodes.form.currency")}</Label>
                    <Input
                      id="ec-cur"
                      maxLength={3}
                      value={d.currency}
                      onChange={(e) => set("currency", e.target.value.toUpperCase())}
                    />
                  </div>
                )}
              </div>
            )}
            {d.appliesDiscount && d.stacking !== null && (
              <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <label className="flex items-center justify-between gap-3 text-sm font-medium">
                    {t("eventCodes.form.stacks")}
                    <Switch
                      checked={d.stacking.stacksWithPromotions}
                      onCheckedChange={(v) =>
                        setD((prev) =>
                          prev.stacking === null
                            ? prev
                            : { ...prev, stacking: { ...prev.stacking, stacksWithPromotions: v } },
                        )
                      }
                    />
                  </label>
                  <p className="text-xs text-muted-foreground">{t("eventCodes.form.stacksHint")}</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ec-max-total">{t("eventCodes.form.maxTotal")}</Label>
                  <Input
                    id="ec-max-total"
                    inputMode="numeric"
                    value={d.stacking.maxTotalDiscountPercent}
                    onChange={(e) => {
                      const value = e.target.value;
                      setD((prev) =>
                        prev.stacking === null
                          ? prev
                          : {
                              ...prev,
                              stacking: { ...prev.stacking, maxTotalDiscountPercent: value },
                            },
                      );
                    }}
                  />
                </div>
                <p className="self-end text-xs text-muted-foreground">
                  {t("eventCodes.form.maxTotalHint")}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1 rounded-[6px] border border-border p-3">
            <label className="flex items-center justify-between gap-3 text-sm font-medium">
              {t("eventCodes.form.revealHidden")}
              <Switch checked={d.revealsHidden} onCheckedChange={(v) => set("revealsHidden", v)} />
            </label>
            <p className="text-xs text-muted-foreground">{t("eventCodes.form.revealHint")}</p>
          </div>

          <div className="space-y-2 rounded-[6px] border border-border p-3">
            <p className="text-sm font-medium">{t("eventCodes.form.tickets")}</p>
            <div className="flex gap-1">
              {(["all", "specific"] as const).map((s) => (
                <Button
                  key={s}
                  type="button"
                  size="sm"
                  variant={d.ticketScope === s ? "default" : "outline"}
                  onClick={() => set("ticketScope", s)}
                >
                  {s === "all"
                    ? t("eventCodes.form.allTickets")
                    : t("eventCodes.form.specificTickets")}
                </Button>
              ))}
            </div>
            {d.ticketScope === "specific" && (
              <ul className="space-y-1">
                {tickets.map((tk) => (
                  <li key={tk.id}>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={d.ticketTypeIds.includes(tk.id)}
                        onChange={(e) =>
                          set(
                            "ticketTypeIds",
                            e.target.checked
                              ? [...d.ticketTypeIds, tk.id]
                              : d.ticketTypeIds.filter((x) => x !== tk.id),
                          )
                        }
                      />
                      {tk.name}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {d.code && (
            <div className="space-y-1">
              <Label>{t("eventCodes.form.registrationUrl")}</Label>
              <div className="flex gap-2">
                <Input
                  aria-label={t("eventCodes.form.registrationUrl")}
                  readOnly
                  value={url}
                  className="font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void copy(url, t("eventCodes.toasts.copied"))}
                >
                  {t("eventCodes.form.copy")}
                </Button>
              </div>
            </div>
          )}
          {issue && (
            <p role="alert" className="text-sm text-destructive">
              {issue}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("eventCodes.form.cancel")}
          </Button>
          <Button type="button" disabled={save.isPending} onClick={submit}>
            {t("eventCodes.form.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
