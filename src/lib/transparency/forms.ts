// Formularze panelu /admin/transparency: szkic (wartości pól jako napisy,
// tak jak trzyma je natywny <input>) <-> wiersz bazy, z walidacją zgodną
// z więzami CHECK migracji 20261125120000.
//
// ODRZUCAMY, NIE PRZYCINAMY. Za długi tekst albo zła kwota kończą się
// komunikatem, a nie cichym obcięciem: zapis musi być tym, co redaktor
// widział w polu (AGENTS.md - limity wspólne dla klienta i bazy). Te same
// limity niosą atrybuty `maxLength` pól.
//
// Czyste funkcje - testy w `__tests__/forms.test.ts`.
import {
  FUNDING_SOURCE_TYPES,
  TRANSPARENCY_BODIES,
  isFundingSourceType,
  isTransparencyBody,
  type AnnualReport,
  type FundingSource,
  type FundingSourceType,
  type TransparencyBody,
  type TransparencyPerson,
} from "./model";

/** Lustro limitów długości z więzów CHECK migracji 20261125120000. */
export const TRANSPARENCY_LIMITS = {
  funderName: 200,
  purpose: 600,
  fullName: 160,
  role: 120,
  affiliation: 240,
  bio: 1200,
  summary: 4000,
  url: 2048,
} as const;

export const MIN_FISCAL_YEAR = 2000;
export const MAX_FISCAL_YEAR = 2100;

/** Kod błędu walidacji - klucz słownika `adminTransparency.errors.*`. */
export type TransparencyFormError =
  | "year"
  | "sourceType"
  | "funderName"
  | "amount"
  | "url"
  | "tooLong"
  | "fullName"
  | "body"
  | "date"
  | "termOrder"
  | "sortOrder";

export type FormResult<T> = { ok: true; payload: T } | { ok: false; error: TransparencyFormError };

// --- wspólne pomocniki -------------------------------------------------------

function optionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function tooLong(value: string | null, limit: number): boolean {
  return value != null && value.length > limit;
}

/** Rok obrotowy jako liczba całkowita z zakresu więzu; `null` = niepoprawny. */
export function parseFiscalYear(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d{4}$/.test(trimmed)) return null;
  const year = Number(trimmed);
  return year >= MIN_FISCAL_YEAR && year <= MAX_FISCAL_YEAR ? year : null;
}

/**
 * Kwota w złotych: pusta = `null` (nieujawniona), inaczej liczba nieujemna
 * z najwyżej dwoma miejscami po przecinku. Przecinek dziesiętny i spacje
 * tysięcy są akceptowane, bo tak redaktor wpisuje kwoty po polsku.
 * `undefined` = wartość niepoprawna.
 */
export function parseAmount(value: string): number | null | undefined {
  const compact = value.replace(/[\s\u00a0]/g, "").replace(",", ".");
  if (compact === "") return null;
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(compact)) return undefined;
  return Number(compact);
}

/** Adres https albo `null` dla pustego pola; `undefined` = niepoprawny. */
export function parseHttpsUrl(value: string): string | null | undefined {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > TRANSPARENCY_LIMITS.url || /\s/.test(trimmed)) return undefined;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" ? trimmed : undefined;
  } catch {
    return undefined;
  }
}

/** Data `RRRR-MM-DD` z natywnego pola albo `null`; `undefined` = niepoprawna. */
export function parseDateOnly(value: string): string | null | undefined {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return undefined;
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed
    ? undefined
    : trimmed;
}

function parseSortOrder(value: string): number | undefined {
  const trimmed = value.trim();
  if (trimmed === "") return 0;
  if (!/^-?\d{1,6}$/.test(trimmed)) return undefined;
  return Number(trimmed);
}

function amountToField(value: number | null): string {
  return value == null ? "" : String(value);
}

// --- źródła finansowania -----------------------------------------------------

export interface FundingDraft {
  fiscal_year: string;
  source_type: FundingSourceType;
  funder_name: string;
  is_anonymous: boolean;
  amount_pln: string;
  purpose_pl: string;
  purpose_en: string;
  source_url: string;
  sort_order: string;
  is_published: boolean;
}

export type FundingPayload = Omit<FundingSource, "id">;

export function emptyFundingDraft(year: number): FundingDraft {
  return {
    fiscal_year: String(year),
    source_type: FUNDING_SOURCE_TYPES[0],
    funder_name: "",
    is_anonymous: false,
    amount_pln: "",
    purpose_pl: "",
    purpose_en: "",
    source_url: "",
    sort_order: "0",
    is_published: false,
  };
}

