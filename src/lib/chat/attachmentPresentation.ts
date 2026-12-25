// Reguły pokazywania plików w czacie: rodzina ikony, rozmiar zdjęcia i albumu
// w dymku oraz arytmetyka podglądu na cały ekran. Bez Reacta, żeby każdy przypadek
// dało się sprawdzić bez renderowania okna.

// --- ikona pliku -------------------------------------------------------------

/** Rodzina ikony dla załącznika-dokumentu (mapowana na komponent w UI). */
export type FileIconKind = "spreadsheet" | "presentation" | "document" | "generic";

/**
 * Rodzina ikony na podstawie typu MIME. Dopasowanie jest PODCIĄGIEM, bo
 * warianty biurowe mają po kilka niekompatybilnych nazw MIME
 * (`vnd.ms-excel`, `...spreadsheetml.sheet`, `...opendocument.spreadsheet`),
 * a lista dokładnych literałów rozjeżdżałaby się z kubełkiem przy każdym
 * nowym formacie.
 */
export function fileIconKind(mime: string | null): FileIconKind {
  if (!mime) return "generic";
  if (mime.includes("spreadsheet") || mime.includes("excel") || mime === "text/csv") {
    return "spreadsheet";
  }
  if (mime.includes("presentation") || mime.includes("powerpoint")) return "presentation";
  return "document";
}

// --- zdjęcia w dymku -----------------------------------------------------------

const PHOTO_MAX = { width: 256, height: 320 };
/** Mniejsze nie dałoby się wygodnie dotknąć, a przycisk przerwania by się nie zmieścił. */
const PHOTO_MIN_SIDE = 96;
/** Zdjęcia sprzed zapisywania wymiarów. */
const PHOTO_UNKNOWN = { width: 220, height: 220 };

/**
 * Miejsce na jedno zdjęcie, znane przed wczytaniem - rozmowa nie skacze. Wymiary
 * podaje nadawca, więc skrajne proporcje są przycinane, a nie rysowane.
 */
export function photoBox(size: { width?: number; height?: number }): {
  width: number;
  height: number;
} {
  if (!size.width || !size.height) return PHOTO_UNKNOWN;
  const scale = Math.min(1, PHOTO_MAX.width / size.width, PHOTO_MAX.height / size.height);
  return {
    width: Math.max(PHOTO_MIN_SIDE, Math.round(size.width * scale)),
    height: Math.max(PHOTO_MIN_SIDE, Math.round(size.height * scale)),
  };
}

const GRID_TILES = 4;

/** Album w dymku: najwyżej cztery kafelki, reszta jako „+N" na ostatnim. */
export const albumTiles = (total: number): { shown: number; rest: number } => ({
  shown: Math.min(total, GRID_TILES),
  rest: Math.max(0, total - GRID_TILES),
});

// --- podgląd pełnoekranowy ---------------------------------------------------

export const LIGHTBOX_MIN_ZOOM = 1;
export const LIGHTBOX_MAX_ZOOM = 6;
export const LIGHTBOX_ZOOM_STEP = 0.4;

/** Zoom przycięty do zakresu podglądu. */
export function clampZoom(value: number): number {
  return Math.min(LIGHTBOX_MAX_ZOOM, Math.max(LIGHTBOX_MIN_ZOOM, value));
}

/**
 * Zoom po kroku. `toFixed(2)` jest częścią kontraktu, nie kosmetyką: bez niego
 * pięć kroków w dół z 3.0 daje 0.9999999999999998, przycięte do 1 - ale
 * porównanie `zoom === 1` (wyłączenie przycisku „dopasuj") byłoby fałszywe.
 */
export function zoomBy(current: number, delta: number): number {
  return clampZoom(Number((current + delta).toFixed(2)));
}

/** Obrót co ćwierć obrotu, zawinięty do pełnego koła. */
export function nextRotation(current: number): number {
  return (current + 90) % 360;
}

