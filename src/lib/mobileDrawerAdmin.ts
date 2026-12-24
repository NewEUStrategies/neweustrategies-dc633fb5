// Odczyt EDYTORA szuflady (`/admin/super/mobile-drawer`): wprost z bazy, błąd
// RZUCA. Odczyt strony zamienia awarię w konfigurację domyślną, a zapis idzie
// W CAŁOŚCI, więc formularz na nim oparty kasował menu do pustej listy.
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_DRAWER_CONFIG, parseDrawerConfig, type DrawerConfig } from "@/lib/mobileDrawer";
import { mobileDrawerConfigQueryOptions } from "@/lib/queries/mobileDrawer";

export const adminMobileDrawerConfigQueryOptions = queryOptions({
  queryKey: [...mobileDrawerConfigQueryOptions.queryKey, "admin"] as const,
  queryFn: async (): Promise<DrawerConfig> => {
    const { data, error } = await supabase
      .from("mobile_drawer_configs")
      .select("section_order, top_tools, nav_items")
      .maybeSingle();
    if (error) throw error;
    return data ? parseDrawerConfig(data) : DEFAULT_DRAWER_CONFIG;
  },
  refetchOnMount: "always",
});
