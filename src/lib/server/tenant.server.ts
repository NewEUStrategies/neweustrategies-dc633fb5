// Host -> tenant resolution for the public path (server-only).
//
// Every service-role public surface (sitemap.xml, rss.xml, news-sitemap.xml,
// llms.txt, the redirect middleware, the 404 monitor) MUST scope its reads by
// the tenant that owns the request host - the service role bypasses RLS, so
// without this filter a second tenant's content leaks across sites.
//
// Two resolution contracts, matching two very different failure costs:
//
//   * CONTENT plane (resolveTenantForHost): unknown host -> DEFAULT tenant.
//     Previews and not-yet-claimed domains must still render a site; the anon
//     database plane (public.public_tenant_id()) applies the same fallback,
//     so HTML and data always agree.
//
//   * CRAWLER plane (resolveCrawlerTenantForHost): FAIL-CLOSED. The fallback
//     is allowed only for local/platform preview hosts, or while no tenant
//     has claimed any custom domain yet (single-tenant bootstrap - there is
//     nothing to cross-leak). Any other unknown host resolves to null and the
//     surface answers 404 / "Disallow: /" - an unclaimed domain must never
//     advertise, serve or index a tenant's content to crawlers.
//     When there is no tenant but crawlerDegradeIsSafe() holds (preview host,
//     empty/unreachable directory), the host-addressed surfaces - sitemap.xml
//     and its shards, rss.xml, news-sitemap.xml, the tracker/live/podcast
//     feeds and, since 2026-10, llms.txt - serve a static, tenant-free
//     skeleton instead of 404. llms.txt narrows that arm further: only the
//     brand host and preview hosts get the degraded guide, and it carries no
//     usage grant (see routes/llms[.]txt.ts).
//
// The full tenant directory is tiny and changes rarely, so it is cached per
// isolate with a short TTL (same pattern as the redirect rules cache) and
// resolution never adds a per-request round-trip in steady state.
import { isPreviewHost, normalizeHost, wwwToggledHost } from "@/lib/http/host";
import { runAfterResponse } from "@/lib/http/waitUntil.server";
import { readBootstrapSnapshot, writeBootstrapSnapshot } from "@/lib/http/bootstrapCache.server";
import { BUDGET_LAPSED, settleWithinBudget } from "@/lib/asyncBudget";

export interface TenantDirectoryEntry {
  id: string;
  slug: string;
  domain: string | null;
  isDefault: boolean;
}

export interface TenantDirectory {
  byDomain: ReadonlyMap<string, TenantDirectoryEntry>;
  defaultTenant: TenantDirectoryEntry | null;
}

const CACHE_TTL_MS = 60_000;

/**
 * TERMIN round-tripu katalogu tenantów - stała W KODZIE, nie w zmiennej
 * środowiskowej (ta sama zasada, co przy podłogach `check:bundle`: budżet,
 * który wolno rozluźnić jedną zmienną w workflow, nie jest budżetem).
 *
 * DLACZEGO W OGÓLE. Ten odczyt biegnie PRZED routerem i przed
 * `documentCacheMiddleware` (pozycja 10 w `requestMiddleware`), więc dopóki
 * nie ma terminu, ŻADNE trafienie w cache dokumentów nie ratuje czytelnika:
 * zawieszone połączenie nie rzuca, tylko czeka, a `try/catch` niżej broni
 * wyłącznie przed BŁĘDEM. Do 2026-09-12 ten odcinek nie miał terminu w ogóle -
 * ani `withBudget`, ani `AbortSignal`, ani własnego `fetch` w
 * `src/integrations/supabase/client.server.ts`.
 *
 * DLACZEGO 1 500 ms. To odczyt po indeksie ograniczony do 500 wierszy, a nie
 * raport: zdrowy round-trip mieści się w dziesiątkach ms, więc 1 500 ms to
 * ~1-2 rzędy zapasu na zimny izolat (uzgodnienie TLS) i jednocześnie sufit,
 * który wchodzi do budżetu przed pierwszym bajtem obok 3 000 ms rozgrzewki
 * korzenia. Zejście po przekroczeniu terminu to TA SAMA gałąź, co dla błędu
 * (nieświeży katalog albo `EMPTY_DIRECTORY`) - nowe jest wyłącznie to, że
 * lapsus terminu ma WŁASNĄ telemetrię, bo inaczej pierwsza produkcyjna awaria
 * powolności byłaby nieodróżnialna od dwudziestu poprzednich awarii błędu.
 */
