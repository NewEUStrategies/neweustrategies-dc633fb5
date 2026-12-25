// Zmiany w kręgu (rozmowie grupowej). Uprawnienia, blokady, ustawienia
// prywatności i limit osób sprawdza baza; klient przekazuje intencję
// i odświeża listę rozmów.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { chatKeys } from "./keys";
import type { ConversationMember } from "./types";

function useInvalidateConversations() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return () => void qc.invalidateQueries({ queryKey: chatKeys.conversations(user?.id) });
}

/** Kto z wybranych nie wszedł do kręgu; bez odczytu składu nie wskazujemy nikogo. */
async function findSkipped(conversationId: string, wanted: string[]): Promise<string[]> {
  const { data, error } = await supabase.rpc("my_conversation_members", {
    p_conversation_ids: [conversationId],
  });
  if (error || !data?.[0]) return [];
  const members = data[0].members as unknown as ConversationMember[];
  const inside = new Set(members.map((member) => member.user_id));
  return wanted.filter((id) => !inside.has(id));
}

export interface CreatedGroup {
  conversationId: string;
  /** Osoby, których baza nie dodała - bez podania powodu. */
  skipped: string[];
}

export function useCreateGroup() {
  const invalidate = useInvalidateConversations();
  return useMutation({
    mutationFn: async (args: { title: string; memberIds: string[] }): Promise<CreatedGroup> => {
      const { data, error } = await supabase.rpc("create_group_conversation", {
        p_title: args.title,
        p_member_ids: args.memberIds,
      });
      if (error) throw error;
      return { conversationId: data, skipped: await findSkipped(data, args.memberIds) };
    },
    onSuccess: invalidate,
  });
}

export interface AddedMembers {
  /** Ile osób naprawdę dołączyło. */
  added: number;
  /** Osoby, których baza nie dodała - bez podania powodu. */
  skipped: string[];
}

/** Tylko właściciel. */
export function useAddGroupMembers() {
  const invalidate = useInvalidateConversations();
  return useMutation({
    mutationFn: async (args: {
      conversationId: string;
      memberIds: string[];
    }): Promise<AddedMembers> => {
      const { data, error } = await supabase.rpc("add_group_members", {
        p_conversation_id: args.conversationId,
        p_member_ids: args.memberIds,
      });
      if (error) throw error;
      const added = data ?? 0;
      if (added === args.memberIds.length) return { added, skipped: [] };
      if (added === 0) return { added, skipped: args.memberIds };
      return { added, skipped: await findSkipped(args.conversationId, args.memberIds) };
    },
    onSuccess: invalidate,
  });
}

/** Tylko właściciel. */
export function useRemoveGroupMember() {
  const invalidate = useInvalidateConversations();
  return useMutation({
    mutationFn: async (args: { conversationId: string; userId: string }) => {
      const { error } = await supabase.rpc("remove_group_member", {
        p_conversation_id: args.conversationId,
        p_user_id: args.userId,
      });
      if (error) throw error;
    },
    // Także po odmowie: „tej osoby nie ma już w kręgu" znaczy, że lista jest nieaktualna.
    onSettled: invalidate,
  });
}

/** Ostatnia wychodząca osoba zamyka krąg; właściciel przekazuje rolę najstarszemu członkowi. */
export function useLeaveGroup() {
  const invalidate = useInvalidateConversations();
  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { error } = await supabase.rpc("leave_group_conversation", {
        p_conversation_id: conversationId,
      });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

/** Tylko właściciel. */
export function useRenameGroup() {
  const invalidate = useInvalidateConversations();
  return useMutation({
    mutationFn: async (args: { conversationId: string; title: string }) => {
      const { error } = await supabase.rpc("rename_group_conversation", {
        p_conversation_id: args.conversationId,
        p_title: args.title,
      });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}
