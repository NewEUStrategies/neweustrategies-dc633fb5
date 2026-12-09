// Rama strony na desktopie: szerokość treści STRON skalowana z szerokością
// ekranu (Admin -> Opcje motywu -> Układ strony,
// `site_settings.theme_options.page_layout`).
//
// ODPOWIEDNIK ELEMENTORA: „Ustawienia witryny -> Układ -> Szerokość treści”,
// ale płynny zamiast sztywnego. Ustawienie nie przepisuje dokumentów - działa
// jako górny limit szerokości, który respektuje każda rama strony:
//   * sekcje buildera (`sectionContainerStyle`): treść sekcji „Pełna szerokość”
//     zajmuje całą ramę strony, a „Ramka” (boxed) - własną szerokość, ale nie
//     więcej niż rama; tło sekcji nadal sięga krawędzi ekranu. Sekcja
//     „Rozciągnięta” (`layout.stretch`) świadomie wychodzi poza ramę;
//   * strony bez buildera (szablony stron z `$.tsx`, trasy statyczne, klub,
//     wyszukiwarka, paski nagłówka i stopki) - narzędzie Tailwinda
//     `max-w-page-[…]` ze `src/styles.css`.
// Kolumny buildera są ułamkami siatki, więc węższa rama zachowuje proporcje
// układu.
//
// SKALOWANIE NA RÓŻNYCH EKRANACH DESKTOPOWYCH. Rama to
//   clamp(1024px, <procent> vw, <maksimum> px)
// czyli ten sam UŁAMEK szerokości ekranu na każdym monitorze (domyślnie 80%):
// laptop 1440 px dostaje 1152 px, Full HD 1920 px - 1536 px, QHD 2560 px -
// 2048 px. Sztywny limit w pikselach zwężałby tylko duże monitory, a na
// laptopie nie zmieniałby nic; procent daje te same proporcje marginesów i
// treści wszędzie. Dwa progi chronią skrajne przypadki:
//   * dolny (`PAGE_FRAME_FLOOR_PX` = próg desktopu 1024 px): na najmniejszym
//     desktopie strona zostaje pełna, bo układy trzykolumnowe są projektowane
//     pod próg `lg` Tailwinda i węższa rama by je ściskała;
//   * górny (maksimum, domyślnie 2048 px): monitory ultraszerokie (3440, 3840)
//     nie dostają nieczytelnie długich wierszy.
//
// WPISY SĄ POZA TYM USTAWIENIEM: treść wpisu (`[data-reading="article"]`)
// zeruje zmienną (`src/styles.css`), a szerokość wpisu nadal wyznacza
// Admin -> Obszar treści (`wide_align_max_width`).
//
// TYLKO DESKTOP: zmienna jest emitowana w `@media (min-width: 1024px)`. Poniżej
// tej granicy jej brak oznacza dotychczasowe zachowanie (fallback w `var()`),
// więc telefon i tablet wyglądają dokładnie jak przed zmianą.
//
// Wartość trafia do `<style data-theme-options>` liczonego na serwerze
// (`themeOptionsCss`) i jest czystym CSS-em (`vw`), więc pierwsza klatka ma już
// docelową szerokość na każdym ekranie - bez pomiaru w JS i bez przesunięcia
// układu po hydratacji.

/** Nazwa zmiennej CSS z ramą strony (tylko desktop). */
export const PAGE_MAX_WIDTH_VAR = "--nes-page-max-width";

/** Od tej szerokości okna działa rama („desktop”, próg `lg` Tailwinda). */
export const PAGE_MAX_WIDTH_MIN_VIEWPORT_PX = 1024;

/**
 * Najwęższa rama (px) - równa progowi desktopu, więc przy oknie 1024 px strona
 * jest pełna, a procent zaczyna zwężać dopiero powyżej `1024 / procent`
 * (dla 80% - od 1280 px). Ciągłe przejście, bez skoku na progu.
 */
export const PAGE_FRAME_FLOOR_PX = PAGE_MAX_WIDTH_MIN_VIEWPORT_PX;

/** Domyślny udział ramy w szerokości ekranu (%). */
export const DEFAULT_PAGE_WIDTH_PCT = 80;
/** Najmniejszy dopuszczalny udział (%) - węższa rama przestaje być „stroną”. */
export const MIN_PAGE_WIDTH_PCT = 60;
/** Największy udział (%) - 100 oznacza brak zwężenia poniżej maksimum. */
export const MAX_PAGE_WIDTH_PCT = 100;

