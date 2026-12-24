// NES Edge Cache - warstwa wykonawcza: dwupoziomowy magazyn + middleware
// dokumentów SSR. Polityka (co i pod jakim kluczem wolno cache'ować) żyje w
// czystym `src/lib/http/documentCache.ts`; tutaj jest wyłącznie pamięć,
// single-flight stale-while-revalidate i zszycie z potokiem żądań.
//
// Architektura dwupoziomowa:
//   - L1: mapa w pamięci izolatu (mikrosekundy, znika z rotacją izolatu);
//   - L2: Cloudflare Cache API per-colo (`documentCacheL2.server.ts`) -
//     nazwany cache współdzielony między izolatami kolonii, sprawdzany
//     samotestem raz na izolat, unieważniany kluczem wersjonowanym przy purge
//     (klucz niesie też identyfikator buildu); poza Workers L2 degraduje do
//     no-op.
//
// Właściwości:
//   - HIT: odpowiedź prosto z L1 (zero SSR, zero odczytów bazy); L1 miss
//     próbuje L2 i - przy trafieniu - zasiewa L1, więc świeży izolat grzeje
//     się jednym odczytem z kolonii zamiast pełnym renderem;
//   - STALE: wpis po świeżości serwowany natychmiast, a odświeżenie biegnie
//     ZA odpowiedzią (`ctx.waitUntil`, single-flight per klucz) - żaden
//     czytelnik nie płaci renderu, dopóki mamy co podać. Nieudane odświeżenie
//     zostawia wpis nietknięty, więc stale działa też jako bezpiecznik na
//     czkawkę bazy; dopiero wypadnięcie z okna SWR daje zwykły MISS.
//     Bez zarejestrowanego drivera (`setDocumentRevalidator`, wpinany
//     z src/server.ts) mechanizm degraduje do wariantu blokującego: jedno
//     żądanie płaci rewalidację synchronicznie;
//   - MISS: middleware wyłącznie dekoruje nagłówki i REJESTRUJE odroczony
//     zapis (WeakMap po tożsamości strumienia body); tee + zbieranie kopii do
//     L1/L2 wykonuje `applyDeferredDocumentStore` w src/server.ts, ZA
//     egzekutorem middleware - tee w środku łańcucha łamał tożsamość body
//     koperty SSR i framework ubijał serwerowy cykl życia renderu w trakcie
//     streamowania (incydent ~61 s, opis przy `decorateMissAndDeferStore`);
//     kopia zbiera się pod `ctx.waitUntil`, więc domknięcie żądania jej nie
//     ucina. O zapisie decyduje KONIEC strumienia (fala 3, P3.6b): dyrektywa
//     trasy po ewentualnym zawężeniu (z niej też świeżość wpisu) i predykat
//     kompletności zarejestrowany przez loader - dokument, którego sekcje
//     dostrumieniowały się po terminie loadera, jest zapisywany, a dokument
//     z zasiewem awaryjnym, błędem albo zgubioną sekcją nie;
//   - budżet bajtów z approx-LRU (Map w kolejności wstawień, odświeżanej przy
//     trafieniu) - ten sam wzorzec co `edgeTtlCache`, ale liczony w bajtach;
//   - klucz prefiksowany hostem tenanta ("by construction", multi-tenant safe);
//   - Server-Timing: status cache + `ssr;dur` (czas renderu) + `db;dur`
//     (koszt round-tripów planu anon, patrz `ssrTiming.server.ts`) +
//     `nes-layer` - poziom, który podał dokument (L1 / L2 / render) - i, gdy
//     izolat ma samotest L2, na końcu `nes-l2` ze stanem samotestu;
//   - kill-switch środowiskowy: NES_EDGE_CACHE=off.
//
// Spójność publikacji: purge czyści L1 bieżącego izolatu i podbija wersję L2
// (cała kolonia natychmiast), a pozostałe kolonie doganiają w oknie świeżości
// (maks. DOCUMENT_CACHE_MAX_FRESH_MS = 3 min) - ściśle nie gorzej niż dawny
// per-isolate purge, zwykle dużo lepiej. Zdjęcie albo przekierowanie ścieżki
// dogania przez odświeżenie: ostateczne 404/410/3xx rewalidacji USUWA wpis
// z L1 i z L2 kolonii (`evictGoneDocument`), zamiast zostawiać go STALE do
// końca okna swr.
import { createMiddleware } from "@tanstack/react-start";

import {
  DOCUMENT_CACHE_MAX_ENTRY_BYTES,
  DOCUMENT_CACHE_MAX_TOTAL_BYTES,
  NES_CACHE_AGE_HEADER,
  NES_CACHE_HEADER,
  NES_EDGE_CACHE_NAME,
  NES_REVALIDATE_HEADER,
  documentPathVariants,
  documentStorePolicy,
  planDocumentCache,
  type NesCacheStatus,
} from "@/lib/http/documentCache";
import { narrowestCacheControl } from "@/lib/http/cachePolicy";
import {
  noteDocumentDegradation,
  readDocumentCompleteness,
  readRouteCacheDirective,
} from "@/lib/http/responseHeaders";
import { currentTenantHost, trustedPublicHost } from "@/lib/http/requestHost";
import { getMiddlewareResponse, withMiddlewareResponse } from "@/lib/http/middlewareResult";
import { invalidateEdgeTtlContent } from "@/lib/ssrCache";
import {
  bumpL2Version,
  l2Delete,
  l2Match,
  l2Put,
  l2SelfTestFailure,
  l2SelfTestLabel,
  l2Stats,
  recordL2Serve,
  type L2DocumentEntry,
  type L2Store,
} from "@/lib/http/documentCacheL2.server";
import { runAfterResponse } from "@/lib/http/waitUntil.server";
import { loadSsrTimingServer } from "@/lib/http/serverOnlyLoaders";
import {
  buildServerTimingValue,
  type DegradationStage,
  type DocumentStoreOutcome,
  type LateDegradationStage,
  type NesCacheLayer,
  type SsrDbTiming,
  type SsrPhaseTiming,
} from "@/lib/http/ssrTiming";

/**
 * Migawka telemetrii DB bieżącego żądania. Część server-only telemetrii
 * (getRequest/WeakMap) jest ładowana dynamicznie za bramką SSR - ten moduł
 * jest osiągalny w grafie KLIENTA przez start.ts, a statyczny import
 * `@tanstack/react-start/server` zatrzymałby build na import-protection
 * (dokładnie ten sam wzorzec co lib/http/requestHost.ts).
 */
async function readDbTimingSafe(request: Request): Promise<SsrDbTiming | null> {
  if (!import.meta.env.SSR) return null;
  try {
    const mod = await loadSsrTimingServer();
    return mod.readDbTiming(request);
  } catch {
    return null;
  }
}

/**
 * Fazy potoku zmierzone PRZED tym middleware (dziś: `edge-routing` z
 * `src/start.ts`). Ta sama doktryna dynamicznego importu, co wyżej.
 *
 * DLACZEGO TO NALEŻY DO KAŻDEJ ODPOWIEDZI, A NIE TYLKO DO MISS-a: routing
 * krawędziowy biegnie PRZED konsultacją cache'u dokumentów, więc jego koszt
 * płaci także trafienie. Nagłówek, który pokazywałby go wyłącznie na MISS-ie,
 * mówiłby dokładną nieprawdę o tym, ile kosztuje HIT.
 */
async function readPhasesSafe(request: Request): Promise<SsrPhaseTiming[]> {
  if (!import.meta.env.SSR) return [];
  try {
    const mod = await loadSsrTimingServer();
    return mod.readRequestPhases(request);
  } catch {
    return [];
  }
}

interface DocumentCacheEntry {
  body: Uint8Array;
  bytes: number;
  contentType: string;
  cacheControl: string;
  contentLanguage: string | null;
  /** Nagłówek `Link` renderu (preload LCP/fontów) - bez utrwalenia go tutaj
   *  hinty preload znikałyby na HIT/STALE, czyli dokładnie na ścieżce, którą
   *  dostaje większość czytelników. */
  link: string | null;
  storedAt: number;
  freshMs: number;
  swrMs: number;
}

