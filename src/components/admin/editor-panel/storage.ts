// Zapamiętywanie ustawień panelu w przeglądarce. Zablokowana pamięć (tryb
// prywatny) ani uszkodzony wpis nie mogą wywrócić edytora - zapamiętanie jest
// wygodą, nie warunkiem działania.

export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* patrz nagłówek pliku */
  }
}

/** Mapa `klucz -> true/false`; wszystko inne niż taka mapa daje pustą. */
export function readStoredFlags(key: string): Record<string, boolean> {
  const parsed = parse(readStored(key));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  return Object.fromEntries(
    Object.entries(parsed).filter(
      (entry): entry is [string, boolean] => typeof entry[1] === "boolean",
    ),
  );
}

export function readStoredList(key: string): string[] {
  const parsed = parse(readStored(key));
  return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
}

function parse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}
