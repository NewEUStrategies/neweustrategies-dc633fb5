// To, co stoi w wątku obok wiadomości i tłumaczy, skąd się wziął: przyjęte
// zapytanie do eksperta i chwila dołączenia do kręgu.
import type { ChatMessage, ConversationView } from "./types";
import type { ExpertRequestBox, ExpertRequestRow } from "./useExpertRequests";

export interface ThreadRequest {
  readonly row: ExpertRequestRow;
  readonly box: ExpertRequestBox;
}

const answeredAt = ({ row }: ThreadRequest): number =>
  Date.parse(row.responded_at ?? row.updated_at);

/** Zapytania, które otworzyły tę rozmowę, od najstarszego. Kolejne trafiają do tego samego wątku. */
export function threadRequests(
  conversationId: string,
  boxes: Readonly<Record<ExpertRequestBox, readonly ExpertRequestRow[] | undefined>>,
): ThreadRequest[] {
  return (["sent", "received"] as const)
    .flatMap((box) =>
      (boxes[box] ?? [])
        .filter((row) => row.converted_conversation_id === conversationId)
        .map((row) => ({ row, box })),
    )
    .sort((a, b) => answeredAt(a) - answeredAt(b));
}

/**
 * Gdzie stoi każde zapytanie: przed pierwszą wiadomością napisaną po jego przyjęciu
 * albo na końcu (`null`). Miejsca z niewczytanej jeszcze historii pomijamy.
 */
export function requestPlaces(
  requests: readonly ThreadRequest[],
  messages: readonly ChatMessage[],
  hasOlder: boolean,
): Map<string | null, ThreadRequest[]> {
  const places = new Map<string | null, ThreadRequest[]>();
  for (const request of requests) {
    const after = messages.findIndex(
      (message) => Date.parse(message.created_at) > answeredAt(request),
    );
    if (after === 0 && hasOlder) continue;
    const place = messages[after]?.id ?? null;
    places.set(place, [...(places.get(place) ?? []), request]);
  }
  return places;
}

/** Dodanie do kręgu i odcięcie wcześniejszej historii to jeden zapis w bazie. */
const SAME_WRITE_MS = 1000;

/** Czy członek dołączył później i wcześniejszych wiadomości nie zobaczy. */
export function joinedLater({ conversation, me }: ConversationView): boolean {
  if (conversation.kind !== "group" || !me.cleared_before) return false;
  const joined = Date.parse(me.created_at);
  return (
    Math.abs(Date.parse(me.cleared_before) - joined) < SAME_WRITE_MS &&
    joined - Date.parse(conversation.created_at) > SAME_WRITE_MS
  );
}
