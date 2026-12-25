// Zdjęcia i dokumenty z wielu wiadomości jako płaskie listy - wspólne źródło dla
// dymka, galerii na cały ekran, panelu bocznego i historii plików.
import { attachmentExpiry, type AttachmentExpiry } from "./attachmentRetention";
import { isImageAttachment, messageAttachments, type ChatAttachment } from "./messageAttachments";
import type { ChatMessage } from "./types";

export type MediaMessage = Pick<
  ChatMessage,
  | "id"
  | "created_at"
  | "kind"
  | "deleted_at"
  | "attachments"
  | "attachment_path"
  | "attachment_name"
  | "attachment_mime"
  | "attachment_size"
  | "attachment_expires_at"
  | "attachment_purged_at"
>;

/**
 * Wiadomości, których pliki nadal istnieją, od najnowszej. `live` to wczytany wątek:
 * wie o nowych, usuniętych i wygasłych, zanim dowie się o nich strona pobrana wcześniej.
 */
export function mergeMediaMessages(
  live: readonly ChatMessage[],
  history: readonly MediaMessage[],
): MediaMessage[] {
  const known = new Set(live.map((message) => message.id));
  return [
    ...live.filter((message) => !message.pending && !message.failed),
    ...history.filter((message) => !known.has(message.id)),
  ]
    .filter(({ kind }) => kind === "image" || kind === "file")
    .filter((message) => !message.deleted_at && !message.attachment_purged_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
}

/** Zdjęcie wskazane w rozmowie: wiadomość i miejsce wśród JEJ zdjęć. */
export interface PhotoTarget {
  readonly messageId: string;
  readonly index: number;
}

export interface MessageMedia {
  readonly photos: readonly ChatAttachment[];
  readonly documents: readonly ChatAttachment[];
  readonly expiry: AttachmentExpiry;
}

/** Pliki jednej wiadomości. Po terminie tracą adres, choćby baza jeszcze go miała. */
export function messageMedia(message: MediaMessage, now: number): MessageMedia {
  const expiry = attachmentExpiry(message, now);
  const files = messageAttachments(message).map((file) =>
    expiry.state === "expired" ? { ...file, path: null } : file,
  );
  return {
    photos: files.filter(isImageAttachment),
    documents: files.filter((file) => !isImageAttachment(file)),
    expiry,
  };
}

export interface MediaItem extends PhotoTarget {
  readonly id: string;
  readonly createdAt: string;
  readonly file: ChatAttachment;
  readonly expiry: AttachmentExpiry;
}

/** Kolejność wiadomości zostaje taka, jaką podał wołający. */
export function conversationMedia(
  messages: readonly MediaMessage[],
  now: number,
): { photos: MediaItem[]; documents: MediaItem[] } {
  const media = { photos: [] as MediaItem[], documents: [] as MediaItem[] };
  for (const message of messages) {
    const { photos, documents, expiry } = messageMedia(message, now);
    const item = (file: ChatAttachment, index: number): MediaItem => ({
      id: `${message.id}:${index}`,
      messageId: message.id,
      index,
      createdAt: message.created_at,
      file,
      expiry,
    });
    media.photos.push(...photos.map(item));
    media.documents.push(...documents.map(item));
  }
  return media;
}

export interface GalleryPhoto extends PhotoTarget {
  readonly path: string;
  readonly name: string;
}

/** Zdjęcia, które da się jeszcze otworzyć. */
export const galleryPhotos = (photos: readonly MediaItem[]): GalleryPhoto[] =>
  photos.flatMap(({ messageId, index, file }) =>
    file.path ? [{ messageId, index, path: file.path, name: file.name }] : [],
  );

/** Miejsce zdjęcia w galerii; `-1`, gdy wiadomość tymczasem zniknęła. */
export const galleryIndex = (
  photos: readonly GalleryPhoto[],
  target: PhotoTarget | null,
): number =>
  target
    ? photos.findIndex(
        (photo) => photo.messageId === target.messageId && photo.index === target.index,
      )
    : -1;
