// Chat domain types - thin aliases over the generated Supabase types so the
// feature code never re-declares DB shapes by hand.
import type { Database } from "@/integrations/supabase/types";

export type ConversationRow = Database["public"]["Tables"]["conversations"]["Row"];
export type ParticipantRow = Database["public"]["Tables"]["conversation_participants"]["Row"];
type FullMessageRow = Database["public"]["Tables"]["messages"]["Row"];
// Kolumny, które wypełnia wyłącznie serwer (wektor wyszukiwania, termin plików)
// albo które ma tylko wiadomość z paczką plików. Wiersz optymistyczny i demo ich
// nie konstruują, więc są opcjonalne; select("*") zawsze je zwraca.
type ServerColumns =
  "search_vector" | "attachments" | "attachment_expires_at" | "attachment_purged_at";
export type MessageRow = Omit<FullMessageRow, ServerColumns> &
  Partial<Pick<FullMessageRow, ServerColumns>>;
export type ReactionRow = Database["public"]["Tables"]["message_reactions"]["Row"];

export type PeerProfile = Database["public"]["Functions"]["get_chat_peers"]["Returns"][number];

/**
 * Wiersz KATALOGU OSÓB (`search_people`). Od 20260807144000 projekcja niesie
 * także warstwę intencji (`open_to`, `seeking_*`), kompletność profilu
 * i `match_score` (blend trigram + semantyka), więc karta katalogu ma czym
 * uzasadnić trafienie - nie tylko kto to jest, ale dlaczego się pokazał.
 */
export type PersonHit = Database["public"]["Functions"]["search_people"]["Returns"][number];

/**
 * Wiersz WYSZUKIWARKI ODBIORCÓW CZATU (`search_chat_contacts`). Węższy zbiór
 * kolumn niż katalog i węższy zbiór osób (tylko zaakceptowana sieć), dlatego
 * osobny typ: pickery czatu nie mają po co znać intencji ani kompletności,
 * a wspólny alias zmuszałby je do udawania, że je dostają.
 */
export type ChatContactHit =
  Database["public"]["Functions"]["search_chat_contacts"]["Returns"][number];

export type MessageKind = "text" | "image" | "file" | "audio";

/**
 * Inny uczestnik rozmowy, z `my_conversation_members`. Czasy są puste, gdy
 * któraś strona wyłączyła potwierdzenia. Cudze ustawienia rozmowy (wyciszenie,
 * archiwum, licznik) nie opuszczają bazy.
 */
export interface ConversationMember {
  user_id: string;
  role: string;
  joined_at: string;
  last_read_at: string | null;
  last_delivered_at: string | null;
}

/** Conversation as consumed by the UI: my membership row + the peers' rows. */
export interface ConversationView {
  conversation: ConversationRow;
  /** The caller's own participant row (unread counter, own last_read_at). */
  me: ParticipantRow;
  /** Every other member (for direct conversations exactly one). */
  peers: ConversationMember[];
}

/** Optimistic (not yet acknowledged) outgoing message marker. */
export interface PendingMeta {
  pending?: boolean;
  failed?: boolean;
}

export type ChatMessage = MessageRow & PendingMeta;

/** Reactions grouped for one message: emoji -> user ids. */
export type MessageReactions = ReadonlyMap<string, ReadonlyArray<ReactionRow>>;
