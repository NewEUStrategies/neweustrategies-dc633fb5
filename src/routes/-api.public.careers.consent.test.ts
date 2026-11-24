// Endpoint decyzji kandydata (/api/public/careers/consent): GET nigdy nie
// mutuje, POST wymaga podpisu, decyzji i limitu; treść zgody jest kanoniczna,
// a potwierdzenie E4/E5 idzie kolejką poczty transakcyjnej.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const state = {
    rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
    result: { result: "granted" } as Record<string, unknown> | null,
    rpcError: null as { message: string } | null,
    rateLimitAllows: true,
    mails: [] as Array<Record<string, unknown>>,
  };
  const supabaseAdmin = {
    async rpc(fn: string, args: Record<string, unknown>) {
      state.rpcCalls.push({ fn, args });
      if (state.rpcError) return { data: null, error: state.rpcError };
      return { data: state.result, error: null };
    },
  };
  return { state, supabaseAdmin };
});

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db.supabaseAdmin }));
vi.mock("@/lib/server/rate-limit.server", () => ({
  rateLimit: async () => db.state.rateLimitAllows,
}));
vi.mock("@/lib/email/transactional.server", () => ({
  enqueueRawEmail: async (input: Record<string, unknown>) => {
    db.state.mails.push(input);
    return { ok: true };
  },
}));

import { Route } from "./api.public.careers.consent";
import { signCareerConsentToken } from "@/lib/careers/futureConsentToken.server";
import {
  RECRUITMENT_FUTURE_VERSION,
  recruitmentConsentText,
} from "@/lib/careers/recruitmentConsent";

const APP = "0b9b4a1e-1111-4222-8333-444455556666";
const NONCE = "7c1d2e3f-aaaa-4bbb-8ccc-ddddeeeeffff";
const NEW_NONCE = "11112222-3333-4444-8555-666677778888";
const ENDPOINT = "https://nes.example/api/public/careers/consent";

function handlers(): {
  GET: (ctx: { request: Request }) => Promise<Response>;
  POST: (ctx: { request: Request }) => Promise<Response>;
} {
  const options = (Route as unknown as { options: { server: { handlers: unknown } } }).options;
  return options.server.handlers as ReturnType<typeof handlers>;
}

function token(expiresAt = new Date(Date.now() + 86_400_000)): string {
  return signCareerConsentToken({ applicationId: APP, nonce: NONCE, expiresAt });
}

function get(query: string, accept = "application/json"): { request: Request } {
  return { request: new Request(`${ENDPOINT}${query}`, { headers: { accept } }) };
}

function post(body: unknown): { request: Request } {
  return {
    request: new Request(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.7" },
      body: JSON.stringify(body),
    }),
  };
}

beforeEach(() => {
  vi.stubEnv("SESSION_SECRET", "sekret-testowy-rekrutacji");
  db.state.rpcCalls = [];
  db.state.result = {
    result: "granted",
    tenant_id: "7e000000-0000-4000-8000-000000000001",
    email: "kandydatka@example.org",
    first_name: "Ola",
    lang: "pl",
    nonce: NEW_NONCE,
    until: "2027-11-23T10:00:00.000Z",
    closed: false,
    retention_until: null,
    purged: false,
  };
  db.state.rpcError = null;
  db.state.rateLimitAllows = true;
  db.state.mails = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET nigdy nie mutuje", () => {
  it("przeglądarka: 303 na stronę z przyciskami; token, język i akcja przechodzą, bez bazy", async () => {
    const value = token();
    const res = await handlers().GET(get(`?token=${value}&lang=en&intent=withdraw`, "text/html"));
    expect(res.status).toBe(303);
    const target = new URL(res.headers.get("location") ?? "");
    // Wersja językowa ścieżki - cały dokument (html lang, nagłówek) po angielsku.
    expect(target.pathname).toBe("/en/rekrutacja/zgoda");
    expect(target.searchParams.get("token")).toBe(value);
    expect(target.searchParams.get("lang")).toBe("en");
    expect(target.searchParams.get("intent")).toBe("withdraw");
    expect(db.state.rpcCalls).toEqual([]);
  });

  it("nieznana akcja i język z adresu nie przechodzą dalej", async () => {
    const res = await handlers().GET(get(`?token=${token()}&lang=<x>&intent=delete`, "text/html"));
    const target = new URL(res.headers.get("location") ?? "");
    expect(target.pathname).toBe("/rekrutacja/zgoda");
    expect(target.searchParams.has("lang")).toBe(false);
    expect(target.searchParams.has("intent")).toBe(false);
  });

  it("fetch: walidacja podpisu i terminu bez bazy", async () => {
    expect((await handlers().GET(get(`?token=${token()}`))).status).toBe(200);
    expect((await handlers().GET(get(`?token=${token(new Date(Date.now() - 1000))}`))).status).toBe(
      410,
    );
    expect((await handlers().GET(get("?token=rzly"))).status).toBe(400);
    expect(db.state.rpcCalls).toEqual([]);
  });
});

