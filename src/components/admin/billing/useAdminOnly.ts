// Czy sesja widzi dane pieniędzy i członków - tak, jak rozstrzyga baza.
//
// RLS oddaje redaktorowi pustą listę, a RPC odmowę. Bez tej wiedzy ekran mówił
// „Brak organizacji" albo „0 osób", choć dane są. Autorytetem zostaje baza.
import { useAuth } from "@/hooks/useAuth";

/**
 * `false` dopiero, gdy role są znane - w trakcie wczytywania nie straszymy.
 * Liczy się rola `admin`, nie `isAdmin` z sesji: `has_role(…, 'admin')` w bazie
 * nie obejmuje samego `super_admin`. Ekran, który go wpuszcza, mówi to wprost.
 */
export function useAdminOnly({ superAdmin = false }: { superAdmin?: boolean } = {}): boolean {
  const { loading, roles } = useAuth();
  if (loading) return true;
  return roles.includes("admin") || (superAdmin && roles.includes("super_admin"));
}
