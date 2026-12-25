import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  updates: [] as unknown[],
  filters: [] as [string, unknown][],
  result: { data: [{ id: "ev-1" }] as unknown[] | null, error: null as unknown },
}));

vi.mock("@/integrations/supabase/client", () => {
  const chain = {
    update: (patch: unknown) => {
      h.updates.push(patch);
      return chain;
    },
    eq: (column: string, value: unknown) => {
      h.filters.push([column, value]);
      return chain;
    },
    select: () => Promise.resolve(h.result),
  };
  return { supabase: { from: () => chain } };
});

import {
  EventChangedElsewhereError,
  editorSalesDirty,
  editorSalesErrors,
  editorSalesPatch,
  editorSalesWarnings,
  saveEditorSalesSettings,
} from "@/lib/events/editorSalesSettings";
import { registrationSettingsDraftFromRow } from "@/lib/events/registrationSettingsDraft";

const ROW = {
  registration_mode: "rsvp",
  registration_flow: "instant",
  visibility: "public",
  ticket_price_cents: 25000,
  ticket_currency: "PLN",
  join_url: "https://meet.example.org/a",
  external_registration_url: null,
  timezone: "Europe/Warsaw",
};
const draft = (over: Record<string, unknown> = {}) =>
  registrationSettingsDraftFromRow({ ...ROW, ...over });

beforeEach(() => {
  h.updates = [];
  h.filters = [];
  h.result = { data: [{ id: "ev-1" }], error: null };
});

describe("editorSalesPatch", () => {
  it("niesie wyłącznie pola redaktora, puste jako NULL", () => {
    expect(editorSalesPatch({ ...draft(), ticketPrice: "", joinUrl: "  " })).toEqual({
      registration_mode: "rsvp",
      external_registration_url: null,
      ticket_price_cents: null,
      ticket_currency: "PLN",
      join_url: null,
    });
  });

  it("przelicza cenę na grosze bez błędu zmiennoprzecinkowego", () => {
    expect(editorSalesPatch({ ...draft(), ticketPrice: "1 250,55" }).ticket_price_cents).toBe(
      125055,
    );
  });
});

describe("walidacja", () => {
  it("nie blokuje zapisu błędem pola, którego redaktor nie widzi", () => {
    expect(editorSalesErrors(draft({ recording_url: "http://stare.example" }))).toEqual([]);
  });

  it("wymaga adresu przy rejestracji zewnętrznej i adresu https dla spotkania", () => {
    const errors = editorSalesErrors({
      ...draft(),
      registrationMode: "external",
      joinUrl: "http://meet.example.org",
    });
    expect(errors.map((error) => error.field)).toEqual(["externalRegistrationUrl", "joinUrl"]);
  });

  it("ostrzega o spotkaniu online bez linku, a pomija ustawienia administratora", () => {
    expect(editorSalesWarnings(draft({ join_url: null, chatham_house: true }), "online")).toEqual([
      "adminEvents.studio.registrationSettings.warnings.onlineWithoutJoinUrl",
    ]);
  });

  it("nieczytelna kwota przy wydarzeniu bezpłatnym jest zmianą, a nie ciszą", () => {
    const saved = draft({ ticket_price_cents: null });
    expect(editorSalesDirty(saved, saved)).toBe(false);
    expect(editorSalesDirty({ ...saved, ticketPrice: "dwieście" }, saved)).toBe(true);
  });
});

describe("saveEditorSalesSettings", () => {
  const input = () => ({
    eventId: "ev-1",
    loadedUpdatedAt: "2026-12-24T10:00:00.123456+00:00",
    patch: editorSalesPatch(draft()),
  });

  it("zapisuje pod warunkiem wersji, którą redaktor otworzył", async () => {
    await saveEditorSalesSettings(input());
    expect(h.updates).toEqual([input().patch]);
    expect(h.filters).toEqual([
      ["id", "ev-1"],
      ["updated_at", "2026-12-24T10:00:00.123456+00:00"],
    ]);
  });

  it("zero zmienionych wierszy to błąd, nie sukces", async () => {
    h.result = { data: [], error: null };
    await expect(saveEditorSalesSettings(input())).rejects.toBeInstanceOf(
      EventChangedElsewhereError,
    );
  });

  it("oddaje błąd bazy bez zmiany", async () => {
    const error = { message: "denied" };
    h.result = { data: null, error };
    await expect(saveEditorSalesSettings(input())).rejects.toBe(error);
  });
});
