// Wspólne narzędzia testów panelu edytora (biblioteka, opcje, struktura).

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
