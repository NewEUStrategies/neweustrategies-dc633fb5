// Ingest zdarzeń analitycznych: POST /api/public/track.
//
// PO CO. To jest JEDNA Z CZTERECH publicznie osiągalnych ścieżek ZAPISU w tej
// platformie, do której dowolny klient dociera bez sesji i bez podpisu:
// `src/lib/analytics/track.ts` wysyła batch `sendBeacon`em (anonim) albo
// keepalive `fetch`em z bearerem (zalogowany) - bearer jest OPCJONALNY - a
// endpoint wstawia wiersze klientem service_role, czyli z pominięciem RLS.
// Cała jego obrona to walidacja wejścia i limiter - i do wydania 8 audytu nie
// miał ani jednego testu (0/43 linii, 0/4 funkcji), przy 95,4-100% na każdym
// endpoincie, który swój test ma.
//
// Trzy reguły, których pilnuje ten plik (wzorzec: `-popup-event.test.ts`):
//   * nieznany `event_type` rozsypuje raport NA ZAWSZE - wiersza, którego panel
//     nie umie policzyć, nikt potem nie odczyści;
//   * batch bez limitu długości (`MAX_EVENTS`, `MAX_BODY`, `MAX_META_BYTES`,
//     limity długości pól) to zapchanie pamięci workera JEDNYM żądaniem;
//   * KOMPLET redaktorów: `path`/`referrer` przez `redactUrl`, `entity_id`
//     przez `redactPii`, `meta` przez `redactMeta`. Query string bywa nośnikiem
//     tokenów, a `entity_id` niesie frazę z wyszukiwarki wewnętrznej - wpisaną
//     z klawiatury, obok NIEWYGASAJĄCEGO `anon_id` w tym samym wierszu.
//     RODO nie kończy się na froncie.
//
// Czwarta, wspólna dla wszystkich beaconów: KAŻDA ścieżka oddaje 204 i połyka
// błąd. Beacon nie ma jak obsłużyć odpowiedzi, a 5xx w odpowiedzi na
// `sendBeacon` w części przeglądarek ląduje w konsoli odwiedzającego.
//
// Piąta: zalogowanie to JEDEN BIT (`signed_in`) wyliczony z bearera, który
// serwer sam zweryfikował - nigdy identyfikator konta i nigdy pole z ciała.
// Atrapą jest wyłącznie weryfikacja podpisu (`optionalUserIdFromRequest`);
// odczyt nagłówka i pamięć werdyktów (`signedIn.server.ts`) biegną prawdziwe.
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  insert: vi.fn(),
  tenantId: "tenant-1" as string | null,
  tenantThrows: false,
  /** Weryfikacja podpisu bearera: `sub` dla ważnego tokenu, `null` dla podróbki. */
  verifyUser: vi.fn<() => Promise<string | null>>(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({ insert: h.insert }) },
}));
vi.mock("@/lib/server/tenant.server", () => ({
  resolveTenantIdForHost: async () => {
    if (h.tenantThrows) throw new Error("brak katalogu tenantów");
    return h.tenantId;
  },
}));
vi.mock("@/lib/http/requestHost", () => ({
  currentTenantHost: async () => "redakcja.example.test",
}));
// Podmieniona WYŁĄCZNIE weryfikacja podpisu - `optionalBearerFromRequest`
// zostaje prawdziwy i czyta nagłówek z atrapy `getRequest` niżej.
vi.mock("@/lib/auth/optionalUser.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/optionalUser.server")>()),
  optionalUserIdFromRequest: h.verifyUser,
}));

const req = vi.hoisted(() => ({ current: null as Request | null }));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => req.current }));

import { routeServerHandlers } from "@/test/routeHarness";
import { Route } from "@/routes/api/public/track";
import { resetSignedInVerdictCacheForTests } from "@/lib/analytics/signedIn.server";

const handler = routeServerHandlers(Route).POST!;

/** Żądanie z unikalnym adresem klienta - limiter jest wspólny dla modułu. */
let ipCounter = 0;
function uniqueIp(): string {
  ipCounter += 1;
  return `10.2.${Math.floor(ipCounter / 250)}.${ipCounter % 250}`;
}

