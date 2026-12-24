// `getAdPixelsAnalytics` - panel „Piksele Ads". API oddaje najwyżej 1000 wierszy,
// więc liczby idą z funkcji bazy, a na bazie bez niej ze wszystkich stron okna.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fail, ok, okCount, supabaseFromStub } from "@/test/supabaseChain";
import { supabaseRpcStub } from "@/test/supabase/rpc";
import { callServerFn, serverFnMiddlewareNames } from "@/test/serverFnHarness";

vi.mock("@tanstack/react-start", async () => {
  const { serverFnStubModule } = await import("@/test/serverFnHarness");
  return serverFnStubModule();
});
vi.mock("@/integrations/supabase/require-staff", () => ({
  requireAdmin: { name: "requireAdmin" },
}));

import { AD_PIXEL_EVENTS } from "../adPixels";
import { getAdPixelsAnalytics, type AdPixelsAnalyticsResult } from "../adPixelsAnalytics.functions";
import { sqlEventNames } from "./sqlEventNames";

const table = supabaseFromStub();
const rpc = supabaseRpcStub();
const today = () => new Date().toISOString();

function run(days = 7): Promise<AdPixelsAnalyticsResult> {
  return callServerFn<AdPixelsAnalyticsResult>(getAdPixelsAnalytics, {
    data: { days },
    context: { supabase: { from: table.from, rpc: rpc.rpc }, userId: "u-1" },
  });
}

/** Baza bez funkcji: `total` wizyt oddawanych stronami jak w PostgREST. */
function oldDatabase(total: number): void {
  rpc.setError("admin_ad_pixels_daily", "Could not find the function", "PGRST202");
  const rows = Array.from({ length: total }, () => ({
    event_name: "ad_pixel_visit",
    created_at: today(),
    meta: { platforms: "meta" },
  }));
  table.setResponse("analytics_events", (chain) => {
    const range = chain.argsOf("range");
    if (!range) return okCount(total);
    const [from, to] = [Number(range[0]), Number(range[1])];
    return ok(rows.slice(from, Math.min(to + 1, from + 1000)));
  });
}

beforeEach(() => {
  table.reset();
  rpc.reset();
});

describe("getAdPixelsAnalytics", () => {
  it("stoi za bramką requireAdmin", () => {
    expect(serverFnMiddlewareNames(getAdPixelsAnalytics)).toEqual(["requireAdmin"]);
  });

  it("liczniki z bazy wchodzą w całości, bez pobierania zdarzeń", async () => {
    rpc.setData("admin_ad_pixels_daily", [
      {
        day: today().slice(0, 10),
        event_name: "ad_pixel_visit",
        platforms: "meta,x",
        conversion: null,
        count: 1500,
      },
      {
        day: today().slice(0, 10),
        event_name: "ad_pixel_conversion",
        platforms: "x",
        conversion: "form_submit",
        count: 12,
      },
      {
        day: today().slice(0, 10),
        event_name: "ad_pixel_conversion",
        platforms: null,
        conversion: null,
        count: 3,
      },
    ]);

    const result = await run();

    expect(result.consentedVisits).toBe(1500);
    expect(result.conversions).toBe(12);
    expect(result.totals.x).toEqual({ visits: 1500, conversions: 12 });
    expect(result.daily.at(-1)?.visits.meta).toBe(1500);
    expect(result.capped).toBe(false);
    expect(table.chains).toHaveLength(0);
    // Najemcę ustala funkcja z sesji - argumentem jest tylko granica okna.
    expect(rpc.lastCall("admin_ad_pixels_daily")?.keys()).toEqual(["p_since"]);
  });

  it("SQL i kod liczą te same zdarzenia", () => {
    expect(sqlEventNames("admin_ad_pixels_daily")).toEqual([...AD_PIXEL_EVENTS]);
  });

  it("na bazie bez funkcji 2300 zdarzeń schodzi stronami w całości", async () => {
    oldDatabase(2300);

    const result = await run();

    expect(result.consentedVisits).toBe(2300);
    expect(result.capped).toBe(false);
  });

  it("odczyt przycięty do limitu próbki mówi o tym flagą", async () => {
    oldDatabase(20_001);

    const result = await run();

    expect(result.consentedVisits).toBe(20_000);
    expect(result.capped).toBe(true);
  });

  it("odmowa funkcji i awaria odczytu są błędem, a nie panelem zer", async () => {
    rpc.setError("admin_ad_pixels_daily", "forbidden: admin role required", "P0001");
    await expect(run()).rejects.toThrow("forbidden: admin role required");
    expect(table.chains).toHaveLength(0);

    oldDatabase(5);
    table.setResponse("analytics_events", () => fail("statement timeout"));
    await expect(run()).rejects.toThrow("statement timeout");
  });
});
