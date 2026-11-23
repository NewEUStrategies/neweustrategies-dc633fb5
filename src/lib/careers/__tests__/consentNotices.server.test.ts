// Job wiadomości E1-E3 i retencji zgłoszeń: parsowanie kolejki, wybór treści,
// wysyłka kolejką transakcyjną, zwolnienie pozycji po błędzie.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  rpcData: {} as Record<string, unknown>,
  rpcError: {} as Record<string, { message: string; code?: string }>,
  sendResults: [] as Array<Record<string, unknown>>,
  sent: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    async rpc(fn: string, args: Record<string, unknown>) {
      h.rpcCalls.push({ fn, args });
      if (h.rpcError[fn]) return { data: null, error: h.rpcError[fn] };
      return { data: h.rpcData[fn] ?? null, error: null };
    },
  },
}));
vi.mock("@/lib/email/transactional.server", () => ({
  enqueueRawEmail: async (input: Record<string, unknown>) => {
    h.sent.push(input);
    return h.sendResults.shift() ?? { ok: true };
  },
}));

import {
  parseCareerConsentNoticeClaims,
  renderCareerConsentNotice,
  runCareerApplicationRetention,
  runCareerConsentNotices,
  type CareerConsentNoticeClaim,
} from "../consentNotices.server";

const NOW = new Date("2026-11-23T10:00:00Z");
const APP = "0b9b4a1e-1111-4222-8333-444455556666";
const NONCE = "7c1d2e3f-aaaa-4bbb-8ccc-ddddeeeeffff";

function claim(over: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    application_id: APP,
    tenant_id: "t1",
    site_domain: "kariera.example.org",
    kind: "closure",
    stage: "rejected",
    invite: true,
    email: "kandydat@example.org",
    first_name: "Ola",
    lang: "pl",
    role_label: "Analityk",
    nonce: NONCE,
    future_consent_until: null,
    closed_at: "2026-11-21T10:00:00Z",
    retention_until: "2027-11-21T10:00:00Z",
    ...over,
  };
}

