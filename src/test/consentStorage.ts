// Zapis decyzji o zgodzie w kształcie, który czyta `src/lib/ads/consent.ts`
// (`consent:v2`). Testy funkcji bramkowanych zgodą (identyfikator testów A/B,
// historia wyszukiwania, pozycja odtwarzania) muszą jawnie udzielić zgody -
// domyślny brak zapisu oznacza w aplikacji „bez zgody".
import type { ConsentCategory } from "@/lib/ads/consent";

export const CONSENT_STORAGE_KEY = "consent:v2";

export function grantStoredConsent(
  categories: Partial<Record<Exclude<ConsentCategory, "necessary">, boolean>>,
  storage: Storage = window.localStorage,
): void {
  storage.setItem(
    CONSENT_STORAGE_KEY,
    JSON.stringify({
      version: 2,
      ts: Date.now(),
      categories: {
        necessary: true,
        functional: false,
        analytics: false,
        marketing: false,
        ...categories,
      },
    }),
  );
}

/** Klucze magazynu z pominięciem zapisu zgody - do asercji „nic nie zapisano". */
export function storedKeysExceptConsent(storage: Storage = window.localStorage): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key !== null && key !== CONSENT_STORAGE_KEY) keys.push(key);
  }
  return keys;
}
