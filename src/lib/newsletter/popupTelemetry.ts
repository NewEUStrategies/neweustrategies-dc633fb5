// Klient telemetrii popupu newslettera.
//
// Sesja żyje w sessionStorage, żeby dało się połączyć impression -> submit ->
// success w obrębie jednej wizyty bez cookie i bez identyfikatora osoby.
// Wysyłka jest fire-and-forget: żaden błąd telemetrii nie może zablokować
// zapisu do newslettera.
//
// ZGODA ANALITYCZNA (decyzja właściciela 2026-11-24). To pomiar lejka popupu,
// a nie usługa, o którą prosi odwiedzający - identyfikator sesji w pamięci
// przeglądarki wymaga zgody (art. 399 ust. 1 Prawa komunikacji
// elektronicznej). Bez zgody analitycznej (po klamrze GPC) nie zapisujemy
// identyfikatora i nie wysyłamy zdarzeń; sam popup i zapis do newslettera
// działają bez zmian. Wycofanie zgody kasuje klucz
// (`pruneConsentScopedStorage` w `consent.ts`).
import { hasAnalyticsConsent } from "@/lib/ads/consent";
import { NEWSLETTER_POPUP_SESSION_STORAGE_KEY } from "@/lib/consent/consentScopedStorage";
import {
  logNewsletterPopupEvent,
  type NewsletterPopupEventName,
} from "@/lib/newsletter-popup-events.functions";

const SESSION_KEY = NEWSLETTER_POPUP_SESSION_STORAGE_KEY;

export function newsletterPopupSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  if (!hasAnalyticsConsent()) {
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      /* sessionStorage zablokowany */
    }
    return "no-consent";
  }
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const fresh =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.sessionStorage.setItem(SESSION_KEY, fresh);
    return fresh;
  } catch {
    return "no-storage";
  }
}

export interface PopupEventPayload {
  event: NewsletterPopupEventName;
  lang: "pl" | "en";
  layout?: string;
  source?: string;
  variant?: string;
  errorCode?: string;
  meta?: Record<string, string>;
}

export function trackNewsletterPopupEvent(payload: PopupEventPayload): void {
  if (typeof window === "undefined") return;
  if (!hasAnalyticsConsent()) return;
  void logNewsletterPopupEvent({
    data: { ...payload, sessionId: newsletterPopupSessionId() },
  }).catch(() => {
    /* telemetria nie może psuć UX */
  });
}