export const TENANT_DIRECTORY_BUDGET_MS = 1_500;

interface DirectoryCache {
  at: number;
  directory: TenantDirectory;
}

let cache: DirectoryCache | null = null;
let inflight: Promise<TenantDirectory> | null = null;
let sharedSnapshotAllowed = true;

const EMPTY_DIRECTORY: TenantDirectory = {
  byDomain: new Map<string, TenantDirectoryEntry>(),
  defaultTenant: null,
};

function buildDirectory(rows: readonly TenantDirectoryEntry[]): TenantDirectory {
  const byDomain = new Map<string, TenantDirectoryEntry>();
  let defaultTenant: TenantDirectoryEntry | null = null;
  for (const row of rows) {
    if (row.domain) byDomain.set(row.domain.toLowerCase(), row);
    if (row.isDefault) defaultTenant = row;
  }
  // A deployment without an explicit default still needs a deterministic
  // fallback - a single-tenant install behaves exactly as before.
  if (!defaultTenant && rows.length === 1) defaultTenant = rows[0];
  return { byDomain, defaultTenant };
}

function isDirectoryRows(value: unknown): value is TenantDirectoryEntry[] {
  return (
    Array.isArray(value) &&
    value.length <= 500 &&
    value.every(
      (row) =>
        row &&
        typeof row === "object" &&
        typeof row.id === "string" &&
        typeof row.slug === "string" &&
        (row.domain === null || typeof row.domain === "string") &&
        typeof row.isDefault === "boolean",
    )
  );
}

async function loadDirectory(): Promise<DirectoryCache> {
  try {
    // Consult L2 only when this isolate has no directory. Refreshes always
    // reach the database, and preserve the original snapshot timestamp.
    //
    // Migawka NIEŚWIEŻA (starsza niż TTL, młodsza niż doba) też wraca - z
    // ORYGINALNYM `at`. Dzięki temu `getTenantDirectory` traktuje ją jak
    // własny wpis po TTL: serwuje od ręki i odświeża w tle. Zimny izolat po
    // ciszy dłuższej niż minuta przestaje płacić blokujący odczyt planu
    // service-role przed cache dokumentów (audyt F01) - a nieświeży katalog
    // jest nieporównanie lepszy od EMPTY_DIRECTORY, na który spadała
    // degradacja, gdy baza nie odpowiedziała w terminie.
    if (sharedSnapshotAllowed && !cache) {
      const snapshot = await readBootstrapSnapshot("tenants", CACHE_TTL_MS, isDirectoryRows);
      if (snapshot) return { at: snapshot.at, directory: buildDirectory(snapshot.value) };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const settled = await settleWithinBudget(
      supabaseAdmin.from("tenants").select("id, slug, domain, is_default").limit(500),
      TENANT_DIRECTORY_BUDGET_MS,
    );
    if (settled === BUDGET_LAPSED) return degradedDirectory("timeout");
    const { data, error } = settled;
    if (error) throw error;
    const rows = (data ?? []).map((t) => ({
      id: t.id,
      slug: t.slug,
      domain: t.domain,
      isDefault: t.is_default,
    }));
    const at = Date.now();
    // Świeżość = CACHE_TTL_MS, przetrwanie = domyślna doba migawki: wpis ma
    // przeżyć ciszę między czytelnikami kolonii, nie tylko rotację izolatu.
    runAfterResponse(writeBootstrapSnapshot("tenants", { at, value: rows }, CACHE_TTL_MS));
    return { at, directory: buildDirectory(rows) };
  } catch (e) {
    console.warn("[tenant] directory load failed:", e);
    return degradedDirectory("error");
  }
}

/**
 * Jedno zejście dla OBU przyczyn degradacji - i jedyne miejsce, które je
 * ROZRÓŻNIA w logu. `failed` to odpowiedź bazy, której nie da się użyć;
 * `timed out` to brak odpowiedzi w terminie, czyli zupełnie inna awaria
 * (połączenie wisi, a nie zwraca błąd) i zupełnie inna naprawa.
 * Zachowanie jest w obu przypadkach identyczne: lokalny backoff retry przez
 * TTL, nieświeży katalog zamiast pustego, gdy jakiś jest, i ZERO publikacji
 * tego fallbacku jako świeżej migawki współdzielonej.
 */
function degradedDirectory(reason: "error" | "timeout"): DirectoryCache {
  if (reason === "timeout") {
    console.warn(
      `[tenant] directory load timed out after ${TENANT_DIRECTORY_BUDGET_MS}ms (budget lapsed, no database error)`,
    );
  }
  return { at: Date.now(), directory: cache?.directory ?? EMPTY_DIRECTORY };
}

/**
 * Cached tenant directory; concurrent cold requests share one round-trip.
 *
 * Stale-while-revalidate: po TTL nieświeży katalog serwuje NATYCHMIAST,
 * a odświeżenie biegnie w tle pod `waitUntil` (single-flight). Katalog stoi
 * na ścieżce KAŻDEGO dokumentu (klucz NES Edge Cache, redirecty, asercja
 * tenanta) ZANIM cache dokumentów może odpowiedzieć - blokujące odświeżanie
 * dokładało pełny round-trip do TTFB pierwszego żądania każdej minuty na
 * każdym izolacie. Zmiana domeny tenanta to zdarzenie administracyjne;
 * widoczność opóźniona o sekundy jest bez znaczenia. Zimny izolat bez
 * ŻADNEJ migawki w kolonii nadal blokuje jednorazowo - poprawność ponad
 * szybkość; zimny izolat z migawką nieświeżą serwuje ją od ręki i odświeża
 * w tle jeszcze w tym samym żądaniu (patrz `loadDirectory`).
 */
export async function getTenantDirectory(): Promise<TenantDirectory> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) return cache.directory;
  const pending = startDirectoryRefresh();
  // Nieświeży wpis: serwuj od ręki - odświeżenie już biegnie w tle.
  if (cache) return cache.directory;
  const directory = await pending;
  // Zimny izolat wstał z NIEŚWIEŻEJ migawki współdzielonej (oryginalne `at`
  // sprzed TTL). Odświeżenie startuje TERAZ, za odpowiedzią, a nie dopiero
  // przy następnym żądaniu - izolat, który obsłuży tylko jednego czytelnika,
  // inaczej nigdy nie odnowiłby migawki i kolonia zjeżdżałaby do doby.
  // Odczyt przez funkcję, nie przez zmienną: `if (cache) return` wyżej zawęża
  // `cache` do `null` do końca funkcji, a TypeScript nie cofa zawężenia po
  // `await`, choć `startDirectoryRefresh` właśnie ją nadpisał.
  const settled = currentDirectoryCache();
  if (settled && Date.now() - settled.at >= CACHE_TTL_MS) startDirectoryRefresh();
  return directory;
}

