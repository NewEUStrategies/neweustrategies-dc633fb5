// Stan puli „Zapytań do eksperta" i data jej odnowienia. Serwer liczy miesiąc
// według czasu warszawskiego, więc tak samo liczymy datę - niezależnie od
// strefy, w której stoi komputer użytkownika.
import type { ExpertRequestQuota } from "./useExpertRequests";

const ZONE = "Europe/Warsaw";

/** `direct` = bez limitu, `none` = plan bez zapytań, `exhausted` = pula na ten miesiąc zużyta. */
export type ExpertRequestQuotaState = "direct" | "none" | "exhausted" | "available";

export function expertRequestQuotaState(quota: ExpertRequestQuota): ExpertRequestQuotaState {
  if (quota.direct || quota.unlimited) return "direct";
  if (quota.quota <= 0) return "none";
  return quota.remaining <= 0 ? "exhausted" : "available";
}

/** Pula naprawdę ogranicza - przy „bez limitu" i „0 z 0" nie ma czego liczyć. */
export function isExpertRequestQuotaLimited(quota: ExpertRequestQuota): boolean {
  const state = expertRequestQuotaState(quota);
  return state === "available" || state === "exhausted";
}

/** Pierwszy dzień następnego miesiąca, np. „1 stycznia" / „1 January". */
export function expertRequestQuotaRenewal(lang: string, now: Date = new Date()): string {
  const [year, month] = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONE,
    year: "numeric",
    month: "2-digit",
  })
    .format(now)
    .split("-")
    .map(Number);
  // `month` liczy od 1, a `Date.UTC` od 0, więc to już następny miesiąc.
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "pl-PL", {
    timeZone: ZONE,
    day: "numeric",
    month: "long",
  }).format(Date.UTC(year, month, 1, 12));
}
