// Ingest zdarzeń analitycznych. Klient (src/lib/analytics/track.ts)
// wysyła batch `sendBeacon`em (anonim) albo keepalive `fetch`em z nagłówkiem
// `Authorization: Bearer` (zalogowany); ten route waliduje, ogranicza rate
// limit i zapisuje do public.analytics_events przez klienta service_role.
// Odpowiedź zawsze 204 - beacony nie mogą blokować/psuć nawigacji.
//
// ZALOGOWANY TO JEDEN BIT, NIE KONTO. Każdy wiersz dostaje `signed_in`
// wyliczone TU, z ZWERYFIKOWANEGO bearera (`signedInFromRequest`, raz na
// partię), a kolumny `user_id` ingest nie zapisuje wcale - i nie zapisywał
// nigdy (migracja 20261003180000). Treść żądania nie ma na flagę wpływu:
// `IncomingEvent` nie zna ani `signed_in`, ani `user_id`, więc pole dopisane
// przez klienta ginie przy mapowaniu. Awaria weryfikacji daje `false`
// i dalej 204 - zdarzenie liczy się jako anonimowe, ale się liczy.
//
// PRZYCZYNA ŹRÓDŁOWA. Redakcja stała dotąd WYŁĄCZNIE na `path` i `referrer` -
// na polach, które adres NIOSĄ, a nie na tych, w które użytkownik WPISUJE.
// `trackSearch` (src/lib/analytics/track.ts) posyła frazę z wyszukiwarki wprost
// do `entity_id`, a `trackFooterLink` wkłada do `meta` cały href. Fraza bywa
// adresem e-mail albo numerem telefonu, a wiersz niesie obok niej `anon_id` -
// identyfikator przeglądarki z localStorage, BEZ WYGASANIA. Czyta ją admin ALBO
// EDYTOR (migracja 20260730085737), a bramka eksportu RODO wyłącza tabelę
// z eksportu uzasadnieniem „zdarzenia analityczne bez identyfikatora konta - nie
// są danymi osobowymi" (exportManifestParity.gate.test.ts). Surowa fraza czyni
// to uzasadnienie NIEPRAWDZIWYM. Komplet redaktorów jest ten sam co
// w /api/public/client-errors.
//
// CO DOKŁADA BAZA (migracja 20261003190000). Tabela przez pierwsze miesiące nie
// miała retencji; teraz `telemetry_retention_prune` (pg_cron co godzinę) kasuje
// zdarzenia starsze niż 12 miesięcy, jak obiecuje polityka prywatności. Trigger
// BEFORE INSERT zamienia frazę wyszukiwania w `entity_id` na `sq1:<hmac>`
// z sekretem najemcy i zdejmuje `meta.q`. Redakcja TUTAJ mimo to zostaje: skrót
// obejmuje wyłącznie wiersze wyszukiwania, a `entity_id` i `meta` pozostałych
// zdarzeń przychodzą z klienta równie surowe. Baza skraca frazę JUŻ
// zredagowaną, więc dwa różne adresy e-mail w tej samej frazie dają jeden klucz
// grupowania, a nie dwa.
//
// TEN ENDPOINT BYŁBY WYROCZNIĄ dla każdej roli czytającej skróty. Przyjmuje
// dowolną frazę klienta, a trigger skraca ją tym samym pieprzem najemcy co
// frazy odwiedzających - kto widzi skróty, potwierdziłby zgadywaną frazę
// jednym beaconem i jednym SELECT-em (wynik obok `anon_id` szukającego),
// a słownik budowałby w tempie `limiter`a niżej (~80 fraz/s z IP, per
// izolat). Zapisu zamknąć się nie da - endpoint jest publiczny z definicji -
// więc ta sama migracja zamyka ODCZYT: polityka RESTRICTIVE
// `analytics_events_hide_search_rows` ukrywa wiersze wyszukiwania przed anon
// i authenticated (admin ani redaktor nie widzą żadnego skrótu, także skrótu
// własnej frazy), a EXECUTE funkcji skrótu ma tylko service_role. Liczby
// wyszukiwań liczą agregaty SECURITY DEFINER, których RLS nie dotyczy.
//
// `entity_id` idzie przez `redactPii`, NIE przez `redactUrl`: to jedno pole ma
// trzy kształty (fraza, UUID wpisu, href stopki), a ZMIERZONE
// `redactUrl("cee") === "/cee"` i `redactUrl("polityka spójności") ===
// "/polityka%20sp%C3%B3jno%C5%9Bci"` zamieniłyby klucz grupowania raportu na
// napis, którego nikt nie wpisał.
//
// `event_name` ŚWIADOMIE ZOSTAJE SUROWE: to klucz grupowania KAŻDEGO raportu, a
// `redactPii` tnie ciągi [A-Za-z0-9_-] od 40 znaków - nazwa dłuższa niż 39
// znaków zlałaby się z każdą inną w kubełek „[redacted]" (ZMIERZONE). Nazwa
// pochodzi z NASZEGO kodu, nie z klawiatury odwiedzającego; to jest ta różnica.
import { createFileRoute } from "@tanstack/react-router";
import { getRequest } from "@tanstack/react-start/server";
import { createRateLimiter, rateLimitIpSubject } from "@/lib/http/rateLimit";
import { resolveTenantIdForHost } from "@/lib/server/tenant.server";
import { currentTenantHost } from "@/lib/http/requestHost";
import { redactPii, redactUrl, redactMeta } from "@/lib/observability/redact";
import { countryFromHeaders } from "@/lib/analytics/geoHeaders";
import { signedInFromRequest } from "@/lib/analytics/signedIn.server";

