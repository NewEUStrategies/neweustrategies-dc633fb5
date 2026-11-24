// Analityka badge „Preferowane źródło w Google” - podwójny beacon:
// analytics_events przez /api/public/track (raporty w /admin/analytics) oraz
// GA4 przez `ga4AnalyticsEvent` - wyłącznie po zgodzie analitycznej i
// wyłącznie do strumienia GA4 (`send_to`), nigdy do Google Ads. Do 2026-11-24
// moduł wołał `window.gtag` sam, bez bramki zgody i bez `send_to`.
//
// NIEZALEŻNOŚĆ OBU NADAŃ JEST TU FUNKCJONALNOŚCIĄ, NIE OZDOBĄ. Każdy beacon
// idzie we WŁASNEJ granicy błędu (`fireBeacon`), bo cała wartość modułu leży
// w słowie „niezależne”: awaria jednego kanału nie ma prawa zabrać drugiego,
// a żadna z nich nie ma prawa wyjść wyjątkiem do wołającego. Ta funkcja jest
// wołana WPROST z `onClick` linku wychodzącego (`GooglePreferredSourceBadge`),
// więc niewyłapany wyjątek zamienia kliknięcie w link na zgłoszenie błędu
// aplikacji (`window.onerror`, a w panelach - granica błędu).
import { fireBeacon } from "@/lib/analytics/fireBeacon";
import { track } from "@/lib/analytics/track";
import { ga4AnalyticsEvent } from "@/lib/analytics/ga4Client";
import type {
  GoogleSourceBadgeDevice,
  GoogleSourceBadgeVariant,
} from "@/lib/seo/googleSourceBadge";

/** Stabilna nazwa zdarzenia - dashboardy grupują po niej bez migracji. */
export const GOOGLE_SOURCE_BADGE_EVENT = "google_preferred_source_click";

export interface GoogleSourceBadgeClickPayload {
  href: string;
  device: GoogleSourceBadgeDevice;
  variant: GoogleSourceBadgeVariant;
  lang: string;
  /** Kontekst osadzenia - np. id wpisu, na którym stoi badge. */
  entityId?: string | null;
}

export function trackGoogleSourceBadgeClick(payload: GoogleSourceBadgeClickPayload): void {
  const meta = {
    href: payload.href,
    device: payload.device,
    variant: payload.variant,
    lang: payload.lang,
    outbound: true,
  };
  // Dwa OSOBNE wywołania `fireBeacon`, a nie jedno wspólne `try`: wspólny blok
  // dawałby dokładnie ten defekt, który tu naprawiamy - wyjątek z pierwszego
  // nadania przeskakiwałby drugie.
  fireBeacon(() => {
    track({
      type: "cta_click",
      name: GOOGLE_SOURCE_BADGE_EVENT,
      entityType: "cta",
      entityId: payload.entityId ?? "google_preferred_source",
      meta,
    });
  });
  fireBeacon(() => {
    ga4AnalyticsEvent(GOOGLE_SOURCE_BADGE_EVENT, {
      link_url: payload.href,
      device: payload.device,
      variant: payload.variant,
      language: payload.lang,
      outbound: true,
    });
  });
}
