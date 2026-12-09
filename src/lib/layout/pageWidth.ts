// Rama strony na desktopie: jedna maksymalna szerokość treści STRON
// (Admin -> Opcje motywu -> Układ strony, `site_settings.theme_options.page_layout`).
//
// ODPOWIEDNIK ELEMENTORA: „Ustawienia witryny -> Układ -> Szerokość treści”.
// Ustawienie nie przepisuje dokumentów - działa jako górny limit szerokości,
// który respektuje każda rama strony:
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
// WPISY SĄ POZA TYM USTAWIENIEM: treść wpisu (`[data-reading="article"]`)
// zeruje zmienną (`src/styles.css`), a szerokość wpisu nadal wyznacza
// Admin -> Obszar treści (`wide_align_max_width`).
//
// TYLKO DESKTOP: zmienna jest emitowana w `@media (min-width: 1024px)`. Poniżej
// tej granicy jej brak oznacza dotychczasowe zachowanie (fallback w `var()`),
// więc telefon i tablet wyglądają dokładnie jak przed zmianą.
//
// Wartość trafia do `<style data-theme-options>` liczonego na serwerze
// (`themeOptionsCss`), więc pierwsza klatka ma już docelową szerokość - bez
// przesunięcia układu po hydratacji.

/** Nazwa zmiennej CSS z limitem szerokości strony (px, tylko desktop). */
export const PAGE_MAX_WIDTH_VAR = "--nes-page-max-width";

/** Domyślna szerokość ramy strony (px), gdy ustawienie nie jest zapisane. */
export const DEFAULT_PAGE_MAX_WIDTH_PX = 1440;
/**
 * Najwęższa dopuszczalna rama (px). Najwęższe trasy statyczne mają 1200 px
 * (`max-w-[1200px]`: blog, archiwa, eksperci) - limit nigdy ich nie zwęża.
 */
export const MIN_PAGE_MAX_WIDTH_PX = 1200;
/** Najszersza dopuszczalna rama (px). */
export const MAX_PAGE_MAX_WIDTH_PX = 2560;
/** Od tej szerokości okna działa limit („desktop”, próg `lg` Tailwinda). */
export const PAGE_MAX_WIDTH_MIN_VIEWPORT_PX = 1024;

/** `site_settings.theme_options.page_layout`. */
export interface PageLayoutCfg {
  /** `false` - strony na pełną szerokość okna, jak przed wprowadzeniem limitu. */
  limit_width?: boolean;
  /** Maksymalna szerokość treści strony na desktopie (px). */
  max_width?: number;
}

/**
 * Szerokość ramy strony w px albo `null`, gdy limit jest wyłączony.
 * Dane pochodzą z bazy (jsonb), więc są czytane defensywnie: brak wartości
 * albo wartość nieliczbowa daje wartość domyślną, a liczba spoza zakresu jest
 * przycinana do `MIN..MAX`.
 */
export function resolvePageMaxWidth(cfg: PageLayoutCfg | null | undefined): number | null {
  if (cfg?.limit_width === false) return null;
  const raw = cfg?.max_width;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_PAGE_MAX_WIDTH_PX;
  }
  return Math.min(MAX_PAGE_MAX_WIDTH_PX, Math.max(MIN_PAGE_MAX_WIDTH_PX, Math.round(raw)));
}

/** Reguła `:root` ze zmienną ramy strony (pusty napis, gdy limit wyłączony). */
export function pageMaxWidthRootCss(cfg: PageLayoutCfg | null | undefined): string {
  const px = resolvePageMaxWidth(cfg);
  if (px === null) return "";
  return `@media (min-width: ${PAGE_MAX_WIDTH_MIN_VIEWPORT_PX}px) { :root { ${PAGE_MAX_WIDTH_VAR}: ${px}px; } }`;
}

/**
 * `max-width` kontenera o własnej szerokości `ownPx`, który nie może być
 * szerszy niż rama strony. Bez zmiennej (telefon, tablet, wyłączony limit,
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
