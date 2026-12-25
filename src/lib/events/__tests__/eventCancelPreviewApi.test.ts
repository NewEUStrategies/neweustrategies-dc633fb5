// Parser podglądu odwołania: kształt z bazy albo błąd, nigdy ciche „brak opłaconych".
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));
const { cancelTouchesMoney, parseEventCancelPreview } =
  await import("@/lib/events/eventCancelPreviewApi");

const EMPTY = {
  event_id: "event-1",
  event_ended: false,
  paid_registrations: 0,
  paid_packages: 0,
  refunds: [],
  review_without_amount: 0,
};

describe("parseEventCancelPreview", () => {
  it("czyta kwoty per waluta", () => {
    const preview = parseEventCancelPreview({
      ...EMPTY,
      paid_registrations: 2,
      refunds: [
        {
          currency: "PLN",
          automatic_cents: 20_000,
          automatic_count: 2,
          review_cents: 0,
          review_count: 0,
        },
      ],
    });
    expect(preview.refunds).toEqual([
      {
        currency: "PLN",
        automaticCents: 20_000,
        automaticCount: 2,
        reviewCents: 0,
        reviewCount: 0,
      },
    ]);
    expect(cancelTouchesMoney(preview)).toBe(true);
  });

  it("puste wydarzenie nie rusza pieniędzy, a sam pakiet już tak", () => {
    expect(cancelTouchesMoney(parseEventCancelPreview(EMPTY))).toBe(false);
    expect(cancelTouchesMoney(parseEventCancelPreview({ ...EMPTY, paid_packages: 1 }))).toBe(true);
  });

  it.each([
    [null],
    [{}],
    [{ ...EMPTY, paid_registrations: "2" }],
    [{ ...EMPTY, paid_packages: undefined }],
    [{ ...EMPTY, refunds: [{ currency: "PLN" }] }],
  ])("nieczytelna odpowiedź to błąd: %j", (data) => {
    expect(() => parseEventCancelPreview(data)).toThrow("invalid_cancel_preview");
  });
});