interface EventInput {
  type?: unknown;
  name?: unknown;
  entity_type?: unknown;
  entity_id?: unknown;
  meta?: unknown;
  path?: unknown;
  referrer?: unknown;
  session_id?: unknown;
  anon_id?: unknown;
  lang?: unknown;
}

function beacon(body: unknown, raw?: string, headers?: Record<string, string>): Request {
  return new Request("https://redakcja.example.test/api/public/track", {
    method: "POST",
    headers: { "x-forwarded-for": uniqueIp(), ...(headers ?? {}) },
    body: raw ?? JSON.stringify(body),
  });
}

async function post(body: unknown, raw?: string, headers?: Record<string, string>) {
  req.current = beacon(body, raw, headers);
  return handler({ request: req.current });
}

/** Skrót: batch jednego prawidłowego zdarzenia z nadpisanymi polami. */
async function postOne(event: EventInput, headers?: Record<string, string>) {
  return post(
    { events: [{ type: "cta_click", name: "pricing_signup_click", ...event }] },
    undefined,
    headers,
  );
}

/** Wiersze przekazane do `insert` w pierwszym wywołaniu. */
function insertedRows(): Record<string, unknown>[] {
  return rowsAt(0);
}

/** Wiersze przekazane do `insert` w wywołaniu numer `index` (od zera). */
function rowsAt(index: number): Record<string, unknown>[] {
  const call = h.insert.mock.calls[index];
  return (call?.[0] ?? []) as Record<string, unknown>[];
}

beforeEach(() => {
  h.insert.mockReset();
  h.insert.mockResolvedValue({ error: null });
  h.tenantId = "tenant-1";
  h.tenantThrows = false;
  h.verifyUser.mockReset();
  h.verifyUser.mockResolvedValue(null);
  resetSignedInVerdictCacheForTests();
});

// ---------------------------------------------------------------------------
describe("zapis batcha", () => {
  it("prawidłowy batch zapisuje JEDEN wielowierszowy insert, nie N pojedynczych", async () => {
    // To jest cały sens batchowania po stronie klienta: 20 zdarzeń ma kosztować
    // jeden round-trip do bazy, a nie dwadzieścia.
    const res = await post({
      events: [
        { type: "page_view", name: "page_view", path: "/o-nas" },
        { type: "cta_click", name: "pricing_signup_click" },
        { type: "search", name: "internal_search", entity_type: "search_query", entity_id: "cee" },
      ],
    });

    expect(res.status).toBe(204);
    expect(h.insert).toHaveBeenCalledTimes(1);
    expect(insertedRows()).toHaveLength(3);
  });

  it("wiersz niesie TENANTA rozwiązanego z hosta - raport obcej instalacji nie jest zatruwany", async () => {
    await postOne({});

    expect(insertedRows()[0]).toMatchObject({ tenant_id: "tenant-1" });
  });

  it("BRAK tenanta zostawia kolumnę pustą - domyślna wartość kolumny wchodzi w grę", async () => {
    h.tenantId = null;

    await postOne({});

    expect(Object.keys(insertedRows()[0]!)).not.toContain("tenant_id");
    // Wiersz JEST zapisywany - brak tenanta nie gubi zdarzenia.
    expect(insertedRows()).toHaveLength(1);
  });

  it("AWARIA rozwiązania tenanta nie blokuje zapisu", async () => {
    h.tenantThrows = true;

    const res = await postOne({});

    expect(res.status).toBe(204);
    expect(insertedRows()).toHaveLength(1);
  });

  it("mapowanie pól wejścia na kolumny jest pełne i stabilne", async () => {
    await postOne({
      type: "view",
      name: "post_view",
      entity_type: "post",
      entity_id: "abc",
      session_id: "sess-1",
      anon_id: "anon-1",
      lang: "pl",
      path: "/wpis/x",
      referrer: "https://example.org/skad",
      meta: { position: 3 },
    });

    expect(insertedRows()[0]).toMatchObject({
      event_type: "view",
      event_name: "post_view",
      entity_type: "post",
      entity_id: "abc",
      session_id: "sess-1",
      anon_id: "anon-1",
      lang: "pl",
      path: "/wpis/x",
      referrer: "https://example.org/skad",
      meta: { position: 3 },
    });
  });

  it("USER-AGENT z nagłówka trafia do wiersza, przycięty", async () => {
    await postOne({}, { "user-agent": "Mozilla/5.0 " + "x".repeat(400) });

    const ua = insertedRows()[0]!.ua as string;
    expect(ua.startsWith("Mozilla/5.0")).toBe(true);
    expect(ua.length).toBe(300);
  });

  it("odpowiedź NIE JEST cachowana - beacon musi dojść za każdym razem", async () => {
    const res = await postOne({});

    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.status).toBe(204);
  });
});

