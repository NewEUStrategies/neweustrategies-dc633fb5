// Reguła 301 po zmianie adresu opublikowanej treści - JEDNO miejsce zapisu dla
// wpisów, stron, kategorii (`content.functions.ts`) oraz programów, podcastów
// i Web Stories (`slugRename.functions.ts`).
//
// DLACZEGO KLIENT SERWISOWY. Tabela `redirects` przyjmuje zapisy tylko od
// administracji i redakcji, a adres własnego wpisu zmienia też autor. Reguła
// pisana jego sesją dostawała odmowę RLS, błąd ginął w logu i stary link oddawał
// 404. Uprawnienie do zmiany adresu sprawdza zapis TREŚCI: wołający robi UPDATE
// sesją użytkownika i woła tę funkcję dopiero, gdy baza potwierdziła zmieniony
// wiersz. Najemca pochodzi z `profiles` (nigdy z wejścia) i zawęża każde
// zapytanie niżej.
import { normalizeSourcePath, normalizeTargetPath } from "../seo/redirects";

export interface AutoRedirectInput {
  readonly tenantId: string;
  readonly userId: string;
  readonly oldPath: string | null;
  readonly newPath: string | null;
  /** Przekieruj też całe poddrzewo (`/stary/*`): podstrony, kanał RSS, AMP. */
  readonly wildcard?: boolean;
}

/**
 * When a PUBLISHED entity changes its URL (slug or parent), persist a 301 so
 * the old permalink keeps resolving - the WP-migration safety net. Also keeps
 * the rule set chain-free: rules that pointed at the old URL are retargeted,
 * and a stale rule shadowing the new (now live) URL is removed. `wildcard`
 * additionally maps the whole old subtree (moved page: children + posts).
 * Best-effort by design - a redirect bookkeeping failure must never fail the
 * content save itself.
 */
export async function captureAutoRedirect(input: AutoRedirectInput): Promise<void> {
  const { tenantId, userId } = input;
  try {
    const source = input.oldPath ? normalizeSourcePath(input.oldPath) : null;
    // Internal path targets only - no allowlist needed here.
    const target = input.newPath ? normalizeTargetPath(input.newPath) : null;
    if (!source || !target || source === target) return;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const base = {
      tenant_id: tenantId,
      status_code: 301,
      source: "slug_change",
      created_by: userId,
      is_enabled: true,
    };
    const rows = [
      { ...base, source_path: source, target_path: target },
      ...(input.wildcard
        ? [{ ...base, source_path: `${source}/*`, target_path: `${target}/*` }]
        : []),
    ];
    // A stale rule whose source equals the NEW path would hijack the live URL.
    await supabaseAdmin
      .from("redirects")
      .delete()
      .eq("tenant_id", tenantId)
      .in(
        "source_path",
        rows.map((r) => r.target_path),
      );
    const { error } = await supabaseAdmin
      .from("redirects")
      .upsert(rows, { onConflict: "tenant_id,source_path" });
    if (error) throw new Error(error.message);
    // Chain-flattening: anything that redirected TO the old URL now goes
    // straight to the new one (one visible hop for visitors and crawlers).
    await supabaseAdmin
      .from("redirects")
      .update({ target_path: target })
      .eq("tenant_id", tenantId)
      .eq("target_path", source);
  } catch (e) {
    console.warn("[redirects] auto-capture failed:", e);
  }
}