const MAX_BODY = 32_000;
const MAX_EVENTS = 40;
const MAX_META_BYTES = 4_000;

const ALLOWED_TYPES = new Set([
  "page_view",
  "cta_click",
  "view",
  "search",
  "interaction",
  "impression",
  // Wysłany formularz i kliknięcie w analizę (`conversions.ts`). Bez tego typu
  // ingest po cichu odrzucał oba zdarzenia i konwersji nie było w bazie.
  "conversion",
  // Kroki lejka czytelnika (S3, P18). Typ = nazwa zdarzenia: metryki
  // semantyczne lejka (V2R, PPCR) liczą je po `event_type`, a raporty po
  // `event_name` - oba odczyty widzą ten sam wiersz. Klient wysyła je
  // wyłącznie przy zgodzie analitycznej (jak każde zdarzenie tego ingestu).
  "paywall_view",
  "paywall_cta_click",
  "pricing_view",
  "checkout_view",
  "checkout_submit",
  "signup_completed",
  "login_completed",
  "newsletter_signup",
]);
const ALLOWED_ENTITIES = new Set([
  "post",
  "page",
  "author",
  "expert",
  "tag",
  "category",
  "tier",
  "plan",
  "banner",
  "widget",
  "search_query",
  "cta",
  "menu",
  // Bramka klubu jako powierzchnia paywalla (S3, `ClubAccessGate`).
  "club",
  "form",
  "strategy",
]);

const limiter = createRateLimiter({ capacity: 120, refillPerSec: 2 });

interface IncomingEvent {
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
  ts?: unknown;
}

