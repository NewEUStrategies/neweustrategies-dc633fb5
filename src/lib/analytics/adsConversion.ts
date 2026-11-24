// Natychmiastowa konwersja Google Ads (`send_to AW-…/<etykieta>`) - liść bez
// zależności od rodziny `conversions` (formularze, karta wpisu).
//
// Importują go moduły osiągalne ze ścieżki bootowania czytelnika: cele natywne
// (`adsNativeGoals.ts`, przez `track.ts`) i zakup (`adsPurchase.ts`, przez
// `useMetaPixelSignals`). Gdyby sięgały po `conversions.ts`, cała rodzina
// konwersji jechałaby w `app-initial` (bramka check:entry-purity,
// scripts/lib/clientChunkGroups.ts). `conversions.ts` re-eksportuje obie
// funkcje dla dotychczasowych importów.
import { ga4Event } from "./ga4Client";
import { googleAdsId } from "./googleAdsGoals";

/** Etykieta konwersji: litery, cyfry, `-` i `_`; nic więcej nie trafia do `send_to`. */
const LABEL_RE = /^[A-Za-z0-9_-]{4,40}$/;

export function adsSendTo(label: string): string {
  const clean = label.trim();
  const id = googleAdsId();
  return id && LABEL_RE.test(clean) ? `${id}/${clean}` : "";
}

/** Natychmiastowa konwersja Google Ads. No-op bez poprawnej etykiety. */
export function adsConversion(
  label: string,
  params: { value?: number; currency?: string; transaction_id?: string } = {},
): void {
  const sendTo = adsSendTo(label);
  if (!sendTo) return;
  ga4Event("conversion", { send_to: sendTo, ...params });
}
