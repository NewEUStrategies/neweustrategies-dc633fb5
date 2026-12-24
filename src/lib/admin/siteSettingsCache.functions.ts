// Zapisy ustawień idą z przeglądarki wprost do PostgREST, więc serwer nie wie,
// że jego kopie się zestarzały: po F5 strona potrafiła dostać poprzednią
// konfigurację z pamięci SSR albo z gotowego dokumentu. Panel woła to po
// udanym zapisie; działa na najemcę i hosta BIEŻĄCEGO żądania.
import { createServerFn } from "@tanstack/react-start";
import { requireStaff } from "@/integrations/supabase/require-staff";
import { purgeDocumentCacheForCurrentHost } from "@/lib/http/documentCache.server";
import { invalidateEdgeTtlCache } from "@/lib/ssrCache";

/** Klucze wspólnych odczytów SSR, które pochodzą z ustawień panelu. */
const SETTINGS_CACHE_KEYS = [
  "site_settings_public:all",
  "site_design_tokens:row",
  "post_layout_settings:row",
] as const;

export const invalidateServerSettings = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .handler(async (): Promise<{ ok: true }> => {
    for (const key of SETTINGS_CACHE_KEYS) await invalidateEdgeTtlCache(key);
    await purgeDocumentCacheForCurrentHost();
    return { ok: true };
  });

/**
 * Wołane po zapisie, bez czekania i bez błędu dla użytkownika: zapis w bazie
 * już się udał, a przy awarii tego kroku kopie wygasają same (TTL).
 */
export function refreshServerSettings(): void {
  invalidateServerSettings().catch(() => undefined);
}
