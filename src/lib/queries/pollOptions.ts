// Baza pilnuje tylko liczby odpowiedzi, a zapisują je trzy miejsca, każde
// w swoim kształcie: panel administratora jako `label_pl`/`label_en`, wątek
// klubu jako sam tekst (jeden dla obu języków), starsze ankiety jako `pl`/`en`.
export interface PollOption {
  pl: string;
  en: string;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** Nigdy nie pomija pozycji: głos to numer odpowiedzi na liście. */
export function parsePollOptions(raw: unknown): PollOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item: unknown) => {
    if (typeof item === "string") return { pl: item, en: item };
    const option = (item ?? {}) as Record<string, unknown>;
    return {
      pl: text(option.label_pl) || text(option.pl),
      en: text(option.label_en) || text(option.en),
    };
  });
}
