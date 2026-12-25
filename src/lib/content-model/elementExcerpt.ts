// Fragment treści elementu - odróżnia w panelu dziesięć widgetów „Tekst" albo
// pięć „Nagłówków". Działa na swobodnym JSON-ie treści, więc nie zna żadnego
// z silników; elementy bez własnego tekstu dają pusty napis.

/** Pola z tekstem widocznym na stronie, od najbardziej opisowego. */
const TEXT_FIELDS = [
  "title",
  "heading",
  "text",
  "label",
  "name",
  "html",
  "quote",
  "content",
  "question",
  "caption",
  "alt",
] as const;

const ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&amp;": "&",
};

function toPlainText(value: string): string {
  return value
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/&(?:nbsp|lt|gt|quot|#39|amp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, " ")
    .trim();
}

export function elementExcerpt(
  content: Readonly<Record<string, unknown>> | null | undefined,
  lang: "pl" | "en",
  max = 60,
): string {
  if (!content) return "";
  for (const field of TEXT_FIELDS) {
    const value = content[`${field}_${lang}`] ?? content[field];
    if (typeof value !== "string") continue;
    const text = toPlainText(value);
    // Sama kreska albo cudzysłów (szablon pustego cytatu) niczego nie nazywa.
    if (/[\p{L}\p{N}]/u.test(text))
      return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
  }
  return "";
}