function currentDirectoryCache(): DirectoryCache | null {
  return cache;
}

/** Single-flight: jedno odświeżenie katalogu naraz, dokończone pod waitUntil. */
function startDirectoryRefresh(): Promise<TenantDirectory> {
  if (!inflight) {
    inflight = loadDirectory().then((loaded) => {
      cache = loaded;
      inflight = null;
      return loaded.directory;
    });
    // Żądanie może się domknąć zanim odświeżenie wróci z bazy - bez waitUntil
    // runtime Workers uciąłby fetch w tle i wpis tkwiłby nieświeży do
    // następnej (znów ucinanej) próby. loadDirectory nigdy nie rzuca.
    runAfterResponse(inflight.then(() => undefined));
  }
  return inflight;
}

/** Test hook: drop the per-isolate cache. */
export function invalidateTenantDirectoryCache(): void {
  sharedSnapshotAllowed = false;
  cache = null;
  inflight = null;
}

/** Exact domain match, then the "www." alias of the apex (and vice versa). */
function matchDomain(directory: TenantDirectory, host: string | null): TenantDirectoryEntry | null {
  if (!host) return null;
  return directory.byDomain.get(host) ?? directory.byDomain.get(wwwToggledHost(host)) ?? null;
}

/**
 * `X-Forwarded-Host` bywa listą (kolejne proxy dopisują wartości po
 * przecinku). Normalizujemy każdą pozycję i twardo ograniczamy ich liczbę -
 * nagłówek jest wejściem atakującego, a walidacja niżej i tak przepuszcza
 * wyłącznie zarejestrowane domeny, więc limit chroni tylko koszt pętli.
 */
const MAX_FORWARDED_HOSTS = 8;

function forwardedHostCandidates(rawForwarded: string | null | undefined): string[] {
  if (!rawForwarded) return [];
  const out: string[] = [];
  for (const part of rawForwarded.split(",")) {
    const host = normalizeHost(part);
    if (host) out.push(host);
    if (out.length >= MAX_FORWARDED_HOSTS) break;
  }
  return out;
}

