/**
 * Jedno źródło prawdy dla identyfikatora pomiaru GA4 po stronie serwera.
 *
 * Kolejność: sekrety projektu (`GA4_MEASUREMENT_ID`, potem
 * `GOOGLE_ANALYTICS_MEASUREMENT_ID` zapisywany z panelu Lovable) ->
 * ustawienia najemcy (panel) -> konektor
 * Google Analytics (`VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY`).
 * SEKRETY I KONEKTOR NALEŻĄ DO WŁAŚCICIELA INSTALACJI, więc pytanie „co ma TEN
 * najemca" (`tenantOwnMeasurementId`) dostaje wyłącznie wpis z jego panelu.
 * Konektor jest źródłem zapasowym - dokładnie jak w kliencie
 * (`ConsentScriptInjector`), żeby panel i realne wysyłanie zdarzeń nigdy
 * nie raportowały różnych wartości. Wartość konektora przechodzi przez filtr
 * kształtu `G-XXXXXXXXXX` (`asGa4MeasurementId`): to zmienna klucza API, więc
 * cokolwiek innego niż identyfikator pomiaru jest traktowane jako BRAK.
 */

import { asGa4MeasurementId } from "./tagIds";

export type Ga4MeasurementIdSource = "secret" | "settings" | "connector" | null;

export interface ResolvedGa4MeasurementId {
  measurementId: string | null;
  source: Ga4MeasurementIdSource;
}

function clean(value: string | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

export function connectorGa4MeasurementId(): string {
  return asGa4MeasurementId(process.env["VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY"]);
}

export function resolveGa4MeasurementId(storedId?: string | null): ResolvedGa4MeasurementId {
  const fromSecret =
    clean(process.env["GA4_MEASUREMENT_ID"]) ||
    clean(process.env["GOOGLE_ANALYTICS_MEASUREMENT_ID"]);
  if (fromSecret) return { measurementId: fromSecret, source: "secret" };

  const fromSettings = clean(storedId ?? undefined);
  if (fromSettings) return { measurementId: fromSettings, source: "settings" };

  const fromConnector = connectorGa4MeasurementId();
  if (fromConnector) return { measurementId: fromConnector, source: "connector" };

  return { measurementId: null, source: null };
}

/** Identyfikator najemcy INNEGO niż domyślny: tylko to, co wpisał u siebie. */
export function tenantOwnMeasurementId(storedId?: string | null): ResolvedGa4MeasurementId {
  const measurementId = clean(storedId ?? undefined) || null;
  return { measurementId, source: measurementId ? "settings" : null };
}