// ---------------------------------------------------------------------------
describe("walidacja wejścia", () => {
  it("batch samych odrzuconych zdarzeń nie wykonuje pustego inserta", async () => {
    const res = await post({
      events: [
        { name: " ", type: "cta_click" },
        { name: "unknown", type: "unsupported" },
      ],
    });
    expect(res.status).toBe(204);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("PUSTA tablica zdarzeń nie dotyka bazy", async () => {
    const res = await post({ events: [] });

    expect(res.status).toBe(204);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("brak pola `events` nie dotyka bazy", async () => {
    await post({ foo: "bar" });

    expect(h.insert).not.toHaveBeenCalled();
  });

  it("`events` niebędące tablicą nie dotyka bazy", async () => {
    await post({ events: { name: "x" } });

    expect(h.insert).not.toHaveBeenCalled();
  });

  it("ponad MAX_EVENTS = 40 zdarzeń jest PRZYCINANE do 40, a nie odrzucane w całości", async () => {
    // Przycięcie, nie odrzucenie: klient, który przekroczył limit, i tak
    // dostarcza pierwsze 40 zdarzeń - inaczej jeden zbyt duży batch gubi
    // cały ruch sesji.
    await post({
      events: Array.from({ length: 55 }, (_, i) => ({ type: "interaction", name: `e${i}` })),
    });

    expect(insertedRows()).toHaveLength(40);
  });

  it("ciało ponad MAX_BODY = 32 000 znaków jest odrzucane BEZ parsowania", async () => {
    // Bez limitu jedno żądanie zapycha pamięć workera.
    const raw = JSON.stringify({
      events: [{ type: "interaction", name: "x", meta: { pad: "y".repeat(40_000) } }],
    });
    expect(raw.length).toBeGreaterThan(32_000);

    const res = await post(null, raw);

    expect(res.status).toBe(204);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("TYP spoza ALLOWED_TYPES jest pomijany - jeden zły wiersz nie rozsypuje raportu", async () => {
    await post({
      events: [
        { type: "wlasny_typ", name: "a" },
        { type: "page_view", name: "b" },
      ],
    });

    expect(insertedRows()).toHaveLength(1);
    expect(insertedRows()[0]).toMatchObject({ event_name: "b" });
  });

  it.each([
    "paywall_view",
    "paywall_cta_click",
    "pricing_view",
    "checkout_view",
    "checkout_submit",
    "signup_completed",
    "login_completed",
    "newsletter_signup",
  ])("krok lejka czytelnika `%s` przechodzi jako typ (S3, P18)", async (type) => {
    await post({ events: [{ type, name: type }] });

    expect(insertedRows()).toHaveLength(1);
    expect(insertedRows()[0]).toMatchObject({ event_type: type, event_name: type });
  });

  it.each([
    ["form_submit", "form"],
    ["strategy_click", "strategy"],
  ])("konwersja `%s` trafia do bazy razem ze swoją encją", async (name, entity) => {
    await postOne({ type: "conversion", name, entity_type: entity, entity_id: "e-1" });

    expect(insertedRows()[0]).toMatchObject({
      event_type: "conversion",
      event_name: name,
      entity_type: entity,
      entity_id: "e-1",
    });
  });

  it("bramka klubu (`club`) jest dozwoloną encją zdarzenia paywalla", async () => {
    await postOne({
      type: "paywall_view",
      name: "paywall_view",
      entity_type: "club",
      entity_id: "c-1",
    });

    expect(insertedRows()[0]).toMatchObject({ entity_type: "club", entity_id: "c-1" });
  });

  it("BRAK typu domyślnie wpada w `interaction`, które jest dozwolone", async () => {
    await post({ events: [{ name: "bez_typu" }] });

    expect(insertedRows()[0]).toMatchObject({ event_type: "interaction" });
  });

  it("zdarzenie bez NAZWY jest pomijane - wiersz bez nazwy jest niepoliczalny", async () => {
    await post({
      events: [
        { type: "page_view" },
        { type: "page_view", name: "   " },
        { type: "page_view", name: "ok" },
      ],
    });

    expect(insertedRows()).toHaveLength(1);
    expect(insertedRows()[0]).toMatchObject({ event_name: "ok" });
  });

  it("ENTITY_TYPE spoza ALLOWED_ENTITIES jest zerowany, ale zdarzenie zostaje", async () => {
    // Encja jest atrybutem opisowym, nie kluczem zdarzenia: nieznana wartość
    // ma zniknąć, samo zdarzenie ma się policzyć.
    await postOne({ entity_type: "wymyslona_encja", entity_id: "1" });

    expect(insertedRows()[0]).toMatchObject({ entity_type: null, entity_id: "1" });
  });

  it("wszystkie napisy są przycinane do limitów kolumn", async () => {
    await postOne({
      name: "n".repeat(300),
      // Fraza, nie jednolity ciąg: `"e".repeat(300)` po przycięciu wpada
      // w regułę długiego ciągu `redactPii` i wychodzi jako „[redacted]",
      // więc mierzyłby redakcję, a nie przycięcie.
      entity_id: "fraza ".repeat(40),
      session_id: "s".repeat(300),
      anon_id: "a".repeat(300),
      lang: "pl-PL-x-long",
      path: "/" + "p".repeat(900),
    });

    const row = insertedRows()[0]!;
    expect((row.event_name as string).length).toBe(120);
    expect((row.entity_id as string).length).toBe(120);
    expect((row.session_id as string).length).toBe(80);
    expect((row.anon_id as string).length).toBe(80);
    expect((row.lang as string).length).toBe(8);
    expect((row.path as string).length).toBeLessThanOrEqual(512);
  });

  it("pola innego typu niż napis stają się `null`, nie łańcuchem `[object Object]`", async () => {
    await postOne({ entity_id: 12_345, session_id: { a: 1 }, lang: ["pl"] });

    expect(insertedRows()[0]).toMatchObject({ entity_id: null, session_id: null, lang: null });
  });

  it("META ponad MAX_META_BYTES = 4 000 znaków jest zastępowana pustym obiektem", async () => {
    await postOne({ meta: { pad: "z".repeat(5_000) } });

    expect(insertedRows()[0]).toMatchObject({ meta: {} });
  });

  it("META niebędąca obiektem (tablica, napis, null) staje się pustym obiektem", async () => {
    await post({
      events: [
        { type: "interaction", name: "a", meta: ["x"] },
        { type: "interaction", name: "b", meta: "x" },
        { type: "interaction", name: "c", meta: null },
      ],
    });

    for (const row of insertedRows()) expect(row).toMatchObject({ meta: {} });
  });

  it("META TUŻ PONIŻEJ limitu przechodzi w całości - próg nie jest ustawiony o jeden za nisko", async () => {
    // Granica liczona jest na SERIALIZACJI, nie na długości wartości: sam
    // `{"pad":"…"}` dokłada 11 znaków.
    // Pad ze słów, nie jednolity ciąg: `"z".repeat(3_980)` wychodzi
    // z `redactMeta` jako „[redacted]" i test mierzyłby redakcję zamiast progu.
    const pad = "zzz ".repeat(995);
    await postOne({ meta: { pad } });

    expect(insertedRows()[0]!.meta).toEqual({ pad });
  });

  it("META zagnieżdżona jest zachowywana strukturalnie, nie spłaszczana do napisu", async () => {
    await postOne({ meta: { interval: "yearly", ab: { variant: "b", weight: 0.5 } } });

    expect(insertedRows()[0]!.meta).toEqual({
      interval: "yearly",
      ab: { variant: "b", weight: 0.5 },
    });
  });

  it("PUSTE body nie wywala endpointu", async () => {
    const res = await post(null, "");

    expect(res.status).toBe(204);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("body, które nie jest JSON-em, nie wywala endpointu", async () => {
    const res = await post(null, "to nie jest json");

    expect(res.status).toBe(204);
    expect(h.insert).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
describe("RODO: redakcja adresów i treści", () => {
  it("QUERY STRING ze ścieżki jest wycinany - w kolumnie nie ma oryginału", async () => {
    // Query string bywa nośnikiem tokenu resetu hasła i adresu e-mail.
    await postOne({ path: "/konto?token=abc123def456ghi789jkl&email=jan.kowalski@example.com" });

    const path = insertedRows()[0]!.path as string;
    expect(path).not.toContain("abc123def456ghi789jkl");
    expect(path).not.toContain("jan.kowalski@example.com");
    expect(path).not.toContain("@");
    expect(path.startsWith("/konto")).toBe(true);
  });

  it("QUERY STRING z REFERRERA też jest wycinany", async () => {
    await postOne({ referrer: "https://example.org/szukaj?q=jan.kowalski@example.com&code=xyz" });

    const referrer = insertedRows()[0]!.referrer as string;
    expect(referrer).not.toContain("jan.kowalski@example.com");
    expect(referrer).not.toContain("xyz");
    expect(referrer).toContain("example.org/szukaj");
  });

  it("adres e-mail wklejony wprost w ścieżkę (bez query) też jest redagowany", async () => {
    await postOne({ path: "/autor/jan.kowalski@example.org" });

    const path = insertedRows()[0]!.path as string;
    expect(path).not.toContain("jan.kowalski@example.org");
    expect(path).toContain("[redacted-email]");
  });

  it("FRAZA z wyszukiwarki będąca adresem e-mail NIE trafia do `entity_id`", async () => {
    // `entity_id` to jedyne pole tego endpointu wypełniane Z KLAWIATURY
    // odwiedzającego (trackSearch), a wiersz niesie obok niego `anon_id`,
    // który nie wygasa. Do naprawy szła tu fraza surowa.
    await postOne({
      type: "search",
      name: "internal_search",
      entity_type: "search_query",
      entity_id: "jan.kowalski@example.com",
    });

    const entityId = insertedRows()[0]!.entity_id as string;
    expect(entityId).not.toContain("jan.kowalski@example.com");
    expect(entityId).not.toContain("@");
    expect(entityId).toContain("[redacted-email]");
  });

  it("FRAZA wpisana w `meta` jest skrubowana GŁĘBOKO - zagnieżdżone pole też", async () => {
    await postOne({
      meta: {
        q: "jan.kowalski@example.com",
        ctx: { fraza: "napisz na jan@example.org" },
        results: 3,
      },
    });

    const meta = insertedRows()[0]!.meta as Record<string, unknown>;
    const json = JSON.stringify(meta);
    expect(json).not.toContain("jan.kowalski@example.com");
    expect(json).not.toContain("jan@example.org");
    expect(json).toContain("[redacted-email]");
    // Struktura przeżywa skrubowanie: raport nadal ma po czym liczyć.
    expect(meta).toMatchObject({ results: 3 });
  });

  it("FRAZA będąca NUMEREM TELEFONU nie trafia do `entity_id`", async () => {
    // Nagłówek trasy od dawna twierdził, że fraza „bywa adresem e-mail albo
    // numerem telefonu", a `redactPii` reguły na telefon nie miał - numer
    // przechodził surowy (ZMIERZONE przed naprawą).
    await postOne({
      type: "search",
      name: "internal_search",
      entity_type: "search_query",
      entity_id: "+48 600 123 456",
    });

    expect(insertedRows()[0]!.entity_id).toBe("[redacted-phone]");
  });

  it("TELEFON w `meta` jest skrubowany - także zagnieżdżony", async () => {
    await postOne({ meta: { ctx: { fraza: "zadzwoń 600 123 456" } } });

    const json = JSON.stringify(insertedRows()[0]!.meta);
    expect(json).toContain("[redacted-phone]");
    expect(json).not.toContain("600 123 456");
  });

  it("TOKEN i ADRES IP w `meta` NIE trafiają do tabeli", async () => {
    await postOne({ meta: { note: "token=abcdef0123456789abcdef01 z 192.168.13.240" } });

    const json = JSON.stringify(insertedRows()[0]!.meta);
    expect(json).not.toContain("abcdef0123456789abcdef01");
    expect(json).not.toContain("192.168.13.240");
    expect(json).toContain("[redacted]");
    expect(json).toContain("[redacted-ip]");
  });

  it("`entity_id` NIE jest traktowany jak adres - fraza nie dostaje ukośnika ani kodowania procentowego", async () => {
    // Gdyby ktoś podmienił `redactPii` na `redactUrl` (bo tak wygląda sąsiedni
    // `path`), wyszłoby „/polityka%20sp%C3%B3jno%C5%9Bci" - klucz grupowania,
    // którego nikt nie wpisał (ZMIERZONE).
    await postOne({ entity_type: "search_query", entity_id: "polityka spójności" });

    expect(insertedRows()[0]!.entity_id).toBe("polityka spójności");
  });

  it("HREF stopki w `meta` i `entity_id` przechodzi BEZ ZMIAN - raport stopki nie może się rozjechać", async () => {
    // `getFooterAnalytics` (src/lib/analytics/footerAnalytics.functions.ts)
    // kubełkuje po `meta.href` z `entity_id` jako zapasem; rozjazd tych dwóch
    // pól rozbiłby jeden link na dwa wiersze raportu.
    const href = "/dolacz-do-newslettera?utm_source=stopka";
    await postOne({
      entity_id: href,
      meta: { href, label: "Newsletter", group: "legal", external: false },
    });

    const row = insertedRows()[0]!;
    expect(row.entity_id).toBe(href);
    expect(row.meta).toEqual({ href, label: "Newsletter", group: "legal", external: false });
  });

  it("UUID encji przeżywa redakcję - `tier_id`/`plan_id` nadal grupują", async () => {
    // Myślniki trzymają każdy ciąg heksowy poniżej progów 24/40 znaków.
    const tierId = "3f2b9c1a-7d4e-4a11-9b0c-2e5f8a6d1c93";
    await postOne({
      entity_type: "tier",
      entity_id: tierId,
      meta: { tier_id: tierId, amount_cents: 12_900 },
    });

    const row = insertedRows()[0]!;
    expect(row.entity_id).toBe(tierId);
    expect(row.meta).toEqual({ tier_id: tierId, amount_cents: 12_900 });
  });

  it("`event_name` ŚWIADOMIE NIE jest redagowane - klucz grupowania zostaje kluczem", async () => {
    // Wyłączenie celowe, przypięte testem: `redactPii` zlewa ciągi
    // [A-Za-z0-9_-] od 40 znaków w „[redacted]", więc objęcie nim nazw zdarzeń
    // wrzuciłoby KAŻDĄ dłuższą nazwę do jednego kubełka każdego raportu.
    // Nazwa pochodzi z naszego kodu, nie z klawiatury odwiedzającego.
    const name = "a_very_long_business_event_name_over_forty";
    expect(name.length).toBeGreaterThan(40);

    await postOne({ name });

    expect(insertedRows()[0]!.event_name).toBe(name);
  });
});

// ---------------------------------------------------------------------------
describe("zalogowany: jeden bit z ZWERYFIKOWANEGO bearera, nie konto", () => {
  const USER_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
  // Unikalny token na test - pamięć werdyktów jest per moduł, a `beforeEach`
  // i tak ją czyści; osobne tokeny dowodzą, że żaden test nie jedzie na cudzym
  // werdykcie.
  let tokenCounter = 0;
  function bearer(): string {
    tokenCounter += 1;
    return `eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.podpis-${tokenCounter}`;
  }

  it("BEZ nagłówka Authorization wiersz ma signed_in = false, a Auth nie jest pytany", async () => {
    // Droga anonimowego beaconu nie może kosztować round-tripu do Auth.
    await postOne({});

    expect(insertedRows()[0]).toMatchObject({ signed_in: false });
    expect(h.verifyUser).not.toHaveBeenCalled();
  });

  it("ZWERYFIKOWANY bearer daje signed_in = true na KAŻDYM wierszu partii", async () => {
    h.verifyUser.mockResolvedValue(USER_ID);

    await post(
      {
        events: [
          { type: "page_view", name: "page_view" },
          { type: "cta_click", name: "pricing_signup_click" },
        ],
      },
      undefined,
      { authorization: `Bearer ${bearer()}` },
    );

    expect(insertedRows()).toHaveLength(2);
    for (const row of insertedRows()) expect(row).toMatchObject({ signed_in: true });
    // Raz na partię, nie raz na wiersz.
    expect(h.verifyUser).toHaveBeenCalledTimes(1);
  });

  it("PODROBIONY bearer (podpis odrzucony) daje false, a zdarzenie i tak się zapisuje", async () => {
    h.verifyUser.mockResolvedValue(null);

    const res = await postOne({}, { authorization: `Bearer ${bearer()}` });

    expect(res.status).toBe(204);
    expect(insertedRows()).toHaveLength(1);
    expect(insertedRows()[0]).toMatchObject({ signed_in: false });
  });

  it("AWARIA weryfikacji daje false i 204 - ingest nie pada przez Auth", async () => {
    h.verifyUser.mockRejectedValue(new Error("Auth nie odpowiada"));

    const res = await postOne({}, { authorization: `Bearer ${bearer()}` });

    expect(res.status).toBe(204);
    expect(insertedRows()).toHaveLength(1);
    expect(insertedRows()[0]).toMatchObject({ signed_in: false });
  });

  it("obcy schemat (`Basic`) to anonim - bez weryfikacji", async () => {
    await postOne({}, { authorization: "Basic dXNlcjpoYXNsbw==" });

    expect(insertedRows()[0]).toMatchObject({ signed_in: false });
    expect(h.verifyUser).not.toHaveBeenCalled();
  });

  it("wiersz NIGDY nie niesie identyfikatora konta ani tokenu", async () => {
    // To jest cała obietnica tej zmiany: `sub` z weryfikacji umiera w helperze,
    // token nie trafia do żadnej kolumny.
    h.verifyUser.mockResolvedValue(USER_ID);
    const token = bearer();

    await postOne({ meta: { position: 1 } }, { authorization: `Bearer ${token}` });

    const row = insertedRows()[0]!;
    expect(row).toMatchObject({ signed_in: true });
    expect(Object.keys(row)).not.toContain("user_id");
    const json = JSON.stringify(insertedRows());
    expect(json).not.toContain(USER_ID);
    expect(json).not.toContain(token);
  });

  it("`signed_in` i `user_id` WPISANE W CIAŁO są ignorowane - flagę ustala wyłącznie serwer", async () => {
    // Endpoint jest publiczny: gdyby ciało decydowało, każdy skrypt
    // „logowałby się" do statystyki jednym polem.
    await post({
      events: [{ type: "page_view", name: "page_view", signed_in: true, user_id: USER_ID }],
    });

    const row = insertedRows()[0]!;
    expect(row).toMatchObject({ signed_in: false });
    expect(Object.keys(row)).not.toContain("user_id");
    expect(JSON.stringify(row)).not.toContain(USER_ID);
  });

  it("`signed_in: false` w ciele nie wycisza ZWERYFIKOWANEGO bearera", async () => {
    h.verifyUser.mockResolvedValue(USER_ID);

    await post(
      { events: [{ type: "page_view", name: "page_view", signed_in: false }] },
      undefined,
      { authorization: `Bearer ${bearer()}` },
    );

    expect(insertedRows()[0]).toMatchObject({ signed_in: true });
  });
});

// ---------------------------------------------------------------------------
describe("odporność", () => {
  it("AWARIA zapisu nadal oddaje 204 - beacon nie ma jak obsłużyć błędu", async () => {
    h.insert.mockRejectedValue(new Error("baza padla"));

    const res = await postOne({});

    expect(res.status).toBe(204);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  describe("okno między wdrożeniem kodu a migracją", () => {
    // Kod z `signed_in` może wejść PRZED migracją 20261003180000. postgrest-js
    // wysyła unię kluczy partii jako listę kolumn, więc jedna nieznana kolumna
    // odrzuca CAŁY insert - także anonimowy. Bez ponowienia ingest zamierałby
    // w ciszy (każde żądanie dalej dostaje 204).
    it("brak kolumny (PGRST204) ponawia zapis RAZ, bez `signed_in`, zamiast gubić partię", async () => {
      h.verifyUser.mockResolvedValue("7c9e6679-7425-40de-944b-e07fc1f90ae7");
      h.insert.mockResolvedValueOnce({ error: { code: "PGRST204" } });
      h.insert.mockResolvedValueOnce({ error: null });

      const res = await post(
        {
          events: [
            { type: "page_view", name: "page_view", path: "/o-nas?email=jan@example.com" },
            { type: "cta_click", name: "pricing_signup_click" },
          ],
        },
        undefined,
        { authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.okno-migracji" },
      );

      expect(res.status).toBe(204);
      expect(h.insert).toHaveBeenCalledTimes(2);
      // Pierwsza próba niosła flagę - ponowienie nie zmutowało jej partii.
      for (const row of rowsAt(0)) expect(row).toMatchObject({ signed_in: true });
      const retried = rowsAt(1);
      expect(retried).toHaveLength(2);
      for (const row of retried) expect(Object.keys(row)).not.toContain("signed_in");
      // Reszta wiersza jedzie bez zmian - z redakcją i tenantem włącznie.
      expect(retried[0]).toMatchObject({
        event_type: "page_view",
        event_name: "page_view",
        tenant_id: "tenant-1",
      });
      expect(retried[0]!.path).not.toContain("jan@example.com");
      expect(retried[1]).toMatchObject({ event_name: "pricing_signup_click" });
    });

    it("`42703` (undefined_column) z Postgresa ponawia tak samo", async () => {
      h.insert.mockResolvedValueOnce({ error: { code: "42703" } });
      h.insert.mockResolvedValueOnce({ error: null });

      const res = await postOne({});

      expect(res.status).toBe(204);
      expect(h.insert).toHaveBeenCalledTimes(2);
      expect(Object.keys(rowsAt(1)[0]!)).not.toContain("signed_in");
    });

    it("ponowienie, które też padnie, nie kręci pętli - dalej 204 i dokładnie dwa zapisy", async () => {
      h.insert.mockResolvedValue({ error: { code: "PGRST204" } });

      const res = await postOne({});

      expect(res.status).toBe(204);
      expect(h.insert).toHaveBeenCalledTimes(2);
    });

    it("KAŻDY INNY błąd nie kosztuje drugiego round-tripu", async () => {
      // Ponowienie jest wąską furtką na jedną, nazwaną przyczynę. Awaria
      // sieci albo RLS-u ma zostać awarią, a nie podwojonym ruchem do bazy.
      h.insert.mockResolvedValue({ error: { code: "53300", message: "too many connections" } });

      const res = await postOne({});

      expect(res.status).toBe(204);
      expect(h.insert).toHaveBeenCalledTimes(1);
    });
  });

  it("LIMITER (120 żetonów, 2/s) wycisza zalew z JEDNEGO adresu, nie zwracając błędu", async () => {
    const stableIp = { "x-forwarded-for": "10.8.8.8" };
    const statuses: number[] = [];
    for (let i = 0; i < 140; i += 1) {
      req.current = new Request("https://redakcja.example.test/api/public/track", {
        method: "POST",
        headers: stableIp,
        body: JSON.stringify({ events: [{ type: "interaction", name: `e${i}` }] }),
      });
      statuses.push((await handler({ request: req.current })).status);
    }

    expect(new Set(statuses)).toEqual(new Set([204]));
    expect(h.insert.mock.calls.length).toBeLessThan(140);
  });

  it("limiter NIE karze innego adresu - jeden zalewający klient nie wycisza reszty świata", async () => {
    for (let i = 0; i < 140; i += 1) {
      req.current = new Request("https://redakcja.example.test/api/public/track", {
        method: "POST",
        headers: { "x-forwarded-for": "10.8.9.9" },
        body: JSON.stringify({ events: [{ type: "interaction", name: "spam" }] }),
      });
      await handler({ request: req.current });
    }
    h.insert.mockClear();

    await postOne({});

    expect(h.insert).toHaveBeenCalledTimes(1);
  });

  it("żądanie BEZ nagłówka adresu wpada do wspólnego kubełka, a nie omija limitu", async () => {
    // `clientIpFromHeaders` oddaje "unknown" - klucz stały, więc seria bez
    // adresu ogranicza się sama zamiast dostać nielimitowany kanał.
    const statuses: number[] = [];
    for (let i = 0; i < 140; i += 1) {
      req.current = new Request("https://redakcja.example.test/api/public/track", {
        method: "POST",
        body: JSON.stringify({ events: [{ type: "interaction", name: `e${i}` }] }),
      });
      statuses.push((await handler({ request: req.current })).status);
    }

    expect(new Set(statuses)).toEqual(new Set([204]));
    expect(h.insert.mock.calls.length).toBeLessThan(140);
  });
});
