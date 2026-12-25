// React Query key factory for the chat feature. User id is part of every key
// so an account switch can never leak another user's cached threads.
import { billingKeys } from "@/lib/billing/keys";

export const chatKeys = {
  all: ["chat"] as const,
  conversations: (uid: string | undefined) => ["chat", "conversations", uid ?? "anon"] as const,
  messages: (uid: string | undefined, conversationId: string) =>
    ["chat", "messages", uid ?? "anon", conversationId] as const,
  returnedEdit: (uid: string | undefined, conversationId: string) =>
    ["chat", "returned-edit", uid ?? "anon", conversationId] as const,
  reactions: (uid: string | undefined, conversationId: string) =>
    ["chat", "reactions", uid ?? "anon", conversationId] as const,
  peers: (uid: string | undefined, userIds: ReadonlyArray<string>) =>
    ["chat", "peers", uid ?? "anon", [...userIds].sort().join(",")] as const,
  people: (uid: string | undefined, q: string) => ["chat", "people", uid ?? "anon", q] as const,
  peopleAll: (uid: string | undefined) => ["chat", "people", uid ?? "anon"] as const,
  /**
   * Uprawnienia w czacie wynikają z planu, więc klucz stoi pod prefiksem warstwy:
   * każda zmiana planu, która odświeża warstwę, odświeża też je.
   */
  access: (uid: string | undefined) =>
    [...billingKeys.currentTierAll(), "chat-access", uid ?? "anon"] as const,
  /** Ids osób, które zablokowałem. */
  blocks: (uid: string | undefined) => ["chat", "blocks", uid ?? "anon"] as const,
  attachmentUrl: (path: string) => ["chat", "attachment-url", path] as const,
  attachments: (uid: string | undefined, conversationId: string) =>
    ["chat", "attachments", uid ?? "anon", conversationId] as const,
  stars: (uid: string | undefined, conversationId: string) =>
    ["chat", "stars", uid ?? "anon", conversationId] as const,
  nicknames: (uid: string | undefined) => ["chat", "nicknames", uid ?? "anon"] as const,
  messageSearch: (uid: string | undefined, conversationId: string | null, q: string) =>
    ["chat", "message-search", uid ?? "anon", conversationId ?? "all", q] as const,
  starredList: (uid: string | undefined, conversationId: string) =>
    ["chat", "starred-list", uid ?? "anon", conversationId] as const,
};