export interface DocumentCacheL2Snapshot {
  enabled: boolean;
  hits: number;
  stale: number;
  stores: number;
  bumps: number;
  /**
   * Wpisy usunięte purge'em selektywnym (`purgeDocumentPaths`). Opcjonalne
   * W TYPIE wyłącznie po to, by atrapy migawki w testach spoza tego modułu
   * (`edgeCacheFunctions.test.ts`) nie musiały go znać; `l2Stats()` wypełnia
   * je zawsze.
   */
  deletes?: number;
  /**
   * Wynik samotestu L2 izolatu (zapis + odczyt wpisu z nonce); null = trwa
   * albo nie dotyczy. `enabled` bez samotestu mówiło tylko, że obiekt Cache
   * API istnieje - także przy martwej warstwie. Opcjonalne W TYPIE z tego
   * samego powodu co `deletes`.
   */
  verified?: boolean | null;
  /** Magazyn L2 izolatu: nazwany cache albo `caches.default`. */
  store?: L2Store | null;
  /** Segment buildu w kluczach dokumentów L2. */
  build?: string | null;
}

export interface DocumentCacheSnapshot {
  name: string;
  enabled: boolean;
  entries: number;
  bytes: number;
  maxBytes: number;
  hits: number;
  stale: number;
  misses: number;
  bypass: number;
  stores: number;
  evictions: number;
  purges: number;
  /**
   * Dokumenty ODRZUCONE z cache'a, bo przekroczyły limit rozmiaru wpisu.
   * Rosnące oversize przy stores == 0 dla danej trasy oznacza, że KAŻDY
   * czytelnik płaci pełny render SSR - to była niewidoczna dotąd przyczyna
   * wolnego pierwszego wejścia (diagnoza 2026-08-18).
   */
  oversize: number;
  /** Odświeżenia wpisów uruchomione ZA odpowiedzią (stale-while-revalidate). */
  revalidations: number;
  /** Z tego takie, które nie odłożyły świeżego dokumentu (wpis został STALE). */
  revalidationFailures: number;
  /**
   * Z `revalidations`: odświeżenia zaplanowane po ZDEGRADOWANYM MISS-ie
   * (render `no-store`, który nie zasiał L1/L2) - patrz
   * `scheduleDegradedRevalidation`. Opcjonalne W TYPIE wyłącznie po to, by
   * atrapy migawki w testach spoza tego modułu nie musiały go znać;
   * `getDocumentCacheSnapshot()` wypełnia je zawsze.
   */
  degradedRevalidations?: number;
  /**
   * Wpisy usunięte, bo odświeżenie zastało ostateczne 404/410/3xx (zdjęcie
   * albo przekierowanie treści) - patrz `evictGoneDocument`. Opcjonalne
   * W TYPIE z tego samego powodu co `degradedRevalidations`.
   */
  goneEvictions?: number;
  startedAt: string;
  /** Warstwa per-colo (Cache API); `enabled: false` poza Workers. */
  l2: DocumentCacheL2Snapshot;
  /** Ostatnie decyzje cache'a (najnowsze pierwsze) - obserwowalność bez nagłówków. */
  recent: DocumentCacheDecision[];
}

/**
 * Jedna decyzja cache'a zapisana w pierścieniu w pamięci.
 *
 * Warstwa hostingu zdejmuje `x-nes-cache` i `Server-Timing` z odpowiedzi
 * wychodzącej (i nadpisuje `Cache-Control`), więc skuteczności NES Edge Cache
 * nie da się zmierzyć z zewnątrz. Ten pierścień jest źródłem prawdy dla karty
 * /admin/performance: status jest zapisywany po stronie serwera, dokładnie w
 * miejscu podjęcia decyzji, zanim cokolwiek dotknie odpowiedzi.
 */
export interface DocumentCacheDecision {
  at: string;
  path: string;
  status: NesCacheStatus;
  /** Wiek serwowanego wpisu w sekundach (HIT/STALE). */
  ageS?: number;
  /** Czas renderu SSR w ms (MISS / rewalidacja). */
  renderMs?: number;
  /** Cache-Control wyliczony przez aplikację (przed ewentualną zmianą na brzegu). */
  cacheControl?: string;
  /**
   * MISS zdegradowany (polityka odmówiła zapisu): czy zaplanowano odświeżenie
   * w tle, czy klucz wyczerpał limit prób w oknie (`throttled`). Brak pola =
   * MISS czysty albo rewalidacja.
   */
  degradedRevalidation?: "scheduled" | "throttled";
  /**
   * Etap, na którym polityka zapisu odrzuciła MISS (R7c): `loader` - nagłówki
   * odpowiedzi już w middleware (`no-store` z loadera), `handler` - dyrektywa
   * zawężona na granicy handlera, `stream` - zawężona dopiero W TRAKCIE
   * strumieniowania. Dwa ostatnie etapy zapadają PO zapisaniu decyzji, więc
   * pole (razem z `degradedRevalidation`) jest dopisywane do tego samego wpisu
   * pierścienia - wcześniej taki MISS wyglądał w pierścieniu jak czysty.
   * KTÓRE dane zdegradowały render, mówi pole `degradedBy` linii logu
   * dokumentu (P3.6b). Etap `stream` daje też predykat kompletności.
   */
  degradedAt?: DegradationStage;
  /**
   * Odświeżenie istniejącego wpisu zastało ostateczne 404/410/3xx i usunęło
   * wpis z L1 i L2 (`evictGoneDocument`). Brak pola = nic nie usunięto.
   */
  evicted?: true;
}

const store = new Map<string, DocumentCacheEntry>();
const revalidating = new Set<string>();
let totalBytes = 0;

const stats = {
  hits: 0,
  stale: 0,
  misses: 0,
  bypass: 0,
  stores: 0,
  evictions: 0,
  purges: 0,
  /** Dokumenty za duże na wpis (> DOCUMENT_CACHE_MAX_ENTRY_BYTES) - patrz komentarz przy stałej. */
  oversize: 0,
  revalidations: 0,
  revalidationFailures: 0,
  /** Z `revalidations`: zaplanowane po zdegradowanym MISS-ie. */
  degradedRevalidations: 0,
  /** Wpisy usunięte po ostatecznym 404/410/3xx odświeżenia. */
  goneEvictions: 0,
  startedAt: new Date().toISOString(),
};

/**
 * Nonce znacznika rewalidacji: losowany RAZ na izolat, LENIWIE, przy pierwszym
 * użyciu w zakresie żądania (`revalidationNonce`). Rewalidacja biegnie
 * w procesie (ten sam izolat woła ten sam handler), więc wartość nigdy nie
 * opuszcza pamięci workera - żądanie z zewnątrz nie ma jak jej odgadnąć,
 * a bez trafienia w nonce nagłówek jest ignorowany.
 *
 * DLACZEGO NIE W ZASIĘGU MODUŁU (P3.6a, runda 10, bezpieczeństwo). Ten moduł
 * jest statycznie w grafie wejścia Workera, więc wyrażenie w zasięgu modułu
 * liczy się w zakresie globalnym workerd. Tam losowanie jest zabronione
 * (`crypto.randomUUID()` rzuca), a zegar stoi na 0 - dawny fallback
 * `nes-${Date.now().toString(36)}` dawał na produkcji przewidywalne `nes-0`
 * (ten sam mechanizm dawał `rt-0` w `/api/public/version`, dziś liczonym
 * leniwie w zakresie żądania). Każde żądanie z zewnątrz
 * z `x-nes-revalidate: nes-0` było traktowane jak odświeżenie
 * z izolatu: omijało L1 i L2, wymuszało pełny render (CPU i zapytania do bazy),
 * a jego wynik - wyrenderowany z nagłówkami atakującego, np. wariant bota -
 * nadpisywał wpis L1 i L2 kolonii. Teraz losowanie jest w zakresie żądania
 * i NIE MA przewidywalnego fallbacku: bez losowości rewalidacja w tle jest
 * wyłączona, a nagłówek ignorowany. undefined = jeszcze nie wylosowany.
 */
let revalidateNonce: string | undefined;

/** Losowa wartość nonce'a albo null, gdy runtime nie daje losowości w tym zakresie. */
function drawRevalidationNonce(): string | null {
  try {
    const crypto = globalThis.crypto;
    if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
    if (typeof crypto?.getRandomValues === "function") {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    }
  } catch {
    /* zakres globalny workerd: losowanie zabronione - bez nonce'a */
  }
  return null;
}

