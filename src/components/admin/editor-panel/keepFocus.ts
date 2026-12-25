/**
 * Wołane tuż PRZED przestawieniem elementu na liście. React przenosi wtedy węzeł
 * w DOM, a przeglądarka zabiera przenoszonemu węzłowi fokus - drugie
 * Alt+strzałka nie miałoby już czego przesuwać, a karetka znikała z tekstu.
 */
export function keepFocusAfterMove(): void {
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement) || focused === document.body) return;
  requestAnimationFrame(() => {
    if (focused.isConnected && document.activeElement === document.body) {
      focused.focus({ preventScroll: true });
    }
  });
}
