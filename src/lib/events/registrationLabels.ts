// Nazwy stanu zgłoszenia i płatności, które widzi uczestnik (PL/EN).
//
// JEDNO ŹRÓDŁO DLA DWÓCH SŁOWNIKÓW: „Moje wydarzenia" (`i18n-cart`) i „Moje
// zgłoszenia" (`i18n-participant-tickets`) mówią o tym samym wierszu, więc osobne
// kopie groziłyby dwoma nazwami jednego stanu. Klucze pilnuje `registrationState`.
import type { PaymentStateKey, RegistrationLabelKey } from "@/lib/events/registrationState";

interface RegistrationLabels {
  status: Record<RegistrationLabelKey, string>;
  payment: Record<PaymentStateKey, string>;
}

export const registrationLabelsPl: RegistrationLabels = {
  status: {
    draft: "Zgłoszenie nieukończone",
    awaitingPayment: "Czeka na opłatę",
    paymentClosed: "Nieopłacone przed rozpoczęciem",
    paymentPaused: "Płatność wstrzymana przez organizatora",
    awaitingCompany: "Czeka na opłacenie pakietu przez firmę",
    pending: "Czeka na decyzję",
    waitlist: "Lista rezerwowa",
    approved: "Potwierdzone",
    attended: "Obecność odnotowana",
    noShow: "Nieobecność odnotowana",
    rejected: "Odrzucone",
    cancelled: "Anulowane",
    eventCancelled: "Wydarzenie odwołane",
    unknown: "Status nieznany",
  },
  payment: {
    free: "Bezpłatne",
    companyPackage: "W pakiecie firmy",
    paid: "Opłacone",
    // Gość grupy: płaci osoba zapisująca grupę (kwoty zamówienia nie pokazujemy).
    paidByGroup: "Opłacone przez osobę zapisującą grupę",
    unpaid: "Nieopłacone",
    refunded: "Zwrócone",
    partiallyRefunded: "Zwrot częściowy",
  },
};

export const registrationLabelsEn: RegistrationLabels = {
  status: {
    draft: "Registration not finished",
    awaitingPayment: "Awaiting payment",
    paymentClosed: "Not paid before the event started",
    paymentPaused: "Payment paused by the organiser",
    awaitingCompany: "Waiting for the company to pay for the package",
    pending: "Awaiting decision",
    waitlist: "Waiting list",
    approved: "Confirmed",
    attended: "Attendance recorded",
    noShow: "Absence recorded",
    rejected: "Rejected",
    cancelled: "Cancelled",
    eventCancelled: "Event cancelled",
    unknown: "Status unknown",
  },
  payment: {
    free: "Free",
    companyPackage: "Included in a company package",
    paid: "Paid",
    paidByGroup: "Paid by the person who registered the group",
    unpaid: "Unpaid",
    refunded: "Refunded",
    partiallyRefunded: "Partially refunded",
  },
};