/**
 * Nonce izolatu, losowany przy pierwszym wywołaniu (zawsze z zakresu żądania:
 * planowanie odświeżenia, driver w `src/server.ts`). Nieudane losowanie NIE
 * jest zapamiętywane - kolejne żądanie spróbuje znowu.
 */
function revalidationNonce(): string | null {
  if (revalidateNonce === undefined) {
    const drawn = drawRevalidationNonce();
    if (!drawn) return null;
    revalidateNonce = drawn;
  }
  return revalidateNonce;
}

/**
 * Driver pełnego przebiegu potoku dla ODŚWIEŻENIA wpisu w tle. Rejestrowany
 * z `src/server.ts` - tylko tam żyje komplet warstw (handler routera →
 * normalizacja 500 → `applyDeferredDocumentStore`), a ten moduł ma decydować
 * KIEDY odświeżyć, nie JAK uruchomić render.
 *
 * Kontrakt: rozwiązuje się dopiero, gdy odświeżony dokument jest ZAPISANY
 * (albo gdy przebieg się nie powiódł - wtedy rzuca albo zwraca false).
 */
export type DocumentRevalidator = (request: Request) => Promise<boolean>;

/**
 * Sufit czasu, po którym zamek single-flight klucza jest zwalniany niezależnie
 * od losu odświeżenia. Powyżej twardego budżetu strażnika dokumentu
 * (DOC_GUARD_MAX_MS = 20 s), żeby normalny render zawsze zdążył pierwszy.
 */
const DOCUMENT_REVALIDATE_TIMEOUT_MS = 30_000;

let documentRevalidator: DocumentRevalidator | null = null;

/**
 * Wpięcie drivera rewalidacji w tle (woła `src/server.ts` przy starcie
 * modułu). Bez rejestracji mechanizm degraduje do zachowania sprzed zmiany:
 * pierwsze żądanie w oknie STALE płaci render synchronicznie. Tak działa
 * m.in. suita jednostkowa, która woła `handleDocumentRequest` bez potoku.
 */
export function setDocumentRevalidator(revalidator: DocumentRevalidator | null): void {
  documentRevalidator = revalidator;
}

/**
 * Żądanie jest odświeżeniem w tle wystawionym przez ten izolat? Porównanie
 * WYŁĄCZNIE z już wylosowanym nonce'em: dopóki izolat żadnego nie wylosował,
 * nie wystawił też żadnego odświeżenia, więc każdy znacznik jest obcy (także
 * pusty i `nes-0`). Samo sprawdzenie niczego nie losuje.
 */
export function isRevalidationRequest(request: Pick<Request, "headers">): boolean {
  const nonce = revalidateNonce;
  if (!nonce) return false;
  return request.headers.get(NES_REVALIDATE_HEADER) === nonce;
}

/**
 * Nagłówek znacznika do doklejenia do syntetycznego żądania rewalidacji.
 * Null = runtime nie dał losowości: rewalidacja w tle jest wtedy wyłączona
 * (driver nie renderuje, wpis zostaje STALE do końca okna swr).
 */
export function revalidationHeader(): [string, string] | null {
  const nonce = revalidationNonce();
  return nonce ? [NES_REVALIDATE_HEADER, nonce] : null;
}

/**
 * Odświeżenie wpisu ZA odpowiedzią: czytelnik dostał już dokument STALE,
 * a pełny render biegnie pod `ctx.waitUntil`. Single-flight po kluczu chroni
 * przed stampede, gdy wielu czytelników trafi w to samo okno.
 *
 * Porażka jest bezpieczna z konstrukcji: wpis zostaje STALE, więc kolejne
 * żądanie po prostu spróbuje ponownie, a gdy wypadnie z okna SWR - zapłaci
 * zwykły MISS. Nic tu nie może zerwać ścieżki czytelnika.
 *
 * Nonce znacznika losuje się TUTAJ, w zakresie żądania czytelnika, zanim
 * driver wystawi syntetyczne żądanie. Bez losowości nie ma odświeżenia:
 * syntetyczne żądanie bez znacznika byłoby zwykłą wizytą (podałoby własny
 * wpis STALE), a przewidywalnego znacznika nie wolno wystawić.
 */
function scheduleRevalidation(request: Request, key: string): boolean {
  const revalidator = documentRevalidator;
  if (!revalidator || revalidating.has(key) || !revalidationNonce()) return false;
  revalidating.add(key);
  stats.revalidations += 1;
  runAfterResponse(
    Promise.race([
      revalidator(request),
      // Zwolnienie zamka single-flight jest gwarantowane CZASEM, nie
      // grzecznością drivera: render, który nigdy się nie domknie (wisząca
      // serializacja - patrz documentStreamGuard), zablokowałby odświeżanie
      // tego klucza do końca życia izolatu. Sufit jest wyżej niż twardy
      // budżet strażnika dokumentu (20 s), więc normalna ścieżka nigdy tu
      // nie dobija.
      new Promise<boolean>((resolve) =>
        setTimeout(() => resolve(false), DOCUMENT_REVALIDATE_TIMEOUT_MS),
      ),
    ])
      .then((stored) => {
        if (!stored) stats.revalidationFailures += 1;
      })
      .catch(() => {
        stats.revalidationFailures += 1;
      })
      .finally(() => {
        revalidating.delete(key);
      }),
  );
  return true;
}

/**
 * Limit prób odświeżenia po ZDEGRADOWANYM MISS-ie, per klucz, w oknie czasu.
 *
 * Zdegradowany render (`private, no-store` z loadera, który nie zmieścił się
 * w budżecie) nigdy nie zasiewa L1/L2, a `scheduleRevalidation` biegło dotąd
 * wyłącznie z gałęzi STALE - więc na zimnym izolacie KAŻDY czytelnik płacił
 * pełny render i nikt tego wpisu nie odnawiał (audyt CWV 2026-09-20, F02).
 * Odświeżenie w tle biegnie już z ciepłym `edgeTtlCache`, więc ma realną
 * szansę oddać czysty dokument. Limit chroni przed pętlą przy trwale chorej
 * bazie: każda próba to pełny render CPU, a przy stałej degradacji kolejne
 * próby niczego nie zmienią - lepiej poczekać, aż okno minie. Wpis znika, gdy
 * zapis wpisu się powiedzie (`applyDeferredDocumentStore`).
 */
const DEGRADED_REVALIDATION_MAX_ATTEMPTS = 2;
const DEGRADED_REVALIDATION_WINDOW_MS = 10 * 60_000;
/** Sufit rozmiaru mapy prób - approx-LRU jak reszta magazynu (Map = kolejność wstawień). */
const DEGRADED_REVALIDATION_MAX_KEYS = 1_000;

interface DegradedAttempts {
  count: number;
  windowStartedAt: number;
}

const degradedAttempts = new Map<string, DegradedAttempts>();

/**
 * Zaplanuj odświeżenie w tle po zdegradowanym MISS-ie, jeśli klucz nie
 * wyczerpał limitu prób. Żądanie REWALIDACYJNE nigdy nie planuje kolejnej
 * (rekurencja wykluczona - driver liczy porażkę sam). Bez drivera
 * (suita jednostkowa, izolat przed rejestracją) nic się nie dzieje i próba
 * NIE jest liczona.
 */
function scheduleDegradedRevalidation(
  request: Request,
  key: string,
  now: number,
): DocumentCacheDecision["degradedRevalidation"] {
  if (!documentRevalidator || isRevalidationRequest(request)) return undefined;
  const previous = degradedAttempts.get(key);
  // Okno, które minęło, nie liczy się - klucz zaczyna od zera.
  const active =
    previous && now - previous.windowStartedAt < DEGRADED_REVALIDATION_WINDOW_MS
      ? previous
      : undefined;
  if (active && active.count >= DEGRADED_REVALIDATION_MAX_ATTEMPTS) return "throttled";
  // Odświeżenie tego klucza już leci (single-flight) - nie liczymy próby,
  // bo żadnej nowej nie uruchomiliśmy.
  if (!scheduleRevalidation(request, key)) return undefined;
  stats.degradedRevalidations += 1;
  degradedAttempts.delete(key);
  degradedAttempts.set(
    key,
    active
      ? { count: active.count + 1, windowStartedAt: active.windowStartedAt }
      : { count: 1, windowStartedAt: now },
  );
  while (degradedAttempts.size > DEGRADED_REVALIDATION_MAX_KEYS) {
    const oldest = degradedAttempts.keys().next().value;
    if (oldest === undefined) break;
    degradedAttempts.delete(oldest);
  }
  return "scheduled";
}

