// Co wolno w czacie bieżącemu użytkownikowi: moduł włączony, prawo do zaczynania
// rozmów i kręgów, prawo do pisania wprost do ekspertów. Liczy to baza tą samą
// funkcją, którą potem sprawdza przy zakładaniu rozmowy, więc przycisk nie
// obiecuje niczego, czego serwer odmówi.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { chatKeys } from "./keys";

export interface ChatAccess {
  moduleEnabled: boolean;
  canStart: boolean;
  canReachGated: boolean;
  isPending: boolean;
}

export function useChatAccess(): ChatAccess {
  const { user } = useAuth();
  const { data, isPending } = useQuery({
    queryKey: chatKeys.access(user?.id),
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_chat_access");
      if (error) throw error;
      const access = data as Record<string, unknown> | null;
      return {
        moduleEnabled: access?.module_enabled === true,
        canStart: access?.can_start === true,
        canReachGated: access?.can_reach_gated === true,
      };
    },
  });
  // Nieudany odczyt niczego nie zamyka: ostatnie słowo i tak ma serwer.
  const fallback = { moduleEnabled: true, canStart: !!user, canReachGated: !!user };
  return { ...(data ?? fallback), isPending: !!user && isPending };
}
