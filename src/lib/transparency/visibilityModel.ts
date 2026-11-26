// Model widoczności sekcji modułu przejrzystości (decyzja właściciela
// 2026-11-26) - czyste stałe i funkcje BEZ zależności, więc importują go
// bezpiecznie także moduły ścieżki bootowania i węzły JSON-LD
// (`lib/seo/jsonld.ts`). Bramka tras i odczyt w loaderze: `./visibility.ts`.
//
// Finansowanie, raporty roczne, polityka korekt i zasady wydawnicze są
// PRYWATNE: widzi je wyłącznie administrator (w panelu), a użytkownicy
// zewnętrzni nie mają do nich dostępu - do czasu, aż administrator przełączy
// sekcję na publiczną w /admin/transparency. Źródłem prawdy jest
// `site_settings["transparency_visibility"]` (obiekt sekcja -> boolean).

/** Mapa ustawień w kształcie `SettingsMap` z lib/useSiteSetting. */
type SettingsLike = Readonly<Record<string, unknown>>;

export const TRANSPARENCY_VISIBILITY_KEY = "transparency_visibility";

/** Lustro sekcji z funkcji SQL `transparency_section_is_public`. */
export const TRANSPARENCY_SECTIONS = [
  "funding",
  "annual_reports",
  "corrections_policy",
  "publishing_principles",
] as const;
export type TransparencySection = (typeof TRANSPARENCY_SECTIONS)[number];

export type TransparencyVisibility = Readonly<Record<TransparencySection, boolean>>;

/** Stan domyślny: wszystkie sekcje prywatne. */
export const ALL_SECTIONS_PRIVATE: TransparencyVisibility = Object.freeze({
  funding: false,
  annual_reports: false,
  corrections_policy: false,
  publishing_principles: false,
});

/** Publiczna ścieżka każdej sekcji (trasy kodowe). */
export const TRANSPARENCY_SECTION_PATHS: Readonly<Record<TransparencySection, string>> = {
  funding: "/finansowanie",
  annual_reports: "/raport-roczny",
  corrections_policy: "/polityka-korekt",
  publishing_principles: "/zasady-wydawnicze",
};

/**
 * Przełącznik z mapy ustawień. Publiczna jest WYŁĄCZNIE sekcja z wartością
 * `true` (boolean) - napis "true", liczba, brak klucza i brak wiersza znaczą
 * „prywatna". Ta sama reguła co w funkcji SQL, więc kod i baza nie mogą się
 * rozjechać co do tego, która sekcja jest otwarta.
 */
export function resolveTransparencyVisibility(
  map: SettingsLike | null | undefined,
): TransparencyVisibility {
  return resolveTransparencyVisibilityValue(map?.[TRANSPARENCY_VISIBILITY_KEY]);
}

/** Ta sama reguła dla samej wartości klucza (np. przekazanej z loadera). */
export function resolveTransparencyVisibilityValue(raw: unknown): TransparencyVisibility {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ALL_SECTIONS_PRIVATE;
  const value = raw as Record<string, unknown>;
  return {
    funding: value.funding === true,
    annual_reports: value.annual_reports === true,
    corrections_policy: value.corrections_policy === true,
    publishing_principles: value.publishing_principles === true,
  };
}

/** Sekcja, do której należy ścieżka (bez prefiksu języka), albo `null`. */
export function transparencySectionForPath(path: string): TransparencySection | null {
  const normalized = path.length > 1 ? path.replace(/\/+$/, "") : path;
  for (const section of TRANSPARENCY_SECTIONS) {
    if (TRANSPARENCY_SECTION_PATHS[section] === normalized) return section;
  }
  return null;
}

/** Czy ścieżkę wolno linkować publicznie (ścieżki spoza sekcji - zawsze). */
export function isPathPubliclyVisible(path: string, visibility: TransparencyVisibility): boolean {
  const section = transparencySectionForPath(path);
  return section === null || visibility[section];
}
