// Dopasowanie pisma paska menu (`fitMenuBar`). Układ (siatka z odstępami)
// sprawdza `SiteMenu.test.tsx`, a krok skali - `lib/menus/__tests__/siteMenu.test.ts`;
// tutaj: że pętla na prawdziwych węzłach DOM kończy się paskiem MIESZCZĄCYM SIĘ
// w kolumnie i że poszerzenie kolumny przywraca pełne pismo.
import { describe, expect, it } from "vitest";
import { fitMenuBar } from "@/components/menu/useMenuBarFit";
import { MENU_BAR_MIN_SCALE, MENU_BAR_SCALE_VAR } from "@/lib/menus/siteMenu";

/**
 * Pasek o treści `scalable` px przy skali 1 plus `fixed` px elementów, które
 * nie skalują się z pismem (ikony 14 px) - jak w nagłówku produkcyjnym.
 */
function bar(available: number, scalable: number, fixed: number) {
  const nav = document.createElement("nav");
  const list = document.createElement("ul");
  nav.append(list);
  const scale = () => Number(nav.style.getPropertyValue(MENU_BAR_SCALE_VAR) || 1);
  const needed = () => Math.ceil(scalable * scale() + fixed);
  Object.defineProperty(nav, "clientWidth", { get: () => Math.min(available, needed()) });
  Object.defineProperty(list, "scrollWidth", { get: needed });
  return {
    nav,
    list,
    scale,
    needed,
    resize(next: number) {
      available = next;
    },
  };
}

describe("fitMenuBar", () => {
  it("pasek mieszczący się w kolumnie zostaje w pełnym rozmiarze, bez zmiennej", () => {
    const b = bar(598, 540, 56);
    expect(fitMenuBar(b.nav, b.list)).toBe(1);
    expect(b.nav.style.getPropertyValue(MENU_BAR_SCALE_VAR)).toBe("");
  });

  it("za wąska kolumna: pismo maleje, aż treść się zmieści (mimo ikon stałej wielkości)", () => {
    // Proporcje z nagłówka produkcyjnego przy oknie 1024 px: 568 px na 527 px.
    const b = bar(527, 512, 56);
    const scale = fitMenuBar(b.nav, b.list);
    expect(scale).toBeLessThan(1);
    expect(scale).toBeGreaterThan(0.9);
    expect(b.needed()).toBeLessThanOrEqual(527);
    expect(b.nav.style.getPropertyValue(MENU_BAR_SCALE_VAR)).toBe(String(scale));
  });

  it("poszerzenie kolumny przywraca pełne pismo", () => {
    const b = bar(527, 512, 56);
    fitMenuBar(b.nav, b.list);
    b.resize(812);
    expect(fitMenuBar(b.nav, b.list)).toBe(1);
    expect(b.nav.style.getPropertyValue(MENU_BAR_SCALE_VAR)).toBe("");
  });

  it("skrajnie wąska kolumna zatrzymuje pismo na minimum czytelności", () => {
    const b = bar(150, 512, 56);
    expect(fitMenuBar(b.nav, b.list)).toBe(MENU_BAR_MIN_SCALE);
  });
});
