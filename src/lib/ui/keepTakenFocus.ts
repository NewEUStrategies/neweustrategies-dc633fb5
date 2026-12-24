/**
 * `onCloseAutoFocus` dla menu: działanie z menu mogło już przenieść ognisko - do pola
 * wiadomości, wyszukiwarki albo okna - zanim menu dokończyło znikanie. Oddanie go
 * wtedy przyciskowi, który menu otworzył, gubiłoby wpisywany tekst.
 */
export function keepTakenFocus(event: Event): void {
  if (document.activeElement !== document.body) event.preventDefault();
}
