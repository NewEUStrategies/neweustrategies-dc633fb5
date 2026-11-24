// Token linku decyzji kandydata - podpis, termin, domena HMAC i stan strony.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signCareerConsentToken, verifyCareerConsentToken } from "../futureConsentToken.server";
import {
  CAREER_CONSENT_API_PATH,
  careerConsentStateOf,
  careerConsentUrl,
} from "../futureConsentLink";
import { signNewsletterKeepToken } from "@/lib/privacy/newsletterKeepToken.server";

const APP = "0b9b4a1e-1111-4222-8333-444455556666";
const NONCE = "7c1d2e3f-aaaa-4bbb-8ccc-ddddeeeeffff";
const FUTURE = new Date(Date.now() + 86_400_000);

beforeEach(() => {
  vi.stubEnv("SESSION_SECRET", "sekret-testowy-rekrutacji");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("signCareerConsentToken / verifyCareerConsentToken", () => {
  it("podpisany token wraca z tym samym zgłoszeniem, nonce i terminem", () => {
    const token = signCareerConsentToken({ applicationId: APP, nonce: NONCE, expiresAt: FUTURE });
    expect(token).toMatch(/^r[0-9a-f]{104}$/);
    const check = verifyCareerConsentToken(token);
    expect(check).toMatchObject({ ok: true, applicationId: APP, nonce: NONCE });
  });

  it("token nie zawiera adresu e-mail ani danych kandydata", () => {
    const token = signCareerConsentToken({ applicationId: APP, nonce: NONCE, expiresAt: FUTURE });
    expect(token).not.toContain("@");
  });

  it("zmieniony nonce, zgłoszenie albo podpis = invalid", () => {
    const token = signCareerConsentToken({ applicationId: APP, nonce: NONCE, expiresAt: FUTURE });
    const flip = (s: string, i: number) =>
      s.slice(0, i) + (s[i] === "0" ? "1" : "0") + s.slice(i + 1);
    expect(verifyCareerConsentToken(flip(token, 3))).toEqual({ ok: false, reason: "invalid" });
    expect(verifyCareerConsentToken(flip(token, 40))).toEqual({ ok: false, reason: "invalid" });
    expect(verifyCareerConsentToken(flip(token, 100))).toEqual({ ok: false, reason: "invalid" });
    expect(verifyCareerConsentToken("")).toEqual({ ok: false, reason: "invalid" });
    expect(verifyCareerConsentToken(null)).toEqual({ ok: false, reason: "invalid" });
  });

  it("termin: prawdziwy, ale przeterminowany link = expired", () => {
    const token = signCareerConsentToken({
      applicationId: APP,
      nonce: NONCE,
      expiresAt: new Date(Date.now() - 1000),
    });
    expect(verifyCareerConsentToken(token)).toEqual({ ok: false, reason: "expired" });
  });

  it("własna domena HMAC: token innego linku platformy nie przechodzi", () => {
    const keep = signNewsletterKeepToken({ subscriberId: APP, nonce: NONCE, expiresAt: FUTURE });
    expect(verifyCareerConsentToken(`r${keep.slice(1)}`)).toEqual({ ok: false, reason: "invalid" });
  });

  it("inny sekret serwera unieważnia token; brak sekretu - nie da się podpisać ani zweryfikować", () => {
    const token = signCareerConsentToken({ applicationId: APP, nonce: NONCE, expiresAt: FUTURE });
    vi.stubEnv("SESSION_SECRET", "inny-sekret");
    expect(verifyCareerConsentToken(token)).toEqual({ ok: false, reason: "invalid" });
    vi.stubEnv("SESSION_SECRET", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(() =>
      signCareerConsentToken({ applicationId: APP, nonce: NONCE, expiresAt: FUTURE }),
    ).toThrow();
    expect(verifyCareerConsentToken(token)).toEqual({ ok: false, reason: "invalid" });
  });

  it("odrzuca nie-UUID i termin poza zakresem", () => {
    expect(() =>
      signCareerConsentToken({ applicationId: "x", nonce: NONCE, expiresAt: FUTURE }),
    ).toThrow();
    expect(() =>
      signCareerConsentToken({ applicationId: APP, nonce: NONCE, expiresAt: new Date(0) }),
    ).toThrow();
  });
});

describe("careerConsentUrl / careerConsentStateOf", () => {
  it("link do maila prowadzi do endpointu API z tokenem, językiem i akcją", () => {
    const url = new URL(careerConsentUrl("https://nes.example", "rabc", "en", "withdraw"));
    expect(url.pathname).toBe(CAREER_CONSENT_API_PATH);
    expect(url.searchParams.get("token")).toBe("rabc");
    expect(url.searchParams.get("lang")).toBe("en");
    expect(url.searchParams.get("intent")).toBe("withdraw");
  });

  it("mapuje odpowiedzi endpointu na stany strony", () => {
    expect(careerConsentStateOf(200, { ok: true })).toBe("confirm");
    expect(careerConsentStateOf(200, { ok: true, result: "granted" })).toBe("granted");
    expect(careerConsentStateOf(200, { ok: true, result: "extended" })).toBe("extended");
    expect(careerConsentStateOf(200, { ok: true, result: "withdrawn" })).toBe("withdrawn");
    expect(careerConsentStateOf(409, { error: "not_active" })).toBe("notActive");
    expect(careerConsentStateOf(409, { error: "stale" })).toBe("stale");
    expect(careerConsentStateOf(404, { error: "not_found" })).toBe("gone");
    expect(careerConsentStateOf(410, { error: "expired" })).toBe("expired");
    expect(careerConsentStateOf(400, { error: "invalid_token" })).toBe("invalid");
    expect(careerConsentStateOf(429, {})).toBe("rateLimited");
    expect(careerConsentStateOf(500, { error: "update_failed" })).toBe("error");
  });
});