const RECENT_DECISIONS_LIMIT = 50;
const recentDecisions: DocumentCacheDecision[] = [];

function recordDecision(decision: DocumentCacheDecision): void {
  recentDecisions.unshift(decision);
  if (recentDecisions.length > RECENT_DECISIONS_LIMIT)
    recentDecisions.length = RECENT_DECISIONS_LIMIT;
}

function cacheEnabled(): boolean {
  const flag =
    typeof process !== "undefined" ? (process.env.NES_EDGE_CACHE ?? "").toLowerCase() : "";
  return flag !== "off" && flag !== "0" && flag !== "false";
}

function evictUntilFits(incomingBytes: number): void {
  while (totalBytes + incomingBytes > DOCUMENT_CACHE_MAX_TOTAL_BYTES && store.size > 0) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = store.get(oldestKey);
    store.delete(oldestKey);
    totalBytes -= oldest?.bytes ?? 0;
    stats.evictions += 1;
  }
}

function setEntry(key: string, entry: DocumentCacheEntry): void {
  const previous = store.get(key);
  if (previous) {
    store.delete(key);
    totalBytes -= previous.bytes;
  }
  evictUntilFits(entry.bytes);
  store.set(key, entry);
  totalBytes += entry.bytes;
  stats.stores += 1;
}

/** Odśwież pozycję LRU trafionego klucza (Map trzyma kolejność wstawień). */
function touchEntry(key: string, entry: DocumentCacheEntry): void {
  store.delete(key);
  store.set(key, entry);
}

/**
 * Ostateczna odpowiedź „tej treści już tu nie ma": 404/410 albo
 * przekierowanie (3xx z `Location`, bez 304) - P3.6a, MAJOR-2 recenzji.
 *
 * Niezdegradowana z konstrukcji tras: 404 należy się WYŁĄCZNIE czystemu
 * odczytowi (`routes/$.tsx`, `lib/ssr/notFoundIfClean.ts`, audyt CWV F07/W8),
 * a degradacja daje 200 z `private, no-store`, nigdy 404. Przekierowania trasy
 * zapadają na danych (zmiana sluga, rodzica, taksonomia), nie na nagłówkach
 * odświeżenia: negocjacja języka i reguły przekierowań działają w middleware
 * PRZED cache'em dokumentów, więc ich odpowiedzi tu nie docierają. 5xx
 * i 200 `no-store` ostateczne nie są - wpis zostaje STALE.
 */
function isFinalGoneResponse(response: Response): boolean {
  const { status } = response;
  if (status === 404 || status === 410) return true;
  return status >= 300 && status < 400 && status !== 304 && response.headers.has("location");
}

/**
 * Usunięcie wpisu, którego odświeżenie zastało ostateczne 404/410/3xx: L1
 * tego izolatu od ręki, L2 kolonii pod `runAfterResponse` (`l2Delete` pod
 * bieżącym buildem i wersjami). Bez tego zdjęty albo przeniesiony dokument
 * byłby podawany jako STALE do końca okna swr (do doby) w każdej kolonii,
 * która nie obsłużyła purge'a. Inne izolaty kolonii, które trzymają wpis we
 * własnym L1, podadzą go jeszcze raz jako STALE i usuną przy swoim odświeżeniu.
 */
function evictGoneDocument(host: string | null, key: string): void {
  const entry = store.get(key);
  if (entry) {
    store.delete(key);
    totalBytes -= entry.bytes;
  }
  stats.goneEvictions += 1;
  runAfterResponse(l2Delete(host, key));
}

/**
 * Stan samotestu L2 izolatu jako ostatnia metryka Server-Timing dokumentu
 * (`nes-l2;desc="named"|"default"|"pending"|"off"`, R7b) - sonda produkcyjna:
 * jedno `curl` mówi, czy L2 izolatu, który odpowiedział, w ogóle działa.
 * Przy "off" dochodzi krok porażki (`nes-l2-fail;desc="put"|"read"|"miss"|
 * "mismatch"|"error"`): czy magazyn jest martwy na tym hostingu, czy tylko
 * zawodzi jeden krok. Bez samotestu (atrapa w testach, runtime bez
 * `caches.open`, poza Workers) wartość jest bajt w bajt dawnym napisem.
 */
function withL2SelfTest(serverTiming: string): string {
  const label = l2SelfTestLabel();
  if (!label) return serverTiming;
  const failure = label === "off" ? l2SelfTestFailure() : null;
  const failed = failure ? `, nes-l2-fail;desc="${failure}"` : "";
  return `${serverTiming}, nes-l2;desc="${label}"${failed}`;
}

/**
 * Odtworzenie wpisu z magazynu. `layer` mówi, SKĄD wpis przyszedł w TYM
 * żądaniu: z pamięci izolatu (`L1`) czy z kolonii (`L2`, świeży izolat).
 * Wpis L2 zasiewa L1, więc kolejne trafienie tego samego izolatu jest już L1 -
 * i tak ma być: warstwa opisuje koszt bieżącego żądania, nie historię wpisu.
 * Nagłówek budujemy na świeżo przy każdym odtworzeniu (wpisy nie utrwalają
 * Server-Timing), więc nowa metryka nie może wrócić „stara" z cache'a.
 */
function replay(
  entry: DocumentCacheEntry,
  status: NesCacheStatus,
  now: number,
  path: string,
  phases: readonly SsrPhaseTiming[],
  layer: Exclude<NesCacheLayer, "render">,
): Response {
  const ageS = Math.max(0, Math.round((now - entry.storedAt) / 1000));
  recordDecision({
    at: new Date(now).toISOString(),
    path,
    status,
    ageS,
    cacheControl: entry.cacheControl,
  });
  const headers = new Headers({
    "content-type": entry.contentType,
    "cache-control": entry.cacheControl,
    [NES_CACHE_HEADER]: status,
    [NES_CACHE_AGE_HEADER]: String(Math.max(0, Math.round((now - entry.storedAt) / 1000))),
    "server-timing": withL2SelfTest(
      buildServerTimingValue(status, undefined, undefined, now - entry.storedAt, phases, layer),
    ),
  });
  if (entry.contentLanguage) headers.set("content-language", entry.contentLanguage);
  // Hinty preload (obraz LCP, fonty) wracają na odpowiedź także z cache'a -
  // HIT/STALE to główna ścieżka czytelników i główny beneficjent Early Hints.
  if (entry.link) headers.set("link", entry.link);
  // Kopia bufora: Response może zostać skonsumowane/transferowane przez runtime,
  // a wpis musi pozostać nienaruszony dla kolejnych trafień.
  return new Response(entry.body.slice(), { status: 200, headers });
}

/** Wpis L1 zbudowany z wpisu L2 (odczyt z kolonii zasiewa pamięć izolatu). */
function entryFromL2(l2Entry: L2DocumentEntry): DocumentCacheEntry {
  return {
    body: l2Entry.body,
    bytes: l2Entry.body.byteLength,
    contentType: l2Entry.contentType,
    cacheControl: l2Entry.cacheControl,
    contentLanguage: l2Entry.contentLanguage,
    link: l2Entry.link,
    storedAt: l2Entry.storedAt,
    freshMs: l2Entry.freshMs,
    swrMs: l2Entry.swrMs,
  };
}

interface RenderTiming {
  renderMs: number;
  db: SsrDbTiming | null;
  /** Fazy zmierzone poza renderem (routing krawędziowy) - patrz `readPhasesSafe`. */
  phases?: readonly SsrPhaseTiming[];
}

