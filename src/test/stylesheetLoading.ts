// Wczytywanie arkuszy z `<link>` w teście.
//
// happy-dom domyślnie zgłasza błąd dla KAŻDEGO arkusza, także z adresem `data:`, a React odrzuca
// wtedy obietnicę arkusza bez obsługi i cały przebieg kończy się „Unhandled Rejection".
import { afterAll, beforeAll } from "vitest";

/** Ustawienia przeglądarki happy-dom; brak kontrolera ma dać czytelny błąd, nie ciszę. */
function settings(): object {
  const api: unknown = Reflect.get(window, "happyDOM");
  const found: unknown = typeof api === "object" && api ? Reflect.get(api, "settings") : null;
  if (typeof found !== "object" || !found) throw new Error("brak `happyDOM.settings`");
  return found;
}

/** Włącza wczytywanie arkuszy na czas pliku testowego. */
export function loadStylesheets(): void {
  const before: unknown = Reflect.get(settings(), "enableCSSFileLoading");
  beforeAll(() => void Reflect.set(settings(), "enableCSSFileLoading", true));
  afterAll(() => void Reflect.set(settings(), "enableCSSFileLoading", before));
}
