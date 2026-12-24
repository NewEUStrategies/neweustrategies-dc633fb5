// Server functions for the redirect manager (/admin/redirects). Same contract
// as every CMS mutation: requireStaff middleware (auth + staff role, second
// layer beside RLS), Zod validation, audit_log entry, per-user rate limit.
// Path normalization + CSV parsing share the pure core in @/lib/seo/redirects,
// so the admin, the import and the serving middleware agree on semantics.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireStaff } from "@/integrations/supabase/require-staff";
import { recordAudit } from "./server/audit.server";
import { rateLimit } from "./server/rate-limit.server";
import { readPagedRows } from "./server/pagedRows.server";
import {
  describeRedirectLoop,
  dropLoopingCsvRows,
  findRedirectLoops,
  isRedirectStatusCode,
  normalizeSourcePath,
  normalizeTargetPath,
  parseRedirectsCsv,
  type RedirectRule,
} from "./seo/redirects";

const UUID = z.guid();

const RedirectFields = z.object({
  source_path: z.string().min(1).max(2048),
  target_path: z.string().max(2048).default("/"),
  status_code: z.number().int(),
  is_enabled: z.boolean().default(true),
  note: z.string().max(500).nullable().optional(),
});

async function guard<T>(
  scope: string,
  userId: string,
  max: number,
  action: () => Promise<T>,
): Promise<T> {
  if (!(await rateLimit({ scope, subjectId: userId, max }))) {
    throw new Error("Rate limit exceeded - please slow down");
  }
  return action();
}

async function resolveTenant(supabase: SupabaseClient, userId: string): Promise<string> {
  const { data, error } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data?.tenant_id) throw new Error("No tenant for current user");
  return data.tenant_id as string;
}

/**
 * `allowed`: hosts an absolute redirect target may point at - the
 * installation's own tenant domains. Anything else is rejected by
 * normalizeTargetPath - a redirect rule must never become an open redirect to
 * an arbitrary host. `own`: domeny TEGO najemcy - cel na nich wraca do tych
 * samych reguł, więc liczy się do pętli; cel na domenie innego najemcy nie.
 */
async function redirectHosts(tenantId: string): Promise<{ allowed: string[]; own: string[] }> {
  const { getTenantDirectory } = await import("@/lib/server/tenant.server");
  const entries = [...(await getTenantDirectory()).byDomain];
  return {
    allowed: entries.map(([domain]) => domain),
    own: entries.filter(([, tenant]) => tenant.id === tenantId).map(([domain]) => domain),
  };
}

/** Wszystkie włączone reguły najemcy - do sprawdzenia pętli przed zapisem. */
async function enabledRules(supabase: SupabaseClient, tenantId: string): Promise<RedirectRule[]> {
  const { data } = await readPagedRows<RedirectRule>(async (from, to) => {
    const page = await supabase
      .from("redirects")
      .select("id, source_path, target_path, status_code", { count: "exact" })
      .eq("tenant_id", tenantId)
      .eq("is_enabled", true)
      .order("id")
      .range(from, to);
    if (page.error) throw new Error(page.error.message);
    return page;
  });
  return data;
}

/** Odmowa zapisu, gdy któraś z reguł `changed` zamyka pętlę w zestawie `rules`. */
function assertNoLoop(
  rules: readonly RedirectRule[],
  changed: ReadonlySet<string>,
  ownHosts: readonly string[],
): void {
  for (const loop of findRedirectLoops(rules, ownHosts)) {
    const source = loop.find((rule) => changed.has(rule.source_path))?.source_path;
    if (source) throw new Error(`Redirect loop: ${describeRedirectLoop(loop, source)}`);
  }
}

export const upsertRedirect = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ id: UUID.optional(), fields: RedirectFields }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("redirect.upsert", userId, 120, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const source = normalizeSourcePath(data.fields.source_path);
      if (!source) throw new Error("Invalid source path");
      if (!isRedirectStatusCode(data.fields.status_code)) throw new Error("Invalid status code");
      const hosts = await redirectHosts(tenantId);
      // 410 Gone needs no meaningful target; store "/" as a placeholder.
      const target =
        data.fields.status_code === 410
          ? (normalizeTargetPath(data.fields.target_path, hosts.allowed) ?? "/")
          : normalizeTargetPath(data.fields.target_path, hosts.allowed);
      if (!target) throw new Error("Invalid target path");
      if (target === source) throw new Error("Redirect cannot point at itself");
      if (data.fields.is_enabled && data.fields.status_code !== 410) {
        const others = (await enabledRules(supabase, tenantId)).filter(
          (rule) => rule.id !== data.id && rule.source_path !== source,
        );
        const next = {
          id: data.id ?? source,
          source_path: source,
          target_path: target,
          status_code: data.fields.status_code,
        };
        assertNoLoop([...others, next], new Set([source]), hosts.own);
      }

      const row = {
        source_path: source,
        target_path: target,
        status_code: data.fields.status_code,
        is_enabled: data.fields.is_enabled,
        note: data.fields.note?.trim() || null,
      };
      if (data.id) {
        const { data: updated, error } = await supabase
          .from("redirects")
          .update(row)
          .eq("id", data.id)
          .eq("tenant_id", tenantId)
          .select("id");
        if (error) throw new Error(error.message);
        if (!updated?.length) throw new Error("Redirect not found or access denied");
        await recordAudit(supabase, {
          tenantId,
          action: "redirect.update",
          entityType: "redirect",
          entityId: data.id,
          metadata: { source_path: source },
        });
        return { id: data.id };
      }
      const { data: inserted, error } = await supabase
        .from("redirects")
        .upsert(
          { ...row, tenant_id: tenantId, source: "manual", created_by: userId },
          { onConflict: "tenant_id,source_path" },
        )
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      await recordAudit(supabase, {
        tenantId,
        action: "redirect.create",
        entityType: "redirect",
        entityId: inserted.id as string,
        metadata: { source_path: source },
      });
      return { id: inserted.id as string };
    });
  });

