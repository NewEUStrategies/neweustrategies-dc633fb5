// Zapytania modułu przejrzystości instytucjonalnej.
//
// PUBLICZNE (strony /finansowanie, /rada-programowa, /raport-roczny,
// /przejrzystosc): RLS wpuszcza anon wyłącznie na OPUBLIKOWANE wiersze tenanta
// hosta (migracja 20261125120000), więc filtr `is_published` w zapytaniu jest
// powtórzeniem polityki, nie jedyną obroną - stoi tu, żeby redaktor oglądający
// stronę publiczną z zalogowanej sesji widział to samo co czytelnik, a nie
// swoje szkice (polityka redakcyjna wpuszcza go na całość).
//
// Dane zmieniają się raz na tygodnie, a czyta je każde wejście na stronę -
// 5 min w cache'u izolatu (`edgeTtlCache`, per tenant hosta) zdejmuje
// round-trip ze ścieżki pierwszego bajtu, jak przy dokumentach prawnych.
//
// PANEL (/admin/transparency): osobne klucze `["admin", ...]`, wszystkie
// wiersze tenanta sesji, także szkice.
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { edgeTtlCache } from "@/lib/ssrCache";
import {
  ANNUAL_REPORT_COLUMNS,
  FUNDING_SOURCE_COLUMNS,
  TRANSPARENCY_PERSON_COLUMNS,
  isFundingSourceType,
  isTransparencyBody,
  type AnnualReport,
  type FundingSource,
  type TransparencyPerson,
} from "./model";

export const TRANSPARENCY_TTL_MS = 5 * 60_000;

/** Fallbacki renderu zdegradowanego (patrz lib/ssr/resilientLoad). */
export const NO_FUNDING_SOURCES: FundingSource[] = [];
export const NO_TRANSPARENCY_PEOPLE: TransparencyPerson[] = [];
export const NO_ANNUAL_REPORTS: AnnualReport[] = [];

/** PostgREST oddaje `numeric` jako liczbę albo napis - zależnie od wersji i rozmiaru. */
function toAmount(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function toFundingSources(rows: readonly Record<string, unknown>[]): FundingSource[] {
  return rows
    .filter((row) => isFundingSourceType(row.source_type))
    .map((row) => ({
      ...(row as unknown as FundingSource),
      amount_pln: toAmount(row.amount_pln),
    }));
}

function toPeople(rows: readonly Record<string, unknown>[]): TransparencyPerson[] {
  return rows.filter((row) => isTransparencyBody(row.body)) as unknown as TransparencyPerson[];
}

function toReports(rows: readonly Record<string, unknown>[]): AnnualReport[] {
  return rows.map((row) => ({
    ...(row as unknown as AnnualReport),
    revenue_total_pln: toAmount(row.revenue_total_pln),
    expenses_total_pln: toAmount(row.expenses_total_pln),
  }));
}

async function fetchFundingSources(onlyPublished: boolean): Promise<FundingSource[]> {
  let query = supabase
    .from("transparency_funding_sources")
    .select(FUNDING_SOURCE_COLUMNS)
    .order("fiscal_year", { ascending: false })
    .order("sort_order", { ascending: true })
    .limit(1000);
  if (onlyPublished) query = query.eq("is_published", true);
  const { data, error } = await query;
  if (error) throw error;
  return toFundingSources((data ?? []) as unknown as Record<string, unknown>[]);
}

async function fetchPeople(onlyPublished: boolean): Promise<TransparencyPerson[]> {
  let query = supabase
    .from("transparency_people")
    .select(TRANSPARENCY_PERSON_COLUMNS)
    .order("body", { ascending: true })
    .order("sort_order", { ascending: true })
    .limit(500);
  if (onlyPublished) query = query.eq("is_published", true);
  const { data, error } = await query;
  if (error) throw error;
  return toPeople((data ?? []) as unknown as Record<string, unknown>[]);
}

async function fetchReports(onlyPublished: boolean): Promise<AnnualReport[]> {
  let query = supabase
    .from("transparency_annual_reports")
    .select(ANNUAL_REPORT_COLUMNS)
    .order("fiscal_year", { ascending: false })
    .limit(100);
  if (onlyPublished) query = query.eq("is_published", true);
  const { data, error } = await query;
  if (error) throw error;
  return toReports((data ?? []) as unknown as Record<string, unknown>[]);
}

export const fundingSourcesQueryOptions = () =>
  queryOptions({
    queryKey: ["public", "transparency", "funding"] as const,
    queryFn: () =>
      edgeTtlCache("transparency:funding", TRANSPARENCY_TTL_MS, () => fetchFundingSources(true)),
    staleTime: TRANSPARENCY_TTL_MS,
  });

export const transparencyPeopleQueryOptions = () =>
  queryOptions({
    queryKey: ["public", "transparency", "people"] as const,
    queryFn: () =>
      edgeTtlCache("transparency:people", TRANSPARENCY_TTL_MS, () => fetchPeople(true)),
    staleTime: TRANSPARENCY_TTL_MS,
  });

export const annualReportsQueryOptions = () =>
  queryOptions({
    queryKey: ["public", "transparency", "reports"] as const,
    queryFn: () =>
      edgeTtlCache("transparency:reports", TRANSPARENCY_TTL_MS, () => fetchReports(true)),
    staleTime: TRANSPARENCY_TTL_MS,
  });

export const adminFundingSourcesQueryOptions = () =>
  queryOptions({
    queryKey: ["admin", "transparency", "funding"] as const,
    queryFn: () => fetchFundingSources(false),
  });

export const adminTransparencyPeopleQueryOptions = () =>
  queryOptions({
    queryKey: ["admin", "transparency", "people"] as const,
    queryFn: () => fetchPeople(false),
  });

export const adminAnnualReportsQueryOptions = () =>
  queryOptions({
    queryKey: ["admin", "transparency", "reports"] as const,
    queryFn: () => fetchReports(false),
  });
