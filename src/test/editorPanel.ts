// Wspólne narzędzia testów panelu edytora (biblioteka, opcje, struktura).
import { fireEvent, screen } from "@testing-library/react";

/**
 * Atrapa `editor-panel/panelSections`: wszystkie grupy opcji rozwinięte.
 *
 * Test ustawień sprawdza, CO pole zapisuje, a nie czy grupa była zwinięta -
 * bez atrapy każdy musiałby najpierw rozwinąć grupę domyślnie zamkniętą.
 * Samo zwijanie i jego pamięć mają własny test (`PanelSection.test.tsx`).
 */
export function openPanelSectionsStub(): Record<string, unknown> {
  return {
    usePanelSectionOpen: () => true,
    setPanelSectionOpen: () => {},
    resetPanelSections: () => {},
  };
}

/** Wiersz wspólnej listy pozycji (`ItemList`) o danym tytule. */
export function itemRow(title: string | RegExp): HTMLElement {
  const row = screen
    .getAllByRole("button", { name: title })
    .find((button) => button.hasAttribute("aria-expanded"))
    ?.closest("li");
  if (!row) throw new Error(`test: brak pozycji „${String(title)}”`);
  return row;
}

/** Rozwija pozycję: formularz jest w DOM tylko dla otwartej. */
export function openItem(title: string | RegExp): HTMLElement {
  const row = itemRow(title);
  const toggle = row.querySelector('[aria-expanded="false"]');
  if (toggle) fireEvent.click(toggle);
  return row;
}

export function itemAction(
  title: string | RegExp,
  action: "moveUp" | "moveDown" | "duplicate" | "remove",
): void {
  const button = itemRow(title).querySelector(`[data-item-action="${action}"]`);
  if (!button) throw new Error(`test: pozycja „${String(title)}” nie ma przycisku ${action}`);
  fireEvent.click(button);
}

/** Tytuły pozycji po kolei, także zagnieżdżonych. */
export const itemTitles = (): string[] =>
  Array.from(document.querySelectorAll("li button[aria-expanded]"), (b) => b.textContent ?? "");