/** Indeks przycięty do rozmiaru galerii (pusta galeria = 0). */
export function clampLightboxIndex(index: number, total: number): number {
  return total > 0 ? Math.min(Math.max(index, 0), total - 1) : 0;
}

/** Następny indeks galerii - zawija się na obu końcach (WhatsApp/Photos). */
export function wrapLightboxIndex(current: number, delta: number, total: number): number {
  if (total <= 0) return 0;
  return (current + delta + total) % total;
}

/** Skróty klawiaturowe podglądu (Esc obsługuje Radix). */
export type LightboxKeyIntent =
  "next" | "prev" | "zoom-in" | "zoom-out" | "reset" | "rotate" | "none";

export function lightboxKeyIntent(key: string): LightboxKeyIntent {
  if (key === "ArrowRight") return "next";
  if (key === "ArrowLeft") return "prev";
  if (key === "+" || key === "=") return "zoom-in";
  if (key === "-" || key === "_") return "zoom-out";
  if (key === "0") return "reset";
  if (key.toLowerCase() === "r") return "rotate";
  return "none";
}

/**
 * Czy kółko myszy ma zmienić zoom. Bez modyfikatora wymagany jest WYRAŹNY ruch
 * (>= 20), żeby delikatne przewijanie gładzikiem nad podglądem nie skakało
 * skokowo po powiększeniach.
 */
export function shouldZoomOnWheel(event: {
  ctrlKey: boolean;
  metaKey: boolean;
  deltaY: number;
}): boolean {
  return event.ctrlKey || event.metaKey || Math.abs(event.deltaY) >= 20;
}

/** Kierunek zoomu z kółka: w dół = oddal, w górę = przybliż. */
export function wheelZoomDelta(deltaY: number): number {
  return deltaY > 0 ? -LIGHTBOX_ZOOM_STEP : LIGHTBOX_ZOOM_STEP;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Położenie zdjęcia w podglądzie; przesunięcie liczone od środka ekranu. */
export interface PhotoView extends Point {
  readonly zoom: number;
  readonly rotation: number;
}

export const FITTED_VIEW: PhotoView = { zoom: 1, rotation: 0, x: 0, y: 0 };

/** Powiększenie po podwójnym stuknięciu. */
export const DOUBLE_TAP_ZOOM = 2.5;

/**
 * Powiększenie wokół punktu: to, co było pod palcami, zostaje pod nimi także
 * wtedy, gdy palce się przesuwają. Powrót do 100% stawia zdjęcie na środku.
 */
export function zoomAround(
  view: PhotoView,
  zoom: number,
  from: Point,
  to: Point = from,
): PhotoView {
  const next = clampZoom(Number(zoom.toFixed(2)));
  if (next === LIGHTBOX_MIN_ZOOM) return { ...FITTED_VIEW, rotation: view.rotation };
  const ratio = next / view.zoom;
  return {
    ...view,
    zoom: next,
    x: to.x - (from.x - view.x) * ratio,
    y: to.y - (from.y - view.y) * ratio,
  };
}

/** Powiększonego zdjęcia nie da się wypchnąć poza ekran. Zero znaczy „nie zmierzono". */
export function keepInSight(view: PhotoView, screen: { width: number; height: number }): PhotoView {
  const clamp = (value: number, size: number): number => {
    const limit = size > 0 ? (view.zoom * size) / 2 : Number.POSITIVE_INFINITY;
    return Math.min(limit, Math.max(-limit, value));
  };
  return { ...view, x: clamp(view.x, screen.width), y: clamp(view.y, screen.height) };
}

/** Dokąd prowadzi przesunięcie palcem: następne (1), poprzednie (-1) czy powrót (0). */
export function swipeDirection(dx: number, screenWidth: number, elapsedMs: number): -1 | 0 | 1 {
  const distance = Math.abs(dx);
  const flick = distance >= 24 && distance / Math.max(1, elapsedMs) >= 0.5;
  if (!flick && distance < Math.max(48, screenWidth * 0.2)) return 0;
  return dx < 0 ? 1 : -1;
}
