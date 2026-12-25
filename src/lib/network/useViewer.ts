// Zalogowana osoba, ale dopiero po hydracji. Serwer renderuje przyciski kontaktu
// jak dla gościa, a sesja z przeglądarki bywa gotowa, zanim React dojdzie do
// profilu eksperta - bez tej bramki drzewa się różnią i strona buduje się od nowa.
import { useHydrated } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import { useAuth } from "@/hooks/useAuth";

export function useViewer(): User | null {
  const { user } = useAuth();
  return useHydrated() ? user : null;
}
