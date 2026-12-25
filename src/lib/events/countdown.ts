// Czysta logika widgetu event-countdown: rozklad odleglosci czasowej na
// dni/godziny/minuty/sekundy. Zero React/IO - unit-testowalne; komponent
// dostarcza "teraz" (props/interval), wiec logika jest deterministyczna.

import { eventDayKey, instantFromWallClock } from "@/lib/events/timezone";
import { SITE_TIME_ZONE } from "@/lib/i18n/format";

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  /** true, gdy cel jest w przeszlosci (odliczanie zakonczone). */
  done: boolean;
}

/**
 * Cel odliczania w ms; null dla pustej/nieparsowalnej wartosci.
 *
 * Pole edytora oddaje date i godzine bez strefy. To czas serwisu, a nie zegar
 * czytelnika: ten sam licznik konczyl sie w Londynie godzine pozniej niz w Warszawie.
 */
export function parseCountdownTarget(target: string): number | null {
  const value = (target ?? "").trim();
  if (!value) return null;
  const ms = Date.parse(instantFromWallClock(value, SITE_TIME_ZONE)?.iso ?? value);
  return Number.isNaN(ms) ? null : ms;
}

/** Rozklad czasu do celu wzgledem `nowMs`. Ujemna odleglosc => done + zera. */
export function countdownParts(targetMs: number, nowMs: number): CountdownParts {
  const diff = targetMs - nowMs;
  if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, done: true };
  const totalSeconds = Math.floor(diff / 1000);
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3_600),
    minutes: Math.floor((totalSeconds % 3_600) / 60),
    seconds: totalSeconds % 60,
    done: false,
  };
}

/** "7" -> "07" (stale szerokosci cyfr w kafelkach odliczania). */
export function pad2(value: number): string {
  return String(Math.max(0, Math.trunc(value))).padStart(2, "0");
}

const DAY_MS = 86_400_000;

/** Numer dnia kalendarzowego w strefie serwisu (rozne dni = rozne liczby). */
function siteDayNumber(ms: number): number {
  return (
    Date.parse(`${eventDayKey(new Date(ms).toISOString(), SITE_TIME_ZONE)}T00:00:00Z`) / DAY_MS
  );
}

/** Polnoc w strefie serwisu: `offsetDays` = 0 to poczatek dnia `ms`, 1 - jego koniec. */
export function siteMidnightMs(ms: number, offsetDays = 0): number {
  const day = new Date((siteDayNumber(ms) + offsetDays) * DAY_MS).toISOString().slice(0, 10);
  const midnight = instantFromWallClock(`${day}T00:00`, SITE_TIME_ZONE);
  return midnight ? Date.parse(midnight.iso) : ms;
}

/**
 * Dni KALENDARZOWE do celu w strefie serwisu: 0 = dzis, 1 = jutro. Liczenie po
 * dobach mowilo „jutro" o wydarzeniu, ktore zaczyna sie dzis wieczorem.
 */
export function calendarDaysUntil(targetMs: number, nowMs: number): number {
  return siteDayNumber(targetMs) - siteDayNumber(nowMs);
}

export type EventPhase = "before" | "live" | "ended";

/** Koniec wydarzenia; bez podanego konca trwa ono do konca dnia, w ktorym sie zaczelo. */
export function eventEndMs(startMs: number, endsAt: string | null | undefined): number {
  const end = parseCountdownTarget(endsAt ?? "");
  return end !== null && end > startMs ? end : siteMidnightMs(startMs, 1);
}

export function eventPhase(startMs: number, endMs: number, nowMs: number): EventPhase {
  if (nowMs < startMs) return "before";
  return nowMs < endMs ? "live" : "ended";
}

/** true, gdy start jest w przyszlosci, ale blizej niz `withinHours` godzin.
 *  Steruje badge "Juz wkrotce!" na karcie odliczania. */
export function isStartingSoon(targetMs: number, nowMs: number, withinHours = 24): boolean {
  const diff = targetMs - nowMs;
  return diff > 0 && diff < withinHours * 3_600_000;
}
