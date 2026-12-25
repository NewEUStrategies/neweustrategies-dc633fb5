// i18n zdrowia webhooków w panelu administracyjnym (PL/EN), osobno od zgłoszeń uczestnika.
import i18n from "@/lib/i18n";

const pl = {
  webhookHealth: {
    title: "Zdrowie webhooków",
    lead: "Opóźnienia, błędy i ponowienia zdarzeń operatora płatności w wybranym oknie czasowym.",
    load: "Odśwież",
    total: "Zdarzenia",
    processed: "Przetworzone",
    skipped: "Pominięte",
    failed: "Nieudane",
    pending: "W toku",
    retries: "Ponowienia",
    failureRate: "Odsetek niepowodzeń",
    avgDuration: "Średni czas obsługi",
    p95Duration: "95. percentyl czasu",
    avgLag: "Średnie opóźnienie",
    byType: "Rozbicie po typach",
    recentFailures: "Ostatnie niepowodzenia",
    noFailures: "Brak niepowodzeń w tym oknie - nic nie wymaga uwagi.",
    alertHigh:
      "Odsetek niepowodzeń przekracza 5% ({{rate}}) - sprawdź ostatnie błędy i ponów zdarzenia.",
    alertWarn: "Odsetek niepowodzeń rośnie ({{rate}}) - obserwuj kolejne zdarzenia.",
    alertOk: "Wskaźniki w normie.",
    resend: "Wyślij powiadomienia ponownie",
    resending: "Wysyłam...",
    resendHint:
      "Ponowna wysyłka maila i SMS-a o aktualnym statusie zgłoszenia. Nie zmienia statusu płatności ani miejsca.",
    resendOk: "Wysłano ponownie (e-mail: {{email}}, SMS: {{sms}}).",
    resendFailed: "Ponowna wysyłka nie powiodła się: {{error}}",
    registrationId: "Identyfikator zgłoszenia (UUID)",
  },
};

const en = {
  webhookHealth: {
    title: "Webhook health",
    lead: "Latency, errors and retries of payment provider events in the selected window.",
    load: "Refresh",
    total: "Events",
    processed: "Processed",
    skipped: "Skipped",
    failed: "Failed",
    pending: "In flight",
    retries: "Retries",
    failureRate: "Failure rate",
    avgDuration: "Average handling time",
    p95Duration: "95th percentile time",
    avgLag: "Average lag",
    byType: "Breakdown by type",
    recentFailures: "Recent failures",
    noFailures: "No failures in this window - nothing needs attention.",
    alertHigh: "Failure rate is above 5% ({{rate}}) - review recent errors and retry the events.",
    alertWarn: "Failure rate is rising ({{rate}}) - keep an eye on the next events.",
    alertOk: "All metrics within range.",
    resend: "Resend notifications",
    resending: "Sending...",
    resendHint:
      "Resends the email and SMS about the current registration status. It never changes the payment status or the seat.",
    resendOk: "Resent (email: {{email}}, SMS: {{sms}}).",
    resendFailed: "Resend failed: {{error}}",
    registrationId: "Registration id (UUID)",
  },
};

let registered = false;

export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}

ensureI18n();
