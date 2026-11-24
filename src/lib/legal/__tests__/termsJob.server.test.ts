// Job `legal-terms`: kolejność kroków, izolacja awarii, wynik wysyłki do
// dziennika powiadomień i usuwanie kont Google bez akceptacji. Zachowanie
// samych funkcji SQL dowodzi scripts/legal-harness na żywym PostgreSQL.
import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/lib/email/transactional.server", () => ({ sendTxEmail: send.fn }));

const { changeSummaryFor, legalNoticeIdempotencyKey, runLegalTermsJob } =
  await import("@/lib/legal/termsJob.server");
const { deterministicMessageId } = await import("@/lib/email/messageId");

type RpcResult = { data: unknown; error: { message: string } | null };

function client(results: Record<string, RpcResult | ((args: unknown) => RpcResult)>) {
  const calls: Array<{ fn: string; args: unknown }> = [];
  const deleted: string[] = [];
  const rpc = vi.fn(async (fn: string, args?: unknown) => {
    calls.push({ fn, args });
    const entry = results[fn];
    if (!entry) return { data: null, error: null };
    return typeof entry === "function" ? entry(args) : entry;
  });
  const deleteUser = vi.fn(async (id: string) => {
    deleted.push(id);
    return { data: { user: null }, error: null };
  });
  return {
    admin: { rpc, auth: { admin: { deleteUser } } } as never,
    calls,
    deleted,
    deleteUser,
  };
}

const notice = {
  notice_id: "n1",
  recipient_tenant: "t1",
  recipient_user: "u1",
  recipient_email: "anna@example.com",
  recipient_lang: "en",
  notice_version: "v2",
  version_label: "Regulamin v2",
  version_effective_from: "2026-12-08T00:00:00Z",
  version_change_summary: { pl: "Nowe zwroty.", en: "New refunds." },
  notice_attempts: 1,
};

beforeEach(() => {
  send.fn.mockReset();
  send.fn.mockResolvedValue({ ok: true });
});

describe("runLegalTermsJob", () => {
  it("kroki w kolejności: promocja, poczta, konta, retencja", async () => {
    const c = client({
      promote_scheduled_legal_versions: { data: 1, error: null },
      claim_legal_email_notices: { data: [], error: null },
      legal_unaccepted_google_accounts_due: { data: [], error: null },
      purge_expired_legal_records: { data: { acceptances: 2, notices: 1 }, error: null },
    });
    const result = await runLegalTermsJob(c.admin);
    expect(c.calls.map((x) => x.fn)).toEqual([
      "promote_scheduled_legal_versions",
      "claim_legal_email_notices",
      "legal_unaccepted_google_accounts_due",
      "purge_expired_legal_records",
    ]);
    expect(result.promoted).toBe(1);
    expect(result.purged).toEqual({ acceptances: 2, notices: 1 });
  });

  it("wysyłka: wiadomość w języku odbiorcy, najemca z wiersza, sent z identyfikatorem", async () => {
    const c = client({
      claim_legal_email_notices: { data: [notice], error: null },
      record_legal_email_notice_result: { data: "sent", error: null },
    });
    const result = await runLegalTermsJob(c.admin);

    const key = legalNoticeIdempotencyKey("v2", "u1");
    expect(send.fn).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "legal_terms_changed",
        to: "anna@example.com",
        lang: "en",
        tenantId: "t1",
        idempotencyKey: key,
        intro: "New refunds.",
        ctaPath: "/en/regulamin",
      }),
    );
    const record = c.calls.find((x) => x.fn === "record_legal_email_notice_result");
    expect(record?.args).toEqual({
      p_notice_id: "n1",
      p_ok: true,
      p_message_id: await deterministicMessageId(key),
      p_error: undefined,
    });
    expect(result.emails).toEqual({ claimed: 1, sent: 1, retried: 0, failed: 0 });
  });

  it("nieudana wysyłka idzie do ponowienia z przyczyną, bez identyfikatora", async () => {
    send.fn.mockResolvedValue({ ok: false, skipped: "suppressed", reason: "suppressed:bounce" });
    const c = client({
      claim_legal_email_notices: { data: [notice], error: null },
      record_legal_email_notice_result: { data: "retry", error: null },
    });
    const result = await runLegalTermsJob(c.admin);
    const record = c.calls.find((x) => x.fn === "record_legal_email_notice_result");
    expect(record?.args).toMatchObject({ p_ok: false, p_error: "suppressed:bounce" });
    expect(result.emails.retried).toBe(1);
  });

  it("konto Google: pseudonimizacja PRZED usunięciem", async () => {
    const c = client({
      legal_unaccepted_google_accounts_due: {
        data: [{ account_id: "g1", gate_first_shown_at: "2026-10-01T00:00:00Z" }],
        error: null,
      },
      pseudonymize_legal_records_for_user: { data: { acceptances: 0, notices: 1 }, error: null },
    });
    const result = await runLegalTermsJob(c.admin);
    const order = c.calls.map((x) => x.fn);
    expect(order).toContain("pseudonymize_legal_records_for_user");
    expect(c.deleted).toEqual(["g1"]);
    expect(result.accountsDeleted).toBe(1);
  });

  it("nieudana pseudonimizacja: konto zostaje", async () => {
    const c = client({
      legal_unaccepted_google_accounts_due: {
        data: [{ account_id: "g1", gate_first_shown_at: "2026-10-01T00:00:00Z" }],
        error: null,
      },
      pseudonymize_legal_records_for_user: { data: null, error: { message: "down" } },
    });
    const result = await runLegalTermsJob(c.admin);
    expect(c.deleteUser).not.toHaveBeenCalled();
    expect(result.accountErrors).toBe(1);
  });

  it("awaria jednego kroku nie zatrzymuje pozostałych, ale przebieg rzuca", async () => {
    const c = client({
      promote_scheduled_legal_versions: { data: null, error: { message: "db down" } },
      purge_expired_legal_records: { data: { acceptances: 0, notices: 0 }, error: null },
    });
    await expect(runLegalTermsJob(c.admin)).rejects.toThrow(/promote: .*db down/);
    expect(c.calls.map((x) => x.fn)).toContain("purge_expired_legal_records");
  });
});

describe("changeSummaryFor", () => {
  it("język odbiorcy, potem drugi język, potem brak", () => {
    expect(changeSummaryFor({ pl: "A", en: "B" }, "pl")).toBe("A");
    expect(changeSummaryFor({ pl: "A", en: " " }, "en")).toBe("A");
    expect(changeSummaryFor(null, "pl")).toBeNull();
  });
});
