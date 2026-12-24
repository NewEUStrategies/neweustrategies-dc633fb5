// Tiny emoji helpers used by eagerly-loaded chat UI (message bubbles).
// Kept SEPARATE from emoji.ts on purpose: that module carries the ~20 KB
// picker dataset, and any eager import of it would anchor the dataset into
// the main chat chunk, defeating the lazy EmojiPicker split.

/** Messenger-style quick reaction bar. */
export const QUICK_REACTIONS: ReadonlyArray<string> = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

// Jedna emotka: flaga, cyfra w klawiszu albo znak z odcieniem skóry i złożeniami.
const EMOJI =
  /\p{RI}\p{RI}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{EMod})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{EMod})?)*/gu;

/** Dłuższy ciąg to już obrazek z emotek, nie reakcja - zostaje w zwykłym dymku. */
const MAX_ENLARGED = 12;

/** Ile emotek ma wiadomość złożona wyłącznie z nich; `0` przy każdej innej. */
export function emojiOnlyCount(text: string): number {
  const count = text.match(EMOJI)?.length ?? 0;
  if (count === 0 || count > MAX_ENLARGED) return 0;
  return text.replace(EMOJI, "").trim() === "" ? count : 0;
}
