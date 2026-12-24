// Dziennik zwrotów zgłoszeń wydarzenia (REG-03, decyzja D9; eskalacja INV-19c).
//
// KAŻDE ZAMKNIĘCIE OPŁACONEGO ZGŁOSZENIA ZOSTAWIA TU WIERSZ: odrzucenie,
// anulowanie przez organizatora, rezygnacja uczestnika i zamknięcie bez
// decyzji (siatka bezpieczeństwa w bazie). `pending` idzie do operatora
// płatności sam, `needs_review` czeka na decyzję organizatora z powodem
// (`review_reason`) - powodem zamknięcia (REG-03) albo eskalacji kolejki
// (wyczerpane próby, odmowa albo brak potwierdzenia operatora, 20261012120000),
// po której administratorzy dostają alarm (`escalated_at`).
//
// WPŁATA RĘCZNA NIE MA ZAMÓWIENIA. Przelew przyjęty przez organizatora (akcja
// „opłacone") zostawia wiersz z `payment_order_id = null` - parser go przyjmuje,
// a dziennik oferuje dla niego tylko „oznacz jako zwrócone" i „nie zwracaj".
//
// PAKIET GRUPOWY MA JEDNO ZLECENIE NA CAŁE ZAMÓWIENIE. Odwołanie wydarzenia
// zakłada je z `package_order_id` zamiast `registration_id`: `person_name` to
// nabywca, a `package` niesie nazwę i liczbę miejsc. Starsza baza nie zna tych
// pól - brak czytamy jak „to nie pakiet".
//
// PARSER JEST ŚCISŁY: wiersz, którego nie umiemy przeczytać, to błąd wczytania,
// a nie pusty dziennik - pusty dziennik obiecywałby, że nic nie czeka na zwrot.
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { REFUND_REVIEW_REASONS } from "@/lib/events/cancellationPreview";

export const REFUND_JOB_STATES = [
  "pending",
  "processing",
  "submitted",
  "completed",
  "failed",
  "cancelled",
  "needs_review",
] as const;
export type RefundJobState = (typeof REFUND_JOB_STATES)[number];

/** Kto zamknął zgłoszenie (CHECK `event_refund_jobs_origin_values`). */
export const REFUND_JOB_ORIGINS = [
  "organizer_rejected",
  "organizer_cancelled",
  "participant_cancelled",
  "system",
] as const;
export type RefundJobOrigin = (typeof REFUND_JOB_ORIGINS)[number];

/** Decyzje organizatora o zleceniu (`admin_event_refund_job_decide`). */
export const REFUND_JOB_DECISIONS = ["refund", "mark_refunded", "dismiss"] as const;
export type RefundJobDecision = (typeof REFUND_JOB_DECISIONS)[number];

/**
 * Powody eskalacji kolejki - jedyne wejścia helpera `_event_refund_job_escalate`
 * (20261012120000), który przenosi zlecenie do `needs_review` RAZEM z alarmem
 * dla administratorów. Wspólna płatność ma tu własną nazwę
 * (`active_registrations_share_payment`): to kolejka wykryła ją przy próbie
 * zwrotu, a nie organizator przy zamknięciu (`shared_payment`).
 */
export const REFUND_ESCALATION_REASONS = [
  "active_registrations_share_payment",
  "attempts_exhausted",
  "provider_refund_failed",
  "refund_unconfirmed",
] as const;

/**
 * Dlaczego zlecenie czeka na człowieka (albo dlaczego zwrotu nie ma) - każda
 * wartość CHECK-a `event_refund_jobs_review_reason_values`: powody zamknięcia
 * (te same, które widzi podgląd rezygnacji) i powody eskalacji. Każda ma
 * etykietę i wskazówkę w `adminEventRegistration.refundJournal.reasons`.
 */
export const REFUND_JOB_REVIEW_REASONS = [
  ...REFUND_REVIEW_REASONS,
  ...REFUND_ESCALATION_REASONS,
] as const;
export type RefundJobReviewReason = (typeof REFUND_JOB_REVIEW_REASONS)[number];

/**
 * Budżet prób zlecenia zwrotu - LUSTRO `public._event_refund_attempt_budget()`.
 * Porażka numer budżet przenosi zlecenie do `needs_review` z alarmem dla
 * administratorów. Panel podaje tę liczbę w podpowiedzi, więc rozjazd z bazą
 * byłby obietnicą prób, których nie będzie - pilnuje tego test parzystości.
 */
export const REFUND_ATTEMPT_BUDGET = 10;

/**
 * Po ilu dniach zlecenie przyjęte przez operatora, ale niepotwierdzone,
 * eskaluje jako `refund_unconfirmed` - LUSTRO
 * `public._event_refund_unconfirmed_days()` (ten sam test parzystości).
 */
export const REFUND_UNCONFIRMED_DAYS = 7;

export interface RefundJournalPackage {
  order_id: string;
  name_pl: string | null;
  name_en: string | null;
  seats_total: number | null;
  /** Miejsca tego pakietu rozliczane już osobno - ich kwoty nie wolno oddać drugi raz. */
  seats_settled: number;
}

