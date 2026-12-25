// Pigułki i dymki zminimalizowanych rozmów z ŻYWĄ nazwą, zdjęciem i licznikiem.
// Magazyn sesji trzyma nazwę z chwili minimalizacji - służy, zanim lista rozmów
// się wczyta.
import { useCallback, useEffect } from "react";
import { minimizedChatsStore, type MinimizedChat } from "./minimizedChats";
import { useInbox } from "./useInbox";

export interface MinimizedRailItem {
  id: string;
  name: string;
  avatarUrl: string | null;
  /** `null`, dopóki lista rozmów się nie wczyta. */
  unread: number | null;
}

export function useMinimizedRail(chats: readonly MinimizedChat[]): MinimizedRailItem[] {
  const { byId, names, displayOf, loaded } = useInbox();
  return (
    chats
      // Krąg, z którego ktoś wyszedł, nie ma czego przywracać.
      .filter((chat) => !loaded || byId.has(chat.id))
      .map((chat) => {
        const live = displayOf(chat.id);
        // Przed wczytaniem profilu nazwa z listy to sam wielokropek.
        const named = live && (live.isGroup || (live.peerId && names.profiles?.has(live.peerId)));
        return {
          id: chat.id,
          name: named ? live.name : chat.name,
          avatarUrl: live?.avatarUrl ?? chat.avatarUrl ?? null,
          unread: loaded ? (byId.get(chat.id)?.me.unread_count ?? 0) : null,
        };
      })
  );
}

/** Rozmowa otwarta na ekranie nie może mieć obok własnej pigułki. */
export function useUnminimizeOpened(conversationId: string | null): void {
  useEffect(() => {
    if (!conversationId) return;
    const { minimized } = minimizedChatsStore.getSnapshot();
    if (minimized.some((chat) => chat.id === conversationId)) {
      minimizedChatsStore.remove(conversationId);
    }
  }, [conversationId]);
}

/** Przywrócenie z paska: magazyn prosi o rozmowę, a skrzynka ją otwiera. */
export function useRestoreMinimized(onOpenInbox: () => void): (conversationId: string) => void {
  return useCallback(
    (conversationId) => {
      minimizedChatsStore.restore(conversationId);
      onOpenInbox();
    },
    [onOpenInbox],
  );
}

/**
 * Przycisk „minimalizuj" znika razem z rozmową, więc klawiatura przechodzi na jej
 * pigułkę. W drzewie są dwie (telefon i komputer), widać jedną.
 */
export function focusMinimizedChat(conversationId: string): void {
  requestAnimationFrame(() => {
    const buttons = document.querySelectorAll<HTMLElement>("[data-minimized-chat]");
    for (const button of buttons) {
      if (button.dataset.minimizedChat === conversationId && button.offsetParent !== null) {
        button.focus({ preventScroll: true });
      }
    }
  });
}
