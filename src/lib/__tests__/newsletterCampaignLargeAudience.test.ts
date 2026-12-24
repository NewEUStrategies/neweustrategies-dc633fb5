// Kampania do listy dłuższej niż jedna odpowiedź PostgREST (1000 wierszy).
//
// Atrapa bazy trzyma się dwóch zachowań produkcji, od których zależał błąd:
// oddaje NAJWYŻEJ 1000 wierszy bez śladu ucięcia, a bez ORDER BY zwraca je za
// każdym razem w innej kolejności (UPDATE przenosi wiersz w stercie). Stary kod
// wysyłał wtedy do 1000 z 1300 osób i 204 z nich dostawały maila dwa razy.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ok, supabaseFromStub, type RecordedChain } from "@/test/supabaseChain";
import { resetServerFnContext, setServerFnContext } from "@/test/serverFn";

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  sendEmail: vi.fn(),
  fetchSuppressedEmails: vi.fn(),
  evaluateSendGate: vi.fn(),
}));

vi.mock("@tanstack/react-start", async () =>
  (await import("@/test/serverFn")).serverFnModuleMock(),
);
vi.mock("@/integrations/supabase/require-staff", () => ({
  requireStaff: { __mw: "requireStaff" },
  requireAdminEditor: { __mw: "requireAdminEditor" },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => db.from(t), rpc: h.rpc },
}));
vi.mock("@/lib/email/provider.server", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/email/suppression.server", () => ({
  fetchSuppressedEmails: h.fetchSuppressedEmails,
}));
vi.mock("@/lib/email/reputationGate.server", () => ({ evaluateSendGate: h.evaluateSendGate }));

import {
  SEND_STALLED,
  countCampaignAudience,
  sendCampaign,
} from "@/lib/newsletter-campaigns.functions";

const db = supabaseFromStub();
const CAMPAIGN_ID = "11111111-2222-3333-4444-555555555555";
const TENANT = "tenant-1";
const MAX_ROWS = 1000;

type Row = Record<string, unknown>;

let subscribers: Row[];
let recipients: Row[];
let campaign: Row;
let reads: number;

function person(n: number, overrides: Row = {}): Row {
  const key = String(n).padStart(6, "0");
  return {
    id: `id-${key}`,
    tenant_id: TENANT,
    email: `osoba${key}@example.test`,
    first_name: null,
    last_name: null,
    language: "pl",
    status: "subscribed",
    unsubscribe_token: `tok-${key}`,
    meta: { mailing_lists: "ekonomia" },
    ...overrides,
  };
}

/** Odczyt jak PostgREST: filtry, kursor, sortowanie i sufit 1000 wierszy. */
function select(rows: Row[], chain: RecordedChain) {
  let out = rows.filter((row) =>
    chain.calls.every(({ method, args }) => {
      const [column, value] = args as [string, unknown];
      if (method === "eq") return row[column] === value;
      if (method === "in") return (value as unknown[]).includes(row[column]);
      if (method === "gt") return String(row[column]) > String(value);
      return true;
    }),
  );
  const order = chain.argsOf("order")?.[0] as string | undefined;
  if (order) {
    out = [...out].sort((a, b) => (String(a[order]) < String(b[order]) ? -1 : 1));
  } else {
    // Bez ORDER BY kolejność zmienia się z odczytu na odczyt.
    reads += 1;
    const cut = (reads * 137) % Math.max(1, out.length);
    out = [...out.slice(cut), ...out.slice(0, cut)];
  }
  const limit = (chain.argsOf("limit")?.[0] as number | undefined) ?? MAX_ROWS;
  return ok(out.slice(0, Math.min(limit, MAX_ROWS)));
}

/** Wysyła do końca - tak jak pętla panelu i tick crona. */
async function sendToEnd(between?: (portion: number) => void) {
  for (let portion = 1; portion <= 40; portion++) {
    const res = await sendCampaign({ data: { id: CAMPAIGN_ID } });
    if (res.done) return { ...res, portions: portion };
    between?.(portion);
  }
  throw new Error("kampania nie skończyła się w 40 porcjach");
}

const mailed = () => h.sendEmail.mock.calls.map(([m]) => (m as { to: string }).to);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PUBLIC_SITE_URL", "https://example.test");
  // Przerwa między paczkami chroni limit dostawcy - w teście tylko spowalnia.
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void) => {
    queueMicrotask(fn);
    return 0;
  }) as unknown as typeof setTimeout);

  reads = 0;
  subscribers = Array.from({ length: 1300 }, (_, i) => person(i + 1));
  recipients = [];
  campaign = {
    id: CAMPAIGN_ID,
    tenant_id: TENANT,
    status: "draft",
    editor: "html",
    subject_pl: "Temat",
    subject_en: "Subject",
    html_pl: "<p>Treść</p>",
    html_en: "<p>Body</p>",
    from_name: null,
    from_email: null,
    reply_to: null,
    audience_filter: {},
    content_doc: null,
  };

  db.reset();
  db.setResponse("profiles", ok({ tenant_id: TENANT }));
  db.setResponse("newsletter_subscribers", (chain) => select(subscribers, chain));
  db.setResponse("newsletter_campaign_recipients", (chain) => {
    const entry = chain.argsOf("upsert")?.[0] as Row | undefined;
    if (!entry) return select(recipients, chain);
    const existing = recipients.find((r) => r.email === entry.email);
    if (existing) Object.assign(existing, entry);
    else recipients.push({ id: `log-${String(recipients.length).padStart(6, "0")}`, ...entry });
    return ok(null);
  });
  db.setResponse("newsletter_campaigns", (chain) => {
    const patch = chain.argsOf("update")?.[0] as Row | undefined;
    if (patch) Object.assign(campaign, patch);
    return ok({ ...campaign });
  });
  setServerFnContext({ supabase: { from: db.from, rpc: h.rpc }, userId: "user-1" });
  h.rpc.mockResolvedValue({ data: null, error: null });
  h.sendEmail.mockResolvedValue({ ok: true, messageId: "m" });
  h.fetchSuppressedEmails.mockResolvedValue(new Map());
  h.evaluateSendGate.mockResolvedValue({ allowed: true, errorCode: null });
});

