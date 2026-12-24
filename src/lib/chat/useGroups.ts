// Zmiany w kręgu (rozmowie grupowej). Uprawnienia, blokady, ustawienia
// prywatności i limit osób sprawdza baza; klient przekazuje intencję
// i odświeża listę rozmów.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { chatKeys } from "./keys";

function useInvalidateConversations() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return () => void qc.invalidateQueries({ queryKey: chatKeys.conversations(user?.id) });
}

/** Ile osób jest w kręgu; `null`, gdy nie udało się tego sprawdzić. */
async function countMembers(conversationId: string): Promise<number | null> {
  const { data, error } = await supabase.rpc("my_conversation_members", {
    p_conversation_ids: [conversationId],
  });
  const members = data?.[0]?.members;
  return !error && Array.isArray(members) ? members.length : null;
}

export interface CreatedGroup {
  conversationId: string;
  /** Baza pomija osoby, których nie wolno dodać, i nie mówi kogo - tylko tyle wiemy. */
  someSkipped: boolean;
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
      const members = await countMembers(data);
      return {
        conversationId: data,
        someSkipped: members !== null && members < args.memberIds.length + 1,
      };
    },
    onSuccess: invalidate,
  });
}

/** Tylko właściciel; oddaje liczbę osób, które naprawdę dołączyły. */
export function useAddGroupMembers() {
  const invalidate = useInvalidateConversations();
  return useMutation({
    mutationFn: async (args: { conversationId: string; memberIds: string[] }): Promise<number> => {
      const { data, error } = await supabase.rpc("add_group_members", {
        p_conversation_id: args.conversationId,
        p_member_ids: args.memberIds,
      });
      if (error) throw error;
      return data ?? 0;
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
