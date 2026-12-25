// Usuwanie plików czatu z magazynu - strona wykonawcza.
//
// Baza decyduje CO skasować i wypełnia `chat_attachment_gc_queue`: pliki
// cofniętych i usuniętych wiadomości, pliki po terminie przechowywania
// (`chat_expire_attachments`) oraz wgrane i nigdy niewysłane. Bajty kasuje tylko
// API magazynu - DELETE z `storage.objects` zostawiłby je w magazynie na zawsze.
//
// Przebieg jest wznawialny: `chat_attachment_gc_claim` rezerwuje pozycje na
// 10 minut i liczy próby, więc przerwana partia wraca w kolejnym przebiegu.
import type { supabaseAdmin } from "@/integrations/supabase/client.server";

type Admin = typeof supabaseAdmin;

const CHAT_BUCKET = "chat-attachments";
/** Tyle ścieżek na raz rezerwuje kolejka i przyjmuje jedno `remove()`. */
const BATCH_SIZE = 100;
const SCAN_LIMIT = 200;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** `{najemca}/{rozmowa}/{nadawca}/{plik}` - dokładnie cztery człony. */
const ATTACHMENT_PATH = new RegExp(`^${UUID}/${UUID}/${UUID}/[^/]+$`, "i");

/** Ścieżka spoza tego kształtu nie pochodzi z czatu, więc jej nie kasujemy. */
export function isChatAttachmentPath(path: string): boolean {
  return ATTACHMENT_PATH.test(path) && !/\/\.{1,2}$/.test(path);
}

export interface ChatAttachmentGcResult {
  /** Pozycje pobrane z kolejki w tym przebiegu. */
  claimed: number;
  /** Pliki, których nie ma już w magazynie. */
  deleted: number;
  /** Pozycje oddane kolejce po błędzie magazynu. */
  failed: number;
  /** Ścieżki odrzucone, bo nie są plikami czatu. */
  rejected: number;
  /** Porzucone pliki dopisane do kolejki na kolejny przebieg. */
  orphansQueued: number;
}

export async function runChatAttachmentGc(
  admin: Admin,
  { deadlineAt }: { deadlineAt: number },
): Promise<ChatAttachmentGcResult> {
  const result: ChatAttachmentGcResult = {
    claimed: 0,
    deleted: 0,
    failed: 0,
    rejected: 0,
    orphansQueued: 0,
  };

  const settle = async (paths: string[], failure?: string): Promise<void> => {
    if (paths.length === 0) return;
    const { error } = await admin.rpc("chat_attachment_gc_settle", {
      p_paths: paths,
      p_error: failure,
    });
    if (error) throw new Error(`chat_attachment_gc_settle: ${error.message}`);
  };

  while (Date.now() < deadlineAt) {
    const { data, error } = await admin.rpc("chat_attachment_gc_claim", { p_limit: BATCH_SIZE });
    if (error) throw new Error(`chat_attachment_gc_claim: ${error.message}`);
    const claimed = data ?? [];
    result.claimed += claimed.length;

    const paths = claimed.filter(isChatAttachmentPath);
    const rejected = claimed.filter((path) => !isChatAttachmentPath(path));
    await settle(rejected, "path is not a chat attachment");
    result.rejected += rejected.length;

    if (paths.length > 0) {
      const { error: removeError } = await admin.storage.from(CHAT_BUCKET).remove(paths);
      // Plik, którego magazyn nie zna, nie jest błędem: `remove()` go pomija,
      // a pozycja schodzi z kolejki razem z resztą partii.
      await settle(paths, removeError ? removeError.message || "storage error" : undefined);
      if (removeError) {
        result.failed += paths.length;
        // Magazyn odmówił całej partii. Następna skończyłaby tak samo i tylko
        // zużyła próby kolejnych plików.
        break;
      }
      result.deleted += paths.length;
    }
    if (claimed.length < BATCH_SIZE) break;
  }

  const { data: orphans, error: scanError } = await admin.rpc("chat_attachment_gc_scan", {
    p_limit: SCAN_LIMIT,
  });
  if (scanError) throw new Error(`chat_attachment_gc_scan: ${scanError.message}`);
  result.orphansQueued = orphans ?? 0;

  return result;
}
