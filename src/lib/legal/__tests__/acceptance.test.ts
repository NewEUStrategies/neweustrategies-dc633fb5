// Kontrakt klienta zapisu akceptacji regulaminu z migracją SQL.
// Parzystość nazw jest tu dowodem, a nie kosmetyką: zmiana klucza metadanych
// albo listy źródeł po jednej stronie po cichu wyłącza zapis akceptacji
// (wyzwalacz nie znajdzie wersji, CHECK odrzuci źródło).
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  LEGAL_ACCEPTANCE_SOURCES,
  LEGAL_USER_AGENT_MAX,
  TERMS_SIGNUP_METADATA_KEYS,
  acceptLegalDocument,
  clampUserAgent,
  fetchLegalCurrentVersion,
  fetchLegalTermsStatus,
  legalRpcErrorCode,
  parseLegalTermsStatus,
  recordLegalNoticeDisplayed,
  termsSignupMetadata,
} from "@/lib/legal/acceptance";

const MIGRATION_SQL = readdirSync("supabase/migrations")
  .filter((f) => f.startsWith("20261124103") && f.includes("legal_terms_acceptance"))
  .sort()
  .map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"))
  .join("\n");

const summary = {
  id: "v1",
  doc_key: "terms",
  label: "Regulamin",
  status: "published",
  effective_from: "2026-11-24T00:00:00Z",
  published_at: "2026-11-24T00:00:00Z",
  material_change: false,
  change_summary: null,
  content_sha256: "abc",
};

function fakeClient(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(result);
  return { client: { rpc } as never, rpc };
}

describe("parzystość z migracją 20261124103000", () => {
  it("wyzwalacz rejestracji czyta dokładnie te klucze metadanych", () => {
    for (const key of Object.values(TERMS_SIGNUP_METADATA_KEYS)) {
      expect(MIGRATION_SQL).toContain(`raw_user_meta_data->>'${key}'`);
    }
  });

  it("lista źródeł akceptacji jest identyczna z CHECK w bazie", () => {
    const check = /source IN \(\s*([^)]*)\)/.exec(MIGRATION_SQL);
    expect(check).not.toBeNull();
    const sqlSources = [...check![1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(sqlSources).toEqual([...LEGAL_ACCEPTANCE_SOURCES]);
  });

  it("limit User-Agent jest ten sam co CHECK w bazie", () => {
    expect(MIGRATION_SQL).toContain(`length(user_agent) <= ${LEGAL_USER_AGENT_MAX}`);
  });
});

describe("metadane rejestracji", () => {
  it("niosą wersję, język i przycięty User-Agent", () => {
    const meta = termsSignupMetadata({
      versionId: "v1",
      lang: "en",
      userAgent: ` ${"x".repeat(900)} `,
    });
    expect(meta).toEqual({
      terms_version_id: "v1",
      terms_lang: "en",
      terms_user_agent: "x".repeat(LEGAL_USER_AGENT_MAX),
    });
  });

  it("pusty User-Agent nie trafia do metadanych", () => {
    expect(termsSignupMetadata({ versionId: "v1", lang: "pl", userAgent: "  " })).toEqual({
      terms_version_id: "v1",
      terms_lang: "pl",
    });
    expect(clampUserAgent(null)).toBeNull();
  });
});

describe("wywołania RPC", () => {
  it("bieżąca wersja: nazwa RPC i parametr, wynik sparsowany", async () => {
    const { client, rpc } = fakeClient({
      data: { doc_key: "terms", current: summary, upcoming: null },
      error: null,
    });
    const result = await fetchLegalCurrentVersion(client, "terms");
    expect(rpc).toHaveBeenCalledWith("legal_current_version", { p_doc_key: "terms" });
    expect(result.current?.id).toBe("v1");
  });

  it("stan bramki: rozjazd kształtu to jawny błąd, nie cichy brak okna", async () => {
    const { client } = fakeClient({ data: { gate: "maybe", reason: "x" }, error: null });
    await expect(fetchLegalTermsStatus(client)).rejects.toThrow();
  });

  it("akceptacja: źródło, język i przycięty User-Agent", async () => {
    const { client, rpc } = fakeClient({
      data: { version_id: "v1", accepted_at: "2026-11-24T10:00:00Z", already: false },
      error: null,
    });
    await acceptLegalDocument(client, {
      versionId: "v1",
      source: "signup_google_gate",
      lang: "pl",
      userAgent: "y".repeat(600),
    });
    expect(rpc).toHaveBeenCalledWith("accept_legal_document", {
      p_version_id: "v1",
      p_source: "signup_google_gate",
      p_lang: "pl",
      p_user_agent: "y".repeat(LEGAL_USER_AGENT_MAX),
    });
  });

  it("błąd RPC przechodzi dalej i daje się rozpoznać po kodzie", async () => {
    const error = { message: "legal_version_not_current" };
    const { client } = fakeClient({ data: null, error });
    await expect(
      acceptLegalDocument(client, { versionId: "v1", source: "reaccept_dialog", lang: "pl" }),
    ).rejects.toBe(error);
    expect(legalRpcErrorCode(error)).toBe("legal_version_not_current");
    expect(legalRpcErrorCode({ message: "boom" })).toBeNull();
  });

  it("wyświetlenie zapisane po raz pierwszy zwraca true", async () => {
    const { client, rpc } = fakeClient({ data: true, error: null });
    expect(await recordLegalNoticeDisplayed(client, "v1")).toBe(true);
    expect(rpc).toHaveBeenCalledWith("record_legal_notice_displayed", { p_version_id: "v1" });
  });
});

describe("parser stanu", () => {
  it("przyjmuje pełny kształt z legal_terms_status()", () => {
    const status = parseLegalTermsStatus({
      gate: "soft",
      reason: "material_change",
      suggested_source: "reaccept_dialog",
      current: { ...summary, material_change: true, change_summary: { pl: "a", en: "b" } },
      upcoming: null,
      accepted_current: false,
      upcoming_accepted: false,
      upcoming_notice_displayed: false,
      last_acceptance: {
        version_id: "v0",
        accepted_at: "2026-01-01T00:00:00Z",
        source: "signup_password",
      },
    });
    expect(status.gate).toBe("soft");
    expect(status.current?.change_summary?.pl).toBe("a");
  });
});