afterEach(() => {
  resetServerFnContext();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("kampania do ponad 1000 osób", () => {
  it("dociera do KAŻDEGO dokładnie raz, choć dane zmieniają się między porcjami", async () => {
    const res = await sendToEnd((portion) => {
      // Edycja wiersza (zmienia kolejność w stercie), wypis i nowy zapis.
      subscribers.push(subscribers.shift()!);
      if (portion === 2) subscribers.find((s) => s.id === "id-001299")!.status = "unsubscribed";
      if (portion === 3) subscribers.push(person(1301));
    });

    const addresses = mailed();
    expect(new Set(addresses).size).toBe(addresses.length);
    expect(addresses).toHaveLength(1300);
    expect(addresses).not.toContain("osoba001299@example.test");
    expect(addresses).toContain("osoba001301@example.test");
    expect(res).toMatchObject({ sent: 1300, failed: 0, remaining: 0 });
    expect(campaign).toMatchObject({ status: "sent", recipient_count: 1300, sent_count: 1300 });
  });

  it("wznowienie po przerwaniu wysyła tylko brakującym, także przy dzienniku ponad 1000 wpisów", async () => {
    recipients = subscribers.slice(0, 1150).map((s, i) => ({
      id: `log-${String(i).padStart(6, "0")}`,
      tenant_id: TENANT,
      campaign_id: CAMPAIGN_ID,
      email: String(s.email).toUpperCase(),
      status: "sent",
    }));
    campaign.status = "sending";

    await sendToEnd();

    expect(mailed().sort()).toEqual(subscribers.slice(1150).map((s) => s.email));
    expect(campaign).toMatchObject({ recipient_count: 1300, sent_count: 1300 });
  });

  it("stale odrzucane adresy nie blokują reszty i kampania się KOŃCZY", async () => {
    const bad = new Set(subscribers.slice(0, 250).map((s) => s.email));
    h.sendEmail.mockImplementation(async ({ to }: { to: string }) =>
      bad.has(to) ? { ok: false, error: "invalid" } : { ok: true, messageId: "m" },
    );

    // Same odmowy przy ponowieniu = `failed` do wznowienia, nie wieczne `sending`.
    await expect(sendToEnd()).rejects.toThrow(`${SEND_STALLED}:250`);

    const delivered = mailed().filter((to) => !bad.has(to));
    expect(delivered).toHaveLength(1050);
    expect(new Set(delivered).size).toBe(1050);
    expect(campaign).toMatchObject({ status: "failed", sent_count: 1050, failed_count: 250 });
  });

  it("brak wersji językowej dla ponad 200 osób nie zapętla kampanii", async () => {
    campaign.html_en = "";
    for (const s of subscribers.slice(0, 300)) s.language = "en";

    const res = await sendToEnd();

    expect(res).toMatchObject({ sent: 1000, done: true });
    expect(recipients.filter((r) => r.status === "skipped")).toHaveLength(300);
    expect(campaign.status).toBe("sent");
  });

  it("nieudany zapis dziennika zatrzymuje kampanię, zanim ktoś dostanie drugi mail", async () => {
    db.setResponse("newsletter_campaign_recipients", (chain) =>
      chain.has("upsert")
        ? { data: null, error: Object.assign(new Error("log down"), { code: "57P01" }) }
        : select(recipients, chain),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(sendCampaign({ data: { id: CAMPAIGN_ID } })).rejects.toThrow(
      "recipient_log_failed",
    );
    expect(h.sendEmail).toHaveBeenCalledTimes(20);
    expect(campaign.status).toBe("failed");
  });
});

describe("licznik odbiorców powyżej 1000", () => {
  it("segment listy mailingowej liczy wszystkich, nie pierwszą stronę", async () => {
    await expect(countCampaignAudience({ data: { segment: "ekonomia" } })).resolves.toMatchObject({
      count: 1300,
    });
  });

  it("segment po warstwie czyta wszystkie strony kont członków", async () => {
    const emails = subscribers.map((s) => ({ email: s.email as string }));
    h.rpc.mockImplementation(() => {
      let after = "";
      const builder = {
        gt: (_: string, value: string) => ((after = value), builder),
        order: () => builder,
        limit: () => builder,
        then: (...handlers: Parameters<Promise<unknown>["then"]>) =>
          Promise.resolve({
            data: emails.filter((r) => r.email > after).slice(0, MAX_ROWS),
            error: null,
          }).then(...handlers),
      };
      return builder;
    });

    await expect(countCampaignAudience({ data: { min_tier_rank: 10 } })).resolves.toMatchObject({
      count: 1300,
    });
  });
});
