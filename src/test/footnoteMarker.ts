// Współdzielony kontrakt markera przypisu globalnego widgetu dla testów.
//
// `processWidgetFootnotes` numeruje przypisy per-widget, a ich noty nie trafiają
// do dokumentowej sekcji końcowej. Marker jest odsyłaczem (fokus i dotyk), ale
// wskazuje sam siebie, a `data-fn-local` wiąże go z dymkiem tego widgetu - `id`
// i `href` dokumentu zderzyłyby go z cudzą notą. Pełny opis: `src/lib/footnotes.ts`.

/** Pełny HTML markera globalnego widgetu o identyfikatorze `widget`. */
export function globalMarker(id: number, widget: string): string {
  const ref = `w-${widget}-fnref-${id}`;
  return `<sup class="fn-ref"><a href="#${ref}" id="${ref}" data-fn="${id}" data-fn-local="${widget}" role="doc-noteref">[${id}]</a></sup>`;
}

/** Liczba markerów przypisu w kawałku HTML. */
export function countMarkers(html: string): number {
  return (html.match(/<sup class="fn-ref">/g) ?? []).length;
}

/** Czy HTML zawiera marker globalnego widgetu o numerze `id`. */
export function hasMarker(html: string, id: number): boolean {
  return new RegExp(`data-fn-local="[^"]+" role="doc-noteref">\\[${id}\\]</a>`).test(html);
}