beforeEach(() => {
  vi.stubEnv("SESSION_SECRET", "sekret-testowy-rekrutacji");
  h.rpcCalls = [];
  h.rpcData = {};
  h.rpcError = {};
  h.sendResults = [];
  h.sent = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("parseCareerConsentNoticeClaims", () => {
  it("przyjmuje poprawne pozycje, odrzuca nieznany rodzaj i brak adresu", () => {
    const parsed = parseCareerConsentNoticeClaims([
      claim(),
      claim({ kind: "spam" }),
      claim({ email: "" }),
      "nie obiekt",
      claim({ kind: "renewal", lang: "en", future_consent_until: "2026-12-10T10:00:00Z" }),
    ]);
    expect(parsed.map((c) => c.kind)).toEqual(["closure", "renewal"]);
    expect(parsed[1].lang).toBe("en");
    expect(parsed[1].futureConsentUntil?.toISOString()).toBe("2026-12-10T10:00:00.000Z");
    expect(parseCareerConsentNoticeClaims(null)).toEqual([]);
  });
});

describe("renderCareerConsentNotice", () => {
  const parse = (over: Partial<Record<string, unknown>> = {}): CareerConsentNoticeClaim =>
    parseCareerConsentNoticeClaims([claim(over)])[0];

  it("E1 bez zgody: zaproszenie do bazy z linkiem udzielenia", () => {
    const mail = renderCareerConsentNotice(parse(), "https://kariera.example.org", NOW);
    expect(mail?.subject).toBe("Zakończenie rekrutacji - Analityk");
    expect(mail?.html).toMatch(/consent\?token=r[0-9a-f]{104}&amp;lang=pl&amp;intent=grant/);
    expect(mail?.html).toContain("https://kariera.example.org/polityka-prywatnosci#rekrutacja");
  });

  it("E1 bez zaproszenia (ponowne zamknięcie, wycofana zgoda): bez linku i bez prośby", () => {
    const mail = renderCareerConsentNotice(parse({ invite: false }), "https://x.example", NOW);
    expect(mail?.subject).toBe("Zakończenie rekrutacji - Analityk");
    expect(mail?.html).not.toMatch(/intent=/);
    expect(mail?.html).not.toContain("dołącz do bazy kandydatów");
    expect(mail?.html).toContain("wyłącznie na wypadek ewentualnych roszczeń");
  });

  it("E1 z ważną zgodą: dwa cele i dwie daty, link wycofania", () => {
    const mail = renderCareerConsentNotice(
      parse({ future_consent_until: "2028-03-01T10:00:00Z" }),
      "https://kariera.example.org",
      NOW,
    );
    expect(mail?.html).toMatch(/intent=withdraw/);
    expect(mail?.html).toContain("Po upływie późniejszej z tych dat");
    expect(mail?.html).not.toContain("bez wykorzystywania ich w innych celach");
  });

  it("E1 z ważną zgodą: link wycofania", () => {
    const mail = renderCareerConsentNotice(
      parse({ future_consent_until: "2027-03-01T10:00:00Z" }),
      "https://kariera.example.org",
      NOW,
    );
    expect(mail?.html).toMatch(/intent=withdraw/);
  });

  it("E2/E3 bez ważnej zgody nie wychodzą (stan zmienił się po wydaniu)", () => {
    expect(
      renderCareerConsentNotice(
        parse({ kind: "renewal", future_consent_until: "2026-11-01T10:00:00Z" }),
        "https://x.example",
        NOW,
      ),
    ).toBeNull();
  });

  it("E2 przy otwartym procesie mówi o danych bieżącego zgłoszenia", () => {
    const mail = renderCareerConsentNotice(
      parse({
        kind: "renewal",
        future_consent_until: "2026-12-10T10:00:00Z",
        retention_until: null,
      }),
      "https://x.example",
      NOW,
    );
    expect(mail?.html).toContain("dane bieżącego zgłoszenia zostają");
  });
});

describe("EL - kandydaci sprzed zmiany formularza", () => {
  it("informacja o uznaniu zgody z linkiem decyzji ważnym do końca zgody", () => {
    const parsed = parseCareerConsentNoticeClaims([
      claim({
        kind: "legacy",
        future_consent_until: "2027-03-01T10:00:00Z",
        retention_until: null,
      }),
    ])[0];
    const mail = renderCareerConsentNotice(parsed, "https://kariera.example.org", NOW);
    expect(mail?.subject).toBe(
      "Twoje zgłoszenie w bazie kandydatów Fundacji New European Strategies",
    );
    expect(mail?.html).toContain(
      "wyrażając zgodę na przetwarzanie danych w celu prowadzenia rekrutacji",
    );
    expect(mail?.html).toContain("możesz wycofać zgodę na stronie decyzji");
    expect(mail?.html).not.toContain("jednym kliknięciem");
    expect(mail?.html).toContain("bez Twojej odpowiedzi zgoda wygaśnie");
    expect(mail?.html).toMatch(/intent=withdraw/);
  });

  it("EL bez ważnej zgody nie wychodzi", () => {
    const parsed = parseCareerConsentNoticeClaims([
      claim({ kind: "legacy", future_consent_until: "2026-11-01T10:00:00Z" }),
    ])[0];
    expect(renderCareerConsentNotice(parsed, "https://x.example", NOW)).toBeNull();
  });
});

describe("runCareerConsentNotices", () => {
  it("kolejkuje wiadomość transakcyjną z kluczem idempotencji i domeną najemcy", async () => {
    h.rpcData.career_consent_notice_claim = [claim()];
    const result = await runCareerConsentNotices({ now: () => NOW });
    expect(result).toMatchObject({ claimed: 1, queued: 1, failed: 0 });
    expect(h.sent[0]).toMatchObject({
      to: "kandydat@example.org",
      label: "career_consent_closure",
      category: "transactional",
      tenantId: "t1",
      // E1: znacznik = chwila zamknięcia (każde zamknięcie to osobna wiadomość).
      idempotencyKey: `career_consent:closure:${APP}:2026-11-21T10:00:00.000Z`,
    });
    expect(String(h.sent[0].html)).toContain(
      "https://kariera.example.org/api/public/careers/consent",
    );
  });

  it("nieudana wysyłka oddaje pozycję kolejce; lista wykluczeń - nie", async () => {
    h.rpcData.career_consent_notice_claim = [
      claim(),
      claim({ application_id: "0b9b4a1e-2222-4222-8333-444455556666", email: "b@example.org" }),
    ];
    h.sendResults = [
      { ok: false, error: "enqueue_failed" },
      { ok: false, skipped: "suppressed" },
    ];
    const result = await runCareerConsentNotices({ now: () => NOW });
    expect(result).toMatchObject({ claimed: 2, failed: 1, suppressed: 1 });
    expect(h.rpcCalls.filter((c) => c.fn === "career_consent_notice_release")).toEqual([
      { fn: "career_consent_notice_release", args: { _application: APP, _kind: "closure" } },
    ]);
  });

  it("brak sekretu podpisu: nic nie wychodzi, pozycja wraca", async () => {
    vi.stubEnv("SESSION_SECRET", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    h.rpcData.career_consent_notice_claim = [claim()];
    const result = await runCareerConsentNotices({ now: () => NOW });
    expect(result.failed).toBe(1);
    expect(h.sent).toEqual([]);
    expect(h.rpcCalls.some((c) => c.fn === "career_consent_notice_release")).toBe(true);
  });

  it("migracja niewdrożona: krok pominięty, nie błąd", async () => {
    h.rpcError.career_consent_notice_claim = {
      message: "Could not find the function public.career_consent_notice_claim",
      code: "PGRST202",
    };
    const result = await runCareerConsentNotices({ now: () => NOW });
    expect(result.skipped).toBe("migration_pending");
  });
});

describe("runCareerApplicationRetention", () => {
  it("zwraca liczniki skanu", async () => {
    h.rpcData.career_application_retention_scan = { due: 3, preview: 1, purged: 2 };
    expect(await runCareerApplicationRetention()).toEqual({ due: 3, preview: 1, purged: 2 });
    expect(h.rpcCalls[0]).toEqual({
      fn: "career_application_retention_scan",
      args: { _limit: 100 },
    });
  });

  it("migracja niewdrożona: pominięte; inny błąd: wyjątek", async () => {
    h.rpcError.career_application_retention_scan = { message: "x", code: "PGRST202" };
    expect((await runCareerApplicationRetention()).skipped).toBe("migration_pending");
    h.rpcError.career_application_retention_scan = { message: "boom", code: "XX000" };
    await expect(runCareerApplicationRetention()).rejects.toThrow("boom");
  });
});
