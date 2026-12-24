// Odmowa usunięcia wydarzenia -> klucz i18n panelu.
//
// USUWANIE IDZIE PROSTO PRZEZ PostgREST (`deleteEvent`), więc odmowa bazy
// przychodzi jako surowy komunikat triggera. Pierwszą odmową z własnym zdaniem
// jest `event_has_payments` (20261012181000, przegląd R45): wydarzenie
// z opłaconym zgłoszeniem albo historią zwrotów nie znika, bo kaskada
// zabrałaby zgłoszenia razem ze śladem pieniędzy - organizator ma je odwołać
// (odwołanie zamyka opłacone zgłoszenia ze zwrotem).
//
// Druga to brak roli: usuwa wyłącznie administrator (`42501`, 20261224100700).
// RLS bywa cichsza - oddaje zero usuniętych wierszy (`no_rows_changed`).
//
// Każda inna odmowa zostaje surowym komunikatem, jak dotąd - mapa nie zgaduje.

const EVENT_HAS_PAYMENTS = "event_has_payments";
const NO_ROWS_CHANGED = "no_rows_changed";
const INSUFFICIENT_PRIVILEGE = "42501";

function messageOf(error: unknown): string {
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "";
}

function codeOf(error: unknown): string {
  if (typeof error !== "object" || error === null || !("code" in error)) return "";
  return String((error as { code: unknown }).code);
}

/** Klucz zdania dla znanej odmowy usunięcia albo `null` (pokaż komunikat bazy). */
export function eventDeleteFailureKey(error: unknown): string | null {
  if (codeOf(error) === INSUFFICIENT_PRIVILEGE)
    return "adminCommunityEvents.toasts.deleteForbidden";
  const message = messageOf(error);
  const separator = message.indexOf(":");
  const head = (separator === -1 ? message : message.slice(0, separator)).trim();
  if (head === EVENT_HAS_PAYMENTS) return "adminCommunityEvents.toasts.deleteHasPayments";
  if (head === NO_ROWS_CHANGED) return "adminCommunityEvents.toasts.deleteNothing";
  return null;
}
