// Nawigacja po przypisach - JEDNO miejsce z logiką skoków marker <-> sekcja.
//
// Kontrakt markera (patrz lib/footnotes.ts) daje nam parę identyfikatorów:
//   marker w treści:  id="fnref-N", href="#fn-N"
//   wpis w sekcji:    id="fn-N",    backlink href="#fnref-N"
//
// Natywny skok kotwicy jest tu za słaby z dwóch powodów: sticky header zasłania
// cel (brak offsetu), a `history` zapełnia się wpisami przy każdym skoku tam i
// z powrotem. Dlatego przechwytujemy klik i przewijamy sami - płynnie, z
// offsetem i z poszanowaniem `prefers-reduced-motion` (wspólny odczyt
// z `lib/a11y/reducedMotion` - prywatna kopia tutaj przepuszczała rzut
// z `matchMedia` prosto do obsługi kliknięcia, więc skok w ogóle nie zachodził).
import { preferredScrollBehavior } from "@/lib/a11y/reducedMotion";

/** Odstęp od górnej krawędzi (sticky header + oddech). */
const SCROLL_OFFSET_PX = 112;

/** Przewija do elementu i oddaje mu fokus. */
export function scrollToAnchor(target: Element): void {
  const top = target.getBoundingClientRect().top + window.scrollY - SCROLL_OFFSET_PX;
  window.scrollTo({ top: Math.max(top, 0), behavior: preferredScrollBehavior() });
  // Fokus bez ponownego skoku - dla czytników ekranu i klawiatury. Odsyłacz przyjmuje
  // go sam, a `tabindex="-1"` wyjąłby go z kolejności Tab.
  if (!target.matches("a[href], button, [tabindex]")) target.setAttribute("tabindex", "-1");
  if (target instanceof HTMLElement) target.focus({ preventScroll: true });
}

/** Przewija do elementu o danym `id`; zwraca false, gdy celu nie ma w DOM. */
export function scrollToFootnoteId(id: string): boolean {
  if (typeof document === "undefined") return false;
  const target = document.getElementById(id);
  if (!target) return false;
  scrollToAnchor(target);
  try {
    // Stan wpisu historii należy do routera: TanStack trzyma w nim klucz
    // przywracania scrolla (`__TSR_key`) i indeks (`__TSR_index`), z którego
    // liczy kierunek wstecz/dalej. `null` kasował oba - powrót na tę stronę
    // dostawał losowy klucz (bez przywrócenia pozycji) i indeks 0.
    window.history.replaceState(window.history.state, "", `#${id}`);
  } catch {
    /* replaceState bywa zablokowany w piaskownicach - skok i tak zadziałał */
  }
  return true;
}

/**
 * Wyciąga docelowy `id` przypisu z klikniętego elementu.
 * Obsługuje marker w treści (`#fn-N`), backlink z sekcji (`#fnref-N`) oraz
 * klikalny numer pozycji w sekcji (`[data-footnote-backlink]`).
 */
export function resolveFootnoteTargetId(el: Element | null): string | null {
  const href = el?.closest?.("a[href^='#fn-'], a[href^='#fnref-']")?.getAttribute("href");
  // Selektor gwarantuje prefiks `#fn`; zostaje odsiać nienumeryczne (`#fn-abc`).
  return href && /^#fn(ref)?-\d+$/.test(href) ? href.slice(1) : null;
}
