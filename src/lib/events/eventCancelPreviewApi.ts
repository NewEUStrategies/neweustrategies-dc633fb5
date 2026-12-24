// Podgląd skutków odwołania wydarzenia (`admin_event_cancel_preview`).
//
// LICZBY Z BAZY, NIE Z LISTY ZGŁOSZEŃ. Które wpłaty wrócą same, a które trafią
// do decyzji, rozstrzyga ta sama reguła, co przy odwołaniu (termin zwrotu,
// wspólna wpłata grupy, przelew, pakiet) - okno nie może jej powtarzać.
//
// PARSER JEST ŚCISŁY. Odpowiedź, której nie umiemy przeczytać, to błąd, a nie
// „brak opłaconych": krótkie potwierdzenie bez kwot uruchomiłoby zwroty,
// o których nikt nie uprzedził.
import { supabase } from "@/integrations/supabase/client";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";

export interface EventCancelRefund {
  currency: string;
  /** Zwroty, które ruszą same po odwołaniu. */
  automaticCents: number;
  automaticCount: number;
  /** Zwroty czekające na decyzję w dzienniku zwrotów. */
  reviewCents: number;
  reviewCount: number;
}

export interface EventCancelPreview {
  eventEnded: boolean;
  paidRegistrations: number;
  paidPackages: number;
  refunds: EventCancelRefund[];
  /** Zlecenia do decyzji, których kwoty baza nie zna. */
  reviewWithoutAmount: number;
}

export const eventCancelPreviewKey = (eventId: string) =>
  ["admin-event-cancel-preview", eventId] as const;

function invalid(): never {
  throw new Error("invalid_cancel_preview");
}

function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) invalid();
  return value;
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

export function parseEventCancelPreview(data: unknown): EventCancelPreview {
  const row = record(data);
  if (typeof row.event_ended !== "boolean" || !Array.isArray(row.refunds)) invalid();
  return {
    eventEnded: row.event_ended,
    paidRegistrations: count(row.paid_registrations),
    paidPackages: count(row.paid_packages),
    refunds: row.refunds.map((value) => {
      const refund = record(value);
      if (typeof refund.currency !== "string" || refund.currency === "") invalid();
      return {
        currency: refund.currency,
        automaticCents: count(refund.automatic_cents),
        automaticCount: count(refund.automatic_count),
        reviewCents: count(refund.review_cents),
        reviewCount: count(refund.review_count),
      };
    }),
    reviewWithoutAmount: count(row.review_without_amount),
  };
}

/** Czy odwołanie ruszy czyjekolwiek pieniądze - wtedy okno pokazuje pełną listę. */
export function cancelTouchesMoney(preview: EventCancelPreview): boolean {
  return (
    preview.paidRegistrations > 0 ||
    preview.paidPackages > 0 ||
    preview.refunds.length > 0 ||
    preview.reviewWithoutAmount > 0
  );
}

export async function fetchEventCancelPreview(eventId: string): Promise<EventCancelPreview> {
  // Sygnatura wejdzie do `types.ts` po wdrożeniu migracji 20261224102100.
  const { data, error } = await (supabase as unknown as RpcCallable).rpc(
    "admin_event_cancel_preview",
    { p_event_id: eventId },
  );
  if (error) throw error;
  return parseEventCancelPreview(data);
}