function withCacheStatus(
  response: Response,
  status: NesCacheStatus,
  timing?: RenderTiming,
): Response {
  const headers = new Headers(response.headers);
  headers.set(NES_CACHE_HEADER, status);
  // Ta funkcja dekoruje wyłącznie odpowiedź świeżego renderu (MISS), więc
  // poziomem jest zawsze `render` - także gdy w magazynie leżał wpis STALE,
  // a czytelnik bez drivera rewalidacji zapłacił render synchronicznie.
  headers.set(
    "server-timing",
    withL2SelfTest(
      buildServerTimingValue(
        status,
        timing?.renderMs,
        timing?.db,
        undefined,
        timing?.phases,
        "render",
      ),
    ),
  );
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Zbiera kopię strumienia renderu do bufora (z twardym limitem rozmiaru).
 * Zwraca null, gdy dokument przekroczy limit - wtedy po prostu nie cache'ujemy.
 */
async function collectStream(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<Uint8Array | "oversize" | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        received += value.byteLength;
        if (received > maxBytes) {
          // Rozróżniamy odrzut rozmiarowy od błędu strumienia: za duży
          // dokument to sygnał operacyjny (trasa wypada z cache'a NA STAŁE),
          // a nie chwilowy zgrzyt sieci - wołający zlicza go osobno.
          await reader.cancel();
          return "oversize";
        }
        chunks.push(value);
      }
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Zapis odroczony do warstwy ZA egzekutorem middleware (patrz
 * `applyDeferredDocumentStore`). Klucz: TOŻSAMOŚĆ strumienia body - dokładnie
 * ta sama tożsamość, którą egzekutor TanStack Start śledzi między kopertą SSR
 * a finalną odpowiedzią. WeakMap = zero wycieków: nieodebrany wpis znika
 * razem ze strumieniem.
 */
interface DeferredDocumentStore {
  request: Request;
  host: string | null;
  key: string;
  contentType: string;
  cacheControl: string;
  contentLanguage: string | null;
  storedAt: number;
  freshMs: number;
  swrMs: number;
  /** Wpis pierścienia tego MISS-a - degradacja odkryta później dopisuje się do niego. */
  decision: DocumentCacheDecision;
}

const deferredStores = new WeakMap<ReadableStream<Uint8Array>, DeferredDocumentStore>();

/**
 * Render przeszedł - dekorujemy odpowiedź nagłówkami MISS i - jeśli polityka
 * pozwala - REJESTRUJEMY odroczony zapis do L1/L2 pod tożsamością strumienia
 * body. Świadomie NIE tee-ujemy tutaj.
 *
 * INCYDENT 2026-07-30 ("operator płatności widzi offline", każda strona ~61 s): egzekutor
 * request-middleware TanStack Start przekazuje streamowaną odpowiedź SSR jako
 * kopertę `{ response, serverSsrCleanup: "stream", dispose }` i po przejściu
 * łańcucha porównuje TOŻSAMOŚĆ `response.body` z ciałem koperty. `tee()`
 * w środku middleware podmieniał body (`toClient`), więc egzekutor uznawał
 * odpowiedź za "podmienioną" i wołał `dispose()` -> `serverSsr.cleanup()`
 * W TRAKCIE streamowania. Przedwczesny cleanup tłumi sygnał końca serializacji
 * seroval (guard `cleanupStarted`), `transformStreamWithRouter` czeka na niego
 * do twardego limitu 60 s i ubija strumień błędem - stąd ~61 s na KAŻDYM
 * renderze dokumentu. Tee wykonuje się teraz w src/server.ts, poza zasięgiem
 * porównania tożsamości (`applyDeferredDocumentStore`). Od TanStack Start 1.169
 * (`start-server-core` 1.169.43; jeszcze nie 1.169.17) egzekutor dziedziczy
 * własność ciała, które jest już czytane (tee, pipe -
 * `inheritsResponseOwnership` w `createStartHandler.ts`), więc ten mechanizm
 * sam by nie wrócił; tee za łańcuchem zostaje, bo dopiero tam widać nagłówki
 * granicy odpowiedzi (`Link`, ostateczny `Cache-Control`).
 *
 * `refreshesEntry`: render odświeża ISTNIEJĄCY wpis (odświeżenie w tle albo
 * synchroniczny render po STALE bez drivera). Wtedy ostateczne 404/410/3xx
 * usuwa wpis (`evictGoneDocument`). Zwykły MISS niczego nie usuwa - wpisu
 * nie było, a 404 skanerów nie może kosztować operacji na Cache API.
 */
function decorateMissAndDeferStore(
  request: Request,
  host: string | null,
  key: string,
  path: string,
  response: Response,
  now: number,
  timing?: RenderTiming,
  refreshesEntry = false,
): Response {
  const evicted = refreshesEntry && isFinalGoneResponse(response);
  if (evicted) evictGoneDocument(host, key);
  const contentType = response.headers.get("content-type");
  const policy = documentStorePolicy(
    response.status,
    contentType,
    response.headers.get("cache-control"),
  );
  // Pełny (200) dokument HTML, którego polityka NIE wpuszcza do magazynu, to
  // zdegradowany render (`no-store` z loadera): czytelnik dostał go już
  // z pełnym kosztem, a bez odświeżenia w tle następny zapłaci to samo.
  const degraded =
    !policy.store && response.status === 200 && contentType?.includes("text/html") === true;
  const degradedRevalidation = degraded
    ? scheduleDegradedRevalidation(request, key, now)
    : undefined;
  const decision: DocumentCacheDecision = {
    at: new Date(now).toISOString(),
    path,
    status: "MISS",
    ...(timing?.renderMs === undefined ? {} : { renderMs: timing.renderMs }),
    cacheControl: response.headers.get("cache-control") ?? undefined,
    ...(degradedRevalidation ? { degradedRevalidation } : {}),
    ...(degraded ? { degradedAt: "loader" as const } : {}),
    ...(evicted ? { evicted: true as const } : {}),
  };
  recordDecision(decision);
  if (policy.store && response.body) {
    deferredStores.set(response.body, {
      request,
      host,
      key,
      contentType: response.headers.get("content-type") ?? "text/html; charset=utf-8",
      cacheControl: response.headers.get("cache-control") ?? "",
      contentLanguage: response.headers.get("content-language"),
      storedAt: now,
      freshMs: policy.freshMs,
      swrMs: policy.swrMs,
      decision,
    });
  }
  return withCacheStatus(response, "MISS", timing);
}

/**
 * Degradacja odkryta PO decyzji middleware (granica handlera albo strumień):
 * odświeżenie w tle jak w `decorateMissAndDeferStore` (ten sam limit prób per
 * klucz) i dopisanie etapu do wpisu pierścienia tego MISS-a (R7c) - karta
 * /admin/performance nie pokazuje go już jako czystego.
 */
function markLateDegradation(record: DeferredDocumentStore, stage: LateDegradationStage): void {
  const degradedRevalidation = scheduleDegradedRevalidation(record.request, record.key, Date.now());
  record.decision.degradedAt = stage;
  if (degradedRevalidation) record.decision.degradedRevalidation = degradedRevalidation;
}

/**
 * Druga połowa zapisu MISS, wołana z `src/server.ts` PO wyjściu odpowiedzi
 * z egzekutora middleware (tam tożsamość body już nie podlega kontroli
 * frameworka): tee strumienia, czytelnik dostaje streaming bez zmian, kopia
 * zbiera się do L1 i L2 pod `ctx.waitUntil`. Kolejne przebudowy Response
 * w łańcuchu middleware zachowują ten sam obiekt strumienia, więc rejestracja
 * z wnętrza middleware jest tu widoczna 1:1.
 */
export function applyDeferredDocumentStore(
  response: Response,
  /**
   * Przejęcie własności zapisu przez wołającego. Domyślnie zapis jedzie pod
   * `ctx.waitUntil` i nikt na niego nie czeka (ścieżka czytelnika). Driver
   * rewalidacji w tle podstawia tu własny kolektor, bo MUSI wiedzieć, kiedy
   * odświeżony wpis realnie wylądował w magazynie - inaczej zwolniłby
   * single-flight zanim cokolwiek się zapisało.
   */
  onStore?: (work: Promise<boolean>) => void,
  /**
   * Wynik decyzji zapisu dla telemetrii (recenzja P0.4, MAJOR 2): linia logu
   * dokumentu w `src/server.ts` ma mówić, co magazyn NAPRAWDĘ zrobił, a nie
   * tylko, co obiecywały nagłówki w chwili wysłania. Wołane DOKŁADNIE RAZ
   * i SYNCHRONICZNIE w chwili decyzji: `degraded` jeszcze w tym wywołaniu
   * (granica handlera), reszta po zebraniu kopii, a `stored` PRZED `setEntry` -
   * linia rewalidacji w tle jest więc w logu, zanim odświeżony wpis da się
   * podać jako HIT (kontrakt z harnessem pomiaru: `rewarmDocument`
   * + `logCursor` w scripts/performance/artifactServer.ts). Niewołane, gdy
   * odpowiedź nie była zarejestrowana do zapisu. Wyjątek z telemetrii jest
   * połykany - nie może zmienić decyzji ani zerwać zapisu. Przy `degraded`
   * drugi argument mówi, NA KTÓRYM etapie zapadła degradacja (`handler` albo
   * `stream`; R7c w linii logu dokumentu).
   */
  onOutcome?: (outcome: DocumentStoreOutcome, degradedAt?: LateDegradationStage) => void,
): Response {
  if (!response.body) return response;
  const record = deferredStores.get(response.body);
  if (!record) return response;
  deferredStores.delete(response.body);

  const decide = (outcome: DocumentStoreOutcome, degradedAt?: LateDegradationStage): void => {
    try {
      if (degradedAt) onOutcome?.(outcome, degradedAt);
      else onOutcome?.(outcome);
    } catch {
      /* telemetria nie może zmienić losu zapisu */
    }
  };

  // A later middleware, the response boundary (`fetchWithFrameworkPreloads`
  // applying the route directive) or a Suspense boundary may tighten cache
  // policy after the write was registered. Recheck at BOTH points: before
  // teeing and after the document has finished streaming.
  const canStillStore = () => {
    const directive = readRouteCacheDirective(record.request);
    return (
      documentStorePolicy(
        response.status,
        response.headers.get("content-type"),
        response.headers.get("cache-control"),
      ).store &&
      (!directive || documentStorePolicy(response.status, record.contentType, directive).store)
    );
  };
  if (!canStillStore()) {
    // Degradacja, która dotarła do odpowiedzi dopiero na granicy handlera:
    // ten MISS też nie zasieje magazynu, więc dostaje to samo odświeżenie w tle
    // co gałąź w `decorateMissAndDeferStore` (ten sam limit prób per klucz).
    markLateDegradation(record, "handler");
    decide("degraded", "handler");
    const headers = new Headers(response.headers);
    headers.set("cache-control", "private, no-store");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  // Nagłówek `Link` czytamy TUTAJ, nie w middleware: hinty loaderów żyją
  // w akumulatorze per żądanie (`appendLinkHeader`), a na odpowiedź nakłada je
  // dopiero granica odpowiedzi (`fetchWithFrameworkPreloads`) - czyli ZA całym
  // łańcuchem middleware. Wewnątrz decorateMissAndDeferStore `headers.get("link")`
  // jest więc null (cache-control przeżywa tylko dlatego, że
  // defaultCacheControlMiddleware dopisuje go wprost na Response w środku
  // łańcucha). Ta funkcja działa w src/server.ts ZA granicą, więc widzi DOKŁADNIE
  // ten `Link`, który dostał czytelnik MISS-a - także po przycięciu dokumentu
  // `lcp` (P2.1: bez `modulepreload`). Bez odwrotu do wartości z łańcucha: wpis
  // nie może przywracać tego, co granica świadomie zdjęła, bo każdy HIT
  // odtwarzałby to dalej.
  const link = response.headers.get("link");
  const [toClient, toCache] = response.body.tee();
  const work = collectStream(toCache, DOCUMENT_CACHE_MAX_ENTRY_BYTES).then(async (body) => {
    if (body === "oversize") {
      // GŁOŚNO, nie po cichu: dokument za duży na wpis oznacza, że ta trasa
      // NIGDY nie trafi do cache'a i każdy czytelnik płaci pełny render SSR.
      // Do 2026-08-18 dokładnie tak (bez śladu w logach i licznikach) strona
      // główna wypadała z NES Edge Cache - patrz komentarz przy
      // DOCUMENT_CACHE_MAX_ENTRY_BYTES.
      stats.oversize += 1;
      console.warn(
        `[nes-edge-cache] dokument > ${DOCUMENT_CACHE_MAX_ENTRY_BYTES} B nie wchodzi do cache: ${record.key}`,
      );
      decide("oversize");
      return false;
    }
    if (!body) {
      decide("failed");
      return false;
    }
    if (!canStillStore()) {
      // Degradacja odkryta W TRAKCIE strumieniowania (np. chrome, którego
      // `warm()` padło po flushu shella) - dokument poszedł do czytelnika, ale
      // nie wchodzi do cache'a. Tło ma szansę oddać czysty; limit prób jak wyżej.
      markLateDegradation(record, "stream");
      decide("degraded", "stream");
      return false;
    }
    // WERDYKT KOMPLETNOŚCI NA KOŃCU STRUMIENIA (fala 3, P3.6b, R2b). Loader
    // trasy rejestruje predykat (`registerDocumentCompletenessCheck`), bo jego
    // własny werdykt zapadał ~600 ms po starcie i nie widział sekcji
    // dostrumieniowanych później: odrzucał dokumenty kompletne (klasa B2
    // diagnozy). Tu dokument jest już CAŁY. `false` = degradacja etapu
    // `stream` z tym samym odświeżeniem w tle co wyżej, a etykiety odstępstw
    // idą do linii logu (`degradedBy`). Trasa bez predykatu = kompletna.
    const completeness = readDocumentCompleteness(record.request);
    if (!completeness.complete) {
      for (const reason of completeness.reasons) noteDocumentDegradation(reason, record.request);
      markLateDegradation(record, "stream");
      decide("degraded", "stream");
      return false;
    }
    // ŚWIEŻOŚĆ Z DYREKTYWY KOŃCOWEJ (P3.6b, R2b): rekord niesie politykę
    // z chwili rejestracji w middleware, a trasa mogła ją W TRAKCIE
    // strumieniowania zawęzić (np. chrome dostrumieniowany po flushu: 30 s
    // zamiast 900 s). Wpis dostaje świeżość i nagłówek z węższej z obu - inaczej
    // dokument „krótki" żyłby w magazynie pełne 3 min świeżości i dobę STALE.
    const directive = readRouteCacheDirective(record.request);
    const cacheControl = directive
      ? narrowestCacheControl(record.cacheControl, directive)
      : record.cacheControl;
    const finalPolicy = documentStorePolicy(response.status, record.contentType, cacheControl);
    const entry: DocumentCacheEntry = {
      body,
      bytes: body.byteLength,
      contentType: record.contentType,
      cacheControl,
      contentLanguage: record.contentLanguage,
      link,
      storedAt: record.storedAt,
      freshMs: Math.min(record.freshMs, finalPolicy.freshMs),
      swrMs: Math.min(record.swrMs, finalPolicy.swrMs),
    };
    // Decyzja zgłaszana PRZED `setEntry`: od `setEntry` wpis jest HIT-em
    // (patrz `onOutcome` wyżej).
    decide("stored");
    setEntry(record.key, entry);
    // Czysty dokument wylądował - licznik prób po degradacji tego klucza jest
    // bez znaczenia (następna degradacja zaczyna świeże okno).
    degradedAttempts.delete(record.key);
    await l2Put(record.host, record.key, entry);
    return true;
  });
  if (onStore) onStore(work);
  else runAfterResponse(work);

  return new Response(toClient, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/**
 * Rdzeń mechanizmu, wydzielony z middleware dla testowalności: pełny cykl
 * BYPASS / HIT / STALE (single-flight) / MISS dla jednego żądania, z L2 jako
 * drugą szansą przed pełnym renderem. Generyk po wyniku `next()` zachowuje typ
 * frameworkowego łańcucha middleware (wynik nie-Response przepływa nietknięty).
 */
export async function handleDocumentRequest<T>(
  request: Request,
  next: () => T | Promise<T>,
): Promise<T | Response> {
  if (!cacheEnabled()) return next();

  // Zaufany (zwalidowany vs tenants.domain) host - klucz cache prefiksowany
  // hostem nie może przyjmować kardynalności wybieranej przez atakującego
  // spreparowanym X-Forwarded-Host, a wpisy tenanta nie mogą być zasiewane
  // renderem wykonanym pod cudzym hostem (poisoning między tenantami).
  // Decyzja BYPASS nie zależy od hosta (host jest wyłącznie zakresem klucza),
  // więc zapada PRZED walidacją hosta: ścieżki spoza cache'u dokumentów (media,
  // API, panel) nie płacą odczytu katalogu tenantów, którego nie używają - na
  // zimnym izolacie to pełny round-trip service-role przed odpowiedzią.
  const path = safePathname(request.url);
  const preliminary = planDocumentCache(request, null);
  const host = preliminary.kind === "bypass" ? null : await trustedPublicHost(request);
  const plan = preliminary.kind === "bypass" ? preliminary : planDocumentCache(request, host);
  if (plan.kind === "bypass") {
    if (plan.reason !== "method") {
      stats.bypass += 1;
      recordDecision({ at: new Date().toISOString(), path, status: "BYPASS" });
    }
    // BYPASS TEŻ DOSTAJE POMIAR, i to nie jest symetria dla symetrii.
    //
    // Deny-lista NES Edge Cache obejmuje `/admin` - czyli dokładnie tę
    // powierzchnię, której TTFB (3,15 s) był jednym ze zgłoszonych defektów.
    // Gdyby faza `edge-routing` wypadała na gałęzi BYPASS, telemetria byłaby
    // ślepa tam, gdzie postawiono pytanie: odpowiedzi z `/admin`, `/profile`,
    // `/checkout` i całego `/api` nie niosłyby ani jednej liczby o odcinku
    // przed routerem. Koszt to odczyt WeakMapy po module już wczytanym.
    const result = await next();
    const bypassed = getMiddlewareResponse(result);
    if (!bypassed) return result;
    const phasesOnBypass = await readPhasesSafe(request);
    if (phasesOnBypass.length === 0) return result;
    const headers = new Headers(bypassed.headers);
    headers.set(
      "server-timing",
      buildServerTimingValue("BYPASS", undefined, undefined, undefined, phasesOnBypass),
    );
    return withMiddlewareResponse(
      result,
      new Response(bypassed.body, {
        status: bypassed.status,
        statusText: bypassed.statusText,
        headers,
      }),
    );
  }

  // Fazy sprzed tego middleware są w tym punkcie JUŻ ZAMKNIĘTE: routing
  // krawędziowy (`edge-routing`) biegnie w `redirectMiddleware`, czyli cztery
  // pozycje wyżej w łańcuchu. Ten odczyt obsługuje gałęzie, które NIE
  // renderują (HIT i STALE z L1/L2); gałąź renderu czyta fazy PONOWNIE, już
  // po `next()`, żeby przyszły pomiar wykonany w trakcie renderu też trafił
  // do nagłówka zamiast wypaść po cichu.
  const phases = await readPhasesSafe(request);

  /** next() z pomiarem czasu renderu + kosztu bazy (Server-Timing). */
  const renderWithTiming = async (): Promise<{ result: T; timing: RenderTiming }> => {
    const startedAt = Date.now();
    const result = await next();
    return {
      result,
      timing: {
        renderMs: Date.now() - startedAt,
        db: await readDbTimingSafe(request),
        phases: await readPhasesSafe(request),
      },
    };
  };

  // Odświeżenie w tle wystawione przez ten izolat: pomija serwowanie z cache'a
  // (inaczej odczytałoby własny nieświeży wpis i nic by nie odświeżyło) i idzie
  // prosto do renderu, którego wynik zapisze `decorateMissAndDeferStore` -
  // albo, gdy render da ostateczne 404/410/3xx, usunie wpis z L1 i L2.
  // Żadnej kolejnej rewalidacji stąd nie planujemy - rekurencja jest wykluczona.
  const revalidation = isRevalidationRequest(request);

  const now = Date.now();
  const entry = revalidation ? undefined : store.get(plan.key);
  if (entry) {
    const age = now - entry.storedAt;
    if (age < entry.freshMs) {
      stats.hits += 1;
      touchEntry(plan.key, entry);
      return replay(entry, "HIT", now, path, phases, "L1");
    }
    if (age < entry.freshMs + entry.swrMs) {
      // Właściwe stale-while-revalidate: czytelnik NIGDY nie płaci renderu,
      // dopóki mamy co podać. Render biegnie za odpowiedzią (`ctx.waitUntil`).
      if (documentRevalidator) {
        scheduleRevalidation(request, plan.key);
        stats.stale += 1;
        return replay(entry, "STALE", now, path, phases, "L1");
      }
      // Bez zarejestrowanego drivera (suita jednostkowa, obce entry) zostaje
      // zachowanie sprzed zmiany: jedno żądanie płaci rewalidację synchronicznie.
      if (revalidating.has(plan.key)) {
        stats.stale += 1;
        return replay(entry, "STALE", now, path, phases, "L1");
      }
      revalidating.add(plan.key);
      try {
        const { result, timing } = await renderWithTiming();
        const rendered = getMiddlewareResponse(result);
        if (rendered) {
          return withMiddlewareResponse(
            result,
            decorateMissAndDeferStore(
              request,
              host,
              plan.key,
              path,
              rendered,
              Date.now(),
              timing,
              true,
            ),
          );
        }
        return result;
      } catch {
        // Render się wywalił - nieświeży dokument jest lepszy niż 500.
        stats.stale += 1;
        return replay(entry, "STALE", now, path, phases, "L1");
      } finally {
        revalidating.delete(plan.key);
      }
    }
    // Poza oknem SWR - wpis jest martwy, zwolnij bajty od razu.
    store.delete(plan.key);
    totalBytes -= entry.bytes;
  }

  // L1 pusty: zanim zapłacimy pełny render, sprawdź wpis kolonii (L2).
  const l2Entry = revalidation ? null : await l2Match(host, plan.key);
  if (l2Entry) {
    const l2Age = now - l2Entry.storedAt;
    if (l2Age < l2Entry.freshMs) {
      const seeded = entryFromL2(l2Entry);
      setEntry(plan.key, seeded);
      stats.hits += 1;
      recordL2Serve("HIT");
      return replay(seeded, "HIT", now, path, phases, "L2");
    }
    if (l2Age < l2Entry.freshMs + l2Entry.swrMs) {
      const staleEntry = entryFromL2(l2Entry);
      // Wpis kolonii też zasiewa L1: kolejne żądania tego izolatu odpowiadają
      // z pamięci, zamiast wracać po ten sam nieświeży dokument do Cache API.
      setEntry(plan.key, staleEntry);
      if (documentRevalidator) {
        scheduleRevalidation(request, plan.key);
        stats.stale += 1;
        recordL2Serve("STALE");
        return replay(staleEntry, "STALE", now, path, phases, "L2");
      }
      if (revalidating.has(plan.key)) {
        stats.stale += 1;
        recordL2Serve("STALE");
        return replay(staleEntry, "STALE", now, path, phases, "L2");
      }
      revalidating.add(plan.key);
      try {
        const { result, timing } = await renderWithTiming();
        const rendered = getMiddlewareResponse(result);
        if (rendered) {
          return withMiddlewareResponse(
            result,
            decorateMissAndDeferStore(
              request,
              host,
              plan.key,
              path,
              rendered,
              Date.now(),
              timing,
              true,
            ),
          );
        }
        return result;
      } catch {
        stats.stale += 1;
        recordL2Serve("STALE");
        return replay(staleEntry, "STALE", now, path, phases, "L2");
      } finally {
        revalidating.delete(plan.key);
      }
    }
    // Wpis L2 poza oknem SWR: ignoruj (wygaśnie własnym TTL-em Cache API).
  }

  // Odświeżenie w tle NIE jest chybieniem: czytelnik dostał już dokument
  // z cache'a, a ten render jest jego konsekwencją, nie kosztem wizyty.
  // Doliczanie go do `misses` zaniżałoby współczynnik trafień na karcie
  // /admin/performance o jeden render na każde serwowanie STALE. Renders
  // trafiają za to do pierścienia decyzji (renderMs) i do `revalidations`.
  if (!revalidation) stats.misses += 1;
  const { result, timing } = await renderWithTiming();
  const rendered = getMiddlewareResponse(result);
  if (rendered) {
    return withMiddlewareResponse(
      result,
      decorateMissAndDeferStore(
        request,
        host,
        plan.key,
        path,
        rendered,
        Date.now(),
        timing,
        revalidation,
      ),
    );
  }
  return result;
}

/** Middleware do `requestMiddleware` w `src/start.ts` (najbliżej routera). */
export const documentCacheMiddleware = createMiddleware().server(async ({ request, next }) =>
  handleDocumentRequest(request, next),
);

/**
 * Purge wpisów danego hosta (tenant) albo całego magazynu. Wołane po mutacjach
 * treści (publish/update/delete) i z karty admina; zwraca liczbę usuniętych
 * wpisów L1. Warstwa L2 jest unieważniana bumpem wersji (host albo globalnym)
 * pod `ctx.waitUntil` - natychmiast dla całej kolonii, bez iterowania kluczy.
 * Razem z dokumentami znikają odczyty treści, z których by się odbudowały.
 */
export function purgeDocumentCache(host?: string | null): number {
  let removed = 0;
  if (host) {
    const prefix = `${host}::`;
    for (const [key, entry] of store) {
      if (key.startsWith(prefix)) {
        store.delete(key);
        totalBytes -= entry.bytes;
        removed += 1;
      }
    }
  } else {
    removed = store.size;
    store.clear();
    totalBytes = 0;
  }
  runAfterResponse(bumpL2Version(host ?? null));
  invalidateEdgeTtlContent(host ?? null);
  if (removed > 0) stats.purges += 1;
  return removed;
}

/**
 * Purge SELEKTYWNY: wyłącznie dokumenty pod podanymi ścieżkami (oba warianty
 * językowe, `documentPathVariants`), w L1 razem z wariantami z query
 * (`?page=N`), w L2 przez `cache.delete` pod bieżącą wersją - BEZ bumpu
 * wersji hosta. Publikacja wpisu nie chłodzi już całej kolonii: wszystko poza
 * zmienionymi ścieżkami zostaje HIT-em (audyt CWV 2026-09-20, F12 / plan 1.5).
 *
 * Granice spójności (świadome, "poprawność ważniejsza niż hit-rate" -
 * wołający, który ich nie akceptuje, zostaje przy `purgeDocumentCache`):
 *   - L2 nie listuje kluczy, więc warianty `?page=N` w Cache API dogania okno
 *     świeżości (<= 3 min), dokładnie jak inne kolonie po bumpie;
 *   - dokumenty zależne pośrednio (archiwa taksonomii, autor, "powiązane"
 *     w innych wpisach, ticker w chrome) nie są tu znane - wołający podaje
 *     te, które zna (`postDocumentPaths`), resztę dogania okno świeżości.
 * Zwraca liczbę usuniętych wpisów L1.
 */
export function purgeDocumentPaths(host: string | null, paths: readonly string[]): number {
  const variants = documentPathVariants(paths);
  if (variants.length === 0) return 0;
  const scope = host ?? "no-host";
  // Dokument wyrzucony, ale odbudowany z ciepłego odczytu treści, byłby tym
  // samym nieaktualnym dokumentem ze świeżym znacznikiem czasu.
  invalidateEdgeTtlContent(scope);
  let removed = 0;
  for (const variant of variants) {
    const exact = `${scope}::${variant}`;
    const withQuery = `${exact}?`;
    for (const [key, entry] of store) {
      if (key === exact || key.startsWith(withQuery)) {
        store.delete(key);
        totalBytes -= entry.bytes;
        removed += 1;
      }
    }
    runAfterResponse(l2Delete(host, exact));
  }
  if (removed > 0) stats.purges += 1;
  return removed;
}

/**
 * Purge selektywny dla tenanta BIEŻĄCEGO żądania. Bez hosta (praca w tle poza
 * żądaniem) nie ma jak zaadresować kluczy tenanta, więc degraduje do purge'a
 * CAŁEGO magazynu - ta sama doktryna co `purgeDocumentCacheForCurrentHost`:
 * wolimy wychłodzić cache niż serwować nieświeżą publikację. Nigdy nie rzuca.
 */
export async function purgeDocumentPathsForCurrentHost(paths: readonly string[]): Promise<number> {
  try {
    const host = await currentTenantHost();
    if (!host) return purgeDocumentCache(null);
    return purgeDocumentPaths(host, paths);
  } catch {
    return 0;
  }
}

/**
 * Purge dokumentów tenanta BIEŻĄCEGO żądania (host z kontekstu request-scope).
 * Fire-and-forget z perspektywy mutacji treści: nigdy nie rzuca, a brak hosta
 * (praca w tle poza żądaniem) degraduje do purge'a całego magazynu - wolimy
 * niepotrzebnie wychłodzić cache niż serwować nieświeżą publikację.
 */
export async function purgeDocumentCacheForCurrentHost(): Promise<number> {
  try {
    const host = await currentTenantHost();
    return purgeDocumentCache(host);
  } catch {
    return 0;
  }
}

function safePathname(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

/** Migawka do karty "NES Edge Cache" w /admin/performance. */
export function getDocumentCacheSnapshot(): DocumentCacheSnapshot {
  return {
    name: NES_EDGE_CACHE_NAME,
    enabled: cacheEnabled(),
    entries: store.size,
    bytes: totalBytes,
    maxBytes: DOCUMENT_CACHE_MAX_TOTAL_BYTES,
    hits: stats.hits,
    stale: stats.stale,
    misses: stats.misses,
    bypass: stats.bypass,
    stores: stats.stores,
    evictions: stats.evictions,
    purges: stats.purges,
    oversize: stats.oversize,
    revalidations: stats.revalidations,
    revalidationFailures: stats.revalidationFailures,
    degradedRevalidations: stats.degradedRevalidations,
    goneEvictions: stats.goneEvictions,
    startedAt: stats.startedAt,
    l2: l2Stats(),
    recent: [...recentDecisions],
  };
}

/** Wynik sondy: czy dana ścieżka leży w cache'u tej instancji i w jakim stanie. */
export interface DocumentCacheProbe {
  path: string;
  key: string;
  cacheable: boolean;
  /** Powód pominięcia, gdy `cacheable` = false. */
  bypassReason?: string;
  cached: boolean;
  status: NesCacheStatus;
  ageS?: number;
  freshForS?: number;
  bytes?: number;
  cacheControl?: string;
}

/**
 * Sonda "czy ta ścieżka jest w cache'u" - odpowiednik nagłówka `x-nes-cache`,
 * tyle że czytany bezpośrednio z magazynu, więc niewrażliwy na to, co warstwa
 * hostingu robi z nagłówkami odpowiedzi. Nie renderuje niczego i nie rusza
 * liczników.
 */
export async function probeDocumentCache(
  path: string,
  /** Nadpisanie hosta - wyłącznie dla testów; produkcyjnie host bierzemy z żądania. */
  hostOverride?: string | null,
): Promise<DocumentCacheProbe> {
  const host = hostOverride !== undefined ? hostOverride : await currentTenantHost();
  const url = new URL(path, `https://${host ?? "localhost"}`);
  const plan = planDocumentCache(new Request(url, { method: "GET" }), host);
  if (plan.kind === "bypass") {
    return {
      path: url.pathname,
      key: "",
      cacheable: false,
      bypassReason: plan.reason,
      cached: false,
      status: "BYPASS",
    };
  }

  const now = Date.now();
  const entry =
    store.get(plan.key) ??
    (await l2Match(host, plan.key).then((e) => (e ? entryFromL2(e) : undefined)));
  if (!entry) {
    return { path: url.pathname, key: plan.key, cacheable: true, cached: false, status: "MISS" };
  }
  const age = now - entry.storedAt;
  const fresh = age < entry.freshMs;
  const withinSwr = age < entry.freshMs + entry.swrMs;
  return {
    path: url.pathname,
    key: plan.key,
    cacheable: true,
    cached: withinSwr,
    status: fresh ? "HIT" : withinSwr ? "STALE" : "MISS",
    ageS: Math.max(0, Math.round(age / 1000)),
    freshForS: Math.max(0, Math.round((entry.freshMs - age) / 1000)),
    bytes: entry.bytes,
    cacheControl: entry.cacheControl,
  };
}

/** Hak testowy: wyczyść magazyn, liczniki i stan single-flight. */
export function resetDocumentCacheForTests(): void {
  store.clear();
  revalidating.clear();
  totalBytes = 0;
  stats.hits = 0;
  stats.stale = 0;
  stats.misses = 0;
  stats.bypass = 0;
  stats.stores = 0;
  stats.evictions = 0;
  stats.purges = 0;
  stats.oversize = 0;
  stats.revalidations = 0;
  stats.revalidationFailures = 0;
  stats.degradedRevalidations = 0;
  stats.goneEvictions = 0;
  stats.startedAt = new Date().toISOString();
  recentDecisions.length = 0;
  degradedAttempts.clear();
  documentRevalidator = null;
}
