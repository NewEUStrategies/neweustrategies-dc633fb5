// Zapis widoczności WŁASNEGO konta (`profiles.discoverable`).
//
// OSOBNY MODUŁ, NIE CZĘŚĆ `useDiscoverable.ts`. Tamten przy imporcie rejestruje
// słownik czatu, a ten sam zapis woła też strona wydarzenia - jej chunk nie może
// płacić za teksty, których nie pokazuje. `useDiscoverable.ts` reeksportuje hook,
// więc obie powierzchnie mają JEDNĄ mutację.
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { invalidateEventPeopleLists } from "@/lib/chat/invalidateEventPeopleLists";

export const discoverableKey = (uid: string | undefined) =>
  ["chat", "discoverable", uid ?? "anon"] as const;

export function useSetDiscoverable() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (next: boolean) => {
      if (!user) throw new Error("auth required");
      const { error } = await supabase
        .from("profiles")
        .update({ discoverable: next })
        .eq("id", user.id);
      if (error) throw error;
      return next;
    },
    onSuccess: async (next) => {
      qc.setQueryData(discoverableKey(user?.id), next);
      // The directory itself may now include/exclude the caller.
      void qc.invalidateQueries({ queryKey: ["chat", "people"] });
      // Listy uczestników wydarzeń czytają tę samą zgodę. CZEKAMY na ich odświeżenie:
      // do tej chwili ekran nadal mówi „konto ukryte", więc przycisk nie może wrócić
      // do życia i zaprosić do drugiego kliknięcia.
      await invalidateEventPeopleLists(qc);
    },
  });
}
