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
