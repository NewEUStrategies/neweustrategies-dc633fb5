// Nazwy państw na mapach.
import type { GeoAssetCountry } from "./types";

const displayNames = new Map<string, Intl.DisplayNames>();

export function countryLabel(code: string, lang: "pl" | "en"): string {
  let names = displayNames.get(lang);
  if (!names) {
    names = new Intl.DisplayNames(lang, { type: "region" });
    displayNames.set(lang, names);
  }
  return names.of(code) ?? code;
}

/**
 * Państwa, którym plik konturów daje po angielsku nazwę urzędową („Moldova, Republic of”). Import
 * tabel rozpoznaje je po tych nazwach, więc zwykła zastępuje je dopiero na ekranie.
 */
const OFFICIAL = "BN CI CN CZ FK FM GM IR LA MD MF MK RU SX SY TW TZ US VA VG VI".split(" ");

export const countryName = (
  country: Pick<GeoAssetCountry, "id" | "pl" | "en">,
  lang: "pl" | "en",
) =>
  lang === "en" && OFFICIAL.includes(country.id) ? countryLabel(country.id, lang) : country[lang];
