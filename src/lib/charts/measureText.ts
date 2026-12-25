// Pomiar szerokości etykiet osi.
//
// PO CO. Ucięte etykiety mają jedną przyczynę: marginesy ustalono, ZANIM
// wiedziano, jak szerokie są etykiety. Odwrócenie tej kolejności wymaga
// realnego pomiaru tekstu, a realny pomiar wymaga kanwy - której nie ma ani
// na serwerze, ani w środowisku testowym (happy-dom).
//
// DLATEGO SĄ DWIE FUNKCJE, NIE JEDNA, i to nie jest nadmiarowość:
//
//   * `estimateLabelWidth` - heurystyka `znaki x rozmiar x 0,62`. Używana
//     PRZY RENDERZE, na serwerze i w pierwszym renderze klienta. Musi zostać
//     dokładnie taka, jaka była, bo `useContainerWidth` też zwraca w tym
//     przejściu wartość początkową - geometria pierwszego malowania jest
//     w całości deterministyczna i identyczna po obu stronach, więc
//     hydratacja się nie rozjeżdża.
//   * `measureLabelWidth` - prawdziwy `canvas.measureText`. Używana WYŁĄCZNIE
//     po zamontowaniu, przez `useTextWidth`: drugie malowanie ma już
//     poprawione marginesy.
//
// Gdyby pomiar wszedł do funkcji renderującej, serwer policzyłby marginesy
// heurystyką, klient kanwą, i React zgłosiłby rozjazd atrybutów SVG na każdym
// wykresie. To jest ten sam podział pracy, który `useContainerWidth` już
// stosuje dla szerokości kontenera - nowa ścieżka nie wymyśla własnego.
//
// CZEGO POMIAR NIE ZAŁATWIA. Oba fonty mają `font-display: swap`, więc
// pierwszy pomiar po zamontowaniu może trafić w font zastępczy, a nie
// w docelowy. Repo trzyma na to metrycznie dopasowany "Red Hat Display
// Fallback" (size-adjust 96,03%), więc różnica jest poniżej piksela na
// etykietę - ale przy WŁASNYM foncie tenanta już nie, i dlatego
// `useTextWidth` ponawia pomiar po `document.fonts.ready`.

/** Współczynnik szerokości znaku dla heurystyki. Nie zmieniać bez powodu:
 *  na nim stoi geometria SSR i pinowane w testach pozycje w pikselach. */
export const CHAR_WIDTH_RATIO = 0.62;

/** Heurystyczna szerokość etykiety - deterministyczna, bez DOM. */
export function estimateLabelWidth(text: string, fontSize: number): number {
  return text.length * fontSize * CHAR_WIDTH_RATIO;
}

/** Największa heurystyczna szerokość w zestawie (0 dla pustego zestawu). */
export function estimateMaxLabelWidth(labels: readonly string[], fontSize: number): number {
  let max = 0;
  for (const label of labels) max = Math.max(max, estimateLabelWidth(label, fontSize));
  return max;
}

// Jeden kontekst na dokument. `getContext("2d")` jest drogie, a pomiar
// etykiet osi wykonuje się dla każdego wykresu na stronie.
let sharedContext: CanvasRenderingContext2D | null | undefined;

function context(): CanvasRenderingContext2D | null {
  if (sharedContext !== undefined) return sharedContext;
  if (typeof document === "undefined") {
    sharedContext = null;
    return null;
  }
  try {
    sharedContext = document.createElement("canvas").getContext("2d");
  } catch {
    // happy-dom i część przeglądarek w trybie prywatnym potrafią tu rzucić.
    sharedContext = null;
  }
  return sharedContext;
}

/** Wyłącznie dla testów: zapomnij zcache'owany kontekst. */
export function resetTextMeasureCache(): void {
  sharedContext = undefined;
}

/**
 * Rodzina czcionki wykresu, odczytana z tokenu `--chart-font`. Kanwa nie
 * rozumie `var()`, więc token trzeba rozwiązać przed pomiarem - i to jest
 * jedyne miejsce w silniku, które w ogóle dotyka wartości fontu.
 */
export function resolveChartFontFamily(fallback = "system-ui, sans-serif"): string {
  if (typeof window === "undefined" || typeof document === "undefined") return fallback;
  const style = getComputedStyle(document.documentElement);
  const family =
    style.getPropertyValue("--chart-font").trim() || style.getPropertyValue("--font-sans").trim();
  return family || fallback;
}

/**
 * Prawdziwy pomiar. Zwraca `null`, gdy kanwa jest niedostępna albo zwróciła
 * zero dla niepustego napisu - `null` znaczy "nie wiem", a nie "zero", bo
 * zero wpuszczone do marginesu ucina etykiety zamiast je pomieścić.
 */
export function measureLabelWidth(
  text: string,
  fontSize: number,
  fontWeight: number | string = 500,
  fontFamily?: string,
): number | null {
  const ctx = context();
  if (!ctx) return null;
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily ?? resolveChartFontFamily()}`;
  const width = ctx.measureText(text).width;
  if (!Number.isFinite(width) || (width === 0 && text.length > 0)) return null;
  return width;
}
