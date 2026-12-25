// Podgląd ostatniej wiadomości na liście rozmów.
import type { ConversationRow } from "./types";

/**
 * Rozmowa bez śladu wiadomości, której czytelnik już nie zobaczy w wątku:
 * starszej niż jego „wyczyść historię" albo po czasie znikania. Data zostaje,
 * bo wyznacza kolejność listy.
 */
export function withVisiblePreview<
  T extends Pick<
    ConversationRow,
    | "last_message_at"
    | "last_message_kind"
    | "last_message_preview"
    | "last_message_sender"
    | "message_ttl_seconds"
  >,
>(conversation: T, clearedBefore: string | null, now: number): T {
  if (!conversation.last_message_at) return conversation;
  const sentAt = Date.parse(conversation.last_message_at);
  const cleared = !!clearedBefore && sentAt < Date.parse(clearedBefore);
  const ttl = conversation.message_ttl_seconds;
  const expired = !!ttl && sentAt + ttl * 1000 <= now;
  if (!cleared && !expired) return conversation;
  return {
    ...conversation,
    last_message_kind: null,
    last_message_preview: null,
    last_message_sender: null,
  };
}

const PHOTO_FILE_NAME = /^.+\.(?:jpe?g|png|webp|gif|avif|hei[cf])( \+\d+)?$/i;

/**
 * Tekst listy dla wiadomości z plikami: podpis albo nazwa pliku z liczbą
 * pozostałych („umowa.pdf +2"). Nazwa zdjęcia z aparatu nic nie mówi, więc
 * zastępuje ją etykieta.
 */
export function attachmentPreview(
  kind: "image" | "file",
  preview: string | null,
  label: string,
): string {
  const text = preview?.trim();
  if (!text) return label;
  if (kind === "file") return text;
  const photo = PHOTO_FILE_NAME.exec(text);
  return photo ? `${label}${photo[1] ?? ""}` : text;
}
