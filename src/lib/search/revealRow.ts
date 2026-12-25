/**
 * Przewija samą listę podpowiedzi (`data-search-results`), aż wskazany wiersz widać w całości.
 * `scrollIntoView` ruszało przy okazji całą stronę, gdy pole stoi w przyklejonym nagłówku.
 */
export function revealRow(id: string): void {
  const row = document.getElementById(id);
  const list = row?.closest("[data-search-results]");
  if (!row || !list) return;
  const { top, bottom } = row.getBoundingClientRect();
  const view = list.getBoundingClientRect();
  const floor = Math.min(view.bottom, window.innerHeight);
  if (top < view.top) list.scrollTop -= view.top - top;
  else if (bottom > floor) list.scrollTop += bottom - floor;
}