describe("POST - decyzja", () => {
  it("udzielenie: RPC z nonce z tokenu i treścią KANONICZNĄ w języku kandydata, potem E4", async () => {
    const res = await handlers().POST(post({ token: token(), decision: "grant", lang: "en" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      result: "granted",
      until: "2027-11-23T10:00:00.000Z",
    });
    expect(db.state.rpcCalls).toEqual([
      {
        fn: "career_future_consent_decide",
        args: {
          p_application: APP,
          p_nonce: NONCE,
          p_decision: "grant",
          p_consent_text: recruitmentConsentText("recruitment_future", "en"),
          p_consent_version: RECRUITMENT_FUTURE_VERSION,
          p_lang: "en",
        },
      },
    ]);
    expect(db.state.mails).toHaveLength(1);
    const mail = db.state.mails[0];
    expect(mail.to).toBe("kandydatka@example.org");
    expect(mail.category).toBe("transactional");
    expect(mail.label).toBe("career_consent_granted");
    // Najemca zgłoszenia z wyniku RPC - nie zgadywany z adresu.
    expect(mail.tenantId).toBe("7e000000-0000-4000-8000-000000000001");
    // Link wycofania w E4 niesie NOWY nonce - stary link już nie działa.
    expect(String(mail.html)).toMatch(/intent=withdraw/);
  });

  it("odpowiedź do przeglądarki nie zawiera adresu e-mail", async () => {
    const res = await handlers().POST(post({ token: token(), decision: "grant" }));
    expect(JSON.stringify(await res.json())).not.toContain("@");
  });

  it("wycofanie: bez treści zgody w RPC, potwierdzenie E5", async () => {
    db.state.result = { ...db.state.result, result: "withdrawn", purged: true, closed: true };
    const res = await handlers().POST(post({ token: token(), decision: "withdraw" }));
    expect(await res.json()).toEqual({ ok: true, result: "withdrawn", until: null });
    expect(db.state.rpcCalls[0].args).toMatchObject({
      p_decision: "withdraw",
      p_consent_text: null,
      p_consent_version: null,
    });
    expect(db.state.mails[0].label).toBe("career_consent_withdrawn");
    expect(String(db.state.mails[0].html)).toContain("Usunęliśmy Twoje dane i CV");
  });

  it.each([
    ["not_active", 409, "not_active"],
    ["stale", 409, "stale"],
    ["gone", 404, "not_found"],
    ["invalid", 400, "invalid_token"],
  ])("wynik %s -> %i %s, bez poczty", async (result, status, error) => {
    db.state.result = { result };
    const res = await handlers().POST(post({ token: token(), decision: "grant" }));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ ok: false, error });
    expect(db.state.mails).toEqual([]);
  });

  it("zły token, brak decyzji i limit odrzucają PRZED bazą", async () => {
    expect((await handlers().POST(post({ token: "rzly", decision: "grant" }))).status).toBe(400);
    expect(
      (
        await handlers().POST(
          post({ token: token(new Date(Date.now() - 1000)), decision: "grant" }),
        )
      ).status,
    ).toBe(410);
    expect((await handlers().POST(post({ token: token(), decision: "delete" }))).status).toBe(400);
    db.state.rateLimitAllows = false;
    expect((await handlers().POST(post({ token: token(), decision: "grant" }))).status).toBe(429);
    expect(db.state.rpcCalls).toEqual([]);
  });

  it("awaria bazy -> 500 ze stałym kodem, nie cichy sukces", async () => {
    db.state.rpcError = { message: "relation career_applications does not exist" };
    const res = await handlers().POST(post({ token: token(), decision: "grant" }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, error: "update_failed" });
  });
});
