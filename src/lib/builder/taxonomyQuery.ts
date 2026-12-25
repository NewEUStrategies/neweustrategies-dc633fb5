// Warstwa danych widgetów taksonomii (`categories` / `tags`).
//
// PO CO OSOBNY MODUŁ. Oba zapytania były pisane WPROST w widokach
// (`CategoriesView` / `TagsView`), więc rejestr prefetchu SSR
// (`prefetch.widgetQueryOptionsList`) nie miał jak ich zobaczyć: dla obu typów
// zwracał pustą listę. Konsekwencje były DWIE, obie ciche:
//   1. loader nie grzał żadnego wpisu cache, więc serwer renderował pustą listę
//      chipów, a prawdziwe kategorie/tagi wskakiwały po hydratacji i osobnym
//      fetchu (skok układu w miejscu, które ma nawigować po serwisie),
//   2. `shouldStreamSection` (sectionStreaming.tsx) bramkuje strumieniowanie na
//      NIEPUSTEJ liście zapytań sekcji - sekcja z samymi chipami liczyła się
//      jako statyczna, więc nawet `ServerSectionGate` nie miał na co czekać.
// Ten sam wzorzec, co `clubsQuery.ts` / `eventsQuery.ts`: JEDNE `queryOptions`
// jako źródło prawdy dla klucza, czytane przez rejestr prefetchu.
//
// JĘZYK CELOWO NIE WCHODZI DO KLUCZA. `select` pobiera OBA języki
// (`name_pl` + `name_en`), a wybór wersji następuje w renderze. Klucz z
// językiem trzymałby dwa identyczne wpisy cache i kazał każdej wersji płacić
// osobne zapytanie za te same wiersze - patrz komentarz przy `LANG_TOKEN`
// w `lib/builder/ci/localizedQueryKeys.ts`, który wskazuje DOKŁADNIE te dwa
// widgety jako wzorzec POPRAWNY.
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { WIDGET_QUERY_ROOTS } from "@/lib/builder/queryKeys";

/** Eksportowane dla testu kształtu wiersza w cache SSR. */
export const CATEGORY_CHIP_COLUMNS = "id, slug, name_pl, name_en";
export const TAG_CHIP_COLUMNS = "id, slug, name";

/**
 * Świeżość taksonomii. Widoki nie deklarowały `staleTime`, więc obowiązywała
 * DOMYŚLNA wartość klienta zapytań (`router.tsx`: `staleTime: 5 * 60_000`) -
 * ta stała jest jej jawnym powtórzeniem, żeby semantyka świeżości NIE ZMIENIŁA
 * SIĘ, a `widgetCacheTargets` mogło podać prawdziwą liczbę zamiast zera
 * z `coerceStaleTime(undefined)`. Przy zerze bramka SWR
 * (`useSectionPreload.isSectionFresh`) uznawałaby taką sekcję za przestarzałą
 * po KAŻDYM renderze i grzała ją w kółko.
 */
const TAXONOMY_STALE_MS = 5 * 60_000;

export function categoriesQueryOptions() {
  return queryOptions({
    // Korzeń z WIDGET_QUERY_ROOTS - ten sam literał zasila zbiór inwalidacji
    // live (LIVE_INVALIDATED_ROOTS), więc zmiana kategorii faktycznie odświeża
    // ten widget.
    queryKey: [WIDGET_QUERY_ROOTS.categories] as const,
    staleTime: TAXONOMY_STALE_MS,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("categories")
        .select(CATEGORY_CHIP_COLUMNS)
        .order("created_at");
      // Awaria odczytu nie może trafić do cache jako poprawna, pusta lista.
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function tagsQueryOptions() {
  return queryOptions({
    // Jw. - korzeń z WIDGET_QUERY_ROOTS zasila inwalidację live tagów.
    queryKey: [WIDGET_QUERY_ROOTS.tags] as const,
    staleTime: TAXONOMY_STALE_MS,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tags")
        .select(TAG_CHIP_COLUMNS)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });
}