export function fundingDraftFromRow(row: FundingSource): FundingDraft {
  return {
    fiscal_year: String(row.fiscal_year),
    source_type: row.source_type,
    funder_name: row.funder_name ?? "",
    is_anonymous: row.is_anonymous,
    amount_pln: amountToField(row.amount_pln),
    purpose_pl: row.purpose_pl ?? "",
    purpose_en: row.purpose_en ?? "",
    source_url: row.source_url ?? "",
    sort_order: String(row.sort_order ?? 0),
    is_published: row.is_published,
  };
}

export function toFundingPayload(draft: FundingDraft): FormResult<FundingPayload> {
  const fiscalYear = parseFiscalYear(draft.fiscal_year);
  if (fiscalYear == null) return { ok: false, error: "year" };
  if (!isFundingSourceType(draft.source_type)) return { ok: false, error: "sourceType" };
  // Wpłata anonimowa NIE niesie nazwy (więz `transparency_funding_anonymity`):
  // nazwa wpisana przed zaznaczeniem anonimowości nie trafia do bazy.
  const funderName = draft.is_anonymous ? null : optionalText(draft.funder_name);
  if (!draft.is_anonymous && funderName == null) return { ok: false, error: "funderName" };
  const amount = parseAmount(draft.amount_pln);
  if (amount === undefined) return { ok: false, error: "amount" };
  const url = parseHttpsUrl(draft.source_url);
  if (url === undefined) return { ok: false, error: "url" };
  const sortOrder = parseSortOrder(draft.sort_order);
  if (sortOrder === undefined) return { ok: false, error: "sortOrder" };
  const purposePl = draft.purpose_pl.trim();
  const purposeEn = optionalText(draft.purpose_en);
  if (
    tooLong(funderName, TRANSPARENCY_LIMITS.funderName) ||
    tooLong(purposePl, TRANSPARENCY_LIMITS.purpose) ||
    tooLong(purposeEn, TRANSPARENCY_LIMITS.purpose)
  ) {
    return { ok: false, error: "tooLong" };
  }
  return {
    ok: true,
    payload: {
      fiscal_year: fiscalYear,
      source_type: draft.source_type,
      funder_name: funderName,
      is_anonymous: draft.is_anonymous,
      amount_pln: amount,
      purpose_pl: purposePl,
      purpose_en: purposeEn,
      source_url: url,
      sort_order: sortOrder,
      is_published: draft.is_published,
    },
  };
}

// --- osoby w organach --------------------------------------------------------

export interface PersonDraft {
  body: TransparencyBody;
  full_name: string;
  role_pl: string;
  role_en: string;
  affiliation_pl: string;
  affiliation_en: string;
  bio_pl: string;
  bio_en: string;
  photo_url: string;
  profile_url: string;
  term_start: string;
  term_end: string;
  sort_order: string;
  is_published: boolean;
}

export type PersonPayload = Omit<TransparencyPerson, "id">;

export function emptyPersonDraft(): PersonDraft {
  return {
    body: TRANSPARENCY_BODIES[0],
    full_name: "",
    role_pl: "",
    role_en: "",
    affiliation_pl: "",
    affiliation_en: "",
    bio_pl: "",
    bio_en: "",
    photo_url: "",
    profile_url: "",
    term_start: "",
    term_end: "",
    sort_order: "0",
    is_published: false,
  };
}

export function personDraftFromRow(row: TransparencyPerson): PersonDraft {
  return {
    body: row.body,
    full_name: row.full_name,
    role_pl: row.role_pl ?? "",
    role_en: row.role_en ?? "",
    affiliation_pl: row.affiliation_pl ?? "",
    affiliation_en: row.affiliation_en ?? "",
    bio_pl: row.bio_pl ?? "",
    bio_en: row.bio_en ?? "",
    photo_url: row.photo_url ?? "",
    profile_url: row.profile_url ?? "",
    term_start: row.term_start ?? "",
    term_end: row.term_end ?? "",
    sort_order: String(row.sort_order ?? 0),
    is_published: row.is_published,
  };
}

