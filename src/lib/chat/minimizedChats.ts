// Lekki magazyn zminimalizowanych rozmów (bez zapytań do serwera).
// Trzymamy identyfikator i nazwę z chwili minimalizacji, żeby pasek doku mógł
// narysować "pigułki", zanim wczyta się lista rozmów.
// Zapis w sessionStorage pod kluczem konta: wraca po odświeżeniu, a następna
// osoba w tej samej karcie nie zobaczy cudzych nazw.
import { useSyncExternalStore } from "react";
import { activeUserId, onActiveUserChange } from "@/integrations/supabase/activeUser";

export interface MinimizedChat {
  id: string;
  name: string;
  /** Opcjonalny avatar rozmówcy - dla pigułki zamiast ikony czatu. */
  avatarUrl?: string | null;
}

/** Desktop: ile pigułek pokazujemy wprost - reszta trafia pod ikonę "+N". */
export const MINIMIZED_VISIBLE_LIMIT = 2;

/** Mobile: maksymalna liczba osobnych dymków rozmów nad dolnym paskiem. */
export const MOBILE_MINIMIZED_VISIBLE_LIMIT = 3;

const storageKey = (uid: string): string => `nes.chat.minimized.${uid}`;

interface StoreState {
  minimized: MinimizedChat[];
  /** Rozmowa, którą skrzynka ma otworzyć po przywróceniu. */
  requested: string | null;
}

const EMPTY: StoreState = { minimized: [], requested: null };

let owner: string | null = null;
let state: StoreState = EMPTY;
const listeners = new Set<() => void>();

function isMinimizedChat(item: unknown): item is MinimizedChat {
  if (typeof item !== "object" || item === null) return false;
  const { id, name, avatarUrl } = item as Partial<Record<keyof MinimizedChat, unknown>>;
  return (
    typeof id === "string" &&
    typeof name === "string" &&
    (avatarUrl === undefined || avatarUrl === null || typeof avatarUrl === "string")
  );
}

function load(uid: string): MinimizedChat[] {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(storageKey(uid)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isMinimizedChat) : [];
  } catch {
    // uszkodzony wpis albo brak dostępu do sessionStorage nie może psuć czatu
    return [];
  }
}

/** Zmiana konta podmienia całą zawartość przy pierwszym odczycie. */
function current(): StoreState {
  const uid = activeUserId();
  if (uid !== owner) {
    owner = uid;
    state = uid ? { ...EMPTY, minimized: load(uid) } : EMPTY;
  }
  return state;
}

function setState(next: StoreState): void {
  state = next;
  if (owner) {
    try {
      const key = storageKey(owner);
      if (state.minimized.length === 0) window.sessionStorage.removeItem(key);
      else window.sessionStorage.setItem(key, JSON.stringify(state.minimized));
    } catch {
      // brak dostępu do sessionStorage nie może psuć czatu
    }
  }
  for (const listener of listeners) listener();
}

const without = (id: string): MinimizedChat[] =>
  current().minimized.filter((item) => item.id !== id);

export const minimizedChatsStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    const stopWatchingUser = onActiveUserChange(listener);
    return () => {
      listeners.delete(listener);
      stopWatchingUser();
    };
  },
  getSnapshot: current,
  getServerSnapshot: (): StoreState => EMPTY,
  minimize(chat: MinimizedChat): void {
    setState({ minimized: [chat, ...without(chat.id)], requested: null });
  },
  /** Zdejmuje z paska i prosi skrzynkę o otwarcie tej rozmowy. */
  restore(id: string): void {
    setState({ minimized: without(id), requested: id });
  },
  remove(id: string): void {
    setState({ ...current(), minimized: without(id) });
  },
  clearRequest(): void {
    if (current().requested === null) return;
    setState({ ...state, requested: null });
  },
  /** Wylogowanie: pasek bez śladu po rozmowach tego konta. */
  reset(): void {
    current();
    setState(EMPTY);
  },
};

export function useMinimizedChats(): StoreState {
  return useSyncExternalStore(
    minimizedChatsStore.subscribe,
    minimizedChatsStore.getSnapshot,
    minimizedChatsStore.getServerSnapshot,
  );
}