/** Domyślne maksimum ramy (px) - działa dopiero na monitorach szerszych niż QHD. */
export const DEFAULT_PAGE_MAX_WIDTH_PX = 2048;
/** Najmniejsze dopuszczalne maksimum (px). */
export const MIN_PAGE_MAX_WIDTH_PX = 1200;
/** Największe dopuszczalne maksimum (px) - szerokość monitora 4K. */
export const MAX_PAGE_MAX_WIDTH_PX = 3840;

/** `site_settings.theme_options.page_layout`. */
export interface PageLayoutCfg {
  /** `false` - strony na pełną szerokość okna, jak przed wprowadzeniem ramy. */
  limit_width?: boolean;
  /** Udział ramy w szerokości ekranu na desktopie (%). */
  width_pct?: number;
  /** Maksymalna szerokość ramy (px) - limit dla monitorów ultraszerokich. */
  max_width?: number;
}

/** Rozstrzygnięta rama strony: wartości po walidacji i przycięciu. */
export interface PageFrame {
  /** Udział w szerokości ekranu (%), liczba całkowita. */
  pct: number;
  /** Maksimum (px). */
  maxPx: number;
  /** Minimum (px) - stały próg desktopu. */
  floorPx: number;
}

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

/**
 * Rama strony albo `null`, gdy wyłączona. Dane pochodzą z bazy (jsonb), więc
 * są czytane defensywnie: brak wartości albo wartość nieliczbowa daje wartość
 * domyślną, a liczba spoza zakresu jest przycinana.
 */
export function resolvePageFrame(cfg: PageLayoutCfg | null | undefined): PageFrame | null {
  if (cfg?.limit_width === false) return null;
  return {
    pct: clampInt(cfg?.width_pct, DEFAULT_PAGE_WIDTH_PCT, MIN_PAGE_WIDTH_PCT, MAX_PAGE_WIDTH_PCT),
    maxPx: clampInt(
      cfg?.max_width,
      DEFAULT_PAGE_MAX_WIDTH_PX,
      MIN_PAGE_MAX_WIDTH_PX,
      MAX_PAGE_MAX_WIDTH_PX,
    ),
    floorPx: PAGE_FRAME_FLOOR_PX,
  };
}

/** Wartość CSS ramy: `clamp(próg, procent vw, maksimum)`. */
export function pageFrameCssValue(frame: PageFrame): string {
  return `clamp(${frame.floorPx}px, ${frame.pct}vw, ${frame.maxPx}px)`;
}

/**
 * Szerokość ramy (px) przy oknie o szerokości `viewportPx` - ta sama
 * arytmetyka co `clamp()` w CSS, dla podglądu w panelu. Rama nigdy nie jest
 * szersza niż okno (`max-width` większy od kontenera nie działa). `null`, gdy
 * rama wyłączona albo okno węższe niż desktop (tam obowiązuje dotychczasowy
 * układ).
 */
export function pageFrameWidthAt(frame: PageFrame | null, viewportPx: number): number | null {
  if (frame === null || viewportPx < PAGE_MAX_WIDTH_MIN_VIEWPORT_PX) return null;
  const fluid = Math.round((frame.pct / 100) * viewportPx);
  const clamped = Math.min(frame.maxPx, Math.max(frame.floorPx, fluid));
  return Math.min(viewportPx, clamped);
}

/** Reguła `:root` ze zmienną ramy strony (pusty napis, gdy rama wyłączona). */
export function pageMaxWidthRootCss(cfg: PageLayoutCfg | null | undefined): string {
  const frame = resolvePageFrame(cfg);
  if (frame === null) return "";
  return `@media (min-width: ${PAGE_MAX_WIDTH_MIN_VIEWPORT_PX}px) { :root { ${PAGE_MAX_WIDTH_VAR}: ${pageFrameCssValue(frame)}; } }`;
}

/**
 * `max-width` kontenera o własnej szerokości `ownPx`, który nie może być
 * szerszy niż rama strony. Bez zmiennej (telefon, tablet, wyłączona rama,
 * treść wpisu) zostaje dokładnie `ownPx`.
 */
export function pageCappedMaxWidth(ownPx: number): string {
  return `min(${ownPx}px, var(${PAGE_MAX_WIDTH_VAR}, ${ownPx}px))`;
}

/**
 * `max-width` kontenera bez własnego limitu („pełna szerokość”): rama strony
 * na desktopie, a bez zmiennej - jak dotąd - `100%`.
 */
export const PAGE_FULL_MAX_WIDTH = `var(${PAGE_MAX_WIDTH_VAR}, 100%)`;
