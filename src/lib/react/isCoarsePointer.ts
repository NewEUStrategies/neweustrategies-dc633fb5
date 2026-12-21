/**
 * Czy głównym wskaźnikiem jest palec. TYLKO do obsługi zdarzeń: w renderze ten
 * sam podział robią klasy `pointer-coarse:`, więc znacznik nie zależy od
 * urządzenia.
 */
export function isCoarsePointer(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(pointer: coarse)").matches;
}
