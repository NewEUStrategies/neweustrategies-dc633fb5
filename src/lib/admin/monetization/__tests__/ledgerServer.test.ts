// Warstwa danych rejestru monetyzacji: parametry RPC i mapowanie odpowiedzi.
//
// Sumy z CAŁEJ tabeli, filtr środowiska, zwroty i izolację najemcy dowodzi
// `supabase/tests/monetization_ledger_totals_test.sql` - liczy je baza. Tu
// dowodem jest to, że moduł niczego nie dolicza z wczytanej strony i że pusta
// odpowiedź nie udaje pustego rejestru.
import { describe, expect, it, vi } from "vitest";

import { loadMonetizationLedger } from "@/lib/admin/monetization/ledger.server";

const SUMMARY = {
  paid_totals: [
    { currency: "PLN", net_minor: 1_160_000, refunds_minor: 49_800, count: 240 },
    { currency: "EUR", net_minor: 9_000, refunds_minor: 0, count: 3 },
  ],
  donation_count: 247,
  pending_count: 4,
  active_grants: 158,
  active_gift_links: 12,
};

function client(data: unknown, error: { message: string } | null = null) {
  return { rpc: vi.fn(async () => ({ data, error })) };
}

const INPUT = { environment: "live", section: "donations", page: 1, pageSize: 50 } as const;

describe("loadMonetizationLedger", () => {
  it("strona i filtry jadą do RPC, a kafle są z podsumowania bazy, nie z wierszy strony", async () => {
    const db = client({
      section: "donations",
      total: 247,
      rows: [
        {
          id: "d1",
          amount_minor: 10_000,
          refunded_minor: 2_500,
          currency: "PLN",
          status: "paid",
          recurring: true,
          donor_email: "anna@example.com",
          environment: "live",
          provider: "stripe",
          created_at: "2026-08-01T10:00:00.000Z",
          paid_at: "2026-08-01T10:01:00.000Z",
        },
      ],
      summary: SUMMARY,
    });
    const out = await loadMonetizationLedger({ client: db, ...INPUT, page: 3 });

    expect(db.rpc).toHaveBeenCalledWith("admin_monetization_ledger", {
      p_environment: "live",
      p_section: "donations",
      p_limit: 50,
      p_offset: 100,
    });
    expect(out).toMatchObject({ section: "donations", environment: "live", total: 247 });
    // Zwrot częściowy przy statusie `paid` - dotąd niewidoczny.
    expect(out.rows).toEqual([
      {
        id: "d1",
        amountCents: 10_000,
        refundedCents: 2_500,
        currency: "PLN",
        status: "paid",
        recurring: true,
        donorEmail: "anna@example.com",
        environment: "live",
        createdAt: "2026-08-01T10:00:00.000Z",
        paidAt: "2026-08-01T10:01:00.000Z",
      },
    ]);
    expect(out.summary).toEqual({
      paidTotals: [
        { currency: "PLN", netCents: 1_160_000, refundsCents: 49_800, count: 240 },
        { currency: "EUR", netCents: 9_000, refundsCents: 0, count: 3 },
      ],
      donationCount: 247,
      pendingCount: 4,
      activeGrants: 158,
      activeGiftLinks: 12,
    });
  });

  it("nadanie niesie środowisko darowizny źródłowej z bazy, a bez niej - `unknown`", async () => {
    const row = {
      user_id: "u1",
      tier_key: "pro",
      source: "donation",
      note: null,
      starts_at: "2026-08-01T10:00:00.000Z",
      expires_at: null,
      revoked_at: null,
      created_at: "2026-08-01T10:00:00.000Z",
    };
    const out = await loadMonetizationLedger({
      client: client({
        total: 2,
        rows: [
          { ...row, id: "g1", environment: "sandbox" },
          { ...row, id: "g2", source: "coupon", environment: null },
        ],
        summary: SUMMARY,
      }),
      ...INPUT,
      section: "grants",
    });
    expect(out.rows).toMatchObject([
      { id: "g1", tierKey: "pro", environment: "sandbox" },
      { id: "g2", source: "coupon", environment: "unknown" },
    ]);
  });

  it("linki prezentowe: liczniki użyć i limit z wiersza", async () => {
    const out = await loadMonetizationLedger({
      client: client({
        total: 1,
        rows: [
          {
            id: "l1",
            code: "abcdef123456",
            post_id: "p1",
            created_at: "2026-08-01T10:00:00.000Z",
            expires_at: null,
            revoked_at: null,
            redemption_count: 2,
            max_redemptions: 5,
          },
        ],
        summary: SUMMARY,
      }),
      ...INPUT,
      section: "giftLinks",
    });
    expect(out.rows).toMatchObject([{ id: "l1", redemptionCount: 2, maxRedemptions: 5 }]);
  });

  it("odmowa bazy jest błędem, a pusta odpowiedź nie udaje pustego rejestru", async () => {
    await expect(
      loadMonetizationLedger({ client: client(null, { message: "forbidden" }), ...INPUT }),
    ).rejects.toThrow("forbidden");
    await expect(loadMonetizationLedger({ client: client(null), ...INPUT })).rejects.toThrow(
      "unexpected_shape",
    );
  });
});
