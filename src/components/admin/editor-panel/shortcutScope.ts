// Do kogo należy skrót klawiszowy.
//
// Edytory słuchają klawiatury na `window`, więc dostają też klawisze wciśnięte
// w oknie NAD nimi: Delete w oknie wyboru obrazu usuwał zaznaczony widget,
// a Ctrl+Z w edytorze treści widgetu cofał zmiany całej strony pod spodem.

/** Arkusz z panelem edytora (wąski ekran) - okno dialogowe, ale część edytora. */
export const EDITOR_SHEET_ATTR = "data-editor-sheet";

/**
 * Czy edytor, którego elementem jest `root`, ma obsłużyć ten klawisz.
 *
 * Zdarzenie już obsłużone (`defaultPrevented`) nie należy do nikogo więcej -
 * pole tekstu sformatowanego cofa własną historię i nie może przy okazji cofnąć
 * kroku dokumentu.
 */
export function ownsShortcut(event: KeyboardEvent, root: Element | null): boolean {
  if (event.defaultPrevented) return false;
  const target = event.target instanceof Element ? event.target : null;
  const dialog = target?.closest('[role="dialog"], [role="alertdialog"]');
  // Popover (próbnik koloru, menu działań) też ma rolę `dialog`, ale jest
  // częścią panelu, z którego go otwarto.
  if (dialog && !dialog.closest("[data-radix-popper-content-wrapper]")) {
    return dialog.hasAttribute(EDITOR_SHEET_ATTR) || (!!root && dialog.contains(root));
  }
  // Otwarte okno wyłącza tło - także wtedy, gdy fokus zgubił się na `body`.
  return !root?.closest('[aria-hidden="true"], [inert]');
}
