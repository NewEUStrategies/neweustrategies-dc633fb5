// Pełna lista kont najemcy. `admin_list_users()` nie ma ORDER BY, a PostgREST
// oddaje najwyżej 1000 wierszy bez błędu i bez śladu: przy większym najemcy
// ginęły przypadkowe osoby, także redaktorzy. Czytamy strona po stronie po
// `id`, a awaria którejkolwiek strony jest wyjątkiem - częściowa lista udawałaby
// pełną (np. „tego konta nie ma" w imporcie zespołu).
//
// Klient podaje wołający: przeglądarka albo sesja administratora w funkcji
// serwerowej. Najemcę wyprowadza baza z tej sesji.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { readAllByKey } from "@/lib/crm/keysetPages";

export type AdminListedUser =
  Database["public"]["Functions"]["admin_list_users"]["Returns"][number];

export async function readAllAdminUsers(
  client: Pick<SupabaseClient<Database>, "rpc">,
): Promise<AdminListedUser[]> {
  const rows = await readAllByKey<AdminListedUser>(
    (row) => row.id,
    (after, limit) => {
      const page = client.rpc("admin_list_users");
      return (after === null ? page : page.gt("id", after)).order("id").limit(limit);
    },
  );
  // Najnowsze konta pierwsze; `id` rozstrzyga remisy, więc porządek jest stały.
  return rows.sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? -1 : 1),
  );
}
