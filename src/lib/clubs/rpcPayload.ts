import type { Json } from "@/integrations/supabase/types";

/**
 * Wejscia mutacji ida do RPC jako jsonb. Konwersja przez ten helper zamiast
 * przez `as unknown as Json`: obiekt patcha ma wylacznie pola serializowalne,
 * wiec przejscie przez JSON.parse(JSON.stringify(...)) jest zarowno poprawne
 * typowo, jak i odsiewa `undefined` - a wlasnie brak klucza znaczy w tym
 * kontrakcie "nie ruszaj pola". `null` zostaje i znaczy "wyczysc".
 */
// Parametr `object`, nie `Record<string, unknown>`: interfejs bez sygnatury
// indeksowej nie jest przypisywalny do Record, a ta funkcja i tak niczego nie
// indeksuje - przepuszcza wejscie przez JSON.
export function toJsonPayload(input: object): Json {
  const parsed: unknown = JSON.parse(JSON.stringify(input));
  return parsed as Json;
}
