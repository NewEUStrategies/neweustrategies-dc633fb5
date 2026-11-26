// Widoczność sekcji modułu przejrzystości (decyzja właściciela 2026-11-26) -
// odczyt przełącznika w loaderze i bramka tras. Model (stałe, reguła
// rozstrzygania): `./visibilityModel.ts`.
//
// Finansowanie, raporty roczne, polityka korekt i zasady wydawnicze są
// PRYWATNE: widzi je wyłącznie administrator (w panelu), a użytkownicy
// zewnętrzni nie mają do nich dostępu - do czasu, aż administrator przełączy
// sekcję na publiczną w /admin/transparency.
//
// ŹRÓDŁO PRAWDY: `site_settings["transparency_visibility"]` - obiekt
// sekcja -> boolean. Zapis ma wyłącznie administrator (polityki „site_settings
// admin insert/update"), a odczyt jest publiczny, więc przełącznik jedzie
// w mapie ustawień, którą korzeń rozgrzewa na każdej stronie - trasa, hub,
// nawigacja i mapa strony czytają go bez dodatkowego zapytania. Dane
// strukturalne (schema.org) nie wskazują tych sekcji wcale, także po
// upublicznieniu (decyzja właściciela 2026-11-26).
//
// DWIE WARSTWY OBRONY. Kod zamyka sekcję prywatną 404-ką i nie linkuje jej
// nigdzie; baza zamyka DANE tej samej sekcji (`transparency_section_is_public`
// w politykach RLS, migracja 20261125120000). Odczyt, który się nie udał,
// traktujemy jak sekcję prywatną - zamknięcie jest domyślne.
import type { QueryClient } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";
import { siteSettingsQueryOptions } from "@/lib/useSiteSetting";
import { setCacheControlHeader } from "@/lib/http/responseHeaders";
import { contentCacheControl } from "@/lib/http/cachePolicy";
import {
  ALL_SECTIONS_PRIVATE,
  resolveTransparencyVisibility,
  type TransparencySection,
  type TransparencyVisibility,
} from "./visibilityModel";

/**
 * Przełącznik w loaderze trasy. Mapa ustawień jest rozgrzana przez korzeń,
 * więc to zwykle odczyt z pamięci. Błąd odczytu = wszystkie sekcje prywatne.
 */
export async function loadTransparencyVisibility(
  queryClient: QueryClient,
): Promise<TransparencyVisibility> {
  try {
    return resolveTransparencyVisibility(
      await queryClient.ensureQueryData(siteSettingsQueryOptions),
    );
  } catch {
    return ALL_SECTIONS_PRIVATE;
  }
}

const NO_STORE = /* @__PURE__ */ contentCacheControl({ preview: true });

/**
 * Bramka trasy sekcji: prywatna sekcja to 404 dla każdego czytelnika, bez
 * zapisu w cache (upublicznienie ma działać od razu, a 404 nie może utknąć
 * na brzegu). Administrator ogląda dane sekcji w panelu /admin/transparency.
 */
export async function assertTransparencySectionPublic(
  queryClient: QueryClient,
  section: TransparencySection,
): Promise<void> {
  const visibility = await loadTransparencyVisibility(queryClient);
  if (visibility[section]) return;
  if (import.meta.env.SSR || import.meta.env.DEV) setCacheControlHeader(NO_STORE);
  throw notFound();
}
