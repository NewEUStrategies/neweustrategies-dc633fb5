// Nawigacja modułu przejrzystości: jedna lista stron (dane instytucjonalne
// i dokumenty wydawcy) z adresami w języku bieżącej ścieżki. Czysta funkcja -
// ten sam wzorzec co `resolveLegalNav` w lib/legal/documentIndex.ts: pozycje
// są prawdziwymi linkami z własnym URL-em, a aktywną czytamy z adresu.
import { DEFAULT_LANG, localizedPath, stripLangPrefix } from "@/lib/i18n/localePath";
import type { AppLang } from "@/lib/i18n/localePath";
import { TRANSPARENCY_PAGE_PATHS } from "./meta";
import {
  ALL_SECTIONS_PRIVATE,
  isPathPubliclyVisible,
  type TransparencyVisibility,
} from "./visibilityModel";

export interface TransparencyNavEntry {
  path: string;
  labelPl: string;
  labelEn: string;
}

/**
 * Kolejność = kolejność czytania: najpierw dane (kto, skąd pieniądze, na co),
 * potem reguły (jak publikujemy, jak poprawiamy błędy), na końcu dokumenty
 * tożsamości wydawcy.
 */
export const TRANSPARENCY_NAV_ENTRIES: readonly TransparencyNavEntry[] = [
  { path: TRANSPARENCY_PAGE_PATHS.hub, labelPl: "Przegląd", labelEn: "Overview" },
  {
    path: TRANSPARENCY_PAGE_PATHS.council,
    labelPl: "Rada programowa i organy",
    labelEn: "Council and governing bodies",
  },
  {
    path: TRANSPARENCY_PAGE_PATHS.funding,
    labelPl: "Finansowanie i darczyńcy",
    labelEn: "Funding and donors",
  },
  { path: TRANSPARENCY_PAGE_PATHS.reports, labelPl: "Raporty roczne", labelEn: "Annual reports" },
  { path: "/zasady-wydawnicze", labelPl: "Zasady wydawnicze", labelEn: "Publishing principles" },
  { path: "/polityka-korekt", labelPl: "Polityka korekt", labelEn: "Corrections policy" },
  {
    path: "/przejrzystosc-ai",
    labelPl: "Sztuczna inteligencja",
    labelEn: "Artificial intelligence",
  },
  { path: "/statut", labelPl: "Statut i dane rejestrowe", labelEn: "Statute and registration" },
];

export interface TransparencyNavItem {
  label: string;
  href: string;
  active: boolean;
}

export interface TransparencyNav {
  lang: AppLang;
  label: string;
  items: readonly TransparencyNavItem[];
}

const NAV_LABEL: Record<AppLang, string> = {
  pl: "Przejrzystość instytucjonalna",
  en: "Institutional transparency",
};

/**
 * Sekcje prywatne (finansowanie, raporty, polityka korekt, zasady wydawnicze -
 * `visibility.ts`) NIE trafiają do nawigacji: czytelnik nie dostaje linku
 * do strony, która odpowiada mu 404-ką. Domyślnie wszystkie są prywatne.
 */
export function resolveTransparencyNav(
  pathname: string,
  visibility: TransparencyVisibility = ALL_SECTIONS_PRIVATE,
): TransparencyNav {
  const { lang, pathname: bare } = stripLangPrefix(pathname);
  const resolvedLang = lang ?? DEFAULT_LANG;
  const normalized = bare.length > 1 ? bare.replace(/\/+$/, "") : bare;
  return {
    lang: resolvedLang,
    label: NAV_LABEL[resolvedLang],
    items: TRANSPARENCY_NAV_ENTRIES.filter((entry) =>
      isPathPubliclyVisible(entry.path, visibility),
    ).map((entry) => ({
      label: resolvedLang === "en" ? entry.labelEn : entry.labelPl,
      href: localizedPath(entry.path, resolvedLang),
      active: entry.path === normalized,
    })),
  };
}
