// Kto może zapisać ustawienia - w panelu dokładnie tak, jak rozstrzyga RLS.
//
// Odczyt mają wszyscy z panelu, zapis nie, więc bez tej wiedzy ekran pokazywał
// redaktorowi czynne „Zapisz" i surowy błąd bazy. Autorytetem zostaje baza;
// tu tylko nie obiecujemy zapisu, który i tak by odrzuciła.
import { useAuth } from "@/hooks/useAuth";

/**
 * - `admin`       - `site_settings`,
 * - `editor`      - `site_design_tokens`, `post_layout_settings` (admin lub redaktor),
 * - `super_admin` - `mobile_drawer_configs`.
 */
export type SettingsWriteLevel = "admin" | "editor" | "super_admin";

/** `false` dopiero, gdy role są znane - w trakcie ich wczytywania nie straszymy. */
export function useCanSaveSettings(level: SettingsWriteLevel = "admin"): boolean {
  const { loading, isAdmin, isSuperAdmin, roles } = useAuth();
  if (loading) return true;
  if (level === "super_admin") return isSuperAdmin;
  return isAdmin || (level === "editor" && roles.includes("editor"));
}
