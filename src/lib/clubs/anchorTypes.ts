// Kotwice wątku klubowego i parametry adresu, którymi artykuł podpowiada
// formularzowi nowego wątku materiał do omówienia.
//
// Osobny moduł BEZ ŻADNYCH IMPORTÓW: czyta go `validateSearch` trasy
// `/club/$clubSlug/new`, a `validateSearch` zostaje w shellu trasy, czyli
// w chunku wejściowym każdego czytelnika (ten sam powód, co `threadKinds.ts`).
// `types.ts` re-eksportuje obie nazwy kotwic, więc reszta modułu importuje
// jak dotąd.

/** Rodzaje kotwic dopuszczane przez CHECK na `club_threads.anchor_type`. */
export const CLUB_ANCHOR_TYPES = [
  "eu_policy_item",
  "post",
  "event",
  "research_program",
  "club_thread",
] as const;
export type ClubAnchorType = (typeof CLUB_ANCHOR_TYPES)[number];

/**
 * Najdłuższy tytuł podpowiadany z adresu. Ta sama liczba, co
 * `CLUB_THREAD_TITLE_MAX`, ale zapisana tutaj: import `newThreadForm.ts`
 * wciągnąłby reguły kompozytora do chunku wejściowego. Zgodności pilnuje test.
 */
export const THREAD_PREFILL_TITLE_MAX = 200;

export interface ThreadPrefillSearch {
  anchorType?: ClubAnchorType;
  anchorId?: string;
  title?: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Tytuł gotowy do adresu i do pola: przycięty z brzegów i skrócony do limitu.
 * Skrócenie dotyczy PODPOWIEDZI, którą autor zaraz może zmienić, a nie tekstu,
 * który ktoś napisał. Pusty wynik znaczy „bez podpowiedzi".
 */
export function threadPrefillTitle(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const cut = value
    .trim()
    .slice(0, THREAD_PREFILL_TITLE_MAX)
    // Cięcie w środku pary zastępczej (emoji na granicy limitu) zostawiłoby
    // połówkę znaku, której nie da się zapisać w adresie.
    .replace(/[\uD800-\uDBFF]$/, "")
    .trimEnd();
  return cut === "" ? undefined : cut;
}

/**
 * Parametry podpowiedzi z adresu. Adres jest wejściem użytkownika, więc błędna
 * wartość znika zamiast wywracać formularz. Kotwica jest PARĄ: baza przyjmuje
 * rodzaj i identyfikator razem albo wcale.
 *
 * Wynik ma zawsze wszystkie trzy klucze, także puste: router dokleja wynik
 * `validateSearch` do SUROWYCH parametrów, więc pominięty klucz przepuściłby
 * do komponentu dokładnie tę wartość, którą tutaj odrzucamy.
 */
export function parseThreadPrefill(search: Record<string, unknown>): ThreadPrefillSearch {
  const anchorType = CLUB_ANCHOR_TYPES.find((type) => type === search["anchorType"]);
  const rawId = search["anchorId"];
  const anchorId = typeof rawId === "string" && UUID_PATTERN.test(rawId) ? rawId : undefined;
  const complete = anchorType !== undefined && anchorId !== undefined;
  return {
    anchorType: complete ? anchorType : undefined,
    anchorId: complete ? anchorId : undefined,
    title: threadPrefillTitle(search["title"]),
  };
}
