// Redakcyjny tytuł i opis serwisu (site_settings["seo"]), przekazywane do
// czystych builderów <head> przez pamięć kluczowaną hostem - dokładnie tak jak
// domyślna karta społecznościowa (src/lib/seo/socialDefaults.ts).
//
// Dlaczego tak: `buildRootHead()` / `head()` tras są czystymi funkcjami bez
// dostępu do site_settings. Root loader pobiera mapę ustawień na KAŻDEJ trasie,
// więc to on zapamiętuje tu wynik, a buildery czytają go po hoście żądania.
//
// TENANT-SAFE: klucz to host, więc render tenanta A nigdy nie poda tytułu
// tenanta B - nawet przy współbieżnym SSR w jednym isolate. Brak wpisu = stałe
// fallbacki marki z meta.ts.
import { socialHostKey } from "@/lib/seo/socialDefaults";

export type BrandLang = "pl" | "en";

export type BrandDefaults = {
  title: Record<BrandLang, string>;
  description: Record<BrandLang, string>;
  /**
   * NAZWA serwisu - jedna dla obu języków, bo marka się nie tłumaczy.
   *
   * Osobne pole, a nie `title`, ponieważ wyszukiwarka używa ich do RÓŻNYCH
   * rzeczy: tytuł trafia do niebieskiego linku, nazwa do linii nad nim
   * (`WebSite.name` + `og:site_name`). Tak długo, jak jedno pole obsługiwało
   * oba zastosowania, nazwa serwisu w SERP-ie była tym, co Google wywnioskował.
   */
  name: string;
  /** Nazwa alternatywna / skrót - `WebSite.alternateName`. */
  alternateName: string;
};

export const EMPTY_BRAND_DEFAULTS: BrandDefaults = {
  title: { pl: "", en: "" },
  description: { pl: "", en: "" },
  name: "",
  alternateName: "",
};

const byHost = new Map<string, BrandDefaults>();
/** Sufit wpisów - klucz to host, więc przestrzeń jest teoretycznie otwarta. */
const MAX_HOSTS = 100;

const clean = (value: string | undefined | null): string => (value ?? "").trim();

/** Zapamiętaj tytuł/opis dla hosta bieżącego żądania (woła root loader). */
export function rememberBrandDefaults(
  host: string | null | undefined,
  value: Partial<BrandDefaults>,
): void {
  const key = socialHostKey(host);
  byHost.delete(key);
  byHost.set(key, {
    title: { pl: clean(value.title?.pl), en: clean(value.title?.en) },
    description: { pl: clean(value.description?.pl), en: clean(value.description?.en) },
    name: clean(value.name),
    alternateName: clean(value.alternateName),
  });
  while (byHost.size > MAX_HOSTS) {
    const oldest = byHost.keys().next().value;
    if (oldest === undefined) break;
    byHost.delete(oldest);
  }
}

/** Nadpisania dla hosta (puste stringi, gdy nic nie zapamiętano). */
export function brandDefaultsFor(host: string | null | undefined): BrandDefaults {
  return byHost.get(socialHostKey(host)) ?? EMPTY_BRAND_DEFAULTS;
}

/**
 * „Pozwól na indeksowanie" z /admin/settings/reading. Serwis chowa WYŁĄCZNIE
 * jawne `false`: brak wiersza albo pola znaczy, że indeksować wolno.
 */
export function isSearchIndexingBlocked(reading: unknown): boolean {
  return (
    typeof reading === "object" &&
    reading !== null &&
    (reading as { search_engine_visibility?: unknown }).search_engine_visibility === false
  );
}

const blockedHosts = new Set<string>();

/** Zapamiętaj decyzję dla hosta bieżącego żądania (woła korzeń tras). */
export function rememberIndexingBlocked(host: string | null | undefined, blocked: boolean): void {
  const key = socialHostKey(host);
  if (blocked) blockedHosts.add(key);
  else blockedHosts.delete(key);
}

export function indexingBlockedFor(host: string | null | undefined): boolean {
  return blockedHosts.has(socialHostKey(host));
}

/** Hook testowy: wyczyść wszystkie hosty. */
export function resetBrandDefaults(): void {
  byHost.clear();
  blockedHosts.clear();
}