/**
 * ZAUFANY host żądania - walidacja hosta vs `tenants.domain` na krawędzi
 * (domknięcie audytu "x-tenant-host wciąż spoofowalny - brak trusted-proxy").
 *
 * Zamiast sekretu współdzielonego z proxy mechanizmem zaufania jest sam
 * katalog tenantów: nagłówek wart zaufania to taki, który wskazuje domenę
 * faktycznie zarejestrowaną w `tenants.domain` (dokładnie albo przez alias
 * www./apex) - a przy konflikcie wygrywa nagłówek, którego klient NIE może
 * sfałszować bez przejęcia routingu:
 *
 *   1. `Host` zarejestrowany w katalogu - autorytatywny: to nim warstwa
 *      hostingu (Cloudflare) routuje żądanie do zony, więc klient nie wskaże
 *      nim cudzej domeny nie trafiając fizycznie na jej site;
 *   2. `X-Forwarded-Host` zarejestrowany w katalogu - realne łańcuchy proxy
 *      (front z publiczną domeną przed originem o wewnętrznym `Host`);
 *      spreparowana wartość spoza katalogu nigdy tu nie przejdzie, a
 *      wartość wskazująca CUDZĄ domenę przegrywa z regułą 1;
 *   3. hosty podglądu (localhost / *.pages.dev / *.workers.dev itd.) -
 *      powierzchnie tenanta domyślnego, jak dotychczas;
 *   4. katalog bez żadnej zajętej domeny (bootstrap przed multi-domain albo
 *      katalog nieosiągalny) - nie ma czego cross-tenantowo pomylić, więc
 *      zachowujemy historyczny porządek `X-Forwarded-Host ?? Host`;
 *   5. inaczej null - "brak wskazówki tenanta": fetch do PostgREST nie
 *      wysyła `x-tenant-host` (baza i tak spadłaby na tenanta domyślnego),
 *      a scope'y cache SSR zlewają się do jednego kubełka zamiast przyjąć
 *      nieograniczoną, wybieraną przez atakującego kardynalność kluczy.
 *
 * Czysta funkcja decyzyjna - eksportowana do testów jednostkowych.
 */
export function pickTrustedHost(
  directory: TenantDirectory,
  rawHost: string | null | undefined,
  rawForwarded: string | null | undefined,
): string | null {
  const host = normalizeHost(rawHost);
  const forwarded = forwardedHostCandidates(rawForwarded);

  if (matchDomain(directory, host)) return host;
  for (const candidate of forwarded) {
    if (matchDomain(directory, candidate)) return candidate;
  }
  if (isPreviewHost(host)) return host;
  for (const candidate of forwarded) {
    if (isPreviewHost(candidate)) return candidate;
  }
  if (directory.byDomain.size === 0) return forwarded[0] ?? host;
  return null;
}

/**
 * Zaufany host żądania z walidacją vs `tenants.domain` (katalog per-izolat,
 * TTL 60 s - w stanie ustalonym zero dodatkowych round-tripów). Jedyny
 * poprawny punkt wejścia dla WSZYSTKICH serwerowych konsumentów hosta:
 * nagłówka `x-tenant-host` (fetchWithTenantHost), scope'ów NES Edge Cache /
 * ssrCache, atrybucji tenant_id anonimowych INSERT-ów i budowy URL-i absolutnych
 * na powierzchniach crawlera. Nigdy nie rzuca.
 */
export async function resolveTrustedRequestHost(request: Request): Promise<string | null> {
  const directory = await getTenantDirectory();
  return pickTrustedHost(
    directory,
    request.headers.get("host"),
    request.headers.get("x-forwarded-host"),
  );
}

/**
 * CONTENT plane: resolve the tenant owning a request host. Unknown hosts fall
 * back to the default tenant (previews / unclaimed domains still render a
 * site); null only when the directory is empty/unavailable (callers then skip
 * tenant-scoped side effects rather than mixing tenants).
 */
export async function resolveTenantForHost(
  rawHost: string | null | undefined,
): Promise<TenantDirectoryEntry | null> {
  const directory = await getTenantDirectory();
  return matchDomain(directory, normalizeHost(rawHost)) ?? directory.defaultTenant;
}

/** Convenience: content-plane tenant id for a host (null when unresolvable). */
export async function resolveTenantIdForHost(
  rawHost: string | null | undefined,
): Promise<string | null> {
  const tenant = await resolveTenantForHost(rawHost);
  return tenant?.id ?? null;
}

