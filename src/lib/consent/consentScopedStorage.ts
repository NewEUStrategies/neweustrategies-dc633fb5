// Klucze pamięci przeglądarki, które WOLNO trzymać wyłącznie za zgodą.
//
// Art. 399 ust. 1 Prawa komunikacji elektronicznej (art. 5 ust. 3 dyrektywy
// ePrivacy) wymaga zgody na zapis i odczyt informacji na urządzeniu, chyba że
// jest on ściśle niezbędny do usługi, o którą użytkownik wyraźnie prosi
// (art. 399 ust. 3). Ustawienie wybrane kliknięciem (motyw, tempo odtwarzania,
// zapisany artykuł) mieści się w tym wyjątku; zapis, który dzieje się SAM, bez
// takiego działania, już nie (Grupa Robocza Art. 29, opinia 04/2012 o
// zwolnieniu plików cookie ze zgody, pkt 3.6). Ten moduł zna klucze drugiego
// rodzaju i sprząta je, gdy decyzja o zgodzie ich nie obejmuje.
//
// DLACZEGO TUTAJ, A NIE W MODUŁACH WŁAŚCICIELI. Moduły piszące te klucze
// bramkują zapis i odczyt same (`hasCategoryConsent`), ale żyją w chunkach
// konkretnych stron. Wycofanie zgody może zapaść na stronie, na której żadnego
// z nich nie ma - dlatego `consent.ts` woła `pruneConsentScopedStorage` przy
// KAŻDYM zapisie i skasowaniu decyzji, tak jak sprzątanie atrybucji kampanii.
// Moduł nie importuje niczego: trafia do chunka wejściowego razem z `consent.ts`.

/** Identyfikator odwiedzającego testów A/B sekcji (`src/lib/builder/experiments.ts`). */
export const EXPERIMENT_VISITOR_STORAGE_KEY = "cms_visitor_id";

/** Ostatnie wyszukiwania czytelnika (`src/lib/search/recentSearches.ts`). */
export const RECENT_SEARCHES_STORAGE_KEY = "recent-searches:v1";

/**
 * Pozycja wznowienia odtwarzania audio, zapisywana co kilka sekund w trakcie
 * słuchania (`src/lib/audio/positionMemory.ts`, `PodcastPlayer.tsx`).
 */
export const AUDIO_POSITION_KEY_PREFIX = "audio-pos:";

/** Losowy identyfikator przeglądarki pomiaru własnego (`src/lib/analytics/track.ts`). */
export const ANALYTICS_ANON_STORAGE_KEY = "nes.analytics.anon";

/** Identyfikator sesji pomiaru własnego - sessionStorage (`track.ts`). */
export const ANALYTICS_SESSION_STORAGE_KEY = "nes.analytics.session";

/** Sesja telemetrii popupu rejestracji - sessionStorage (`popupTelemetry.ts`). */
export const NEWSLETTER_POPUP_SESSION_STORAGE_KEY = "nes:nl-popup-session";

/**
 * Budżet przerw nakładek marketingowych (`src/lib/overlayCoordinator.ts`):
 * zapisywany na urządzeniu wyłącznie przy zgodzie marketingowej, bez niej
 * trzymany tylko w pamięci karty.
 */
export const OVERLAY_BUDGET_STORAGE_KEY = "overlay:budget:v1";

/**
 * Automatyczne zakończenie popupu rejestracji (zmiana trasy przy otwartym
 * popupie, `src/lib/newsletter/popupFrequency.ts`) - na urządzeniu wyłącznie
 * przy zgodzie marketingowej. Zamknięcie kliknięciem żyje osobno
 * (`nl_popup_last`, zapis wyboru użytkownika) i tu nie trafia.
 */
export const NEWSLETTER_POPUP_SHOWN_STORAGE_KEY = "nl_popup_shown";

/**
 * Automatyczne zakończenie popupu z buildera (`src/lib/builder/popups.ts`),
 * po jednym kluczu na popup - jak wyżej; zamknięcie kliknięciem to
 * `cms_popup_last:<id>`.
 */
export const BUILDER_POPUP_SHOWN_KEY_PREFIX = "cms_popup_shown:";

/** Kategorie zgody po klamrze GPC - kształt zgodny z `ConsentState.categories`. */
export interface ScopedStorageConsent {
  analytics: boolean;
  functional: boolean;
  marketing: boolean;
}

function sessionStore(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function localStore(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function removeByPrefix(storage: Storage, prefix: string): void {
  const doomed: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) doomed.push(key);
  }
  for (const key of doomed) storage.removeItem(key);
}

/**
 * Usuwa klucze, których bieżąca decyzja nie obejmuje: bez zgody analitycznej
 * identyfikatory pomiaru (testy A/B, pomiar własny, telemetria popupu), bez
 * marketingowej budżet przerw nakładek i automatyczne limity popupów, bez
 * funkcjonalnej historię
 * wyszukiwania i pozycje odtwarzania. Nigdy nie rzuca - magazyn bywa
 * zablokowany.
 */
export function pruneConsentScopedStorage(consent: ScopedStorageConsent): void {
  if (!consent.analytics) {
    const session = sessionStore();
    try {
      session?.removeItem(ANALYTICS_SESSION_STORAGE_KEY);
      session?.removeItem(NEWSLETTER_POPUP_SESSION_STORAGE_KEY);
    } catch {
      /* sessionStorage zablokowany */
    }
  }
  const storage = localStore();
  if (!storage) return;
  try {
    if (!consent.analytics) {
      storage.removeItem(EXPERIMENT_VISITOR_STORAGE_KEY);
      storage.removeItem(ANALYTICS_ANON_STORAGE_KEY);
    }
    if (!consent.marketing) {
      storage.removeItem(OVERLAY_BUDGET_STORAGE_KEY);
      storage.removeItem(NEWSLETTER_POPUP_SHOWN_STORAGE_KEY);
      removeByPrefix(storage, BUILDER_POPUP_SHOWN_KEY_PREFIX);
    }
    if (consent.functional) return;
    storage.removeItem(RECENT_SEARCHES_STORAGE_KEY);
    removeByPrefix(storage, AUDIO_POSITION_KEY_PREFIX);
  } catch {
    /* magazyn zablokowany - nie ma czego sprzątać */
  }
}
