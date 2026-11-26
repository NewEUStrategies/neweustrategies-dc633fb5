// Model domeny modułu przejrzystości instytucjonalnej (K11): typy wierszy,
// zamknięte słowniki (lustro więzów CHECK z migracji 20261125120000) oraz
// czyste funkcje, z których korzystają strony publiczne i panel.
//
// Czyste funkcje, bez Reacta i bez klienta bazy - testowane w izolacji
// (`__tests__/model.test.ts`).
import { formatMoney } from "@/lib/billing/types";

export type TransparencyLang = "pl" | "en";

/** Lustro CHECK `transparency_funding_source_type_allowed`. */
export const FUNDING_SOURCE_TYPES = [
  "founder",
  "individual",
  "foundation",
  "company",
  "public",
  "international",
  "own_revenue",
  "other",
] as const;
export type FundingSourceType = (typeof FUNDING_SOURCE_TYPES)[number];

export const FUNDING_SOURCE_TYPE_LABELS: Record<
  FundingSourceType,
  Record<TransparencyLang, string>
> = {
  founder: { pl: "Fundator", en: "Founder" },
  individual: { pl: "Osoby prywatne", en: "Individuals" },
  foundation: { pl: "Fundacje i organizacje pozarządowe", en: "Foundations and NGOs" },
  company: { pl: "Firmy", en: "Companies" },
  public: { pl: "Środki publiczne", en: "Public funds" },
  international: { pl: "Instytucje międzynarodowe", en: "International institutions" },
  own_revenue: {
    pl: "Przychody własne (subskrypcje, wydarzenia)",
    en: "Own revenue (subscriptions, events)",
  },
  other: { pl: "Inne", en: "Other" },
};

/** Lustro CHECK `transparency_people_body_allowed`. */
export const TRANSPARENCY_BODIES = [
  "program_council",
  "management_board",
  "foundation_council",
] as const;
export type TransparencyBody = (typeof TRANSPARENCY_BODIES)[number];

export const TRANSPARENCY_BODY_LABELS: Record<
  TransparencyBody,
  Record<TransparencyLang, string>
> = {
  program_council: { pl: "Rada programowa", en: "Programme council" },
  management_board: { pl: "Zarząd Fundacji", en: "Management Board" },
  foundation_council: { pl: "Rada Fundacji", en: "Foundation Council" },
};

export interface FundingSource {
  id: string;
  fiscal_year: number;
  source_type: FundingSourceType;
  funder_name: string | null;
  is_anonymous: boolean;
  amount_pln: number | null;
  purpose_pl: string;
  purpose_en: string | null;
  source_url: string | null;
  sort_order: number;
  is_published: boolean;
}

export interface TransparencyPerson {
  id: string;
  body: TransparencyBody;
  full_name: string;
  role_pl: string;
  role_en: string | null;
  affiliation_pl: string | null;
  affiliation_en: string | null;
  bio_pl: string | null;
  bio_en: string | null;
  photo_url: string | null;
  profile_url: string | null;
  term_start: string | null;
  term_end: string | null;
  sort_order: number;
  is_published: boolean;
}

export interface AnnualReport {
  id: string;
  fiscal_year: number;
  summary_pl: string;
  summary_en: string | null;
  revenue_total_pln: number | null;
  expenses_total_pln: number | null;
  approved_on: string | null;
  financial_statement_url: string | null;
  activity_report_url: string | null;
  is_published: boolean;
}

/** Kolumny czytane publicznie i w panelu - jawna lista, bez `tenant_id`. */
export const FUNDING_SOURCE_COLUMNS =
  "id, fiscal_year, source_type, funder_name, is_anonymous, amount_pln, purpose_pl, purpose_en, source_url, sort_order, is_published";
export const TRANSPARENCY_PERSON_COLUMNS =
  "id, body, full_name, role_pl, role_en, affiliation_pl, affiliation_en, bio_pl, bio_en, photo_url, profile_url, term_start, term_end, sort_order, is_published";
export const ANNUAL_REPORT_COLUMNS =
  "id, fiscal_year, summary_pl, summary_en, revenue_total_pln, expenses_total_pln, approved_on, financial_statement_url, activity_report_url, is_published";

/** Tekst w języku czytelnika z cofnięciem do drugiej wersji. */
export function pickText(
  pl: string | null | undefined,
  en: string | null | undefined,
  lang: TransparencyLang,
): string {
  const primary = lang === "en" ? en : pl;
  const fallback = lang === "en" ? pl : en;
  return (primary ?? "").trim() || (fallback ?? "").trim();
}

/**
 * Kwota w złotych. Kolumny są `numeric(14,2)`, więc PostgREST oddaje liczbę
 * złotych - `formatMoney` z billing liczy w groszach, stąd zaokrąglenie
 * do całych groszy przed przekazaniem.
 */
