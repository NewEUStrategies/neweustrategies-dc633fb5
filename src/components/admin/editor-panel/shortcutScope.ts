// Do kogo należy skrót klawiszowy (albo zdarzenie schowka).
//
// Edytory słuchają klawiatury na `window`, więc dostają też klawisze wciśnięte
// w oknie NAD nimi: Delete w oknie wyboru obrazu usuwał zaznaczony widget,
// a Ctrl+Z w edytorze treści widgetu cofał zmiany całej strony pod spodem.

/** Korzeń edytora treści: panel razem z kanwą. */
export const EDITOR_ROOT_ATTR = "data-editor-root";

/** Arkusz z panelem edytora (wąski ekran) - okno dialogowe, ale część edytora. */
export const EDITOR_SHEET_ATTR = "data-editor-sheet";

const POPOVER = "[data-radix-popper-content-wrapper]";
const FIELD = 'input, textarea, select, [contenteditable="true"]';

/**
 * Czy edytor, którego elementem jest `root`, ma obsłużyć ten klawisz.
 *
 * Zdarzenie już obsłużone (`defaultPrevented`) nie należy do nikogo więcej -
 * pole tekstu sformatowanego cofa własną historię i nie może przy okazji cofnąć
 * kroku dokumentu. Pole POZA edytorem (tytuł wpisu, SEO) ma swojego właściciela:
 * Ctrl+Z w tytule nie może cofać treści, a Delete usuwać zaznaczonego elementu.
 */
export function ownsShortcut(event: Event, root: Element | null): boolean {
  if (event.defaultPrevented) return false;
  const target = event.target instanceof Element ? event.target : null;
  const dialog = target?.closest('[role="dialog"], [role="alertdialog"]');
  // Popover (próbnik koloru, menu działań) też ma rolę `dialog`, ale jest
  // częścią panelu, z którego go otwarto.
  const inPopover = !!target?.closest(POPOVER);
  if (dialog && !inPopover) {
    return dialog.hasAttribute(EDITOR_SHEET_ATTR) || (!!root && dialog.contains(root));
  }
  const editor = root?.closest(`[${EDITOR_ROOT_ATTR}]`);
  if (editor && !inPopover && target?.closest(FIELD) && !editor.contains(target)) return false;
  // Otwarte okno wyłącza tło - także wtedy, gdy fokus zgubił się na `body`.
  return !root?.closest('[aria-hidden="true"], [inert]');
}
