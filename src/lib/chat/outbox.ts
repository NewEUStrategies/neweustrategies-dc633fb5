// Pliki w drodze. Dymek pojawia się od razu (z lokalnym podglądem), a wysyłka
// trwa pod nim: ten moduł trzyma pliki, postęp i możliwość przerwania.
//
// Stan żyje w pamięci karty, poza Reactem i poza cache zapytań: `File` nie da
// się zapisać w localStorage, a postęp zmienia się wiele razy na sekundę
// i odświeżałby całą listę wiadomości. Wgrane pliki pamiętają ścieżkę, więc
// ponowienie wysyła tylko brakujące.
import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { attachmentStoragePath, putAttachment } from "./attachments";
import type { ChatAttachment } from "./messageAttachments";

export interface OutgoingFile {
  id: string;
  file: File;
  /** Nazwa pokazywana rozmówcy (oryginalna, z polskimi znakami). */
  name: string;
  /** Adres `blob:` podglądu; `null` dla dokumentów. */
  previewUrl: string | null;
  width?: number;
  height?: number;
}

interface OutgoingHandlers {
  /** Zdejmuje dymek od razu: wysyłka wstrzymana bez sieci sama by go nie zdjęła. */
  onCancel?: () => void;
  /** Karta się zamyka, a pliki giną razem z nią - ostatnia chwila na uratowanie podpisu. */
  onPageClose?: () => void;
}

interface Entry extends OutgoingHandlers {
  files: readonly OutgoingFile[];
  uploaded: Map<string, ChatAttachment>;
  loaded: Map<string, number>;
  controller: AbortController;
  cancelled: boolean;
  reserved: boolean;
}

const PARALLEL_UPLOADS = 3;
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
const notify = (): void => listeners.forEach((listener) => listener());

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// Przeglądarka sama pyta, czy zamknąć kartę, dopóki czeka choć jedna paczka.
const askBeforeClose = (event: BeforeUnloadEvent): void => event.preventDefault();
const onPageClose = (event: PageTransitionEvent): void => {
  // Strona odłożona do pamięci „wstecz" może wrócić razem z plikami.
  if (event.persisted) return;
  for (const entry of entries.values()) if (!entry.cancelled) entry.onPageClose?.();
};

/** Nasłuch tylko na czas wysyłki: stały psuje w części przeglądarek powrót „wstecz". */
function syncCloseGuard(): void {
  if ([...entries.values()].some((entry) => !entry.cancelled)) {
    window.addEventListener("beforeunload", askBeforeClose);
    window.addEventListener("pagehide", onPageClose);
  } else {
    window.removeEventListener("beforeunload", askBeforeClose);
    window.removeEventListener("pagehide", onPageClose);
  }
}

export function stashOutgoing(
  messageId: string,
  files: readonly OutgoingFile[],
  handlers: OutgoingHandlers = {},
): void {
  entries.set(messageId, {
    ...handlers,
    files,
    uploaded: new Map(),
    loaded: new Map(),
    controller: new AbortController(),
    cancelled: false,
    reserved: false,
  });
  syncCloseGuard();
  notify();
}

export const hasOutgoing = (messageId: string): boolean => entries.has(messageId);
export const wasCancelled = (messageId: string): boolean =>
  entries.get(messageId)?.cancelled ?? false;

/** Podgląd paczki do dymka, zanim pliki trafią do magazynu. */
export function outgoingAttachments(messageId: string): ChatAttachment[] {
  return (entries.get(messageId)?.files ?? []).map((item) => ({
    path: item.previewUrl,
    name: item.name,
    mime: item.file.type,
    size: item.file.size,
    ...(item.width && item.height ? { width: item.width, height: item.height } : {}),
  }));
}