export function toPersonPayload(draft: PersonDraft): FormResult<PersonPayload> {
  if (!isTransparencyBody(draft.body)) return { ok: false, error: "body" };
  const fullName = draft.full_name.trim();
  if (!fullName) return { ok: false, error: "fullName" };
  const photo = parseHttpsUrl(draft.photo_url);
  const profile = parseHttpsUrl(draft.profile_url);
  if (photo === undefined || profile === undefined) return { ok: false, error: "url" };
  const termStart = parseDateOnly(draft.term_start);
  const termEnd = parseDateOnly(draft.term_end);
  if (termStart === undefined || termEnd === undefined) return { ok: false, error: "date" };
  if (termStart && termEnd && termEnd < termStart) return { ok: false, error: "termOrder" };
  const sortOrder = parseSortOrder(draft.sort_order);
  if (sortOrder === undefined) return { ok: false, error: "sortOrder" };
  const rolePl = draft.role_pl.trim();
  const roleEn = optionalText(draft.role_en);
  const affiliationPl = optionalText(draft.affiliation_pl);
  const affiliationEn = optionalText(draft.affiliation_en);
  const bioPl = optionalText(draft.bio_pl);
  const bioEn = optionalText(draft.bio_en);
  if (
    tooLong(fullName, TRANSPARENCY_LIMITS.fullName) ||
    tooLong(rolePl, TRANSPARENCY_LIMITS.role) ||
    tooLong(roleEn, TRANSPARENCY_LIMITS.role) ||
    tooLong(affiliationPl, TRANSPARENCY_LIMITS.affiliation) ||
    tooLong(affiliationEn, TRANSPARENCY_LIMITS.affiliation) ||
    tooLong(bioPl, TRANSPARENCY_LIMITS.bio) ||
    tooLong(bioEn, TRANSPARENCY_LIMITS.bio)
  ) {
    return { ok: false, error: "tooLong" };
  }
  return {
    ok: true,
    payload: {
      body: draft.body,
      full_name: fullName,
      role_pl: rolePl,
      role_en: roleEn,
      affiliation_pl: affiliationPl,
      affiliation_en: affiliationEn,
      bio_pl: bioPl,
      bio_en: bioEn,
      photo_url: photo,
      profile_url: profile,
      term_start: termStart,
      term_end: termEnd,
      sort_order: sortOrder,
      is_published: draft.is_published,
    },
  };
}

// --- raporty roczne ----------------------------------------------------------

export interface ReportDraft {
  fiscal_year: string;
  summary_pl: string;
  summary_en: string;
  revenue_total_pln: string;
  expenses_total_pln: string;
  approved_on: string;
  financial_statement_url: string;
  activity_report_url: string;
  is_published: boolean;
}

export type ReportPayload = Omit<AnnualReport, "id">;

export function emptyReportDraft(year: number): ReportDraft {
  return {
    fiscal_year: String(year),
    summary_pl: "",
    summary_en: "",
    revenue_total_pln: "",
    expenses_total_pln: "",
    approved_on: "",
    financial_statement_url: "",
    activity_report_url: "",
    is_published: false,
  };
}

export function reportDraftFromRow(row: AnnualReport): ReportDraft {
  return {
    fiscal_year: String(row.fiscal_year),
    summary_pl: row.summary_pl ?? "",
    summary_en: row.summary_en ?? "",
    revenue_total_pln: amountToField(row.revenue_total_pln),
    expenses_total_pln: amountToField(row.expenses_total_pln),
    approved_on: row.approved_on ?? "",
    financial_statement_url: row.financial_statement_url ?? "",
    activity_report_url: row.activity_report_url ?? "",
    is_published: row.is_published,
  };
}

export function toReportPayload(draft: ReportDraft): FormResult<ReportPayload> {
  const fiscalYear = parseFiscalYear(draft.fiscal_year);
  if (fiscalYear == null) return { ok: false, error: "year" };
  const revenue = parseAmount(draft.revenue_total_pln);
  const expenses = parseAmount(draft.expenses_total_pln);
  if (revenue === undefined || expenses === undefined) return { ok: false, error: "amount" };
  const approvedOn = parseDateOnly(draft.approved_on);
  if (approvedOn === undefined) return { ok: false, error: "date" };
  const statement = parseHttpsUrl(draft.financial_statement_url);
  const activity = parseHttpsUrl(draft.activity_report_url);
  if (statement === undefined || activity === undefined) return { ok: false, error: "url" };
  const summaryPl = draft.summary_pl.trim();
  const summaryEn = optionalText(draft.summary_en);
  if (
    tooLong(summaryPl, TRANSPARENCY_LIMITS.summary) ||
    tooLong(summaryEn, TRANSPARENCY_LIMITS.summary)
  ) {
    return { ok: false, error: "tooLong" };
  }
  return {
    ok: true,
    payload: {
      fiscal_year: fiscalYear,
      summary_pl: summaryPl,
      summary_en: summaryEn,
      revenue_total_pln: revenue,
      expenses_total_pln: expenses,
      approved_on: approvedOn,
      financial_statement_url: statement,
      activity_report_url: activity,
      is_published: draft.is_published,
    },
  };
}
