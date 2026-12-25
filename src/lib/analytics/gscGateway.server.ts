/**
 * Wspólny klient bramki konektora Google Search Console dla wszystkich funkcji
 * serwerowych (`gsc.functions.ts`, `gscPerformance.functions.ts`): nagłówki
 * z kluczami, limit czasu, ponowienie odczytu i rozpoznanie braku konektora.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const GATEWAY = "https://connector-gateway.lovable.dev/google_search_console";

export interface GatewayCtx {
  // Pełny klient, a nie strukturalna atrapa z `from`/`rpc`. Atrapa wystarczała,
  // dopóki moduł tylko wołał `has_role()`; odkąd najemcę wołającego ustala
  // `resolveUserTenantId` (wspólny helper przyjmujący `SupabaseClient`), atrapa
  // wymuszałaby rzutowanie przez `unknown` - czyli wyłączenie kontroli typów
  // dokładnie na granicy, na której stoi izolacja najemców.
  supabase: SupabaseClient<Database>;
  userId: string;
}

/*
 * BRAMKA ROLI NIE ZAWĘŻA DANYCH. Każdy handler niżej woła najpierw
 * `requireAnalyticsAdmin` (tenant-scoped: `has_role()` filtruje `user_roles`
 * po `current_tenant_id()`), ale konektor GSC jest jeden na wdrożenie (klucze
 * ze środowiska), więc każdy admin każdego najemcy pyta Google tym samym
 * kontem. O zakres DANYCH dba dopiero związanie `siteUrl` z `tenants.domain`
 * wołającego (`siteUrlBelongsToTenant` / `assertSiteUrlBelongsToTenant`
 * w handlerach), a nie bramka.
 */

/**
 * Najemca wołającego - z jego PROFILU, czyli z tej samej płaszczyzny, po
 * której autoryzowało `has_role()`. Nigdy z ładunku żądania.
 */
export async function callerTenantId(context: GatewayCtx): Promise<string> {
  const { resolveUserTenantId } = await import("@/lib/server/userTenant.server");
  return resolveUserTenantId(context.supabase, context.userId);
}

/**
 * Sentinel braku konektora. Nie jest komunikatem dla użytkownika: żadna
 * funkcja tego modułu nie ma prawa wypuścić go do przeglądarki - patrz
 * `isGscNotConfigured` i trzy handlery niżej.
 */
const GSC_NOT_CONFIGURED = "GSC_NOT_CONFIGURED";

/**
 * Czy to brak konfiguracji konektora, a nie awaria bramki.
 *
 * Porównanie idzie po treści, bo runtime workera potrafi odrzucić obietnicę
 * napisem, a nie `Error` (limit podzapytań) - i wtedy NIE wolno wziąć awarii
 * za „konektor niepodłączony". Wołający zawsze rzuca dalej ORYGINALNĄ
 * wartością, żeby nie przebierać cudzego błędu w `Error`.
 */
export function isGscNotConfigured(e: unknown): boolean {
  return (e instanceof Error ? e.message : String(e)) === GSC_NOT_CONFIGURED;
}

function gwHeaders(): HeadersInit {
  const lk = process.env.LOVABLE_API_KEY;
  const gk = process.env.GOOGLE_SEARCH_CONSOLE_API_KEY;
  if (!lk || !gk) {
    throw new Error(GSC_NOT_CONFIGURED);
  }
  return {
    Authorization: `Bearer ${lk}`,
    "X-Connection-Api-Key": gk,
    "Content-Type": "application/json",
  };
}

/** Google potrafi liczyć raport kilkanaście sekund; dłużej trzyma już tylko zerwane połączenie. */
const GSC_TIMEOUT_MS = 20_000;
/** Przeciążenie i limit zapytań mijają same - jedna ponowna próba wystarcza. */
const RETRYABLE_STATUS: ReadonlySet<number> = new Set([429, 502, 503, 504]);
const RETRY_DELAY_MS = 600;

export interface GscRequest extends RequestInit {
  /** Ponów raz po błędzie przejściowym. Wyłącznie dla ODCZYTÓW - zapisu nie wolno powtórzyć. */
  retry?: boolean;
}

export async function gwFetch<T>(path: string, request: GscRequest = {}): Promise<T> {
  const { retry = false, ...init } = request;
  const send = () =>
    fetch(`${GATEWAY}${path}`, {
      ...init,
      headers: { ...gwHeaders(), ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(GSC_TIMEOUT_MS),
    });
  let res = await send();
  if (retry && RETRYABLE_STATUS.has(res.status)) {
    await res.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    res = await send();
  }
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`GSC ${res.status}: ${text.slice(0, 400)}`);
  }
  return text ? (JSON.parse(text) as T) : ({} as T);
}
