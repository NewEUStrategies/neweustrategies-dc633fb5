import { describe, expect, it } from "vitest";
import {
  TRANSPARENCY_LIMITS,
  emptyFundingDraft,
  emptyPersonDraft,
  emptyReportDraft,
  fundingDraftFromRow,
  parseAmount,
  parseDateOnly,
  parseFiscalYear,
  parseHttpsUrl,
  toFundingPayload,
  toPersonPayload,
  toReportPayload,
} from "../forms";

describe("parsery pól", () => {
  it("rok obrotowy: cztery cyfry w zakresie więzu bazy", () => {
    expect(parseFiscalYear("2025")).toBe(2025);
    expect(parseFiscalYear(" 2025 ")).toBe(2025);
    expect(parseFiscalYear("1999")).toBeNull();
    expect(parseFiscalYear("25")).toBeNull();
    expect(parseFiscalYear("2025.5")).toBeNull();
  });

  it("kwota: pusta = nieujawniona, polski zapis przyjęty, ujemna i trzy miejsca odrzucone", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("25 000,50")).toBe(25000.5);
    expect(parseAmount("1 200")).toBe(1200);
    expect(parseAmount("-1")).toBeUndefined();
    expect(parseAmount("1,234")).toBeUndefined();
    expect(parseAmount("abc")).toBeUndefined();
  });

  it("adres: tylko https, bez spacji", () => {
    expect(parseHttpsUrl("")).toBeNull();
    expect(parseHttpsUrl("https://krs.example/x")).toBe("https://krs.example/x");
    expect(parseHttpsUrl("http://x.example")).toBeUndefined();
    expect(parseHttpsUrl("javascript:alert(1)")).toBeUndefined();
    expect(parseHttpsUrl("https://a.example/b c")).toBeUndefined();
  });

  it("data: RRRR-MM-DD z kalendarza, bez przesunięć i bez dat nieistniejących", () => {
    expect(parseDateOnly("")).toBeNull();
    expect(parseDateOnly("2026-06-30")).toBe("2026-06-30");
    expect(parseDateOnly("2026-02-30")).toBeUndefined();
    expect(parseDateOnly("30.06.2026")).toBeUndefined();
  });
});

describe("toFundingPayload", () => {
  it("wpłata anonimowa NIE niesie nazwy, nawet wpisanej przed zaznaczeniem", () => {
    const result = toFundingPayload({
      ...emptyFundingDraft(2025),
      source_type: "individual",
      funder_name: "Jan Kowalski",
      is_anonymous: true,
      amount_pln: "1200",
    });
    expect(result).toEqual({
      ok: true,
      payload: expect.objectContaining({
        funder_name: null,
        is_anonymous: true,
        amount_pln: 1200,
      }),
    });
  });

  it("wpłata jawna bez nazwy jest odrzucana", () => {
    expect(toFundingPayload({ ...emptyFundingDraft(2025), funder_name: "  " })).toEqual({
      ok: false,
      error: "funderName",
    });
  });

  it("za długi cel jest ODRZUCANY, nie przycinany", () => {
    const result = toFundingPayload({
      ...emptyFundingDraft(2025),
      funder_name: "Firma",
      purpose_pl: "x".repeat(TRANSPARENCY_LIMITS.purpose + 1),
    });
    expect(result).toEqual({ ok: false, error: "tooLong" });
  });

  it("wiersz -> szkic -> ładunek zachowuje wartości", () => {
    const row = {
      id: "1",
      fiscal_year: 2025,
      source_type: "founder" as const,
      funder_name: "Fundator",
      is_anonymous: false,
      amount_pln: 25000,
      purpose_pl: "Darowizna na cele statutowe",
      purpose_en: null,
      source_url: "https://example.org/umowa",
      sort_order: 2,
      is_published: true,
    };
    const result = toFundingPayload(fundingDraftFromRow(row));
    const { id: _id, ...expected } = row;
    expect(result).toEqual({ ok: true, payload: expected });
  });
});

describe("toPersonPayload", () => {
  it("wymaga imienia i nazwiska oraz poprawnej kolejności kadencji", () => {
    expect(toPersonPayload(emptyPersonDraft())).toEqual({ ok: false, error: "fullName" });
    expect(
      toPersonPayload({
        ...emptyPersonDraft(),
        full_name: "Osoba",
        term_start: "2026-01-01",
        term_end: "2025-01-01",
      }),
    ).toEqual({ ok: false, error: "termOrder" });
  });

  it("puste pola opcjonalne zapisują się jako null", () => {
    const result = toPersonPayload({ ...emptyPersonDraft(), full_name: " Anna Nowak " });
    expect(result).toEqual({
      ok: true,
      payload: expect.objectContaining({
        full_name: "Anna Nowak",
        role_en: null,
        affiliation_pl: null,
        photo_url: null,
        term_start: null,
      }),
    });
  });

  it("odrzuca zdjęcie spoza https", () => {
    expect(
      toPersonPayload({
        ...emptyPersonDraft(),
        full_name: "X",
        photo_url: "http://a.example/p.jpg",
      }),
    ).toEqual({ ok: false, error: "url" });
  });
});

describe("toReportPayload", () => {
  it("przyjmuje raport z kwotami i datą zatwierdzenia", () => {
    const result = toReportPayload({
      ...emptyReportDraft(2025),
      revenue_total_pln: "26 200",
      expenses_total_pln: "18000,50",
      approved_on: "2026-06-30",
    });
    expect(result).toEqual({
      ok: true,
      payload: expect.objectContaining({
        fiscal_year: 2025,
        revenue_total_pln: 26200,
        expenses_total_pln: 18000.5,
        approved_on: "2026-06-30",
      }),
    });
  });

  it("odrzuca niepoprawną kwotę", () => {
    expect(toReportPayload({ ...emptyReportDraft(2025), revenue_total_pln: "dużo" })).toEqual({
      ok: false,
      error: "amount",
    });
  });
});
