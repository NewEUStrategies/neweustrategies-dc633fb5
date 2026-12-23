// Pliki wiadomości w jednym kształcie, niezależnie od tego, czy wiersz pochodzi
// z kolumny `attachments` (paczka do 30 plików), czy z dawnych kolumn
// `attachment_*` (jeden plik).
import type { Json } from "@/integrations/supabase/types";
import type { ChatMessage } from "./types";

export interface ChatAttachment {
  /** `null` po terminie przechowywania - zostaje nazwa i rozmiar. */
  path: string | null;
  name: string;
  mime: string;
  size: number;
  width?: number;
  height?: number;
}

type AttachmentColumns = Pick<
  ChatMessage,
  | "kind"
  | "deleted_at"
  | "attachments"
  | "attachment_path"
  | "attachment_name"
  | "attachment_mime"
  | "attachment_size"
  | "attachment_purged_at"
>;

const positive = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;

function parseItem(item: Json): ChatAttachment | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const width = positive(item.width);
  const height = positive(item.height);
  return {
    path: typeof item.path === "string" ? item.path : null,
    name: typeof item.name === "string" ? item.name : "",
    mime: typeof item.mime === "string" ? item.mime : "",
    size: positive(item.size) ?? 0,
    ...(width && height ? { width, height } : {}),
  };
}

/** Pliki do pokazania w dymku. Głosówki mają własny odtwarzacz i tu ich nie ma. */
export function messageAttachments(message: AttachmentColumns): ChatAttachment[] {
  if (message.deleted_at || (message.kind !== "image" && message.kind !== "file")) return [];
  if (Array.isArray(message.attachments)) {
    return message.attachments.flatMap((item) => parseItem(item) ?? []);
  }
  if (!message.attachment_path && !message.attachment_purged_at) return [];
  return [
    {
      path: message.attachment_path,
      name: message.attachment_name ?? "",
      mime: message.attachment_mime ?? "",
      size: message.attachment_size ?? 0,
    },
  ];
}

export const isImageAttachment = (file: Pick<ChatAttachment, "mime">): boolean =>
  file.mime.startsWith("image/");

/** Kształt kolumny `messages.attachments` - baza przyjmuje dokładnie te pola. */
export function toAttachmentsColumn(files: ReadonlyArray<ChatAttachment>): Json {
  return files.map(({ path, name, mime, size, width, height }) => ({
    path,
    name,
    mime,
    size,
    ...(width && height ? { width, height } : {}),
  }));
}
