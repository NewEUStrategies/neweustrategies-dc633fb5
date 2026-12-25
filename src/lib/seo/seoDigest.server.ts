// Cotygodniowe podsumowanie SEO na e-mail. Komu i kiedy, rozstrzyga baza
// (`claim_seo_digests`: nadal personel, potwierdzony adres, raz w tygodniu),
// co - czysty `lib/seo/weeklyDigest.ts`. Tu jest tylko odczyt i wysyłka tą samą
// kolejką co reszta poczty: lista wykluczeń, dziennik i stopka wypisu.
import * as React from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { weeklyDigest, type DigestSection } from "@/lib/seo/weeklyDigest";
import { isMigrationPending } from "@/lib/supabase/migrationPending";
import { readLinkReport } from "./linkReport.server";

type DbClient = SupabaseClient<Database>;

export interface SeoDigestResult {
  claimed: number;
  sent: number;
  /** Nic do poprawy - wiadomość świadomie nie wyszła. */
  empty: number;
  failed: number;
  skipped?: "migration_pending";
}

const LABEL = "seo_digest";
const BATCH = 20;
const DAY_MS = 86_400_000;

const shiftDay = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

interface TenantDigest {
  sections: DigestSection[];
  waiting: number;
}

async function readTenantDigest(
  admin: DbClient,
  tenantId: string,
  week: string,
): Promise<TenantDigest> {
  const since = shiftDay(week, -7);
  const [report, changes] = await Promise.all([
    readLinkReport(admin, tenantId),
    admin.rpc("content_scores_since", { p_tenant_id: tenantId, p_since: since }),
  ]);
  if (changes.error) throw changes.error;
  if (!report) return { sections: [], waiting: 0 };
  return {
    waiting: report.waiting,
    sections: weeklyDigest({
      report,
      changes: changes.data.map((row) => ({
        key: `${row.entity_type}/${row.entity_id}`,
        lang: row.lang === "en" ? "en" : "pl",
        score: row.score,
        previous: row.previous,
      })),
      since,
      now: new Date(),
    }),
  };
}

export async function runSeoDigests(admin: DbClient, deadlineAt: number): Promise<SeoDigestResult> {
  const result: SeoDigestResult = { claimed: 0, sent: 0, empty: 0, failed: 0 };
  const { data: due, error } = await admin.rpc("claim_seo_digests", { p_limit: BATCH });
  if (isMigrationPending(error)) return { ...result, skipped: "migration_pending" };
  if (error) throw error;
  result.claimed = due.length;
  if (due.length === 0) return result;

  const [{ render }, { SeoDigestEmail, seoDigestSubject }, { enqueueRawEmail }, origins] =
    await Promise.all([
      import("@react-email/render"),
      import("@/lib/email-templates/seo-digest"),
      import("@/lib/email/transactional.server"),
      import("@/lib/events/tenantPublicOrigin.server"),
    ]);
  const digests = new Map<string, Promise<TenantDigest>>();

  for (const person of due) {
    try {
      if (Date.now() >= deadlineAt) throw new Error("deadline");
      const digest =
        digests.get(person.tenant_id) ?? readTenantDigest(admin, person.tenant_id, person.week);
      digests.set(person.tenant_id, digest);
      const { sections, waiting } = await digest;
      if (sections.length === 0) {
        result.empty += 1;
        continue;
      }
      const lang = person.lang === "en" ? "en" : "pl";
      const element = React.createElement(SeoDigestEmail, {
        lang,
        siteUrl: await origins.tenantPublicOrigin(person.tenant_id),
        firstName: person.display_name,
        sections,
        waiting,
      });
      const sent = await enqueueRawEmail({
        to: person.email,
        subject: seoDigestSubject(sections, lang),
        html: await render(element),
        text: await render(element, { plainText: true }),
        label: LABEL,
        tenantId: person.tenant_id,
        idempotencyKey: `seo-digest:${person.user_id}:${person.week}`,
      });
      if (sent.error) throw new Error(sent.error);
      // Lista wykluczeń i duplikat to świadome pominięcia, zapisane w dzienniku.
      if (!sent.skipped) result.sent += 1;
    } catch (err) {
      result.failed += 1;
      console.error("[seo-digest]", err instanceof Error ? err.message : String(err));
      // Tydzień wraca do kolejki; klucz wysyłki nie dopuści drugiej wiadomości.
      const { error: release } = await admin
        .from("seo_digest_subscriptions")
        .update({ last_week: shiftDay(person.week, -7) })
        .eq("user_id", person.user_id)
        .eq("tenant_id", person.tenant_id);
      if (release) console.error("[seo-digest] release failed", release.message);
    }
  }
  return result;
}
