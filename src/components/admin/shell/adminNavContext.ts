// GDZIE JESTEŚMY W PANELU - jedno rozstrzygnięcie dla paska, okruszków
// i nagłówka strony. Powłoka liczy je raz (`resolveActiveNavTarget`), a ekrany
// czytają stąd ikonę i nazwę sekcji, zamiast powtarzać je w każdym pliku trasy.
import { createContext, useContext } from "react";
import type { AdminNavGroup, AdminNavIcon, AdminNavItem } from "@/lib/admin/adminNav";

export type AdminNavPlace = {
  group: AdminNavGroup | null;
  item: AdminNavItem | null;
};

export const NO_NAV_PLACE: AdminNavPlace = { group: null, item: null };

export const AdminNavPlaceContext = createContext<AdminNavPlace>(NO_NAV_PLACE);

/** Bieżące miejsce w mapie panelu; poza powłoką - puste, nigdy wyjątek. */
export function useAdminNavPlace(): AdminNavPlace {
  return useContext(AdminNavPlaceContext);
}

/** Ikona bieżącej pozycji - domyślna ikona nagłówka strony. */
export function useAdminNavIcon(): AdminNavIcon | null {
  return useAdminNavPlace().item?.icon ?? null;
}
