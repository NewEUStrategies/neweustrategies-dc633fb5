// Cele dotyku w testach. happy-dom nie liczy układu, więc sprawdzamy klasy, które
// na ekranie dotykowym dają 44 px: rozmiar minimalny albo powiększone pole trafienia.
const CONTROLS =
  'button, a[href], input:not([type="hidden"]):not([type="file"]), [role="menuitem"], [role="tab"]';
const TALL = /(^|\s)(pointer-coarse:)?(min-)?h-1[1-9](\s|$)|pointer-coarse:after:-(inset|bottom)/;

/** Pole tekstowe bez własnej wysokości bierze `--form-field-height`, na dotyku co najmniej 44 px. */
const FIELD = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"])';
const OWN_HEIGHT = /(^|[\s:])!?((min|max)-)?(h|size)-/;
const takesFieldHeight = (element: HTMLElement) =>
  element.matches(FIELD) && !OWN_HEIGHT.test(element.className);

/** Wiersz z awatarem 32 px i odstępem 6 px ma 44 px sam z siebie. */
const ROW = ".h-8.w-8, .h-10.w-10";

/** Nazwy kontrolek, które pod palcem zostają mniejsze niż 44 px. */
export function smallTouchTargets(root: ParentNode): string[] {
  return [...root.querySelectorAll<HTMLElement>(CONTROLS)]
    .filter((element) => !element.closest(".pointer-coarse\\:hidden"))
    .filter((element) => !takesFieldHeight(element))
    .filter((element) => !TALL.test(element.className) && !element.querySelector(ROW))
    .map((element) => element.getAttribute("aria-label") || element.textContent || element.tagName);
}
