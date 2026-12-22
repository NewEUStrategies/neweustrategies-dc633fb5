// Stan zgłoszenia i stan płatności w słowniku uczestnika - jedna reguła dla
// „Moich wydarzeń", „Moich zgłoszeń" i skrótu w menu konta.
//
// STAN I PIENIĄDZE TO DWIE OSIE. `status` mówi, co z miejscem, `payment_status`
// - co z zapłatą. Łączy je jeden przypadek: `pending` + `unpaid` to zwykła
// kolejność „najpierw zapłata", a nie czekanie na organizatora.
//
// BRAK KWOTY NIE ZNACZY „BEZPŁATNE". Kwoty nie ma też przy bilecie z puli planu,
// przy wpłacie odnotowanej przez organizatora i u gościa opłaconego przez
// prowadzącego grupę. O bezpłatności mówi wyłącznie `not_required` - i to nie
// zawsze: miejsce z pakietu firmy ma ten sam zapis, bo płaci za nie firma.
import { bucketOf } from "@/lib/events/myEventsGrouping";
import type { ParticipantRegistration } from "@/lib/events/participantTicketsApi";

/** Klucze słowników `myEvents.status` i `participantTickets.status`. */
export type RegistrationStateKey =
  | "eventCancelled"
  | "draft"
  | "awaitingPayment"
  | "awaitingCompany"
  | "pending"
  | "waitlist"
  | "approved"
  | "attended"
  | "noShow"
  | "rejected"
  | "cancelled"
  | "unknown";

/** Napis stanu na ekranie: stan zgłoszenia albo powód, dla którego kasa nie przyjmie wpłaty. */
export type RegistrationLabelKey = RegistrationStateKey | "paymentClosed" | "paymentPaused";

/** Klucze słowników `myEvents.payment` i `participantTickets.payment`. */
export type PaymentStateKey =
  "free" | "companyPackage" | "paid" | "paidByGroup" | "unpaid" | "refunded" | "partiallyRefunded";

/** Klucze słownika `participantTickets.reason`: dlaczego zapis zamknięto albo co wróciło. */
export type RegistrationReasonKey =
  "cancelled" | "eventCancelled" | "refunded" | "partial" | "partialClosed" | "none";

/**
 * Stany, w których kasa przyjmuje wpłatę (`event_registration_payment_context`:
 * wszystko poza zamkniętymi). Obecność bywa odnotowana przed startem, a organizator
 * może wpuścić osobę, która jeszcze nie zapłaciła.
 */
const PAYABLE_STATUSES: ReadonlySet<string> = new Set([
  "draft",
  "pending",
  "approved",
  "waitlist",
  "attended",
  "no_show",
]);

/** Miejsce z pakietu firmy: rozlicza je firma, uczestnik nie płaci. */
function isCompanySeat(item: ParticipantRegistration): boolean {
  return item.source === "package_invitation" && item.paymentStatus === "not_required";
}

export function registrationStateKey(item: ParticipantRegistration): RegistrationStateKey {
  // Odwołanie wydarzenia zamyka opłacone zgłoszenia tym samym `cancelled`, co
  // rezygnacja. Bez tego znacznika osoba, która zapłaciła, czytałaby o sobie.
  if (item.closedByEvent) return "eventCancelled";
  // Odmowa i rezygnacja dotyczą tej osoby, więc wygrywają z odwołaniem wydarzenia.
  if (item.status === "rejected") return "rejected";
  if (item.status === "cancelled" || item.cancelledAt !== null) return "cancelled";
  if (item.eventStatus === "cancelled") return "eventCancelled";
  switch (item.status) {
    case "pending":
      if (item.paymentStatus === "unpaid") return "awaitingPayment";
      // Zaproszenie z pakietu czeka na opłacenie zamówienia firmy - dopiero ono
      // przyjmuje zapis, nie decyzja organizatora.
      return isCompanySeat(item) ? "awaitingCompany" : "pending";
    case "no_show":
      return "noShow";
    case "draft":
    case "waitlist":
    case "approved":
    case "attended":
      return item.status;
    default:
      return "unknown";
  }
}

/**
 * Stan tak, jak nazywa go ekran. „Czeka na opłatę" stoi tylko wtedy, gdy jest jak
 * zapłacić: od startu wydarzenia i po cofnięciu go do szkicu kasa odmawia, więc
 * napis brzmiałby jak dług, którego nie da się spłacić. Czas i publikacja stoją
 * tylko tutaj: sam stan zgłoszenia od nich nie zależy.
 */
