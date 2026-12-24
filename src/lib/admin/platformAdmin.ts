// Administrator PLATFORMY w przeglądarce: super_admin w najemcy domyślnym.
//
// Odpowiednik `requirePlatformAdmin` (serwer) i `is_platform_admin()` (RLS) dla
// ekranów z danymi wspólnymi dla całej instalacji. Autorytetem zostaje baza -
// tu tylko nie pokazujemy edycji, którą i tak by odrzuciła.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

/**
 * `null` = jeszcze nie wiadomo. Nieudane sprawdzenie oddaje `true`: odmowę
 * i tak pokaże baza, a zepsuty odczyt nie może odebrać edycji uprawnionemu.
 */
export function usePlatformAdmin(): boolean | null {
  const { loading, isSuperAdmin, tenantId } = useAuth();
  const tenant = useQuery({
    queryKey: ["tenant-is-default", tenantId],
    enabled: isSuperAdmin && Boolean(tenantId),
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await supabase
        .from("tenants")
        .select("is_default")
        .eq("id", tenantId ?? "")
        .maybeSingle();
      if (error) throw error;
      return data?.is_default ?? false;
    },
  });
  if (loading) return null;
  if (!isSuperAdmin) return false;
  if (!tenantId || tenant.isError) return true;
  return tenant.data ?? null;
}
