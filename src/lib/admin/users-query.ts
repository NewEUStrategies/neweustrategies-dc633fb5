// Pełna lista użytkowników najemcy (np. /admin/authors). /admin/users czyta
// strony i liczniki z bazy (`usersDirectory.ts`); po zmianie roli, zaproszeniu
// czy imporcie oba widoki odświeża `invalidateAdminUsers`.
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readAllAdminUsers } from "./allUsers";

export type AdminRole = "super_admin" | "admin" | "editor" | "author" | "user";

export interface AdminUserRow {
  id: string;
  display_name: string | null;
  email: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  slug: string | null;
  bio: string | null;
  bio_pl: string | null;
  bio_en: string | null;
  twitter_url: string | null;
  linkedin_url: string | null;
  website_url: string | null;
  created_at: string;
  updated_at: string | null;
  roles: AdminRole[];
}

export const adminUsersQueryKey = (tenantId: string) => ["admin", "all-users", tenantId] as const;

export const adminUsersQueryOptions = (tenantId: string) =>
  queryOptions({
    queryKey: adminUsersQueryKey(tenantId),
    queryFn: async (): Promise<AdminUserRow[]> => {
      const users = await readAllAdminUsers(supabase);
      return users.map((r) => ({
        ...r,
        roles: (r.roles ?? []) as AdminRole[],
      }));
    },
    staleTime: 30_000,
  });
