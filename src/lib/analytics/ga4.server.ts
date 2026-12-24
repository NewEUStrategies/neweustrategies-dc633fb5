/**
 * GA4 Data API - warstwa serwerowa (uwierzytelnienie + surowy raport).
 *
 * Wydzielone z `ga4.functions.ts`, żeby raport GA4 mógł zamawiać więcej niż jedna
 * funkcja serwerowa bez kopiowania logiki tokenów. Dotąd cały kod
 * uwierzytelnienia żył wewnątrz jednej serwerowej funkcji, więc warstwa
 * semantyczna nie miała jak pobrać totali GA4 do uzgodnienia liczb bez duplikacji.
 *
 * Plik jest SERWEROWY (`node:crypto`, `process.env`) - importuj go wyłącznie
 * dynamicznie z wnętrza handlera serwerowej funkcji, zgodnie z konwencją
 * `client.server.ts` w tym repozytorium.
 *
 * Obsługiwane tryby (priorytet dla Data API): Service Account -> OAuth refresh token.
 */
import { createSign } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export interface Ga4Row {
  dims: string[];
  metrics: string[];
}

export interface Ga4Report {
  configured: boolean;
  propertyId?: string;
  dimensionHeaders: string[];
  metricHeaders: string[];
  rows: Ga4Row[];
  /**
   * Sumy za całe okno, w kolejności `metricHeaders`. PUSTA TABLICA znaczy, że
   * Data API totali nie zwróciło (okno bez ruchu albo żądanie bez
   * `metricAggregations`) - to NIE jest „totale równe zero". Zmierzone zero
   * przychodzi jako `"0"`. Czytaj przez `ga4TotalsMap`, które ten brak
   * zachowuje, zamiast podstawiać za niego 0.
   */
  totals: string[];
  error?: string;
}

/**
 * Świeży pusty raport - ZA KAŻDYM wywołaniem NOWE instancje tablic.
 *
 * `Ga4Report.rows` jest publicznie typowane jako zwykła, mutowalna tablica
 * (sortowanie wierszy pod wykres to normalne użycie), a ten moduł żyje w
 * izolacie workera wspólnym dla wszystkich najemców. Każdy raport zbudowany
 * z płytkiej kopii stałej modułowej współdzieliłby więc `rows`, `totals` i
 * nagłówki MIĘDZY ŻĄDANIAMI OBCYCH SOBIE NAJEMCÓW. Dlatego raport-baza dla
 * każdego wywołania powstaje tutaj od nowa, a nie przez `{ ...STAŁA }`.
 */
function emptyGa4Report(): Ga4Report {
  return {
    configured: false,
    dimensionHeaders: [],
    metricHeaders: [],
    rows: [],
    totals: [],
  };
}

// Kanoniczna pusta odpowiedź dla wołających. Zamrożona GŁĘBOKO (obiekt plus
// wszystkie cztery tablice), bo `ga4.functions.ts` oddaje ją DOSŁOWNIE
// (`if (!propertyId) return EMPTY_GA4_REPORT`), a `snapshot.functions.ts`
// podstawia TĘ SAMĄ instancję dwa razy (`[EMPTY_GA4_REPORT, EMPTY_GA4_REPORT]`).
// Bez zamrożenia jedna mutacja u jednego wołającego byłaby widoczna u każdego
// następnego; z zamrożeniem taka próba pada natychmiast, w miejscu błędu.
const PUSTY_RAPORT = emptyGa4Report();
Object.freeze(PUSTY_RAPORT.dimensionHeaders);
Object.freeze(PUSTY_RAPORT.metricHeaders);
Object.freeze(PUSTY_RAPORT.rows);
Object.freeze(PUSTY_RAPORT.totals);
export const EMPTY_GA4_REPORT: Ga4Report = Object.freeze(PUSTY_RAPORT);

export type Ga4AuthSource = "sa" | "oauth";

interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env.GA4_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    if (!parsed.client_email || !parsed.private_key) return null;
    return parsed;
  } catch {
    return null;
  }
}

import { firstEnv } from "@/lib/analytics/envSecrets";

function b64url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input) : input;
  return buf.toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

// Cache tokenów per-worker per-źródło. Google wydaje bearer na 1 h; odświeżamy
// 60 s wcześniej, żeby żądanie w locie nie trafiło na wygasły token.
let saTokenCache: { token: string; exp: number } | null = null;
let oauthTokenCache: { token: string; exp: number } | null = null;

/**
 * Wyjmuje `access_token` z ciała odpowiedzi tokenowej Google'a.
 *
 * Odpowiedź 200 BEZ tego pola (albo z polem innego typu) to nie token - to
 * awaria wymiany. Bez tej bramki rzutowanie `as { access_token: string }`
 * przepuszczałoby `undefined` udające string, wołający dostawałby PRAWDZIWY
 * obiekt `{ token: undefined }` przechodzący bramkę `if (!auth)`, a do
 * płatnego Data API poleciałby nagłówek „Bearer undefined". `null` z tej
 * funkcji znaczy „nie ma tokenu" i domyka kontrakt sygnatur wyżej: albo token,
 * albo `null`, trzeciej opcji nie ma.
 *
 * `expires_in` jest ODDZIELNĄ sprawą: brak tego pola daje `NaN` w `exp`, więc
 * cache nigdy nie uzna tokenu za ważny i następne wywołanie pobierze go od
 * nowa. To zachowanie fail-safe i zostaje bez zmian.
 */
function odczytajTokenZOdpowiedzi(body: string): { token: string; expiresIn: number } | null {
  const parsed = JSON.parse(body) as { access_token?: unknown; expires_in?: unknown };
  if (typeof parsed.access_token !== "string" || parsed.access_token === "") return null;
  return {
    token: parsed.access_token,
    expiresIn: typeof parsed.expires_in === "number" ? parsed.expires_in : Number.NaN,
  };
}

async function getServiceAccountToken(sa: ServiceAccount): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  if (saTokenCache && saTokenCache.exp - 60 > now) return saTokenCache.token;

  const header = { alg: "RS256", typ: "JWT" };
  const claim = {
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/analytics.readonly",
    aud: sa.token_uri ?? "https://oauth2.googleapis.com/token",
    exp: now + 3600,
    iat: now,
  };
  const signInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claim))}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signInput);
  signer.end();
  const key = sa.private_key.replace(/\\n/g, "\n");
  const signature = b64url(signer.sign(key));
  const jwt = `${signInput}.${signature}`;

  const res = await fetch(sa.token_uri ?? "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }).toString(),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`GA4 SA token exchange ${res.status}: ${body.slice(0, 400)}`);
  const wymiana = odczytajTokenZOdpowiedzi(body);
  if (!wymiana) return null;
  saTokenCache = { token: wymiana.token, exp: now + wymiana.expiresIn };
  return wymiana.token;
}

async function getOauthAccessToken(): Promise<string | null> {
  const clientId = firstEnv("GA4_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_ID");
  const clientSecret = firstEnv("GA4_OAUTH_CLIENT_SECRET", "GOOGLE_OAUTH_CLIENT_SECRET");
  const refreshToken = firstEnv("GA4_OAUTH_REFRESH_TOKEN", "GOOGLE_OAUTH_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) return null;

  const now = Math.floor(Date.now() / 1000);
  if (oauthTokenCache && oauthTokenCache.exp - 60 > now) return oauthTokenCache.token;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
    }).toString(),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`GA4 OAuth refresh ${res.status}: ${body.slice(0, 400)}`);
  const wymiana = odczytajTokenZOdpowiedzi(body);
  if (!wymiana) return null;
  oauthTokenCache = { token: wymiana.token, exp: now + wymiana.expiresIn };
  return wymiana.token;
}