/**
 * CRAWLER plane: fail-closed host -> tenant resolution for the surfaces
 * crawlers consume and cache (sitemap.xml, rss.xml, news-sitemap.xml,
 * llms.txt, robots.txt) and for the redirect/404 middleware. A null result is
 * split by crawlerDegradeIsSafe() into fail-closed (404) and degradation
 * (static skeleton) - llms.txt shares that degrade arm since 2026-10, limited
 * to the brand and preview hosts.
 *
 * The default-tenant fallback applies ONLY when the ambiguity is harmless:
 *   * the host is a local/platform preview (admins test the default site), or
 *   * no tenant has claimed any custom domain yet (pre-multi-domain install -
 *     routing cannot distinguish tenants, so there is nothing to leak).
 * Every other unknown host returns null and the caller must answer 404 /
 * "Disallow: /" instead of exposing the default tenant's content on an
 * unclaimed domain.
 */
export async function resolveCrawlerTenantForHost(
  rawHost: string | null | undefined,
): Promise<TenantDirectoryEntry | null> {
  const directory = await getTenantDirectory();
  const host = normalizeHost(rawHost);
  const matched = matchDomain(directory, host);
  if (matched) return matched;
  const fallbackIsSafe = isPreviewHost(host) || directory.byDomain.size === 0;
  return fallbackIsSafe ? directory.defaultTenant : null;
}

export interface DomainBinding {
  /** Tenant, którego `tenants.domain` DOKŁADNIE pasuje do hosta (lub przez alias www/apex). */
  readonly tenant: TenantDirectoryEntry | null;
  /**
   * Czy katalog domen jest zasiedlony. `false` = żaden tenant nie zajął domeny
   * ALBO katalog był nieosiągalny; w obu przypadkach brak dopasowania NIE jest
   * dowodem, że host jest obcy - wołający musi odróżnić "nie ten host" od
   * "nie wiem" (robots.txt nie cache'uje wtedy fail-closed zakazu).
   */
  readonly directoryPopulated: boolean;
}

/**
 * ŚCIŚLE domenowe rozstrzygnięcie hosta - bez żadnego fallbacku na tenanta
 * domyślnego. Używane tam, gdzie "host wygląda znajomo" nie wystarcza, bo
 * decyzja dotyczy indeksowania: robots.txt otwiera indeksowanie WYŁĄCZNIE dla
 * hosta marki albo domeny faktycznie zajętej w katalogu.
 */
export async function resolveDomainBinding(
  rawHost: string | null | undefined,
): Promise<DomainBinding> {
  const directory = await getTenantDirectory();
  return {
    tenant: matchDomain(directory, normalizeHost(rawHost)),
    directoryPopulated: directory.byDomain.size > 0,
  };
}

/** Convenience: crawler-plane tenant id for a host (null = fail closed). */
export async function resolveCrawlerTenantIdForHost(
  rawHost: string | null | undefined,
): Promise<string | null> {
  const tenant = await resolveCrawlerTenantForHost(rawHost);
  return tenant?.id ?? null;
}

/**
 * Rozróżnia dwa powody, dla których crawler-plane nie ma tenanta:
 *   * fail-closed - realny, nieznany host przy ZASIEDLONYM katalogu domen:
 *     powierzchnia crawlera musi odpowiedzieć 404 (nie wolno reklamować treści
 *     domyślnego tenanta na cudzej domenie) - ta funkcja zwraca false;
 *   * degradacja - host podglądu/lokalny albo katalog pusty/niedostępny (np.
 *     baza nieosiągalna w CI z placeholderowym Supabase): nie ma czego
 *     wyciekać, więc sitemap/rss mogą podać statyczny szkielet zamiast 404 -
 *     ta funkcja zwraca true. llms.txt korzysta z tego samego członu (od
 *     2026-10), ale dodatkowo zawęża go do hosta marki i hosta podglądu: przy
 *     nieosiągalnym katalogu wynik jest true dla KAŻDEGO hosta, a przewodnik
 *     nazywa serwis, więc na domenie innego tenanta byłby niejednoznaczny.
 * Utrzymywane razem z resolveCrawlerTenantForHost, żeby predykat
 * bezpieczeństwa był jeden.
 */
export async function crawlerDegradeIsSafe(rawHost: string | null | undefined): Promise<boolean> {
  const directory = await getTenantDirectory();
  const host = normalizeHost(rawHost);
  return isPreviewHost(host) || directory.byDomain.size === 0;
}