export function registrationLabelKey(
  item: ParticipantRegistration,
  now: Date,
): RegistrationLabelKey {
  const state = registrationStateKey(item);
  if (state !== "awaitingPayment") return state;
  if (bucketOf(item, now) !== "upcoming") return "paymentClosed";
  return isEventOpen(item) ? state : "paymentPaused";
}

/** `eventStatus: null` to starsza baza bez tego pola, nie wycofanie wydarzenia. */
function isEventOpen(item: ParticipantRegistration): boolean {
  return item.eventStatus === null || item.eventStatus === "published";
}

/** `null` = baza nie podała stanu płatności, więc nie ma czego nazwać. */
export function paymentStateKey(item: ParticipantRegistration): PaymentStateKey | null {
  if (isCompanySeat(item)) return "companyPackage";
  if (item.paymentStatus === "not_required") return "free";
  // Zwrot z kwot zamówienia wygrywa ze stanem zapisu: stan bywa jeszcze „paid",
  // gdy pieniądze już wróciły.
  const returnedInFull =
    item.amountCents !== null && item.amountCents > 0 && item.refundedCents >= item.amountCents;
  if (item.paymentStatus === "refunded" || returnedInFull) return "refunded";
  if (item.paymentStatus === "partially_refunded" || item.refundedCents > 0) {
    return "partiallyRefunded";
  }
  if (item.paymentStatus === "paid") return item.paymentShared ? "paidByGroup" : "paid";
  return item.paymentStatus === "unpaid" ? "unpaid" : null;
}

/**
 * Płatność warta osobnej plakietki. „Czeka na opłatę" samo mówi „nieopłacone",
 * a przy zamkniętym zgłoszeniu płatność obchodzi uczestnika tylko wtedy, gdy
 * pieniądze wpłynęły: „odrzucone, nieopłacone" brzmi jak dług.
 */
export function paymentBadgeKey(item: ParticipantRegistration): PaymentStateKey | null {
  const payment = paymentStateKey(item);
  if (payment === "unpaid" && registrationStateKey(item) === "awaitingPayment") return null;
  const moneyMoved = payment !== "unpaid" && payment !== "free" && payment !== "companyPackage";
  return isActiveRegistration(item) || moneyMoved ? payment : null;
}

/**
 * Czy kasa przyjmie teraz wpłatę - te same warunki, które sprawdza baza, o ile
 * klient je widzi. Pełnej sali i zamkniętej sprzedaży stąd nie widać: odmowę
 * nazywa wtedy sama kasa.
 */
export function canPay(item: ParticipantRegistration, now: Date): boolean {
  return (
    item.paymentStatus === "unpaid" &&
    PAYABLE_STATUSES.has(item.status) &&
    item.cancelledAt === null &&
    item.eventId !== null &&
    item.ticketTypeId !== null &&
    isEventOpen(item) &&
    bucketOf(item, now) === "upcoming"
  );
}

/** Zgłoszenie, które nadal prowadzi na wydarzenie - bez odmów i odwołań. */
export function isActiveRegistration(item: ParticipantRegistration): boolean {
  const state = registrationStateKey(item);
  return state !== "rejected" && state !== "cancelled" && state !== "eventCancelled";
}

/**
 * Zdanie w sekcji „powód anulowania / zwrotu". Odwołanie całego wydarzenia
 * ustępuje tylko pełnemu zwrotowi, bo wtedy pieniądze już wróciły. O miejscu,
 * które zostaje zarezerwowane, wolno mówić wyłącznie przy czynnym zgłoszeniu.
 */
export function registrationReasonKey(item: ParticipantRegistration): RegistrationReasonKey {
  const payment = paymentStateKey(item);
  if (registrationStateKey(item) === "eventCancelled") {
    return payment === "refunded" ? "refunded" : "eventCancelled";
  }
  if (item.cancelledAt !== null) return "cancelled";
  if (payment === "refunded") return "refunded";
  if (payment === "partiallyRefunded") {
    return isActiveRegistration(item) ? "partial" : "partialClosed";
  }
  return "none";
}

/**
 * Kotwica karty na „Moich zgłoszeniach". Jedna dla karty i dla odnośnika „Opłać
 * bilet": rozjazd zostawiałby osobę z wieloma zapisami na początku listy.
 */
export function registrationCardId(registrationId: string): string {
  return `registration-${registrationId}`;
}
