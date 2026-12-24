// Adres strony /messages: jedna definicja dla trasy i dla paska doku, który
// musi wiedzieć, czy strona pokazuje właśnie wątek.
export type MessagesView = "chats" | "notifications" | "consents" | "requests";

export interface MessagesSearch {
  c?: string;
  /** Wiadomość do pokazania w rozmowie `c` (odnośnik z powiadomienia o wzmiance). */
  m?: string;
  view?: MessagesView;
}

const VIEWS: readonly MessagesView[] = ["chats", "notifications", "consents", "requests"];
const MESSAGE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function parseMessagesSearch(search: Record<string, unknown>): MessagesSearch {
  const c = typeof search.c === "string" && search.c.length > 0 ? search.c : undefined;
  const m = c && typeof search.m === "string" && MESSAGE_ID.test(search.m) ? search.m : undefined;
  return { c, m, view: VIEWS.find((view) => view === search.view) };
}

/** Czy pod tym adresem na telefonie widać rozmowę, a nie listę. */
export function showsThread(search: Record<string, unknown>): boolean {
  const { c, view } = parseMessagesSearch(search);
  return c !== undefined && (view === undefined || view === "chats");
}