/** Wgrywa brakujące pliki paczki i oddaje komplet w kolejności wyboru. */
export async function uploadOutgoing(
  messageId: string,
  target: { tenantId: string; conversationId: string; userId: string },
): Promise<ChatAttachment[]> {
  const entry = entries.get(messageId);
  if (!entry) throw new Error("chat-attachment:lost");
  // Przerwana bez sieci: wysyłka rusza dopiero teraz i ma się na tym skończyć.
  if (entry.cancelled) throw new Error("chat-attachment:aborted");
  if (entry.controller.signal.aborted) entry.controller = new AbortController();
  const { signal } = entry.controller;

  if (!entry.reserved) {
    const { error } = await supabase.rpc("chat_reserve_upload", {
      p_files: entry.files.length,
      p_bytes: entry.files.reduce((sum, item) => sum + item.file.size, 0),
    });
    if (error) throw error;
    entry.reserved = true;
  }

  const queue = entry.files.filter((item) => !entry.uploaded.has(item.id));
  const worker = async (): Promise<void> => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const current = item;
      const path = attachmentStoragePath({ ...target, fileName: current.file.name });
      await putAttachment(path, current.file, {
        signal,
        onProgress: (bytes) => {
          entry.loaded.set(current.id, bytes);
          notify();
        },
      });
      entry.loaded.set(current.id, current.file.size);
      entry.uploaded.set(current.id, {
        path,
        name: current.name,
        mime: current.file.type,
        size: current.file.size,
        ...(current.width && current.height
          ? { width: current.width, height: current.height }
          : {}),
      });
      notify();
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(PARALLEL_UPLOADS, queue.length) }, worker));
  } catch (error) {
    // Jeden błąd zatrzymuje resztę paczki: i tak nie da się jej wysłać w całości.
    entry.controller.abort();
    throw error;
  }
  return entry.files.flatMap((item) => entry.uploaded.get(item.id) ?? []);
}

/** Pary „ścieżka w magazynie - lokalny podgląd", żeby zdjęcie nie mrugnęło po wysłaniu. */
export function outgoingPreviews(messageId: string): Array<[path: string, url: string]> {
  const entry = entries.get(messageId);
  return (entry?.files ?? []).flatMap((item) => {
    const path = entry?.uploaded.get(item.id)?.path;
    return path && item.previewUrl ? [[path, item.previewUrl] as [string, string]] : [];
  });
}

/** Przerwanie przez użytkownika: wiadomość znika, zamiast czekać na ponowienie. */
export function cancelOutgoing(messageId: string): void {
  const entry = entries.get(messageId);
  if (!entry) return;
  entry.cancelled = true;
  entry.controller.abort();
  syncCloseGuard();
  entry.onCancel?.();
}

/** Zapomina paczkę. Podglądy zwalnia od razu albo, po wysłaniu, z opóźnieniem. */
export function dropOutgoing(messageId: string, revokeAfterMs = 0): void {
  const entry = entries.get(messageId);
  if (!entry) return;
  entries.delete(messageId);
  syncCloseGuard();
  const revoke = (): void =>
    entry.files.forEach((item) => item.previewUrl && URL.revokeObjectURL(item.previewUrl));
  if (revokeAfterMs > 0) setTimeout(revoke, revokeAfterMs);
  else revoke();
  notify();
}

/** Wylogowanie: nic z cudzej sesji nie zostaje w pamięci karty. */
export function clearOutbox(): void {
  for (const id of [...entries.keys()]) {
    cancelOutgoing(id);
    dropOutgoing(id);
  }
}

function progressOf(messageId: string): number | null {
  const entry = entries.get(messageId);
  if (!entry) return null;
  const total = entry.files.reduce((sum, item) => sum + item.file.size, 0);
  const loaded = entry.files.reduce((sum, item) => sum + (entry.loaded.get(item.id) ?? 0), 0);
  return total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
}

/** Postęp całej paczki w procentach; `null`, gdy wiadomość nie wysyła plików. */
export function useOutgoingProgress(messageId: string): number | null {
  return useSyncExternalStore(
    subscribe,
    () => progressOf(messageId),
    () => null,
  );
}
