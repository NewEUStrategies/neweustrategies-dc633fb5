// Query options dla konfiguracji mobilnego drawera - odczyt przez STRONĘ
// (`useSuspenseQuery` w treści szuflady). Edytor panelu czyta wprost z bazy:
// `mobileDrawerAdmin.ts`.
import { queryOptions } from "@tanstack/react-query";
import { getMobileDrawerConfig } from "@/lib/mobileDrawer.functions";
import { DEFAULT_DRAWER_CONFIG } from "@/lib/mobileDrawer";

const mobileDrawerConfigQueryKey = ["mobile-drawer-config"] as const;

export const mobileDrawerConfigQueryOptions = queryOptions({
  queryKey: mobileDrawerConfigQueryKey,
  // Szuflada to jedyna nawigacja telefonu, a zapytanie zawiesza jej treść:
  // zerwane łącze ma dać układ domyślny, nie granicę błędu.
  queryFn: () => getMobileDrawerConfig().catch(() => DEFAULT_DRAWER_CONFIG),
  // Konfiguracja zmienia się rzadko - trzymamy 5 min w pamięci.
  //
  // BEZ `initialData`: w parze ze `staleTime` uznawało ono domyślne za świeże
  // i zapytanie nie ruszało nigdy, więc konfiguracja z panelu nie docierała na
  // stronę. Szuflada otwiera się po kliknięciu (nie w SSR) i do czasu odczytu
  // trzyma ten sam szkielet, co jej leniwy chunk - układ nie przeskakuje.
  staleTime: 5 * 60_000,
});