export const toggleRedirects = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) =>
    z.object({ ids: z.array(UUID).min(1).max(500), is_enabled: z.boolean() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("redirect.toggle", userId, 60, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      if (data.is_enabled) {
        const { data: chosen, error: readError } = await supabase
          .from("redirects")
          .select("id, source_path, target_path, status_code")
          .eq("tenant_id", tenantId)
          .in("id", data.ids);
        if (readError) throw new Error(readError.message);
        const turnedOn = (chosen ?? []) as RedirectRule[];
        const ids = new Set(turnedOn.map((rule) => rule.id));
        const others = (await enabledRules(supabase, tenantId)).filter((rule) => !ids.has(rule.id));
        const { own } = await redirectHosts(tenantId);
        const sources = new Set(turnedOn.map((rule) => rule.source_path));
        assertNoLoop([...others, ...turnedOn], sources, own);
      }
      const { data: updated, error } = await supabase
        .from("redirects")
        .update({ is_enabled: data.is_enabled })
        .eq("tenant_id", tenantId)
        .in("id", data.ids)
        .select("id");
      if (error) throw new Error(error.message);
      if (!updated?.length) throw new Error("Redirect not found or access denied");
      await recordAudit(supabase, {
        tenantId,
        action: "redirect.update",
        entityType: "redirect",
        entityId: null,
        metadata: { ids: data.ids, is_enabled: data.is_enabled },
      });
      return { ok: true as const };
    });
  });

export const deleteRedirects = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ ids: z.array(UUID).min(1).max(500) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("redirect.delete", userId, 60, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const { data: deleted, error } = await supabase
        .from("redirects")
        .delete()
        .eq("tenant_id", tenantId)
        .in("id", data.ids)
        .select("id");
      if (error) throw new Error(error.message);
      if (!deleted?.length) throw new Error("Redirect not found or access denied");
      await recordAudit(supabase, {
        tenantId,
        action: "redirect.delete",
        entityType: "redirect",
        entityId: null,
        metadata: { count: deleted.length },
      });
      return { ok: true as const };
    });
  });

/** Bulk import from "source,target,status,note" CSV (WP migration tooling). */
export const importRedirectsCsv = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => z.object({ csv: z.string().min(1).max(2_000_000) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("redirect.import", userId, 10, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const hosts = await redirectHosts(tenantId);
      const parsed = parseRedirectsCsv(data.csv, hosts.allowed);
      if (!parsed.rows.length) return { imported: 0, issues: parsed.issues };
      const { rows, issues } = dropLoopingCsvRows(
        parsed,
        await enabledRules(supabase, tenantId),
        hosts.own,
      );
      if (!rows.length) return { imported: 0, issues };
      const payload = rows.map((row) => ({
        tenant_id: tenantId,
        source_path: row.source_path,
        target_path: row.target_path,
        status_code: row.status_code,
        note: row.note,
        source: "csv_import",
        created_by: userId,
        is_enabled: true,
      }));
      // Chunked upsert keeps each statement comfortably sized.
      for (let i = 0; i < payload.length; i += 500) {
        const { error } = await supabase
          .from("redirects")
          .upsert(payload.slice(i, i + 500), { onConflict: "tenant_id,source_path" });
        if (error) throw new Error(error.message);
      }
      await recordAudit(supabase, {
        tenantId,
        action: "redirect.import",
        entityType: "redirect",
        entityId: null,
        metadata: { imported: rows.length, issues: issues.length },
      });
      return { imported: rows.length, issues };
    });
  });

/** Dismiss entries from the 404 monitor (also used after "create redirect"). */
export const dismissSeo404 = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) =>
    z.object({ paths: z.array(z.string().max(500)).min(1).max(500) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    return guard("redirect.dismiss404", userId, 60, async () => {
      const tenantId = await resolveTenant(supabase, userId);
      const { data: deleted, error } = await supabase
        .from("seo_404_hits")
        .delete()
        .eq("tenant_id", tenantId)
        .in("path", data.paths)
        .select("path");
      if (error) throw new Error(error.message);
      if (!deleted?.length) throw new Error("404 entry not found or access denied");
      return { ok: true as const };
    });
  });