/**
 * Ujednolicony resolwer tokenu: Service Account, a w razie braku OAuth refresh.
 *
 * Kontrakt zwrotu jest dwuwartościowy: albo `{ token: <niepusty string> }`,
 * albo `null`. Wymiana, która oddała 200 bez `access_token`, jest tu brakiem
 * tokenu (`null`), a nie obiektem z pustym polem - inaczej bramka `if (!auth)`
 * u wołających przepuszczałaby żądanie z nagłówkiem „Bearer undefined".
 * Tryb Service Accountu ma pierwszeństwo i jego nieudana wymiana NIE schodzi
 * cicho na OAuth: rozmyłoby to źródło tokenu i dopisało drugie płatne
 * wywołanie do awarii, której miejsce jest jedno.
 */
export async function resolveGa4AccessToken(): Promise<{
  token: string;
  source: Ga4AuthSource;
} | null> {
  const sa = readServiceAccount();
  if (sa) {
    const token = await getServiceAccountToken(sa);
    return token ? { token, source: "sa" } : null;
  }
  const oauth = await getOauthAccessToken();
  if (oauth) return { token: oauth, source: "oauth" };
  return null;
}

/** Najemca wołającego i to, czy jest właścicielem instalacji (`tenants.is_default`). */
export interface Ga4TenantScope {
  readonly tenantId: string;
  readonly installationTenant: boolean;
}

/**
 * Najemca z PROFILU wołającego (nigdy z ładunku) i odpowiedź, czy to najemca
 * domyślny instalacji - ta sama reguła co `requireDefaultTenant`
 * w `require-staff.ts`. Nieudany odczyt rzuca: „nie wiem, czyje to konto" nie
 * może skończyć się użyciem sekretu instalacji ani cichym „brak konfiguracji".
 */
