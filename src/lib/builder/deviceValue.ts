// Ustawienie z osobną wartością dla komputera, tabletu i telefonu - jeden odczyt
// i jeden zapis dla strony, kanwy i panelu opcji.
import type { Device, ResponsiveValue } from "./types";

/** Wartość zapisana wprost (dawne dokumenty) obowiązuje na każdym urządzeniu. */
type Stored<T> = T | ResponsiveValue<T> | undefined;

const perDevice = <T extends string | number>(stored: Stored<T>): ResponsiveValue<T> =>
  typeof stored === "object" && stored !== null ? stored : { desktop: stored };

/** Własna wartość urządzenia; `undefined` = „jak na komputerze". */
export function ownOnDevice<T extends string | number>(
  stored: Stored<T>,
  device: Device,
): T | undefined {
  return perDevice(stored)[device] ?? undefined;
}

/**
 * Wartość obowiązująca na urządzeniu. Mniejszy ekran bez własnej bierze ją
 * z komputera, nigdy odwrotnie: rozmiar ustawiony w podglądzie telefonu zmieniał
 * też stronę na komputerze, a panel pokazywał tam brak ustawienia.
 */
export function valueOnDevice<T extends string | number>(
  stored: Stored<T>,
  device: Device,
): T | undefined {
  return ownOnDevice(stored, device) ?? ownOnDevice(stored, "desktop");
}

/** Zapis dla jednego urządzenia; `undefined` usuwa jego własną wartość. */
export function setOnDevice<T extends string | number>(
  stored: Stored<T>,
  device: Device,
  value: T | undefined,
): ResponsiveValue<T> | undefined {
  const next = { ...perDevice(stored), [device]: value };
  const own = Object.entries(next).filter(([, v]) => v !== undefined && v !== null);
  return own.length > 0 ? Object.fromEntries(own) : undefined;
}

/**
 * Szerokość kolumny w dwunastych wiersza. Na telefonie układ wyznacza strona:
 * `styles.css` daje każdej kolumnie cały wiersz.
 */
export function columnSpan(
  span: ResponsiveValue<number> | undefined,
  device: Device,
  fallback = 12,
): number {
  return device === "mobile" ? 12 : (valueOnDevice(span, device) ?? fallback);
}

const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : a);

/**
 * Udziały kolumn w wierszu w najmniejszych liczbach całkowitych (12 i 6 -> 2 i 1).
 * Szerokość kolumny zależy tylko od proporcji, a każda ścieżka siatki dokłada własny
 * odstęp: cztery powielone kolumny 12/12 dawały 48 ścieżek i 940 px samych odstępów,
 * więc ostatnia wychodziła poza ekran.
 */
export function rowShares(spans: readonly number[]): number[] {
  const unit = spans.every(Number.isInteger) ? spans.reduce(divisor, 0) || 1 : 1;
  return spans.map((span) => span / unit);
}
