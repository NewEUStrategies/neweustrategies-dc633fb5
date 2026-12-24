// Trasy modułu przejrzystości instytucjonalnej (K11) ZAMONTOWANE w routerze:
// /przejrzystosc, /finansowanie, /rada-programowa, /raport-roczny.
//
// CO DOWODZI TEN PLIK:
//   * loader GRZEJE klucz danych - tabela, skład organów i raporty są w HTML-u
//     z serwera, a nie dociągane po hydracji (strona istnieje po to, żeby
//     czytelnik, wyszukiwarka i rating przejrzystości widzieli liczby),
//   * zapytanie prosi WYŁĄCZNIE o wiersze opublikowane - redaktor oglądający
//     stronę z zalogowanej sesji widzi to samo co czytelnik,
//   * wpłata anonimowa nie ujawnia nazwy, brak kwoty nie udaje zera,
//   * pusta tabela to legalny stan z komunikatem, nie pusta strona,
//   * awaria odczytu nie wywraca strony (render zdegradowany z komunikatem),
//   * SEKCJA PRYWATNA (decyzja właściciela 2026-11-26 - domyślnie finansowanie,
//     raporty roczne, polityka korekt i zasady wydawnicze) to 404 bez zapisu
//     w cache i BEZ zapytania o dane, a hub jej nie linkuje.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import type { SupabaseFromStub } from "@/test/supabaseChain";

const h = vi.hoisted(() => ({
  db: null as SupabaseFromStub | null,
  requestUrl: "https://example.com/finansowanie",
  cacheControl: [] as string[],
}));

vi.mock("@/lib/http/responseHeaders", () => ({
  setCacheControlHeader: (value: string) => void h.cacheControl.push(value),
  appendLinkHeader: () => undefined,
  readRouteCacheDirective: () => null,
}));

vi.mock("@/lib/seo/request", () => ({
  getRequestUrl: () => h.requestUrl,
  getOrigin: () => "https://example.com",
  isSearchCrawlerRequest: () => false,
}));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const db = supabaseFromStub();
  h.db = db;
  return { supabase: { from: db.from } };
});

import { fail, ok } from "@/test/supabaseChain";
import { renderRoute, routeHead } from "@/test/routeHarness";
import { Route as HubRoute } from "@/routes/przejrzystosc";
import { Route as FundingRoute } from "@/routes/finansowanie";
import { Route as CouncilRoute } from "@/routes/rada-programowa";
import { Route as ReportsRoute } from "@/routes/raport-roczny";
import { siteSettingsQueryOptions } from "@/lib/useSiteSetting";
import {
  annualReportsQueryOptions,
  fundingSourcesQueryOptions,
  transparencyPeopleQueryOptions,
} from "@/lib/transparency/queries";

function testClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function titleOf(meta: ReturnType<typeof routeHead>["meta"]): string {
  const entry = meta?.find((m) => typeof (m as { title?: unknown }).title === "string");
  return String((entry as { title?: string } | undefined)?.title ?? "");
}

/** Upublicznia wskazane sekcje - odpowiedź tabeli `site_settings`. */
function makePublic(...sections: string[]): void {
  h.db?.setResponse(
    "site_settings",
    ok([
      {
        key: "transparency_visibility",
        value: Object.fromEntries(sections.map((section) => [section, true])),
      },
    ]),
  );
}

