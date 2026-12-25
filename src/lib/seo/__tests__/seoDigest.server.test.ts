// @vitest-environment node
// Wysyłka podsumowania SEO na PRAWDZIWYM modelu i szablonie: kto dostaje, co
// jest w wiadomości i co dzieje się po awarii. Poczta i odczyt mapy to atrapy.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LinkReport } from "../linkReport.server";

const h = vi.hoisted(() => ({
  report: null as LinkReport | null,
  reads: 0,
  mails: [] as Array<Record<string, string>>,
  outcome: { ok: true } as { ok: boolean; skipped?: string; error?: string },
}));

vi.mock("../linkReport.server", () => ({
  readLinkReport: () => {
    h.reads += 1;
    return Promise.resolve(h.report);
  },
}));
vi.mock("@/lib/email/transactional.server", () => ({
  enqueueRawEmail: (mail: Record<string, string>) => {
    h.mails.push(mail);
    return Promise.resolve(h.outcome);
  },
}));
vi.mock("@/lib/events/tenantPublicOrigin.server", () => ({
  tenantPublicOrigin: () => Promise.resolve("https://example.com"),
}));

const { runSeoDigests } = await import("../seoDigest.server");

const TENANT = "11111111-1111-4111-8111-111111111111";
const person = (id: string, lang = "pl") => ({
  user_id: id,
  tenant_id: TENANT,
  lang,
  email: `${id}@example.com`,
  display_name: "Ada Nowak",
  week: "2026-12-28",
});

function admin(due: unknown[] | null, error: { code: string; message: string } | null = null) {
  const calls: Array<[string, Record<string, unknown>]> = [];
  const released: Array<Record<string, unknown>> = [];
  const client = {
    rpc: (name: string, args: Record<string, unknown>) => {
      calls.push([name, args]);
      return Promise.resolve(
        name === "claim_seo_digests"
          ? { data: due, error }
          : {
              data: [{ entity_type: "post", entity_id: "p1", lang: "pl", score: 61, previous: 84 }],
              error: null,
            },
      );
    },
    from: () => ({
      update: (values: Record<string, unknown>) => {
        const filters: Record<string, unknown> = { ...values };
        const chain = {
          eq: (column: string, value: unknown) => {
            filters[column] = value;
            return chain;
          },
          then: (done: (r: { error: null }) => unknown) => {
            released.push(filters);
            return Promise.resolve({ error: null }).then(done);
          },
        };
        return chain;
      },
    }),
  };
  return { client: client as unknown as Parameters<typeof runSeoDigests>[0], calls, released };
}

const report = (): LinkReport => ({
  waiting: 2,
  items: [
    {
      kind: "post",
      id: "p1",
      slug: "budzet-ue",
      path: "analizy/budzet-ue",
      title: { pl: "Budżet <UE>", en: "" },
      publishedAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-12-20T00:00:00Z",
      noindex: false,
      inbound: 2,
      inMenu: false,
      pillar: false,
    },
  ],
  issues: [
    {
      source: "post/p1",
      lang: "pl",
      path: "/raport 2024",
      anchor: "raport",
      status: "broken",
      moved: null,
    },
  ],
});
const later = () => Date.now() + 60_000;

beforeEach(() => {
  h.report = report();
  h.reads = 0;
  h.mails = [];
  h.outcome = { ok: true };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("podsumowanie SEO na e-mail", () => {
  it("wiadomość prowadzi do edytora i przekierowań, a jeden obszar czytamy raz", async () => {
    const { client, calls, released } = admin([person("ada"), person("bo", "en")]);
    expect(await runSeoDigests(client, later())).toEqual({
      claimed: 2,
      sent: 2,
      empty: 0,
      failed: 0,
    });
    expect(h.reads).toBe(1);
    expect(calls[1]).toEqual([
      "content_scores_since",
      { p_tenant_id: TENANT, p_since: "2026-12-21" },
    ]);
    const [pl, en] = h.mails;
    expect(pl).toMatchObject({
      to: "ada@example.com",
      subject: "SEO: rzeczy do poprawy w tym tygodniu - 2",
      label: "seo_digest",
      tenantId: TENANT,
      idempotencyKey: "seo-digest:ada:2026-12-28",
    });
    expect(pl.html).toContain("https://example.com/admin/posts/budzet-ue");
    expect(pl.html).toContain("https://example.com/admin/redirects?from=%2Fraport+2024");
    expect(pl.html).toContain("Budżet &lt;UE&gt;");
    expect(pl.text).toContain("z 84 na 61, wersja polska");
    expect(pl.text).toContain("czeka: 2");
    expect(en.subject).toBe("SEO: things to fix this week - 2");
    // Treść bez wersji angielskiej zostaje pod polskim tytułem, nie pusta.
    expect(en.text).toContain("Budżet <UE>");
    expect(released).toEqual([]);
  });

  it("nic do poprawy - żadnej wiadomości", async () => {
    h.report = { items: [], issues: [], waiting: 0 };
    const { client } = admin([person("ada")]);
    expect(await runSeoDigests(client, later())).toMatchObject({ sent: 0, empty: 1 });
    expect(h.mails).toEqual([]);
  });

  it("awaria poczty oddaje tydzień do kolejki, a lista wykluczeń nie", async () => {
    h.outcome = { ok: false, error: "supabase_unavailable" };
    const failing = admin([person("ada")]);
    expect(await runSeoDigests(failing.client, later())).toMatchObject({ sent: 0, failed: 1 });
    expect(failing.released).toEqual([
      { last_week: "2026-12-21", user_id: "ada", tenant_id: TENANT },
    ]);

    h.outcome = { ok: false, skipped: "suppressed" };
    const suppressed = admin([person("ada")]);
    expect(await runSeoDigests(suppressed.client, later())).toMatchObject({ sent: 0, failed: 0 });
    expect(suppressed.released).toEqual([]);
  });

  it("po terminie kroku reszta czeka na następny przebieg", async () => {
    const { client, released } = admin([person("ada"), person("bo")]);
    expect(await runSeoDigests(client, Date.now() - 1)).toMatchObject({ claimed: 2, failed: 2 });
    expect(h.mails).toEqual([]);
    expect(released).toHaveLength(2);
  });

  it("baza bez migracji to zaplanowane pominięcie, a inny błąd - awaria", async () => {
    const pending = admin(null, { code: "PGRST202", message: "no function" });
    expect(await runSeoDigests(pending.client, later())).toMatchObject({
      skipped: "migration_pending",
    });
    const broken = admin(null, { code: "57014", message: "timeout" });
    await expect(runSeoDigests(broken.client, later())).rejects.toMatchObject({ code: "57014" });
  });
});
