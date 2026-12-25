// Hook + helpery dla "Global Colors" - strukturalnej palety zapisywanej w
// `site_design_tokens.global_colors`. Współistnieje z dowolnymi `colors` marki.
// Formularze panelu czytają i zapisują przez `useDesignTokensAdmin.ts`.
import { useQuery, queryOptions } from "@tanstack/react-query";
// Lekki moduł z kształtem wartości, NIE `globalColors.ts`: ten hook jest na
// ścieżce bootowania (loader korzenia), a tamten moduł to 44 kB katalogu slotów
// i generatora CSS, który ma dojeżdżać do przeglądarki wyłącznie leniwie.
import { EMPTY_GLOBAL_COLORS, type GlobalColorsValue } from "@/lib/builder/globalColorsValue";
import { fetchSiteDesignTokensRow } from "@/lib/builder/designTokens";

const QUERY_KEY = ["site_global_colors"] as const;

export const globalColorsQueryOptions = queryOptions({
  queryKey: QUERY_KEY,
  queryFn: async (): Promise<GlobalColorsValue> => {
    // Wspólny odczyt wiersza `site_design_tokens` z tokenami marki (jeden
    // round-trip zamiast dwóch na każdą trasę - patrz fetchSiteDesignTokensRow).
    // Presentational only (feeds CSS variables) and warmed by the root loader on
    // every route: degrade to defaults on error instead of throwing, so a
    // transient failure here cannot 500 the whole site.
    const data = await fetchSiteDesignTokensRow();
    if (!data) return EMPTY_GLOBAL_COLORS;
    const raw = (data.global_colors ?? {}) as Record<string, { light?: string; dark?: string }>;
    return raw ?? EMPTY_GLOBAL_COLORS;
  },
  staleTime: 5 * 60_000,
});

export function useGlobalColors() {
  return useQuery(globalColorsQueryOptions);
}
