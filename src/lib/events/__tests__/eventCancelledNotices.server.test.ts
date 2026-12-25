// Mail o odwołaniu wydarzenia do osób bez konta: treść, wysyłka i rozliczenie porcji.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { emailCategoryForLabel } from "@/lib/email/suppressionPolicy";
import {
  buildEventCancelledNotice,
  runEventCancelledNotices,
} from "@/lib/events/eventCancelledNotices.server";
import { supabaseRpcStub } from "@/test/supabase/rpc";

const h = vi.hoisted(() => ({ enqueue: vi.fn() }));
vi.mock("@/lib/email/transactional.server", () => ({ enqueueRawEmail: h.enqueue }));
vi.mock("@/lib/events/tenantPublicOrigin.server", () => ({
  tenantPublicOrigin: async () => "https://najemca.example",
  tenantPublicUrl: async (_tenant: string, path: string, lang: string) =>
    `https://najemca.example${lang === "en" ? "/en" : ""}${path}`,
}));

const ID = "11111111-1111-4111-8111-111111111111";
const ROW = {
  delivery_id: ID,
  dedupe_key: "event_cancelled:reg-1:1766500000",
  tenant_id: "tenant-1",
  event_id: "event-1",
  lang: "pl",
  email: "gosc@example.org",
  first_name: "Anna",
  event_slug: "kongres",
  event_title_pl: "Kongres",
  event_title_en: "Congress",
  event_starts_at: "2027-03-01T09:00:00Z",
  event_timezone: "Europe/Warsaw",
};

let stub: ReturnType<typeof supabaseRpcStub>;
const run = (deadlineAt = Date.now() + 6_000) =>
  runEventCancelledNotices(
    { rpc: stub.rpc } as unknown as SupabaseClient<Database>,
    20,
    deadlineAt,
  );
const settled = () => stub.lastCall("_event_delivery_confirm_many")?.args;

beforeEach(() => {
  stub = supabaseRpcStub();
  stub.setData("_event_cancelled_notices_claim", [ROW]);
  stub.setData("_event_delivery_confirm_many", 1);
  h.enqueue.mockReset().mockResolvedValue({ ok: true });
});

describe("treść", () => {
  it("mówi wprost o odwołaniu, w języku zgłoszenia i z terminem w strefie wydarzenia", () => {
    const pl = buildEventCancelledNotice(ROW);
    expect(pl?.subject).toBe("Wydarzenie odwołane - Kongres | New European Strategies");
    expect(pl?.details.map((d) => d.value)).toEqual(["Kongres", expect.stringContaining("10:00")]);
    expect(buildEventCancelledNotice({ ...ROW, lang: "en" })?.subject).toBe(
      "Event cancelled - Congress | New European Strategies",
    );
  });

  it("bez adresu albo identyfikatora nie ma czego wysłać", () => {
    expect(buildEventCancelledNotice({ ...ROW, email: null })).toBeNull();
    expect(buildEventCancelledNotice({ ...ROW, tenant_id: undefined })).toBeNull();
  });
});

describe("runEventCancelledNotices", () => {
  it("kolejkuje mail na domenie najemcy i zamyka wiersz dziennika", async () => {
    expect(await run()).toEqual({ claimed: 1, sent: 1, skipped: 0, failed: 0 });
    const mail = h.enqueue.mock.calls[0][0];
    expect(mail).toMatchObject({
      to: "gosc@example.org",
      tenantId: "tenant-1",
      category: "transactional",
      idempotencyKey: "event-cancelled:event_cancelled:reg-1:1766500000",
    });
    expect(mail.html).toContain("https://najemca.example/events/kongres");
    expect(mail.text).toContain("Organizator odwołał wydarzenie");
    // Tekst typu bazowego („organizator nie mógł przyjąć zgłoszenia") nie może wyciec.
    expect(mail.html).not.toContain("Tym razem bez miejsca");
    expect(mail.html).not.toContain("nie mógł przyjąć");
    expect(settled()).toEqual({ p_items: [{ id: ID, status: "sent" }] });
  });

  it("dren też widzi pocztę transakcyjną - wypis z newslettera jej nie zatrzyma", async () => {
    await run();
    expect(emailCategoryForLabel(h.enqueue.mock.calls[0][0].label)).toBe("transactional");
  });

  it("wykluczony adres zamyka wiersz, błąd wysyłki oddaje go do ponowienia", async () => {
    h.enqueue.mockResolvedValue({ ok: false, skipped: "suppressed" });
    expect(await run()).toMatchObject({ sent: 0, skipped: 1, failed: 0 });
    expect(settled()).toEqual({ p_items: [{ id: ID, status: "skipped", detail: "suppressed" }] });
    h.enqueue.mockResolvedValue({ ok: false, error: "queue" });
    expect(await run()).toMatchObject({ sent: 0, skipped: 0, failed: 1 });
    expect(settled()).toEqual({
      p_items: [{ id: ID, status: "failed", detail: "email_send_failed" }],
    });
  });

  it("uszkodzony wiersz zamyka, zamiast zostawić w dzierżawie", async () => {
    stub.setData("_event_cancelled_notices_claim", [{ ...ROW, event_slug: null }]);
    expect(await run()).toMatchObject({ claimed: 1, skipped: 1 });
    expect(h.enqueue).not.toHaveBeenCalled();
    expect(settled()).toEqual({ p_items: [{ id: ID, status: "skipped", detail: "invalid_row" }] });
  });

  it("miniony termin niczego nie zajmuje", async () => {
    expect(await run(Date.now() - 1)).toMatchObject({ claimed: 0 });
    expect(stub.lastCall("_event_cancelled_notices_claim")).toBeUndefined();
  });

  it("baza bez migracji to brak pracy, inny błąd to awaria", async () => {
    stub.setError("_event_cancelled_notices_claim", "brak", "PGRST202");
    expect(await run()).toEqual({ claimed: 0, sent: 0, skipped: 0, failed: 0 });
    stub.setError("_event_cancelled_notices_claim", "timeout", "57014");
    await expect(run()).rejects.toThrow("timeout");
  });
});
