// Recent reader search queries, persisted in localStorage. Surfaced on focus
// when the query box is empty so returning readers can re-run a past search.
// SSR- and error-safe (degrades to an empty list when storage is unavailable).
//
// ZGODA FUNKCJONALNA (decyzja właściciela 2026-11-24). Historia zapisuje się
// SAMA przy każdym wyszukiwaniu - czytelnik nie prosi o jej zapamiętanie, więc
// nie mieści się w wyjątku dla ustawień wybranych kliknięciem (art. 399 ust. 3
// Prawa komunikacji elektronicznej; Grupa Robocza Art. 29, opinia 04/2012,
// pkt 3.6). Bez zgody funkcjonalnej nic nie czytamy i nic nie zapisujemy;
// wycofanie zgody kasuje klucz (`pruneConsentScopedStorage` w `consent.ts`).
import { hasCategoryConsent } from "@/lib/ads/consent";
import { RECENT_SEARCHES_STORAGE_KEY } from "@/lib/consent/consentScopedStorage";

const KEY = RECENT_SEARCHES_STORAGE_KEY;
const MAX = 6;

export function getRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  if (!hasCategoryConsent("functional")) return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr.filter((x): x is string => typeof x === "string").slice(0, MAX);
  } catch {
    return [];
  }
}

export function addRecentSearch(query: string): void {
  if (typeof window === "undefined") return;
  if (!hasCategoryConsent("functional")) return;
  const q = query.trim();
  if (q.length < 2) return;
  try {
    const prev = getRecentSearches().filter((x) => x.toLowerCase() !== q.toLowerCase());
    const next = [q, ...prev].slice(0, MAX);
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
}

export function clearRecentSearches(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