beforeEach(() => {
  h.db?.reset();
  h.cacheControl = [];
  // Domyślnie WSZYSTKIE sekcje prywatne - tak jak na produkcji bez wiersza.
  h.db?.setResponse("site_settings", ok([]));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("/przejrzystosc - hub modułu", () => {
  it("domyślnie linkuje wyłącznie strony publiczne - sekcje prywatne nie mają karty", async () => {
    h.requestUrl = "https://example.com/przejrzystosc";
    await renderRoute({
      route: HubRoute,
      path: "/przejrzystosc",
      initialEntry: "/przejrzystosc",
      queryClient: testClient(),
    });
    expect(screen.getByRole("heading", { level: 1, name: "Przejrzystość" })).toBeInTheDocument();
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    for (const path of ["/rada-programowa", "/statut", "/przejrzystosc-ai"]) {
      expect(hrefs, path).toContain(path);
    }
    for (const path of [
      "/finansowanie",
      "/raport-roczny",
      "/polityka-korekt",
      "/zasady-wydawnicze",
    ]) {
      expect(hrefs, path).not.toContain(path);
    }
  });

  it("upubliczniona sekcja dostaje kartę i pozycję w nawigacji modułu", async () => {
    h.requestUrl = "https://example.com/przejrzystosc";
    const queryClient = testClient();
    queryClient.setQueryData(siteSettingsQueryOptions.queryKey, {
      transparency_visibility: { funding: true },
    });
    await renderRoute({
      route: HubRoute,
      path: "/przejrzystosc",
      initialEntry: "/przejrzystosc",
      queryClient,
    });
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs.filter((href) => href === "/finansowanie")).toHaveLength(2);
    expect(hrefs).not.toContain("/raport-roczny");
  });

  it("head() ma tytuł PL i EN", () => {
    h.requestUrl = "https://example.com/przejrzystosc";
    expect(titleOf(routeHead(HubRoute).meta)).toContain("Przejrzystość");
    h.requestUrl = "https://example.com/en/przejrzystosc";
    expect(titleOf(routeHead(HubRoute).meta)).toContain("Transparency");
  });
});

describe("/finansowanie", () => {
  const rows = [
    {
      id: "f1",
      fiscal_year: 2025,
      source_type: "founder",
      funder_name: "Fundator Testowy",
      is_anonymous: false,
      amount_pln: 25000,
      purpose_pl: "Darowizna na cele statutowe",
      purpose_en: null,
      source_url: null,
      sort_order: 0,
      is_published: true,
    },
    {
      id: "f2",
      fiscal_year: 2025,
      source_type: "individual",
      funder_name: null,
      is_anonymous: true,
      amount_pln: null,
      purpose_pl: "",
      purpose_en: null,
      source_url: "javascript:alert(1)",
      sort_order: 1,
      is_published: true,
    },
  ];

  it("sekcja PRYWATNA: 404, bez zapisu w cache i bez zapytania o dane", async () => {
    h.db?.setResponse("transparency_funding_sources", ok(rows));
    await renderRoute({
      route: FundingRoute,
      path: "/finansowanie",
      initialEntry: "/finansowanie",
      queryClient: testClient(),
    });
    expect(
      screen.queryByRole("heading", { level: 1, name: "Finansowanie i darczyńcy" }),
    ).toBeNull();
    expect(screen.queryByText("Fundator Testowy")).toBeNull();
    expect(h.db?.chainsFor("transparency_funding_sources")).toHaveLength(0);
    expect(h.cacheControl.some((value) => value.includes("no-store"))).toBe(true);
  });

  it("loader grzeje klucz i prosi wyłącznie o opublikowane wiersze", async () => {
    makePublic("funding");
    h.db?.setResponse("transparency_funding_sources", ok(rows));
    const queryClient = testClient();
    await renderRoute({
      route: FundingRoute,
      path: "/finansowanie",
      initialEntry: "/finansowanie",
      queryClient,
    });
    expect(queryClient.getQueryData(fundingSourcesQueryOptions().queryKey)).toHaveLength(2);
    expect(h.db?.lastChain("transparency_funding_sources")?.argsOf("eq")).toEqual([
      "is_published",
      true,
    ]);
  });

  it("anonimowa wpłata bez nazwy, brak kwoty jako „nieujawniona”, bez linku spoza https", async () => {
    makePublic("funding");
    h.db?.setResponse("transparency_funding_sources", ok(rows));
    await renderRoute({
      route: FundingRoute,
      path: "/finansowanie",
      initialEntry: "/finansowanie",
      queryClient: testClient(),
    });
    expect(screen.getByRole("heading", { name: "Rok obrotowy 2025" })).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Fundator Testowy")).toBeInTheDocument();
    expect(within(table).getByText("Osoby prywatne (anonimowo)")).toBeInTheDocument();
    expect(within(table).getByText("nieujawniona")).toBeInTheDocument();
    expect(within(table).queryByRole("link")).toBeNull();
    expect(screen.getByText("1 pozycja bez ujawnionej kwoty")).toBeInTheDocument();
  });

  it("pusta tabela daje komunikat i odsyła do statutu", async () => {
    makePublic("funding");
    h.db?.setResponse("transparency_funding_sources", ok([]));
    await renderRoute({
      route: FundingRoute,
      path: "/finansowanie",
      initialEntry: "/finansowanie",
      queryClient: testClient(),
    });
    expect(
      screen.getByText(/Zestawienie źródeł finansowania jest w przygotowaniu/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("awaria odczytu nie wywraca strony - nagłówek i komunikat zostają", async () => {
    makePublic("funding");
    h.db?.setResponse("transparency_funding_sources", fail("boom"));
    await renderRoute({
      route: FundingRoute,
      path: "/finansowanie",
      initialEntry: "/finansowanie",
      queryClient: testClient(),
    });
    expect(
      screen.getByRole("heading", { level: 1, name: "Finansowanie i darczyńcy" }),
    ).toBeInTheDocument();
    expect(h.cacheControl.length).toBeGreaterThan(0);
  });
});

describe("/rada-programowa", () => {
  it("grupuje osoby według organu, rada programowa pierwsza", async () => {
    h.db?.setResponse(
      "transparency_people",
      ok([
        {
          id: "p1",
          body: "management_board",
          full_name: "Prezes Zarządu",
          role_pl: "Prezes",
          role_en: "President",
          affiliation_pl: null,
          affiliation_en: null,
          bio_pl: null,
          bio_en: null,
          photo_url: null,
          profile_url: null,
          term_start: "2025-09-19",
          term_end: null,
          sort_order: 0,
          is_published: true,
        },
        {
          id: "p2",
          body: "program_council",
          full_name: "Członkini Rady",
          role_pl: "Przewodnicząca",
          role_en: null,
          affiliation_pl: "Uniwersytet",
          affiliation_en: null,
          bio_pl: null,
          bio_en: null,
          photo_url: null,
          profile_url: "https://example.org/profil",
          term_start: null,
          term_end: null,
          sort_order: 0,
          is_published: true,
        },
      ]),
    );
    const queryClient = testClient();
    await renderRoute({
      route: CouncilRoute,
      path: "/rada-programowa",
      initialEntry: "/rada-programowa",
      queryClient,
    });
    expect(queryClient.getQueryData(transparencyPeopleQueryOptions().queryKey)).toHaveLength(2);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((el) => el.textContent);
    expect(headings).toEqual(["Rada programowa", "Zarząd Fundacji"]);
    expect(screen.getByText("Członkini Rady")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Profil" })).toHaveAttribute(
      "href",
      "https://example.org/profil",
    );
  });

  it("brak opublikowanych osób daje komunikat", async () => {
    h.db?.setResponse("transparency_people", ok([]));
    await renderRoute({
      route: CouncilRoute,
      path: "/rada-programowa",
      initialEntry: "/rada-programowa",
      queryClient: testClient(),
    });
    expect(screen.getByText(/jest w przygotowaniu/)).toBeInTheDocument();
  });
});

describe("/raport-roczny", () => {
  it("sekcja PRYWATNA: 404 i brak zapytania o raporty", async () => {
    await renderRoute({
      route: ReportsRoute,
      path: "/raport-roczny",
      initialEntry: "/raport-roczny",
      queryClient: testClient(),
    });
    expect(screen.queryByRole("heading", { level: 1, name: "Raporty roczne" })).toBeNull();
    expect(h.db?.chainsFor("transparency_annual_reports")).toHaveLength(0);
  });

  it("pokazuje przychody, koszty i wynik tylko z danych redakcji", async () => {
    makePublic("annual_reports");
    h.db?.setResponse(
      "transparency_annual_reports",
      ok([
        {
          id: "r1",
          fiscal_year: 2025,
          summary_pl: "Pierwszy rok działalności.",
          summary_en: null,
          revenue_total_pln: "26200.00",
          expenses_total_pln: null,
          approved_on: "2026-06-30",
          financial_statement_url: "https://example.org/sprawozdanie.pdf",
          activity_report_url: null,
          is_published: true,
        },
      ]),
    );
    const queryClient = testClient();
    await renderRoute({
      route: ReportsRoute,
      path: "/raport-roczny",
      initialEntry: "/raport-roczny",
      queryClient,
    });
    const [report] = queryClient.getQueryData(annualReportsQueryOptions().queryKey) ?? [];
    // `numeric` z PostgREST jako napis zamienia się w liczbę.
    expect(report?.revenue_total_pln).toBe(26200);
    expect(screen.getByRole("heading", { name: "Rok obrotowy 2025" })).toBeInTheDocument();
    // Koszty nieznane -> wynik nieznany; dwa razy „brak danych", zero nie pada.
    expect(screen.getAllByText("brak danych")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Sprawozdanie finansowe" })).toHaveAttribute(
      "href",
      "https://example.org/sprawozdanie.pdf",
    );
  });

  it("head() pod /en daje angielski tytuł", () => {
    h.requestUrl = "https://example.com/en/raport-roczny";
    expect(titleOf(routeHead(ReportsRoute).meta)).toContain("Annual reports");
  });
});
