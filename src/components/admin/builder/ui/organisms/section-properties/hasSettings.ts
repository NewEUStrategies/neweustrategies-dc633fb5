/**
 * Czy w grupie ustawień zapisano cokolwiek - znacznik „zmienione" na zwiniętej
 * grupie opcji. Pusty obiekt zostaje po cofnięciu ostatniej zmiany, a `none` to
 * jawny brak efektu, więc żadne z nich nie liczy się jako ustawienie.
 */
export function hasSettings(group: object | undefined): boolean {
  return (
    !!group &&
    Object.values(group).some((value) => value !== undefined && value !== "" && value !== "none")
  );
}
