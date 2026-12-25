/**
 * Pamięć podręczna gotowych raportów Search Console w procesie serwera.
 *
 * PO CO. Google domyka dane raz na dobę, a jeden raport to kilkanaście zapytań
 * do API z limitem. Drugi redaktor otwierający ten sam ekran nie powinien
 * płacić za nie ponownie.
 *
 * CO WCHODZI DO KLUCZA. Najemca i pełny zakres raportu - wołający buduje klucz
 * dopiero PO sprawdzeniu roli i własności domeny, więc trafienie w pamięć nie
 * omija żadnej bramki.
 *
 * DLACZEGO WARTOŚCI, A NIE OBIETNICE. Worker nie pozwala jednemu żądaniu czekać
 * na wejście-wyjście rozpoczęte w innym; współdzielona obietnica wisiałaby bez
 * końca.
 */
const TTL_MS = 60 * 60_000;
const MAX_ENTRIES = 200;

const store = new Map<string, { value: unknown; expiresAt: number }>();

export interface CacheControl {
  /** Raport niepełny (np. chwilowo bez danych AI) nie może zostać na godzinę. */
  skip: () => void;
}

export async function cachedReport<T>(
  key: readonly unknown[],
  compute: (cache: CacheControl) => Promise<T>,
  now: () => number = Date.now,
): Promise<T> {
  const id = JSON.stringify(key);
  const hit = store.get(id);
  if (hit && hit.expiresAt > now()) return hit.value as T;
  store.delete(id);
  let keep = true;
  const value = await compute({ skip: () => (keep = false) });
  if (keep) {
    // Mapa pamięta kolejność wstawiania - najstarszy wpis ustępuje miejsca.
    if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value ?? "");
    store.set(id, { value, expiresAt: now() + TTL_MS });
  }
  return value;
}

export function clearReportCache(): void {
  store.clear();
}
