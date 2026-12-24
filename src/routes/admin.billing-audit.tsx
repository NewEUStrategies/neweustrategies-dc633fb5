import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { adminPageHead } from "@/lib/adminPageHead";
import { AdminSelect } from "@/components/admin/blocks/AdminSelect";
// Admin → Rozliczenia → Audyt. Przegląd zamówień, zdarzeń webhooków i decyzji
// korygujących, z ponowieniem rozliczenia i eksportem księgowym.
//
// Cała logika jest serwerowa (`audit.functions.ts`, rola `admin`); ten plik
// odpowiada wyłącznie za prezentację i pobranie pliku w przeglądarce.
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { getStripeEnvironmentSafe } from "@/lib/stripe";
import { getBillingAudit, exportBillingAudit } from "@/lib/billing/audit.functions";
import { retryWebhookEvent } from "@/lib/billing/webhookRetry.functions";
import { useAuth } from "@/hooks/useAuth";
import type { AuditCurrencyTotals, AuditReport } from "@/lib/billing/audit.server";
import { ensureI18n as ensureAuditI18n } from "@/lib/i18n-admin-billing-audit";
import { downloadBlob } from "@/lib/files/downloadBlob";
import { WebhookHealthPanel } from "@/components/admin/billing/WebhookHealthPanel";

export const Route = createFileRoute("/admin/billing-audit")({
  head: () =>
    adminPageHead(
      "Billing audit",
      "Review orders and billing audit records. New European Strategies administration.",
    ),
  component: AdminBillingAudit,
});

type Env = "sandbox" | "live";
type Tab = "orders" | "webhooks";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Górna granica okna audytu - TA SAMA, którą wymusza schemat funkcji serwerowej. */
const MAX_WINDOW_HOURS = 8760;

/** Zakres pytania audytu - to samo jedzie do raportu i do eksportu. */
interface AuditQuery {
  environment: Env;
  sinceHours: number;
  eventId: string | null;
}

function sameQuery(a: AuditQuery, b: AuditQuery): boolean {
  return (
    a.environment === b.environment && a.sinceHours === b.sinceHours && a.eventId === b.eventId
  );
}

/** Treść błędu z granicy serwerowej - operator ma zobaczyć POWÓD, nie ciszę. */
function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Zamienia base64 z serwera na pobranie pliku - bez pośrednictwa sieci.
 *
 * Pobranie idzie WSPÓLNYM `downloadBlob`: kotwica w dokumencie i zwolnienie
 * adresu `blob:` po chwili. Własna kopia zwalniała adres zaraz po `click()`
 * kotwicy spoza dokumentu - Safari i część Chromium na Androidzie gubią wtedy
 * plik, a to eksport, z którego księgowość zamyka miesiąc.
 */
function downloadBase64(fileName: string, mimeType: string, base64: string): void {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  downloadBlob(new Blob([bytes], { type: mimeType }), fileName);
}

