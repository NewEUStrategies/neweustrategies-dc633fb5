// Obudowa server fn rejestru: walidacja wejścia, bramka roli admin i przekazanie
// parametrów do warstwy danych.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callServerFn, asSpec } from "@/test/serverFn";

vi.mock("@tanstack/react-start", async () => (await import("@/test/serverFn")).reactStartStub());
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const assertAdmin = vi.fn(async () => ({ tenantId: "77777777-7777-4777-8777-777777777777" }));
const loadMonetizationLedger = vi.fn(async (_input: Record<string, unknown>) => ({
  section: "donations",
  rows: [],
  total: 0,
}));

vi.mock("@/lib/billing/diagnostics.server", () => ({ assertAdmin }));
vi.mock("@/lib/admin/monetization/ledger.server", () => ({ loadMonetizationLedger }));

import { listMonetizationLedger } from "@/lib/admin/monetization/ledger.functions";

const USER = "55555555-5555-4555-8555-555555555555";
const ctx = () => ({ supabase: { from: vi.fn() }, userId: USER });

beforeEach(() => {
  assertAdmin.mockClear();
  loadMonetizationLedger.mockClear();
});

describe("listMonetizationLedger", () => {
  it("weryfikuje rolę admina przed odczytem i czyta klientem JEGO sesji", async () => {
    const context = ctx();
    await callServerFn(
      asSpec(listMonetizationLedger),
      { environment: "all", section: "grants", page: 3, pageSize: 20 },
      context,
    );
    expect(assertAdmin).toHaveBeenCalledTimes(1);
    // Zakres (rola, najemca) bierze baza z sesji - klient serwisowy omijałby RLS.
    expect(loadMonetizationLedger).toHaveBeenCalledWith({
      client: context.supabase,
      environment: "all",
      section: "grants",
      page: 3,
      pageSize: 20,
    });
  });

  it("domyślnie: wpłaty produkcyjne, pierwsza strona", async () => {
    await callServerFn(asSpec(listMonetizationLedger), {}, ctx());
    expect(loadMonetizationLedger).toHaveBeenCalledWith(
      expect.objectContaining({
        environment: "live",
        section: "donations",
        page: 1,
        pageSize: 50,
      }),
    );
  });

  it("odrzuca nieznane środowisko, sekcję i rozmiar strony poza zakresem", async () => {
    await expect(
      callServerFn(asSpec(listMonetizationLedger), { environment: "staging" }, ctx()),
    ).rejects.toThrow();
    await expect(
      callServerFn(asSpec(listMonetizationLedger), { section: "orders" }, ctx()),
    ).rejects.toThrow();
    await expect(
      callServerFn(asSpec(listMonetizationLedger), { pageSize: 5000 }, ctx()),
    ).rejects.toThrow();
    expect(loadMonetizationLedger).not.toHaveBeenCalled();
  });

  it("brak uprawnień blokuje odczyt rejestru", async () => {
    assertAdmin.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(
      callServerFn(asSpec(listMonetizationLedger), { environment: "live" }, ctx()),
    ).rejects.toThrow("Forbidden");
    expect(loadMonetizationLedger).not.toHaveBeenCalled();
  });
});
