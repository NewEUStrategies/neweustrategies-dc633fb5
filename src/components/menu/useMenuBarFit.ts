// Dopasowanie pisma paska menu desktopowego do kolumny nagłówka.
//
// Pasek ma JEDEN wiersz (patrz „Pasek menu desktopowego" w lib/menus/siteMenu.ts).
// Odstępy między pozycjami zwęża sam CSS; ten hak wkracza dopiero wtedy, gdy
// treść nie mieści się nawet przy zerowych odstępach - wtedy zmniejsza pismo
// przez `--site-menu-scale` na `<nav>`, dokładnie o tyle, ile trzeba.
//
// DLACZEGO POMIAR, A NIE STAŁA. Etykiety menu edytuje redakcja, a krój pisma
// pochodzi z ustawień motywu - szerokości treści nie da się przewidzieć z kodu.
// Pomiar biegnie w efekcie layoutowym i w wywołaniu `ResizeObserver`, czyli
// PRZED malowaniem klatki: czytelnik nie widzi stanu sprzed korekty.
import { useIsomorphicLayoutEffect } from "@/lib/react/useIsomorphicLayoutEffect";
import { MENU_BAR_SCALE_VAR, nextMenuBarScale } from "@/lib/menus/siteMenu";

/**
 * Najwięcej kroków jednego dopasowania. Pierwszy krok trafia z dokładnością do
 * elementów o stałym rozmiarze (ikony 14 px, odstęp etykiety od strzałki),
 * kolejne domykają resztę. Pomiar na nagłówku produkcyjnym (PL/EN, okna
 * 1024-1920 px) zbiegał się w najwyżej trzech krokach; czwarty jest zapasem
 * na zaokrąglenia subpikselowe `clientWidth`/`scrollWidth`.
 */
const FIT_PASSES = 4;

/**
 * Ustawia na `nav` skalę pisma, przy której lista mieści się w kolumnie, i ją
 * zwraca. Zaczyna zawsze od skali 1, więc poszerzenie kolumny przywraca pełny
 * rozmiar pisma.
 *
 * Wymaga układu z `.site-menu-nav` / `.site-menu-bar`: `nav` jest przycięty do
 * kolumny (`max-width: 100%`), więc jego `clientWidth` to miejsce dostępne,
 * a `scrollWidth` listy - miejsce potrzebne przy zerowych odstępach.
 */
export function fitMenuBar(nav: HTMLElement, list: HTMLElement): number {
  nav.style.removeProperty(MENU_BAR_SCALE_VAR);
  let scale = 1;
  for (let pass = 0; pass < FIT_PASSES; pass++) {
    const next = nextMenuBarScale(scale, nav.clientWidth, list.scrollWidth);
    if (next === null) break;
    scale = next;
    nav.style.setProperty(MENU_BAR_SCALE_VAR, String(scale));
  }
  return scale;
}

/**
 * Utrzymuje dopasowanie paska: po montażu, przy zmianie szerokości kolumny
 * (`ResizeObserver` na `nav` i jego rodzicu), po doczytaniu fontów i przy
 * zmianie listy pozycji (`layoutKey`).
 *
 * Rodzic jest obserwowany, bo przy pomniejszonym piśmie sam `nav` nie musi
 * zmienić rozmiaru, gdy kolumna się POSZERZA - a wtedy trzeba wrócić do skali 1.
 */
export function useMenuBarFit(
  navRef: { readonly current: HTMLElement | null },
  listRef: { readonly current: HTMLElement | null },
  layoutKey: string,
): void {
  useIsomorphicLayoutEffect(() => {
    const nav = navRef.current;
    const list = listRef.current;
    if (!nav || !list) return;
    const fit = () => {
      fitMenuBar(nav, list);
    };
    fit();

    let alive = true;
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    // Fallback fontu ma inne szerokości niż krój docelowy - po jego wczytaniu
    // pasek mierzy się jeszcze raz.
    fonts?.ready?.then(() => {
      if (alive) fit();
    });
    fonts?.addEventListener?.("loadingdone", fit);

    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    observer?.observe(nav);
    if (nav.parentElement) observer?.observe(nav.parentElement);

    return () => {
      alive = false;
      observer?.disconnect();
      fonts?.removeEventListener?.("loadingdone", fit);
    };
  }, [layoutKey]);
}
