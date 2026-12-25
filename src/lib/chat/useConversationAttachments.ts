// Zdjęcia i pliki rozmowy dla panelu bocznego i historii plików, od najnowszych.
// Wiersz to wiadomość: paczka ma w nim wszystkie swoje pliki, które rozkłada
// `conversationMedia` / `messageAttachments`.
import { useInfiniteQuery, type UseInfiniteQueryResult } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { chatKeys } from "./keys";
import { olderThan, type MessagesCursor } from "./messageCache";
import type { MessageRow } from "./types";

const PAGE_SIZE = 100;

export type ChatAttachmentRow = Pick<
  MessageRow,
  | "id"
  | "created_at"
  | "kind"
  | "sender_id"
  | "deleted_at"
  | "attachments"
  | "attachment_path"
  | "attachment_name"
  | "attachment_mime"
  | "attachment_size"
  | "attachment_expires_at"
  | "attachment_purged_at"
>;

/** `data` to wiadomości ze wszystkich wczytanych stron; starsze dociąga `fetchNextPage`. */
export function useConversationAttachments(
  conversationId: string,
  enabled: boolean,
): UseInfiniteQueryResult<ChatAttachmentRow[]> {
  const { user } = useAuth();
  return useInfiniteQuery({
    queryKey: chatKeys.attachments(user?.id, conversationId),
    enabled: enabled && !!user,
    staleTime: 30_000,
    initialPageParam: null as MessagesCursor | null,
    queryFn: async ({ pageParam }): Promise<ChatAttachmentRow[]> => {
      let q = supabase
        .from("messages")
        .select(
          "id, created_at, kind, sender_id, deleted_at, attachments, attachment_path, attachment_name, attachment_mime, attachment_size, attachment_expires_at, attachment_purged_at",
        )
        .eq("conversation_id", conversationId)
        .in("kind", ["image", "file"])
        .is("deleted_at", null)
        .is("attachment_purged_at", null)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE_SIZE);
      if (pageParam) q = q.or(olderThan(pageParam));
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (page): MessagesCursor | null => {
      const last = page.length === PAGE_SIZE ? page.at(-1) : undefined;
      return last ? { createdAt: last.created_at, id: last.id } : null;
    },
    select: (data) => data.pages.flat(),
  });
}
