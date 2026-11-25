// Meta SEO (tytuł + lead) stron modułu przejrzystości instytucjonalnej -
// jedyne, czego potrzebuje `head()` tras /przejrzystosc, /finansowanie,
// /rada-programowa i /raport-roczny oraz mapa strony /sitemap.
//
// OSOBNY, LEKKI MODUŁ - ten sam powód co `lib/legal/meta.ts`: stała czytana
// przez head() I komponent ląduje w module `?tsr-shared`, który jedzie
// w chunku wejściowym każdej strony. Tu stoją wyłącznie napisy.
import { LEGAL_ENTITY } from "@/lib/legal/entity";

export interface TransparencyPageMeta {
  title: string;
  lead: string;
}

export type TransparencyPageKey = "hub" | "funding" | "council" | "reports";

export const TRANSPARENCY_PAGE_PATHS: Record<TransparencyPageKey, string> = {
  hub: "/przejrzystosc",
  funding: "/finansowanie",
  council: "/rada-programowa",
  reports: "/raport-roczny",
};

export const TRANSPARENCY_HUB_META: Record<"pl" | "en", TransparencyPageMeta> = {
  pl: {
    title: "Przejrzystość",
    lead: `Kto kieruje ${LEGAL_ENTITY}, skąd pochodzą pieniądze, jak wydajemy środki i jak poprawiamy błędy - wszystkie dane instytucjonalne w jednym miejscu.`,
  },
  en: {
    title: "Transparency",
    lead: `Who runs ${LEGAL_ENTITY}, where the money comes from, how we spend it and how we correct errors - all institutional information in one place.`,
  },
};

export const FUNDING_META: Record<"pl" | "en", TransparencyPageMeta> = {
  pl: {
    title: "Finansowanie i darczyńcy",
    lead: `Źródła finansowania ${LEGAL_ENTITY} w podziale na lata i rodzaje źródeł - z nazwami darczyńców, kwotami i celem wsparcia.`,
  },
  en: {
    title: "Funding and donors",
    lead: `${LEGAL_ENTITY}'s sources of funding by year and source type - with donor names, amounts and the purpose of each contribution.`,
  },
};

export const COUNCIL_META: Record<"pl" | "en", TransparencyPageMeta> = {
  pl: {
    title: "Rada programowa i organy fundacji",
    lead: `Skład rady programowej, Zarządu i Rady Fundacji ${LEGAL_ENTITY} - z funkcjami, afiliacjami i kadencjami.`,
  },
  en: {
    title: "Programme council and governing bodies",
    lead: `Members of the programme council, the Management Board and the Foundation Council of ${LEGAL_ENTITY} - with roles, affiliations and terms of office.`,
  },
};

export const ANNUAL_REPORT_META: Record<"pl" | "en", TransparencyPageMeta> = {
  pl: {
    title: "Raporty roczne",
    lead: `Przychody, koszty i sprawozdania ${LEGAL_ENTITY} za każdy zamknięty rok obrotowy.`,
  },
  en: {
    title: "Annual reports",
    lead: `${LEGAL_ENTITY}'s revenue, expenses and reports for every closed financial year.`,
  },
};
