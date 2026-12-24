// Opcje ankiety - wspólne dla karty publicznej (community) i bloku treści.
/** Podpis jednej odpowiedzi w obu językach - indeks w tablicy to `option_idx` głosu. */
export interface PollOption {
  pl: string;
  en: string;
}

/**
 * Opcje z kolumny `polls.options`. Panel zapisuje `label_pl`/`label_en`, a karta
 * czytała `pl`/`en`, więc każda odpowiedź na stronie publicznej była bez podpisu.
 * Pozycji nie wolno pominąć: numer opcji jest treścią głosu.
 */
export function parsePollOptions(raw: unknown): PollOption[] {
  if (!Array.isArray(raw)) return [];
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return raw.map((entry) => {
    const option = (entry ?? {}) as Record<string, unknown>;
    return {
      pl: text(option.label_pl) || text(option.pl),
      en: text(option.label_en) || text(option.en),
    };
  });
}
