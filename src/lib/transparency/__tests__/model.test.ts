import { describe, expect, it } from "vitest";
import {
  annualResult,
  fundingDisplayName,
  groupFundingByYear,
  groupPeopleByBody,
  pickText,
  safeHttpsUrl,
  sharePercent,
  type AnnualReport,
  type FundingSource,
  type TransparencyPerson,
} from "../model";

function source(overrides: Partial<FundingSource>): FundingSource {
  return {
    id: "s",
    fiscal_year: 2025,
    source_type: "company",
    funder_name: "Firma",
    is_anonymous: false,
    amount_pln: 100,
    purpose_pl: "",
    purpose_en: null,
    source_url: null,
    sort_order: 0,
    is_published: true,
    ...overrides,
  };
}

function person(overrides: Partial<TransparencyPerson>): TransparencyPerson {
  return {
    id: "p",
    body: "program_council",
    full_name: "Osoba",
    role_pl: "",
    role_en: null,
    affiliation_pl: null,
    affiliation_en: null,
    bio_pl: null,
    bio_en: null,
    photo_url: null,
    profile_url: null,
    term_start: null,
    term_end: null,
    sort_order: 0,
    is_published: true,
    ...overrides,
  };
}

describe("groupFundingByYear", () => {
  it("grupuje po roku (najnowszy pierwszy) i sumuje wyłącznie kwoty ujawnione", () => {
    const years = groupFundingByYear([
      source({ id: "a", fiscal_year: 2025, source_type: "founder", amount_pln: 25000 }),
      source({ id: "b", fiscal_year: 2026, source_type: "company", amount_pln: 1000.1 }),
      source({ id: "c", fiscal_year: 2026, source_type: "company", amount_pln: 999.9 }),
      source({ id: "d", fiscal_year: 2026, source_type: "individual", amount_pln: null }),
    ]);
    expect(years.map((y) => y.year)).toEqual([2026, 2025]);
    expect(years[0].disclosedTotal).toBe(2000);
    expect(years[0].undisclosedCount).toBe(1);
    expect(years[0].byType).toEqual([{ type: "company", total: 2000 }]);
    expect(years[1].disclosedTotal).toBe(25000);
  });

  it("porządkuje w roku po sort_order, potem kwota malejąco, brak kwoty na końcu", () => {
    const [year] = groupFundingByYear([
      source({ id: "small", amount_pln: 10 }),
      source({ id: "none", amount_pln: null }),
      source({ id: "big", amount_pln: 500 }),
      source({ id: "pinned", amount_pln: 1, sort_order: -1 }),
    ]);
    expect(year.sources.map((s) => s.id)).toEqual(["pinned", "big", "small", "none"]);
  });

  it("pusta lista daje pustą listę lat (strona pokazuje wtedy komunikat, nie zera)", () => {
    expect(groupFundingByYear([])).toEqual([]);
  });
});

describe("fundingDisplayName", () => {
  it("wpłata anonimowa pokazuje rodzaj źródła z dopiskiem, nigdy nazwy", () => {
    const anon = source({ is_anonymous: true, funder_name: null, source_type: "individual" });
    expect(fundingDisplayName(anon, "pl")).toBe("Osoby prywatne (anonimowo)");
    expect(fundingDisplayName(anon, "en")).toBe("Individuals (anonymous)");
  });

  it("wpłata jawna pokazuje nazwę darczyńcy", () => {
    expect(fundingDisplayName(source({ funder_name: "  Fundacja X " }), "pl")).toBe("Fundacja X");
  });
});

describe("sharePercent", () => {
  it("liczy udział z jednym miejscem po przecinku i nie dzieli przez zero", () => {
    expect(sharePercent(1, 3)).toBe(33.3);
    expect(sharePercent(5, 0)).toBe(0);
  });
});

describe("groupPeopleByBody", () => {
  it("trzyma stałą kolejność organów i pomija puste", () => {
    const groups = groupPeopleByBody([
      person({ id: "z", body: "management_board", full_name: "Zarządca" }),
      person({ id: "r2", body: "program_council", full_name: "Bartosz", sort_order: 1 }),
      person({ id: "r1", body: "program_council", full_name: "Celina", sort_order: 0 }),
    ]);
    expect(groups.map((g) => g.body)).toEqual(["program_council", "management_board"]);
    expect(groups[0].people.map((p) => p.id)).toEqual(["r1", "r2"]);
  });
});

describe("annualResult", () => {
  const report: AnnualReport = {
    id: "r",
    fiscal_year: 2025,
    summary_pl: "",
    summary_en: null,
    revenue_total_pln: 26200,
    expenses_total_pln: 18000.5,
    approved_on: null,
    financial_statement_url: null,
    activity_report_url: null,
    is_published: true,
  };

  it("liczy wynik tylko przy obu znanych wielkościach", () => {
    expect(annualResult(report)).toBe(8199.5);
    expect(annualResult({ ...report, expenses_total_pln: null })).toBeNull();
  });
});

describe("safeHttpsUrl i pickText", () => {
  it("przepuszcza wyłącznie https - javascript:, data: i http odpadają", () => {
    expect(safeHttpsUrl("https://example.org/a")).toBe("https://example.org/a");
    expect(safeHttpsUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpsUrl("http://example.org")).toBeNull();
    expect(safeHttpsUrl("data:text/html,x")).toBeNull();
    expect(safeHttpsUrl("  ")).toBeNull();
  });

  it("cofa się do drugiej wersji językowej przy pustym tekście", () => {
    expect(pickText("Polski", null, "en")).toBe("Polski");
    expect(pickText("Polski", "English", "en")).toBe("English");
    expect(pickText("", "English", "pl")).toBe("English");
  });
});
