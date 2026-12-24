// Automatyczne oznaczanie otwartej rozmowy jako przeczytanej.
//
// Decyduje LICZNIK, nie autor ostatniej wiadomości: odpowiedź wysłana z innego
// urządzenia albo wiadomość, która zdążyła zniknąć, zostawiała odznakę, której
// nie dało się zgasić. Warunki są trzy: wątek jest wczytany, karta widoczna,
// a użytkownik nie wyłączył tego w ustawieniach (`auto_mark_on_open`).
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

function subscribeVisibility(callback: () => void): () => void {
  document.addEventListener("visibilitychange", callback);
  return () => document.removeEventListener("visibilitychange", callback);
}
const getDocumentVisible = (): boolean => document.visibilityState === "visible";
const getDocumentVisibleServer = (): boolean => false;

/** Czy karta przeglądarki jest widoczna - reaktywnie, dla dowolnej powierzchni. */
export function useDocumentVisible(): boolean {
  return useSyncExternalStore(subscribeVisibility, getDocumentVisible, getDocumentVisibleServer);
}

export interface AutoMarkReadParams {
  readonly conversationId: string;
  readonly myUserId: string | undefined;
  /** Najnowsza wiadomość wątku; brak = historia pusta albo jeszcze nieczytana. */
  readonly lastMessage: { readonly id: string } | undefined;
  /** Historia wczytana, nawet jeśli pusta (wszystko zniknęło albo wyczyszczone). */
  readonly historyLoaded?: boolean;
  readonly unreadCount: number;
  /** Preferencja `auto_mark_on_open` - wyłączona zostawia licznik do ręcznego oznaczenia. */
  readonly enabled: boolean;
  /** `mutate` z `useMarkConversationRead`. */
  readonly markRead: (
    conversationId: string,
    options: { onSuccess: () => void; onError: () => void },
  ) => void;
}

/** Druga próba po 2 s, każda następna po dwa razy dłuższej przerwie, najwyżej minucie. */
export const markRetryDelay = (failures: number): number =>
  Math.min(2000 * 2 ** (failures - 1), 60_000);

export function useAutoMarkRead(params: AutoMarkReadParams): void {
  const { conversationId, myUserId, lastMessage, unreadCount, enabled, markRead } = params;
  const visible = useDocumentVisible();
  const loaded = lastMessage !== undefined || params.historyLoaded === true;
  // Jedno oznaczenie na wiadomość: `unreadCount` zmienia się przy każdym
  // odświeżeniu listy, a zbędne wywołanie to też zbędny sygnał dla rozmówcy.
  const target = `${conversationId}:${lastMessage?.id ?? ""}`;
  const markedRef = useRef<string | null>(null);
  const markReadRef = useRef(markRead);
  markReadRef.current = markRead;
  const [failures, setFailures] = useState(0);
  const [attempt, setAttempt] = useState(0);

  const due = !!myUserId && loaded && visible && enabled && unreadCount > 0;
  useEffect(() => {
    if (!due || markedRef.current === target) return;
    markedRef.current = target;
    markReadRef.current(conversationId, {
      onSuccess: () => setFailures(0),
      onError: () => {
        if (markedRef.current === target) markedRef.current = null;
        setFailures((count) => count + 1);
      },
    });
  }, [due, target, conversationId, attempt]);

  // Po nieudanym zapisie nic innego nie obudziłoby efektu wyżej: licznik stoi,
  // wiadomość ta sama. Budzi go czas, powrót do okna albo powrót sieci.
  useEffect(() => {
    if (failures === 0) return;
    const again = () => setAttempt((count) => count + 1);
    const timer = setTimeout(again, markRetryDelay(failures));
    window.addEventListener("focus", again);
    window.addEventListener("online", again);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", again);
      window.removeEventListener("online", again);
    };
  }, [failures]);
}
