// Wspólna fabryka podpisanych linków jednorazowych: rozdział rodzajów
// (litera + domena HMAC), fail-closed bez sekretu, kształt tokenu.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNonceLinkToken } from "../nonceLinkToken.server";

const ID = "0b9b4a1e-1111-4222-8333-444455556666";
const NONCE = "7c1d2e3f-aaaa-4bbb-8ccc-ddddeeeeffff";
const LATER = new Date("2030-01-01T00:00:00Z");

beforeEach(() => vi.stubEnv("SESSION_SECRET", "sekret-testowy-fabryki"));
afterEach(() => vi.unstubAllEnvs());

describe("createNonceLinkToken", () => {
  const a = createNonceLinkToken({ letter: "r", domain: "rc:", label: "a" });
  const b = createNonceLinkToken({ letter: "r", domain: "xx:", label: "b" });

  it("podpisuje i weryfikuje trójkę (id, nonce, termin) w 105 znakach", () => {
    const token = a.sign({ id: ID, nonce: NONCE, expiresAt: LATER });
    expect(token).toMatch(/^r[0-9a-f]{104}$/);
    expect(a.isToken(token)).toBe(true);
    expect(a.verify(token, new Date("2029-01-01T00:00:00Z"))).toEqual({
      ok: true,
      id: ID,
      nonce: NONCE,
      expiresAt: LATER,
    });
  });

  it("ta sama litera, inna domena HMAC: token jednego rodzaju nie przechodzi jako drugi", () => {
    const token = a.sign({ id: ID, nonce: NONCE, expiresAt: LATER });
    expect(b.verify(token, new Date("2029-01-01T00:00:00Z"))).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("bez sekretu serwera: podpis odmawia, weryfikacja zwraca invalid (fail-closed)", () => {
    const token = a.sign({ id: ID, nonce: NONCE, expiresAt: LATER });
    vi.stubEnv("SESSION_SECRET", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(() => a.sign({ id: ID, nonce: NONCE, expiresAt: LATER })).toThrow(/brak sekretu/);
    expect(a.verify(token)).toEqual({ ok: false, reason: "invalid" });
  });

  it("litera rodzaju spoza hex - inaczej token byłby nieodróżnialny od samego hex", () => {
    expect(() => createNonceLinkToken({ letter: "a", domain: "zz:", label: "zly" })).toThrow();
  });
});