// ── Właściwość Google Search Console -> najemca ────────────────────────────
//
// PO CO. Konektor GSC jest JEDEN na wdrożenie (klucze ze środowiska), więc
// bramka roli nie zawęża niczego: admin dowolnego najemcy, podając `siteUrl`
// w ładunku, czytałby zapytania, kliknięcia i pozycje CUDZEJ domeny. Zakres
// danych musi więc pochodzić z `tenants.domain` najemcy wołającego, a nie
// z wejścia. Definicja „czyj to adres" mieszka tutaj, przy katalogu domen,
// żeby nie powstała druga - rozjeżdżająca się - kopia w warstwie analityki.

/** Prefiks właściwości domenowej GSC (druga forma to zwykły URL prefiksowy). */
const GSC_DOMAIN_PREFIX = "sc-domain:";

/**
 * Host właściwości Search Console - JEDNA normalizacja dla OBU form, którymi
 * GSC nazywa właściwość: `sc-domain:example.com` (właściwość domenowa) oraz
 * `https://example.com/` (właściwość prefiksowa). `null` = nie da się odczytać
 * hosta, czyli wartość nie pasuje do ŻADNEJ domeny.
 */
function gscSiteHost(siteUrl: string): string | null {
  const raw = siteUrl.trim();
  if (!raw) return null;
  if (raw.toLowerCase().startsWith(GSC_DOMAIN_PREFIX)) {
    return normalizeHost(raw.slice(GSC_DOMAIN_PREFIX.length));
  }
  try {
    return normalizeHost(new URL(raw).hostname);
  } catch {
    return null;
  }
}

/**
 * Czy właściwość GSC należy do domeny tego najemcy (alias www/apex jak wszędzie
 * indziej w tym module).
 *
 * GAŁĄŹ „NIE WIEM" przepuszcza tylko w JEDNYM przypadku: katalog niezasiedlony
 * - żaden najemca nie zajął jeszcze domeny (albo katalog był nieosiągalny);
 * instalacja sprzed multi-domain nie ma czego cross-tenantowo pomylić.
 * Najemca bez `tenants.domain` w ZASIEDLONYM katalogu dostaje odmowę: inni
 * najemcy mają już swoje właściwości pod wspólnym konektorem, a on nie ma
 * czym dowieść, że pytana właściwość jest jego.
 */
export async function siteUrlBelongsToTenant(siteUrl: string, tenantId: string): Promise<boolean> {
  const directory = await getTenantDirectory();
  if (directory.byDomain.size === 0) return true;
  const tenantHasDomain = [...directory.byDomain.values()].some((t) => t.id === tenantId);
  // Katalog zasiedlony, a ten najemca nie zajął żadnej domeny: nie ma dowodu
  // własności, a wspólny konektor obsługuje właściwości INNYCH najemców -
  // odmowa (skan bezpieczeństwa 2026-12-01).
  if (!tenantHasDomain) return false;
  return matchDomain(directory, gscSiteHost(siteUrl))?.id === tenantId;
}

/**
 * Wariant rzucający dla wywołań, które mają ODMÓWIĆ przed dotknięciem bramki
 * konektora. Komunikat jest jeden i nie zdradza, czyja jest właściwość.
 */
export async function assertSiteUrlBelongsToTenant(
  siteUrl: string,
  tenantId: string,
): Promise<void> {
  if (!(await siteUrlBelongsToTenant(siteUrl, tenantId))) {
    throw new Error("Forbidden: site not owned by tenant");
  }
}

/**
 * Wariant ŚCISŁY dla AKCJI wykonywanych kontem konektora (zgłoszenie mapy do
 * Google): adres musi należeć do domeny ZAJĘTEJ przez tego najemcę w katalogu.
 *
 * Gałąź „nie wiem" z `siteUrlBelongsToTenant` jest tu wyłączona celowo. Dla
 * odczytu jej koszt to co najwyżej podgląd cudzych liczb na instalacji bez
 * katalogu; dla zapisu byłaby to zmiana stanu CUDZEJ właściwości: admin
 * najemcy bez domeny (albo przy niedostępnym katalogu) zgłaszałby mapy
 * dowolnej właściwości obsługiwanej przez wspólny konektor (przegląd PR #492).
 * Pusty albo nieosiągalny katalog i najemca bez domeny = odmowa.
 */
export async function assertSiteUrlClaimedByTenant(
  siteUrl: string,
  tenantId: string,
): Promise<void> {
  const directory = await getTenantDirectory();
  if (matchDomain(directory, gscSiteHost(siteUrl))?.id !== tenantId) {
    throw new Error("Forbidden: site not owned by tenant");
  }
}