function AdminBillingAudit() {
  ensureAuditI18n();
  const { t, i18n } = useTranslation();
  const [environment, setEnvironment] = useState<Env>(getStripeEnvironmentSafe());
  const [sinceHours, setSinceHours] = useState(168);
  const [eventId, setEventId] = useState("");
  const [tab, setTab] = useState<Tab>("orders");
  const [loaded, setLoaded] = useState<{ query: AuditQuery; report: AuditReport } | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, string>>({});

  const locale = i18n.language?.startsWith("en") ? "en-GB" : "pl-PL";
  const query: AuditQuery = {
    environment,
    sinceHours,
    eventId: UUID_RE.test(eventId.trim()) ? eventId.trim() : null,
  };

  const load = useMutation({
    mutationFn: (scope: AuditQuery) => getBillingAudit({ data: scope }),
    onSuccess: (data, scope) => {
      setLoaded({ query: scope, report: data });
      setOutcomes({});
    },
  });
  // RAPORT WYŁĄCZNIE DLA ZAKRESU Z FORMULARZA. Po zmianie środowiska, okna
  // albo filtra raport poprzedniego zakresu zostawał na ekranie pod nowymi
  // ustawieniami: produkcja podpisana sumami piaskownicy, a eksport (który
  // pyta o zakres z formularza) rozjeżdżał się z tym, co widać. Wraca sam,
  // gdy formularz wróci do zakresu, dla którego go wczytano.
  const report = loaded !== null && sameQuery(loaded.query, query) ? loaded.report : null;

  const exportFile = useMutation({
    mutationFn: (format: "csv" | "xlsx") => exportBillingAudit({ data: { ...query, format } }),
    onSuccess: (file) => downloadBase64(file.fileName, file.mimeType, file.base64),
  });

  // Ponowienie stoi po stronie serwera za rolą `super_admin` (odtwarza drugi
  // człon polityki RLS na `payment_webhook_events`). Przycisk, który dla admina
  // najemcy prowadzi wyłącznie do odmowy, jest gorszy niż jego brak - bramką
  // pozostaje serwer, to jest tylko ergonomia.
  const { isSuperAdmin } = useAuth();
  const retry = useMutation({
    mutationFn: (id: string) => retryWebhookEvent({ data: { id } }),
    onSuccess: (result) =>
      setOutcomes((prev) => ({
        ...prev,
        [result.id]: t("adminBillingAudit.retryOk", { status: result.status }),
      })),
    onError: (error, id) =>
      setOutcomes((prev) => ({
        ...prev,
        [id]: t("adminBillingAudit.retryFailed", {
          error: error instanceof Error ? error.message : String(error),
        }),
      })),
  });

  /**
   * Kwota podpisana KODEM waluty (PLN/EUR), nie symbolem. Panel księgowy
   * stawia obok siebie zamówienia w różnych walutach, a symbol zależy od
   * locale i wersji ICU - kod ISO nazywa walutę jednoznacznie w obu językach.
   */
  const money = (cents: number | null, currency: string | null) =>
    cents === null
      ? "-"
      : new Intl.NumberFormat(locale, {
          style: "currency",
          currency: (currency ?? "PLN").toUpperCase(),
          currencyDisplay: "code",
        }).format(cents / 100);

  /** Liczba bez waluty - dla zera, którego nie ma czym (i po co) podpisywać. */
  const plainAmount = (cents: number) =>
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);

  /**
   * KAFEL SUMY NIE MOŻE PODPISYWAĆ MIESZANKI WALUT JEDNĄ WALUTĄ. Wcześniej
   * kafle wołały `money(report.totals.paidCents, null)`, czyli formatowały sumę
   * WSZYSTKICH walut zakresu jako złotówki: 49,00 PLN + 24,75 EUR dawało jedną
   * liczbę 73,75 podpisaną „zł". Kolumna kwoty w TABELI robiła to poprawnie
   * (waluta wiersza), więc kafel i wiersze mówiły różne rzeczy o tym samym
   * zakresie - a kafel jest czytany pierwszy i bez tabeli.
   *
   * Sumy per waluta liczy serwer (`AuditReport.totals.byCurrency`) - wcześniej
   * kafel przeliczał je tu od nowa z `report.orders`, powtarzając regułę
   * „co jest przychodem", bo serwer oddawał jedną zlepioną liczbę. Teraz
   * kafel tylko formatuje: jedna pozycja na walutę (każda swoją walutą),
   * złączone w jeden napis; waluty z zerem w tej sumie pomijamy.
   */
  const summaryMoney = (
    totals: readonly AuditCurrencyTotals[],
    pick: (total: AuditCurrencyTotals) => number,
  ) => {
    const parts = totals.filter((total) => pick(total) !== 0);
    return parts.length === 0
      ? plainAmount(0)
      : parts.map((total) => money(pick(total), total.currency)).join(" + ");
  };

  const when = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" }) : "-";

  return (
    <div>
      <AdminPageHeader
        title={t("adminBillingAudit.title")}
        description={t("adminBillingAudit.lead")}
      />

      <div className="mb-5 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("adminBillingAudit.environment")}
          <AdminSelect
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as Env)}
            className="h-9 rounded-[6px] border border-border bg-background px-2 text-sm text-foreground"
          >
            <option value="sandbox">{t("adminBillingAudit.sandbox")}</option>
            <option value="live">{t("adminBillingAudit.live")}</option>
          </AdminSelect>
        </label>

        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("adminBillingAudit.window")}
          <input
            type="number"
            min={1}
            max={MAX_WINDOW_HOURS}
            value={sinceHours}
            // Atrybut `max` w polu liczbowym NIE blokuje wpisania większej
            // wartości, a schemat funkcji serwerowej ma `max(8760)`. Przycięcie
            // samego dołu zakresu (`Math.max(1, ...)`) wypuszczało więc 99999
            // do serwera, gdzie zapytanie odbijało się od schematu - i to bez
            // śladu na ekranie. Przycinamy obie strony, jak bliźniaczy panel
            // uzgadniania (`Math.min(720, Math.max(1, ...))`).
            onChange={(e) =>
              setSinceHours(Math.min(MAX_WINDOW_HOURS, Math.max(1, Number(e.target.value) || 1)))
            }
            className="h-9 w-28 rounded-[6px] border border-border bg-background px-2 text-sm text-foreground"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("adminBillingAudit.eventFilter")}
          <input
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            className="h-9 w-72 rounded-[6px] border border-border bg-background px-2 text-sm text-foreground"
          />
        </label>

        <Button onClick={() => load.mutate(query)} disabled={load.isPending}>
          {load.isPending ? t("adminBillingAudit.loading") : t("adminBillingAudit.load")}
        </Button>
        <Button
          variant="outline"
          onClick={() => exportFile.mutate("csv")}
          disabled={exportFile.isPending}
        >
          {exportFile.isPending && exportFile.variables === "csv"
            ? t("adminBillingAudit.exporting")
            : t("adminBillingAudit.exportCsv")}
        </Button>
        <Button
          variant="outline"
          onClick={() => exportFile.mutate("xlsx")}
          disabled={exportFile.isPending}
        >
          {exportFile.isPending && exportFile.variables === "xlsx"
            ? t("adminBillingAudit.exporting")
            : t("adminBillingAudit.exportXlsx")}
        </Button>
      </div>

      {/* AWARIA MUSI BYĆ SŁYSZALNA. Obie mutacje szły wcześniej bez `onError`
          i bez odczytu `isError`: odmowa roli, odrzucony schemat i awaria bazy
          kończyły się ekranem nie do odróżnienia od stanu sprzed kliknięcia.
          Na ekranie, z którego księgowość zamyka miesiąc, cisza po kliknięciu
          czyta się jak „zapytanie przeszło, w tym oknie nic nie ma". */}
      {load.isError && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {t("adminBillingAudit.loadFailed", { error: errorText(load.error) })}
        </p>
      )}
      {exportFile.isError && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {t("adminBillingAudit.exportFailed", { error: errorText(exportFile.error) })}
        </p>
      )}

      {report && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ["orders", String(report.totals.orders)],
                ["paid", summaryMoney(report.totals.byCurrency, (total) => total.paidCents)],
                [
                  "refunded",
                  summaryMoney(report.totals.byCurrency, (total) => total.refundedCents),
                ],
                ["failed", String(report.totals.webhooksFailed)],
              ] as const
            ).map(([key, value]) => (
              <div key={key} className="rounded-[6px] border border-border bg-card p-3">
                <div className="text-xs text-muted-foreground">
                  {t(`adminBillingAudit.summary.${key}`)}
                </div>
                <div className="font-display text-lg text-foreground">{value}</div>
              </div>
            ))}
          </div>

          {report.truncated && (
            <p className="mb-3 text-sm text-destructive">{t("adminBillingAudit.truncated")}</p>
          )}

          <div className="mb-3 flex gap-2">
            {(["orders", "webhooks"] as const).map((key) => (
              <Button
                key={key}
                size="sm"
                variant={tab === key ? "default" : "outline"}
                onClick={() => setTab(key)}
              >
                {t(`adminBillingAudit.tabs.${key}`)}
              </Button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-[6px] border border-border">
            {tab === "orders" ? (
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="p-2">{t("adminBillingAudit.orders.created")}</th>
                    <th className="p-2">{t("adminBillingAudit.orders.status")}</th>
                    <th className="p-2">{t("adminBillingAudit.orders.kind")}</th>
                    <th className="p-2">{t("adminBillingAudit.orders.amount")}</th>
                    <th className="p-2">{t("adminBillingAudit.orders.refunded")}</th>
                    <th className="p-2">{t("adminBillingAudit.orders.intent")}</th>
                    <th className="p-2">{t("adminBillingAudit.orders.customer")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.orders.map((row) => (
                    <tr key={row.id} className="border-t border-border">
                      <td className="p-2 whitespace-nowrap">{when(row.createdAt)}</td>
                      <td className="p-2">{row.status}</td>
                      <td className="p-2">{row.kind}</td>
                      <td className="p-2 whitespace-nowrap">
                        {money(row.amountCents, row.currency)}
                      </td>
                      <td className="p-2 whitespace-nowrap">
                        {row.refundedCents > 0 ? money(row.refundedCents, row.currency) : "-"}
                      </td>
                      <td className="p-2 font-mono text-xs">
                        {row.providerPaymentIntentId ?? row.providerSessionId ?? "-"}
                      </td>
                      <td className="p-2 font-mono text-xs">{row.providerCustomerId ?? "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="p-2">{t("adminBillingAudit.webhooks.occurred")}</th>
                    <th className="p-2">{t("adminBillingAudit.webhooks.type")}</th>
                    <th className="p-2">{t("adminBillingAudit.webhooks.status")}</th>
                    <th className="p-2">{t("adminBillingAudit.webhooks.retries")}</th>
                    <th className="p-2">{t("adminBillingAudit.webhooks.duration")}</th>
                    <th className="p-2">{t("adminBillingAudit.webhooks.error")}</th>
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {report.webhooks.map((row) => (
                    <tr key={row.id} className="border-t border-border align-top">
                      <td className="p-2 whitespace-nowrap">{when(row.occurredAt)}</td>
                      <td className="p-2 font-mono text-xs">{row.eventType}</td>
                      <td className="p-2">{row.status}</td>
                      <td className="p-2">{row.retryCount}</td>
                      <td className="p-2">
                        {row.durationMs === null ? "-" : `${row.durationMs} ms`}
                      </td>
                      <td className="p-2 text-xs text-muted-foreground">
                        {outcomes[row.id] ?? row.error ?? "-"}
                      </td>
                      <td className="p-2">
                        {isSuperAdmin && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={retry.isPending}
                            onClick={() => retry.mutate(row.id)}
                          >
                            {retry.isPending && retry.variables === row.id
                              ? t("adminBillingAudit.webhooks.retrying")
                              : t("adminBillingAudit.webhooks.retry")}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {report.orders.length === 0 && report.webhooks.length === 0 && (
            <p className="mt-3 text-sm text-muted-foreground">{t("adminBillingAudit.empty")}</p>
          )}
        </>
      )}

      {/* Zdrowie webhooków stoi POD dziennikiem, nie w osobnej zakładce:
          metryka i wiersz błędu opisują to samo zdarzenie, a rozdzielenie ich
          zmuszałoby dyżurnego do przeskakiwania między widokami. */}
      <div className="mt-8 border-t border-border pt-6">
        <WebhookHealthPanel environment={environment} sinceHours={sinceHours} />
      </div>
    </div>
  );
}
