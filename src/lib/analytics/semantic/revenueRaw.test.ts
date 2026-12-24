// Waluta główna = największa kwota (AGENTS: waluty osobno, nigdy suma).
//
// PO CO. SQL oddawał listy kwot alfabetycznie, a pierwsza pozycja listy jest
// walutą wiodącą kafla: 900 € stawało się „przychodem", a 18 400 zł dopiskiem.
import { describe, expect, it } from "vitest";
import {
  parseRevenueEventsSummary,
  parseRevenueSemanticSnapshot,
  revenueObservations,
  type RevenueRawBundle,
} from "./revenueRaw";

const alfabetycznie = [
  { currency: "EUR", amount_minor: 90_000 },
  { currency: "PLN", amount_minor: 1_840_000 },
  { currency: "USD", amount_minor: 90_000 },
];

const bundle = (patch: Partial<RevenueRawBundle>): RevenueRawBundle => ({
  snapshot: null,
  funnel: null,
  events: null,
  clubs: null,
  email: null,
  window: { days: 30, annual: false },
  ...patch,
});

const wartosc = (input: RevenueRawBundle, metricId: string) =>
  revenueObservations(input).find((o) => o.metricId === metricId)?.observations[0]?.value;

describe("kolejność walut w migawce przychodu", () => {
  it("przychód i nowy MRR: od największej kwoty, remis alfabetycznie", () => {
    const snap = parseRevenueSemanticSnapshot({
      revenue_realized: alfabetycznie,
      revenue_realized_orders: alfabetycznie,
      net_new_mrr: alfabetycznie,
    });
    for (const list of [
      snap?.money.revenue_realized,
      snap?.money.revenue_realized_orders,
      snap?.money.net_new_mrr,
    ]) {
      expect(list?.map((m) => m.currency)).toEqual(["PLN", "EUR", "USD"]);
    }
    expect(wartosc(bundle({ snapshot: snap }), "revenue_realized")).toBe(1_840_000);
  });

  it("wybrana waluta wygrywa z największą kwotą", () => {
    const snapshot = parseRevenueSemanticSnapshot({ revenue_realized: alfabetycznie });
    expect(wartosc(bundle({ snapshot, currency: "EUR" }), "revenue_realized")).toBe(90_000);
  });

  it("ARPA zostaje w kolejności serwera (waluta największego MRR)", () => {
    const snap = parseRevenueSemanticSnapshot({
      arpa: [
        { currency: "PLN", amount_minor: 3_900 },
        { currency: "EUR", amount_minor: 9_000 },
      ],
    });
    expect(snap?.money.arpa?.map((m) => m.currency)).toEqual(["PLN", "EUR"]);
  });

  it("przychód z biletów: ta sama reguła", () => {
    const events = parseRevenueEventsSummary({
      by_currency: [
        { currency: "EUR", ticket_revenue_net_minor: 500 },
        { currency: "PLN", ticket_revenue_net_minor: 70_000 },
      ],
    });
    expect(events?.ticketRevenue?.map((m) => m.currency)).toEqual(["PLN", "EUR"]);
    expect(wartosc(bundle({ events }), "event_ticket_revenue")).toBe(70_000);
  });
});
