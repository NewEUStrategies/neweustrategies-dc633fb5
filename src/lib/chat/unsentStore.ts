// Kopia wiadomości, które nie dostały jeszcze potwierdzenia z serwera.
//
// Pole czyści się w chwili wysyłki, więc do odpowiedzi serwera treść żyje tylko
// w pamięci karty: przeładowanie po nieudanej wysyłce kasowało ją bez śladu.
// Zapis zdejmuje potwierdzenie albo „Odrzuć"; wiersz ma to samo id, co w bazie,
// więc kopię wiadomości, która jednak doszła, rozpoznaje pierwszy odczyt historii.
//
// Osobno od szkiców: szkic wraca do pola, a ta wiadomość do wątku z „Wyślij ponownie".
import type { ChatMessage } from "./types";

const MAX_MESSAGES = 50;
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

const storageKey = (uid: string): string => `nes.chat.unsent.${uid}`;

function isStoredMessage(value: unknown, uid: string): value is ChatMessage {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<Record<keyof ChatMessage, unknown>>;
  return (
    typeof row.id === "string" &&
    typeof row.conversation_id === "string" &&
    typeof row.kind === "string" &&
    typeof row.created_at === "string" &&
    row.sender_id === uid
  );
}

function read(uid: string): ChatMessage[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(uid)) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    const oldest = Date.now() - MAX_AGE_MS;
    return parsed.filter(
      (row): row is ChatMessage =>
        isStoredMessage(row, uid) && !(Date.parse(row.created_at) < oldest),
    );
  } catch {
    return [];
  }
}

function write(uid: string, rows: readonly ChatMessage[]): void {
  try {
    if (rows.length === 0) localStorage.removeItem(storageKey(uid));
    else localStorage.setItem(storageKey(uid), JSON.stringify(rows.slice(-MAX_MESSAGES)));
  } catch {
    // Brak miejsca albo tryb prywatny: zostaje kopia w pamięci karty.
  }
}

export function storeUnsent(uid: string, message: ChatMessage): void {
  write(uid, [...read(uid).filter((row) => row.id !== message.id), message]);
}

export function forgetUnsent(uid: string, isDone: (id: string) => boolean): void {
  const rows = read(uid);
  const left = rows.filter((row) => !isDone(row.id));
  if (left.length < rows.length) write(uid, left);
}

/** Wylogowanie: treść niewysłanych wiadomości nie zostaje na urządzeniu. */
export function clearUnsent(uid: string): void {
  write(uid, []);
}

/** Wiadomości tej rozmowy bez potwierdzenia, gotowe do ponowienia. */
export function storedUnsent(uid: string, conversationId: string): ChatMessage[] {
  return read(uid)
    .filter((row) => row.conversation_id === conversationId)
    .map((row) => ({ ...row, pending: false, failed: true }));
}