export async function readGa4TenantScope(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Ga4TenantScope> {
  const { resolveUserTenantId } = await import("@/lib/server/userTenant.server");
  const tenantId = await resolveUserTenantId(supabase, userId);
  const { data, error } = await supabase
    .from("tenants")
    .select("is_default")
    .eq("id", tenantId)
    .maybeSingle();
  if (error) throw new Error(`GA4 tenant lookup failed: ${error.message}`);
  return { tenantId, installationTenant: data?.is_default === true };
}

/**
 * Numer usługi GA4 dla najemcy: sekret instalacji, potem ustawienia w bazie.
 *
 * SEKRET TYLKO DLA NAJEMCY DOMYŚLNEGO. `GA4_PROPERTY_ID` to usługa właściciela
 * instalacji; dopóki wygrywał dla każdego, administrator dowolnego najemcy
 * czytał jej ruch we własnym panelu. Pozostali mają wyłącznie numer wpisany
 * u siebie, a ten i tak musi przejść `ga4PropertyRefusal`.
 *
 * Oba źródła są przycinane i oba puste znaczą BRAK, dlatego `||`, a nie `??`:
 * zadeklarowana, ale pusta zmienna środowiskowa (`GA4_PROPERTY_ID=` w .env
 * albo sekret wyczyszczony bez usunięcia klucza) to pusty string, którego
 * `??` nie łapie. Z `??` taka deklaracja przesłaniałaby property zapisane
 * przez najemcę i `ga4.functions.ts` meldowałby „GA4 nieskonfigurowane"
 * każdemu, kto ma poprawną konfigurację w bazie.
 */
export function resolveGa4PropertyId(
  storedPropertyId: string | null | undefined,
  scope: Pick<Ga4TenantScope, "installationTenant">,
): string | undefined {
  return (
    (scope.installationTenant && normalizeGa4PropertyId(process.env.GA4_PROPERTY_ID)) ||
    normalizeGa4PropertyId(storedPropertyId) ||
    undefined
  );
}

/** Odmowa odczytu cudzej (albo niepotwierdzonej) usługi - bez zdradzania, czyja jest. */
export const GA4_PROPERTY_NOT_CONFIRMED =
  "GA4: nie potwierdzono, że ta usługa mierzy domenę Twojej organizacji. W usłudze GA4 (Administracja > Strumienie danych) każdy strumień musi być strumieniem internetowym z adresem domeny przypisanej Twojej organizacji w tej instalacji.";
export const GA4_PROPERTY_CHECK_FAILED =
  "GA4: nie udało się sprawdzić, do kogo należy ta usługa, więc jej dane nie zostały odczytane";

const PROPERTY_CONFIRMED_TTL_MS = 10 * 60_000;
// Tylko POTWIERDZENIA i tylko dla pary najemca + usługa: odmowy nie pamiętamy,
// żeby poprawka strumienia po stronie Google działała od następnego odczytu.
const confirmedProperties = new Map<string, number>();

interface Ga4DataStreams {
  dataStreams?: Array<{ webStreamData?: { defaultUri?: string } }>;
  nextPageToken?: string;
}

/**
 * Czy wołający może czytać tę usługę wspólnym kontem serwisowym: `null` = tak,
 * tekst = powód odmowy.
 *
 * PO CO. Konto serwisowe jest JEDNO na wdrożenie i widzi usługi wszystkich
 * najemców, a numer w ustawieniach wpisuje sam najemca - bez tej kontroli
 * administrator B wpisywał numer usługi A i czytał jej ruch.
 *
 * DOWÓD, KTÓREGO NAJEMCA SAM SOBIE NIE NADA (ten sam co dla Search Console,
 * `assertSiteUrlClaimedByTenant`): domenę najemcy ustala operator w
 * `tenants.domain`, a adres strumienia zna wyłącznie właściciel usługi. Muszą
 * się zgadzać WSZYSTKIE strumienie - raport obejmuje całą usługę, więc jeden
 * obcy strumień to cudze liczby. Strumień aplikacji mobilnej nie ma domeny,
 * czyli nie ma dowodu. Każda awaria sprawdzenia to odmowa.
 */
export async function ga4PropertyRefusal(
  propertyId: string,
  scope: Ga4TenantScope,
  token: string,
): Promise<string | null> {
  // Najemca domyślny jest właścicielem konta serwisowego - jego usługa nie
  // potrzebuje dowodu wobec samego siebie.
  if (scope.installationTenant) return null;
  // Numer trafia do ścieżki adresu; cokolwiek poza cyframi to nie usługa.
  if (!/^\d+$/.test(propertyId)) return GA4_PROPERTY_NOT_CONFIRMED;

  const cacheKey = `${scope.tenantId}:${propertyId}`;
  const confirmedAt = confirmedProperties.get(cacheKey);
  if (confirmedAt !== undefined && Date.now() - confirmedAt < PROPERTY_CONFIRMED_TTL_MS) {
    return null;
  }
  confirmedProperties.delete(cacheKey);

  let streams: Ga4DataStreams;
  try {
    const res = await fetch(
      `https://analyticsadmin.googleapis.com/v1beta/properties/${propertyId}/dataStreams?pageSize=200`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    // Bez treści odpowiedzi Google: opisywałaby usługę, której własności
    // właśnie nie potwierdziliśmy.
    if (!res.ok) return `${GA4_PROPERTY_CHECK_FAILED} (Analytics Admin API: ${res.status}).`;
    streams = (await res.json()) as Ga4DataStreams;
  } catch {
    return `${GA4_PROPERTY_CHECK_FAILED}.`;
  }

  const list = Array.isArray(streams.dataStreams) ? streams.dataStreams : [];
  if (list.length === 0 || streams.nextPageToken) return GA4_PROPERTY_NOT_CONFIRMED;
  const { assertSiteUrlClaimedByTenant } = await import("@/lib/server/tenant.server");
  try {
    for (const stream of list) {
      await assertSiteUrlClaimedByTenant(stream.webStreamData?.defaultUri ?? "", scope.tenantId);
    }
  } catch {
    return GA4_PROPERTY_NOT_CONFIRMED;
  }
  confirmedProperties.set(cacheKey, Date.now());
  return null;
}

/**
 * Data API adresuje usługę jako `properties/{id}` i sam dokleja prefiks, a
 * podpowiedź w panelu pokazuje pełną formę `properties/XXXXXXXX` - wklejona
 * 1:1 dawała `properties/properties/123:runReport` i błąd 400 w dashboardzie.
 * Zdejmujemy prefiks, resztę przycinamy; puste = brak.
 */
export function normalizeGa4PropertyId(raw: string | null | undefined): string {
  return (raw ?? "")
    .trim()
    .replace(/^properties\//i, "")
    .trim();
}

export interface Ga4ReportRequest {
  readonly propertyId: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly dimensions: readonly string[];
  readonly metrics: readonly string[];
  readonly limit: number;
}

interface Ga4ApiResponse {
  dimensionHeaders?: Array<{ name: string }>;
  metricHeaders?: Array<{ name: string }>;
  rows?: Array<{
    dimensionValues?: Array<{ value?: string }>;
    metricValues?: Array<{ value?: string }>;
  }>;
  totals?: Array<{ metricValues?: Array<{ value?: string }> }>;
}

/**
 * Wywołuje `properties/{id}:runReport`. Nigdy nie rzuca - błąd trafia do pola
 * `error` raportu, żeby jeden nieudany widget nie wywracał całego dashboardu.
 */
export async function runGa4DataApiReport(
  req: Ga4ReportRequest,
  token: string,
): Promise<Ga4Report> {
  // Własne tablice dla KAŻDEGO wywołania - patrz `emptyGa4Report()`.
  const base: Ga4Report = { ...emptyGa4Report(), configured: true, propertyId: req.propertyId };
  try {
    const res = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/properties/${req.propertyId}:runReport`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          dateRanges: [{ startDate: req.startDate, endDate: req.endDate }],
          dimensions: req.dimensions.map((name) => ({ name })),
          metrics: req.metrics.map((name) => ({ name })),
          // Bez tego Data API NIE zwraca `totals` - a z nich żyją kafle KPI,
          // radar zaangażowania i strumień semantyczny (`ga4TotalsMap`).
          metricAggregations: ["TOTAL"],
          limit: String(req.limit),
        }),
      },
    );
    const text = await res.text();
    if (!res.ok) {
      return { ...base, error: `GA4 ${res.status}: ${text.slice(0, 300)}` };
    }
    const parsed = JSON.parse(text) as Ga4ApiResponse;
    // Raport bez wymiarów ma dokładnie jeden wiersz z sumami za cały zakres -
    // gdy odpowiedź nie niesie `totals`, ten wiersz JEST totalem.
    const totalValues =
      parsed.totals?.[0]?.metricValues ??
      (req.dimensions.length === 0 ? parsed.rows?.[0]?.metricValues : undefined) ??
      [];
    return {
      ...base,
      dimensionHeaders: (parsed.dimensionHeaders ?? []).map((h) => h.name),
      metricHeaders: (parsed.metricHeaders ?? []).map((h) => h.name),
      rows: (parsed.rows ?? []).map((r) => ({
        dims: (r.dimensionValues ?? []).map((v) => v.value ?? ""),
        metrics: (r.metricValues ?? []).map((v) => v.value ?? "0"),
      })),
      totals: totalValues.map((v) => v.value ?? "0"),
    };
  } catch (e) {
    return { ...base, error: e instanceof Error ? e.message : String(e) };
  }
}

// Czytnik totali mieszka w module IZOMORFICZNYM (`./ga4Totals`), bo panel GA4
// nie może importować tego pliku (`node:crypto`) i bez wspólnego czytnika
// dorobił sobie kopię zamieniającą brak sumy na zero. Re-eksport trzyma tę samą
// funkcję pod dotychczasowym adresem, więc `snapshot.functions.ts` i testy
// serwera działają bez zmian.
export { ga4TotalsMap } from "./ga4Totals";