export interface RefundJournalRow {
  id: string;
  registration_id: string | null;
  /** `null` = wpłata poza operatorem płatności (przelew przyjęty ręcznie). */
  payment_order_id: string | null;
  person_name: string;
  /** Pakiet grupowy, którego dotyczy zlecenie; `null` = zwykłe zgłoszenie. */
  package: RefundJournalPackage | null;
  state: RefundJobState;
  origin: RefundJobOrigin;
  /** Powód przeglądu; `null` poza `needs_review` (albo przed eskalacją). */
  review_reason: RefundJobReviewReason | null;
  amount_cents: number | null;
  currency: string | null;
  refund_deadline_at: string | null;
  /** Notatka organizatora przy decyzji - wewnętrzna, nigdy dla uczestnika. */
  review_note: string | null;
  decided_at: string | null;
  attempts: number;
  last_error: string | null;
  /** Kiedy administratorzy dostali alarm o tym zleceniu; `null` = nigdy. */
  escalated_at: string | null;
  next_attempt_at: string;
  created_at: string;
}

function invalid(): never {
  throw new Error("invalid_refund_journal");
}

/** Pole opcjonalne kontraktu: brak klucza (starsze RPC) czytamy jak `null`. */
function optionalText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") invalid();
  return value;
}

/** Kwota w groszach albo liczba miejsc. */
function optionalCount(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) invalid();
  return value;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T {
  if (typeof value !== "string" || !values.some((known) => known === value)) invalid();
  return value as T;
}

function packageOf(row: Record<string, unknown>): RefundJournalPackage | null {
  const orderId = optionalText(row.package_order_id);
  if (orderId === null) return null;
  return {
    order_id: orderId,
    name_pl: optionalText(row.package_name_pl),
    name_en: optionalText(row.package_name_en),
    seats_total: optionalCount(row.package_seats_total),
    seats_settled: optionalCount(row.package_seats_settled) ?? 0,
  };
}

export async function fetchRegistrationRefundJournal(eventId: string): Promise<RefundJournalRow[]> {
  const { data, error } = await supabase.rpc("admin_event_refund_jobs", { p_event_id: eventId });
  if (error) throw error;
  if (!Array.isArray(data)) invalid();
  return data.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
    const row = value as Record<string, unknown>;
    const { id, person_name, attempts, next_attempt_at, created_at } = row;
    if (
      typeof id !== "string" ||
      typeof person_name !== "string" ||
      typeof attempts !== "number" ||
      !Number.isInteger(attempts) ||
      attempts < 0 ||
      typeof next_attempt_at !== "string" ||
      typeof created_at !== "string"
    )
      invalid();
    const reason = optionalText(row.review_reason);
    return {
      id,
      registration_id: optionalText(row.registration_id),
      payment_order_id: optionalText(row.payment_order_id),
      person_name,
      package: packageOf(row),
      state: oneOf(REFUND_JOB_STATES, row.state),
      // Baza sprzed REG-03 nie zna pochodzenia - wtedy każdy wiersz był
      // odrzuceniem (jedyna droga do dziennika).
      origin:
        row.origin === undefined ? "organizer_rejected" : oneOf(REFUND_JOB_ORIGINS, row.origin),
      // Nieznany powód to ten sam błąd co nieznany stan: panel nie zgaduje
      // etykiety, tylko mówi, że odczyt się nie udał.
      review_reason: reason === null ? null : oneOf(REFUND_JOB_REVIEW_REASONS, reason),
      amount_cents: optionalCount(row.amount_cents),
      currency: optionalText(row.currency),
      refund_deadline_at: optionalText(row.refund_deadline_at),
      review_note: optionalText(row.review_note),
      decided_at: optionalText(row.decided_at),
      attempts,
      last_error: optionalText(row.last_error),
      escalated_at: optionalText(row.escalated_at),
      next_attempt_at,
      created_at,
    };
  });
}

/**
 * Decyzje, które dziennik oferuje dla wiersza. Zwrot przez operatora tylko
 * dla zamówienia Stripe; wpłata poza operatorem (bez zamówienia albo inny
 * operator - `manual_payment`) dostaje „oznacz jako zwrócone": zwrot
 * zamówienia Stripe idzie przez operatora, żeby księga i operator się nie
 * rozjechały. Baza i tak odmawia niepasującej decyzji.
 *
 * Zwrot przyjęty przez operatora, ale niepotwierdzony (`refund_unconfirmed`),
 * może jeszcze dojść - żadna decyzja nie jest wtedy bezpieczna (drugi zwrot,
 * „nie zwracaj" przy pieniądzach w drodze). Organizator sprawdza status
 * u operatora; webhook domknie zlecenie albo przeniesie je do
 * `provider_refund_failed`, gdzie decyzja znów jest możliwa.
 */
export function refundJobDecisions(row: RefundJournalRow): readonly RefundJobDecision[] {
  if (row.state !== "needs_review" && row.state !== "failed") return [];
  if (row.review_reason === "refund_unconfirmed") return [];
  return row.payment_order_id === null || row.review_reason === "manual_payment"
    ? ["mark_refunded", "dismiss"]
    : ["refund", "dismiss"];
}

/** Najkrótsza notatka, którą baza przyjmuje przy „nie zwracaj" (`reason_required`). */
export const REFUND_DISMISS_NOTE_MIN_LENGTH = 3;
/** Sufit notatki decyzji - CHECK `event_refund_jobs_review_note_len` / `note_too_long`. */
export const REFUND_NOTE_MAX_LENGTH = 2000;

export async function decideRefundJob(input: {
  jobId: string;
  action: RefundJobDecision;
  note?: string | null;
}): Promise<Json> {
  const payload: Record<string, Json> = { job_id: input.jobId, action: input.action };
  const note = input.note?.trim() ?? "";
  if (note !== "") payload.note = note;
  const { data, error } = await supabase.rpc("admin_event_refund_job_decide", {
    p_payload: payload,
  });
  if (error) throw error;
  return (data ?? {}) as Json;
}