function noContent(): Response {
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

function truncate(v: unknown, n: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s.slice(0, n) : null;
}

function safeMeta(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  try {
    const json = JSON.stringify(v);
    if (json.length > MAX_META_BYTES) return {};
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * Wiersz bez `signed_in` - na awaryjne ponowienie w oknie „kod przed migracją"
 * (uzasadnienie przy `insert` niżej). Kopia zamiast `delete` na oryginale:
 * ponowienie nie mutuje partii, którą dostała już pierwsza próba, a reszta
 * wiersza (z redakcją włącznie) zostaje bajt w bajt ta sama.
 */
function withoutSignedIn(row: Record<string, unknown>): Record<string, unknown> {
  const { signed_in: _signedIn, ...rest } = row;
  return rest;
}

export const Route = createFileRoute("/api/public/track")({
  server: {
    handlers: {
      POST: async () => {
        try {
          const req = getRequest();
          if (!limiter.check(rateLimitIpSubject(req.headers), Date.now())) return noContent();
          const raw = await req.text();
          if (!raw || raw.length > MAX_BODY) return noContent();
          const parsed = JSON.parse(raw) as { events?: IncomingEvent[] };
          const events = Array.isArray(parsed.events) ? parsed.events.slice(0, MAX_EVENTS) : [];
          if (events.length === 0) return noContent();

          let tenantId: string | null = null;
          try {
            tenantId = await resolveTenantIdForHost(await currentTenantHost());
          } catch {
            // fallback to column default
          }

          const ua = truncate(req.headers.get("user-agent"), 300);
          // Kraj bierze się z nagłówka warstwy brzegowej, jeden raz na
          // partię: wszystkie zdarzenia jednego beaconu pochodzą z tego
          // samego żądania, więc liczenie go per wiersz byłoby tą samą
          // odpowiedzią policzoną czterdzieści razy.
          const country = countryFromHeaders(req.headers);
          // Flaga też raz na partię, z tego samego powodu - jeden nagłówek
          // `Authorization` na żądanie. `signedInFromRequest` nie rzuca.
          const signedIn = await signedInFromRequest();
          const rows: Record<string, unknown>[] = [];
          for (const e of events) {
            const name = truncate(e.name, 120);
            if (!name) continue;
            const type = truncate(e.type, 40) ?? "interaction";
            if (!ALLOWED_TYPES.has(type)) continue;
            const entityTypeRaw = truncate(e.entity_type, 40);
            const entityType =
              entityTypeRaw && ALLOWED_ENTITIES.has(entityTypeRaw) ? entityTypeRaw : null;
            rows.push({
              event_type: type,
              event_name: name,
              entity_type: entityType,
              entity_id: redactPii(truncate(e.entity_id, 120)),
              path: redactUrl(truncate(e.path, 512)),
              referrer: redactUrl(truncate(e.referrer, 512)),
              session_id: truncate(e.session_id, 80),
              anon_id: truncate(e.anon_id, 80),
              lang: truncate(e.lang, 8),
              meta: redactMeta(safeMeta(e.meta)),
              ua,
              signed_in: signedIn,
              ...(country ? { country } : {}),
              ...(tenantId ? { tenant_id: tenantId } : {}),
            });
          }
          if (rows.length === 0) return noContent();

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error } = await supabaseAdmin.from("analytics_events").insert(rows as never);
          // AWARYJNY ZAPIS BEZ FLAGI - okno między wdrożeniem kodu a migracją
          // 20261003180000 (wzorzec: /api/public/vitals). `check:migration-ledger`
          // jest bramką POWDROŻENIOWĄ, więc kolejność „kod przed migracją" jest
          // w tym repo realna. postgrest-js wysyła UNIĘ kluczy partii jako listę
          // `columns`, a kolumna nieznana cache'owi schematu odrzuca CAŁY
          // wielowierszowy insert (`PGRST204`) - także partie anonimowe, którym
          // flaga niczego nie wnosi. Bez tej gałęzi każdy beacon dostawałby 204,
          // a w bazie nie lądowałby ani jeden wiersz: pierwszopartyjna analityka
          // zamierałaby w ciszy aż do migracji. Ponowienie bez `signed_in`
          // zapisuje wiersz, któremu `ADD COLUMN ... DEFAULT false` dopisze
          // potem `false` - zdarzenie liczy się jako anonimowe, ale się liczy.
          // Ponawiamy WYŁĄCZNIE na „nie ma takiej kolumny" (PostgREST `PGRST204`,
          // Postgres `42703`), żeby zwykły błąd sieci nie kosztował drugiego
          // round-tripu.
          if (error && (error.code === "PGRST204" || error.code === "42703")) {
            await supabaseAdmin.from("analytics_events").insert(rows.map(withoutSignedIn) as never);
          }
        } catch {
          // Ingest jest best-effort - nigdy nie zwracamy błędu.
        }
        return noContent();
      },
    },
  },
});