export function formatPln(amount: number, lang: TransparencyLang): string {
  return formatMoney(Math.round(amount * 100), "PLN", lang);
}

/**
 * Nazwa źródła widoczna dla czytelnika. Wpłata anonimowa nie ma nazwy z więzu
 * bazy (`transparency_funding_anonymity`), więc pokazujemy rodzaj źródła z
 * dopiskiem - czytelnik wie, że darczyńca istnieje i jakiego jest rodzaju.
 */
export function fundingDisplayName(source: FundingSource, lang: TransparencyLang): string {
  if (source.is_anonymous || !source.funder_name?.trim()) {
    const type = FUNDING_SOURCE_TYPE_LABELS[source.source_type]?.[lang] ?? "";
    return lang === "en" ? `${type} (anonymous)` : `${type} (anonimowo)`;
  }
  return source.funder_name.trim();
}

export interface FundingTypeTotal {
  type: FundingSourceType;
  total: number;
}

export interface FundingYear {
  year: number;
  /** Suma kwot UJAWNIONYCH. Wpisy bez kwoty liczy `undisclosedCount`. */
  disclosedTotal: number;
  undisclosedCount: number;
  /** Sumy ujawnionych kwot według rodzaju źródła, malejąco. */
  byType: FundingTypeTotal[];
  sources: FundingSource[];
}

/**
 * Grupuje źródła po roku obrotowym (najnowszy pierwszy), w roku według
 * `sort_order`, potem kwoty malejąco. Sumy obejmują wyłącznie kwoty ujawnione;
 * wpisy bez kwoty są liczone osobno, żeby suma nie udawała kompletności.
 */
export function groupFundingByYear(sources: readonly FundingSource[]): FundingYear[] {
  const byYear = new Map<number, FundingSource[]>();
  for (const source of sources) {
    const list = byYear.get(source.fiscal_year) ?? [];
    list.push(source);
    byYear.set(source.fiscal_year, list);
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => b - a)
    .map(([year, list]) => {
      const ordered = [...list].sort(
        (a, b) => a.sort_order - b.sort_order || (b.amount_pln ?? -1) - (a.amount_pln ?? -1),
      );
      const typeTotals = new Map<FundingSourceType, number>();
      let disclosedTotal = 0;
      let undisclosedCount = 0;
      for (const source of ordered) {
        if (source.amount_pln == null) {
          undisclosedCount += 1;
          continue;
        }
        disclosedTotal += source.amount_pln;
        typeTotals.set(
          source.source_type,
          (typeTotals.get(source.source_type) ?? 0) + source.amount_pln,
        );
      }
      const byType = [...typeTotals.entries()]
        .map(([type, total]) => ({ type, total }))
        .sort((a, b) => b.total - a.total);
      return {
        year,
        disclosedTotal: roundGrosz(disclosedTotal),
        undisclosedCount,
        byType: byType.map((t) => ({ ...t, total: roundGrosz(t.total) })),
        sources: ordered,
      };
    });
}

/** Udział procentowy z jednym miejscem po przecinku; 0 przy sumie zerowej. */
export function sharePercent(part: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.round((part / total) * 1000) / 10;
}

function roundGrosz(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Osoby pogrupowane według organu w stałej kolejności `TRANSPARENCY_BODIES`. */
export function groupPeopleByBody(
  people: readonly TransparencyPerson[],
): Array<{ body: TransparencyBody; people: TransparencyPerson[] }> {
  return TRANSPARENCY_BODIES.map((body) => ({
    body,
    people: people
      .filter((person) => person.body === body)
      .sort((a, b) => a.sort_order - b.sort_order || a.full_name.localeCompare(b.full_name, "pl")),
  })).filter((group) => group.people.length > 0);
}

/** Wynik roku (przychody minus koszty) - tylko gdy obie wielkości są znane. */
export function annualResult(report: AnnualReport): number | null {
  if (report.revenue_total_pln == null || report.expenses_total_pln == null) return null;
  return roundGrosz(report.revenue_total_pln - report.expenses_total_pln);
}

/**
 * Adres bezpieczny do `href`: wyłącznie https. Baza pilnuje tego samego
 * więzem CHECK, ale strona publiczna nie powinna zakładać, że każdy wiersz
 * przeszedł przez tę migrację (dane z innego źródła, przyszła zmiana więzu).
 */
export function safeHttpsUrl(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Czy wartość jest dozwolonym rodzajem źródła (odczyt z bazy bywa szerszy niż typ). */
export function isFundingSourceType(value: unknown): value is FundingSourceType {
  return typeof value === "string" && (FUNDING_SOURCE_TYPES as readonly string[]).includes(value);
}

/** Czy wartość jest dozwolonym organem. */
export function isTransparencyBody(value: unknown): value is TransparencyBody {
  return typeof value === "string" && (TRANSPARENCY_BODIES as readonly string[]).includes(value);
}
