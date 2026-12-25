// Pure redirect-manager core: path normalization, rule matching (exact,
// query-aware and wildcard), chain resolution and CSV import/export. Framework-
// free so the server middleware, the admin UI and the unit tests share one
// implementation and the matching semantics can never drift between layers.
//
// Matching semantics (in priority order):
//   1. exact "path?query" match (WP shortlinks like "/?p=123"),
//   2. exact "path" match,
//   3. longest-prefix wildcard match ("/old-section/*" -> "/new-section/*").
// After the first hit, exact-path chains are followed up to MAX_CHAIN_HOPS so
// stale multi-step redirects still land on the final URL in a single 301.

import { addLangPrefix, PREFIXED_LANGS, stripLangPrefix } from "@/lib/i18n/localePath";

export const REDIRECT_STATUS_CODES = [301, 302, 307, 308, 410] as const;
export type RedirectStatusCode = (typeof REDIRECT_STATUS_CODES)[number];

export function isRedirectStatusCode(value: number): value is RedirectStatusCode {
  return (REDIRECT_STATUS_CODES as readonly number[]).includes(value);
}

export interface RedirectRule {
  id: string;
  /** Normalized source: "/old-path", "/old-path?p=1" or wildcard "/old/*". */
  source_path: string;
  /** Absolute path ("/new"), absolute URL, or wildcard target ("/new/*"). */
  target_path: string;
  status_code: number;
}

export interface RedirectMatch {
  /** Reguła KOŃCOWA łańcucha - to ona wyznacza cel i kod odpowiedzi. */
  rule: RedirectRule;
  /**
   * Reguła WEJŚCIOWA - ta, którą dopasował adres żądania (przy braku
   * łańcucha to ta sama reguła co `rule`). Liczniki trafień w panelu
   * (`hit_count`) idą na nią: odpowiadają na pytanie „czy na TEN stary adres
   * ktoś jeszcze wchodzi", od którego zależy decyzja o usunięciu reguły.
   */
  entryRule: RedirectRule;
  /** Final destination (path + preserved query, or an absolute URL). */
  target: string;
  /** True when the terminal rule is a 410 Gone. */
  gone: boolean;
  statusCode: RedirectStatusCode;
}

/**
 * System surfaces a redirect rule must never shadow.
 *
 * `/media` (2026-10-22): markowy proxy magazynu (`src/routes/media.$.ts`) - obraz
 * LCP strony głównej i każda miniatura. Reguła nie może go przesłonić, a dzięki
 * temu `resolveRedirectForRequest` kończy się PRZED odczytem katalogu tenantów
 * i reguł: na zimnym izolacie (produkcja: każde żądanie) obraz nie płaci już
 * dwóch szeregowych odczytów service-role (edge-routing 0,9-1,1 s zmierzone na
 * /media/... przy TTFB 4,7-5,4 s).
 */
const PROTECTED_PREFIXES: readonly string[] = ["/admin", "/api", "/_", "/media"];

export function isProtectedPath(pathname: string): boolean {
  const p = pathname.toLowerCase();
  return PROTECTED_PREFIXES.some((pre) => p === pre || p.startsWith(`${pre}/`));
}

const WILDCARD_SUFFIX = "/*";

function isWildcardSource(sourcePath: string): boolean {
  return sourcePath.endsWith(WILDCARD_SUFFIX) && sourcePath.length > WILDCARD_SUFFIX.length;
}

/** Lowercase a pathname and drop the trailing slash (except for the root). */
function cleanPathname(pathname: string): string {
  let p = pathname.trim().toLowerCase();
  // A backslash IS a slash to every browser's URL parser (WHATWG, "special"
  // schemes), so "/\evil.example" in a Location header resolves to
  // https://evil.example - an open redirect straight through the allowlist
  // below, which only inspects inputs that LOOK absolute. Folding it into "/"
  // before the duplicate-slash collapse turns that input back into the
  // same-site path it pretends to be ("/evil.example").
  if (p.includes("\\")) p = p.replace(/\\/g, "/");
  if (!p.startsWith("/")) p = `/${p}`;
  p = p.replace(/\/{2,}/g, "/");
  if (p.length > 1 && p.endsWith("/") && !p.endsWith(WILDCARD_SUFFIX)) p = p.slice(0, -1);
  return p || "/";
}

/**
 * Normalize a raw source input (path, path?query, or full URL) into the
 * canonical stored form. Returns null when nothing usable remains. The hash is
 * dropped (never sent to the server), the query is kept verbatim (order
 * matters for WP-style "?p=123" shortlinks), and the pathname is lowercased.
 */
export function normalizeSourcePath(raw: string): string | null {
  let input = raw.trim();
  if (!input) return null;
  // Odwrotny ukośnik zwijamy PRZED `new URL()`, a nie dopiero w
  // `cleanPathname`: parser WHATWG czyta "/\x" jak "//x", czyli adres
  // protokołowo-relatywny z hostem "x" i ścieżką "/" - wiersz CSV
  // `/\stary-wpis,/nowy` (eksporty z Windows i z WP) cicho stawał się regułą
  // dla STRONY GŁÓWNEJ. Zwijamy tylko część przed "?"/"#": zapytanie zostaje
  // dosłowne (dopasowanie "?p=123" jest bajtowe). Ta sama semantyka co dla
  // celów - "\" to "/" w tej samej witrynie.
  const pathEnd = input.search(/[?#]/);
  const head = pathEnd === -1 ? input : input.slice(0, pathEnd);
  const hadBackslash = head.includes("\\");
  if (hadBackslash) input = `${head.replace(/\\/g, "/")}${input.slice(head.length)}`;
  // "//a/b" would parse as a protocol-relative URL (host "a") - collapse the
  // leading slashes so it is treated as the path it was meant to be.
  if (/^\/\//.test(input)) input = `/${input.replace(/^\/+/, "")}`;
  let pathname = input;
  let search = "";
  try {
    const u = new URL(input, "https://x.invalid");
    pathname = u.pathname;
    search = u.search;
  } catch {
    return null;
  }
  const cleaned = cleanPathname(pathname);
  // Wejście zbudowane z samych ukośników, w którym był "\" ("\", "/\", "\\"),
  // to uszkodzona komórka eksportu, a nie świadoma reguła dla "/": reguła
  // strony głównej to najdroższa pomyłka, więc katalog główny przyjmujemy
  // tylko zapisany wprost ("/", "/?p=1", "https://host/").
  if (hadBackslash && cleaned === "/" && !search) return null;
  if (cleaned.includes("*") && !isWildcardSource(cleaned)) return null;
  const normalized = `${cleaned}${search}`;
  return normalized.length > 2048 ? null : normalized;
}

/** Lowercased host with any leading "www." stripped - the allowlist unit. */
function canonicalHost(host: string): string {
  const h = host.trim().toLowerCase();
  return h.startsWith("www.") ? h.slice(4) : h;
}

/**
 * Normalize a target: anything relative becomes an absolute path; wildcard
 * targets keep their "/*" suffix. Absolute URLs are an OPEN-REDIRECT vector
 * (a redirect rule silently forwarding a site's traffic to an arbitrary
 * host), so they are accepted ONLY when `allowedHosts` is provided and the
 * https URL's host is on that allowlist (the installation's own tenant
 * domains; "www." is treated as an alias). Null when empty or unsafe.
 */
export function normalizeTargetPath(raw: string, allowedHosts?: readonly string[]): string | null {
  const input = raw.trim();
  if (!input) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(input)) {
    if (!/^https:\/\//i.test(input)) return null;
    if (!allowedHosts?.length) return null;
    try {
      const url = new URL(input);
      const host = canonicalHost(url.hostname);
      if (!allowedHosts.some((allowed) => canonicalHost(allowed) === host)) return null;
      return url.toString().slice(0, 2048);
    } catch {
      return null;
    }
  }
  const [pathPart, ...queryParts] = input.split("?");
  const search = queryParts.length ? `?${queryParts.join("?")}` : "";
  return `${cleanPathname(pathPart)}${search}`.slice(0, 2048);
}

/** Compiled lookup structure - built once per cache refresh, matched per request. */
export interface RedirectIndex {
  exact: ReadonlyMap<string, RedirectRule>;
  /** Wildcard rules sorted by prefix length, longest first. */
  wildcards: readonly RedirectRule[];
}

export function buildRedirectIndex(rules: readonly RedirectRule[]): RedirectIndex {
  const exact = new Map<string, RedirectRule>();
  const wildcards: RedirectRule[] = [];
  for (const rule of rules) {
    if (isWildcardSource(rule.source_path)) wildcards.push(rule);
    else exact.set(rule.source_path, rule);
  }
  wildcards.sort((a, b) => b.source_path.length - a.source_path.length);
  return { exact, wildcards };
}

function wildcardTarget(rule: RedirectRule, pathname: string): string {
  const prefix = rule.source_path.slice(0, -WILDCARD_SUFFIX.length);
  const remainder = pathname.slice(prefix.length).replace(/^\//, "");
  if (rule.target_path.endsWith(WILDCARD_SUFFIX)) {
    const base = rule.target_path.slice(0, -WILDCARD_SUFFIX.length) || "/";
    if (!remainder) return base;
    // Zwijanie "//" wyłącznie dla ścieżek: w celu absolutnym zjadłoby ukośnik
    // schematu ("https:/host/..."), a przeglądarka czyta to jak ścieżkę.
    if (isAbsoluteUrl(base)) return `${base}/${remainder}`;
    return `${base}/${remainder}`.replace(/\/{2,}/g, "/");
  }
  return rule.target_path;
}

function matchWildcard(
  index: RedirectIndex,
  pathname: string,
): { rule: RedirectRule; target: string } | null {
  for (const rule of index.wildcards) {
    const prefix = rule.source_path.slice(0, -WILDCARD_SUFFIX.length);
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return { rule, target: wildcardTarget(rule, pathname) };
    }
  }
  return null;
}

const MAX_CHAIN_HOPS = 5;

/** Tyle przekierowań z rzędu wykona przeglądarka, zanim pokaże błąd pętli. */
const MAX_BROWSER_REDIRECTS = 20;

function isAbsoluteUrl(target: string): boolean {
  return /^https?:\/\//i.test(target);
}

/** "/a?x=1" -> ["/a", "?x=1"]. */
function splitTarget(target: string): { pathname: string; search: string } {
  const at = target.indexOf("?");
  return at === -1
    ? { pathname: target, search: "" }
    : { pathname: target.slice(0, at), search: target.slice(at) };
}

/**
 * Adres, pod który trafi NASTĘPNE żądanie do tego serwisu, albo `null`, gdy cel
 * prowadzi na inny host. Pełny URL na własnej domenie (`ownHosts`) to wciąż ten
 * sam serwis, więc reguła "/a -> https://nasza-domena/a" też jest pętlą.
 */
function ownLocation(
  target: string,
  ownHosts: readonly string[],
): { pathname: string; search: string } | null {
  if (!isAbsoluteUrl(target)) return splitTarget(target);
  try {
    const url = new URL(target);
    const host = canonicalHost(url.hostname);
    if (!ownHosts.some((own) => canonicalHost(own) === host)) return null;
    return { pathname: url.pathname, search: url.search };
  } catch {
    return null;
  }
}

/** Follow exact-path chains so one visible redirect lands on the final URL. */
function resolveChain(
  index: RedirectIndex,
  first: { rule: RedirectRule; target: string },
): RedirectMatch {
  let rule = first.rule;
  let target = first.target;
  const seen = new Set<string>([rule.source_path]);
  for (let hop = 0; hop < MAX_CHAIN_HOPS; hop++) {
    if (rule.status_code === 410) break;
    if (isAbsoluteUrl(target)) break;
    const nextKey = cleanPathname(target.split("?")[0]);
    if (seen.has(nextKey)) break;
    const next = index.exact.get(nextKey);
    if (!next || isWildcardSource(next.target_path)) break;
    seen.add(nextKey);
    rule = next;
    target = next.target_path;
  }
  const gone = rule.status_code === 410;
  const statusCode: RedirectStatusCode = isRedirectStatusCode(rule.status_code)
    ? rule.status_code
    : 301;
  return { rule, entryRule: first.rule, target, gone, statusCode };
}

/** Reguła, którą trafia adres: zapytanie, ścieżka dokładna, najdłuższy wildcard. */
function firstHit(
  index: RedirectIndex,
  pathname: string,
  search: string,
): { rule: RedirectRule; target: string; queryConsumed: boolean } | null {
  if (search) {
    const withQuery = index.exact.get(`${pathname}${search}`);
    if (withQuery) return { rule: withQuery, target: withQuery.target_path, queryConsumed: true };
  }
  const exact = index.exact.get(pathname);
  if (exact) return { rule: exact, target: exact.target_path, queryConsumed: false };
  const wildcard = matchWildcard(index, pathname);
  return wildcard ? { ...wildcard, queryConsumed: false } : null;
}

/** Odpowiedź na JEDNO żądanie - bez pytania, dokąd zaprowadzi następne. */
function respondOnce(
  index: RedirectIndex,
  rawPathname: string,
  search: string,
): RedirectMatch | null {
  const pathname = cleanPathname(rawPathname);
  if (isProtectedPath(pathname)) return null;
  const hit = firstHit(index, pathname, search);
  if (!hit) return null;

  const resolved = resolveChain(index, hit);
  if (resolved.gone) return resolved;

  let target = resolved.target;
  if (search && !hit.queryConsumed && !target.includes("?")) target = `${target}${search}`;
  // A redirect landing on its own source would loop forever - drop it.
  if (!isAbsoluteUrl(target) && cleanPathname(target.split("?")[0]) === pathname) return null;
  return { ...resolved, target };
}

/** Jak `respondOnce`, z regułami kanonicznymi dla adresów z prefiksem języka. */
function respondOnceForPath(
  index: RedirectIndex,
  rawPathname: string,
  search: string,
): RedirectMatch | null {
  const direct = respondOnce(index, rawPathname, search);
  if (direct) return direct;

  const { lang, pathname: canonical } = stripLangPrefix(rawPathname);
  if (!lang) return null;

  const hit = respondOnce(index, canonical, search);
  if (!hit || hit.gone || isAbsoluteUrl(hit.target)) return hit;

  const next = splitTarget(hit.target);
  const target = `${addLangPrefix(next.pathname, lang)}${next.search}`;
  // Self-redirect after re-prefixing would loop forever.
  if (cleanPathname(splitTarget(target).pathname) === cleanPathname(rawPathname)) return null;
  return { ...hit, target };
}

type Responder = typeof respondOnce;

/**
 * Czy odpowiedź `first` wpuszcza przeglądarkę w pętlę, do której należy adres
 * żądania. Odgrywa kolejne żądania tym samym `respond`, którym serwer na nie
 * odpowie: `resolveChain` zna wyłącznie reguły dokładne, więc para
 * "/a/* -> /b/*" i "/b/* -> /a/*" przechodziła przez niego niezauważona.
 *
 * Powrót na adres żądania to pętla. Powtórka INNEGO adresu nie zatrzymuje tego
 * przekierowania: pętla zaczyna się dalej i odmówi jej tamten adres. Brak końca
 * w `MAX_BROWSER_REDIRECTS` krokach to cel rosnący ("/x/* -> /x/archiwum/*").
 */
function entersLoop(
  index: RedirectIndex,
  respond: Responder,
  rawPathname: string,
  search: string,
  first: RedirectMatch,
  ownHosts: readonly string[],
): boolean {
  const origin = `${cleanPathname(rawPathname)}${search}`;
  const seen = new Set<string>();
  let current: RedirectMatch | null = first;
  for (let hop = 0; hop < MAX_BROWSER_REDIRECTS; hop++) {
    if (!current || current.gone) return false;
    const next = ownLocation(current.target, ownHosts);
    if (!next) return false;
    const key = `${cleanPathname(next.pathname)}${next.search}`;
    if (key === origin) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    current = respond(index, next.pathname, next.search);
  }
  return true;
}

/**
 * Match an incoming request path against the index. `search` is the raw query
 * string ("?a=1" or ""). The original query is preserved on the destination
 * unless the matched target carries its own query or the match consumed it.
 * A rule that would send the browser round a loop is never served.
 */
export function matchRedirect(
  index: RedirectIndex,
  rawPathname: string,
  search = "",
  ownHosts: readonly string[] = [],
): RedirectMatch | null {
  const hit = respondOnce(index, rawPathname, search);
  if (!hit || entersLoop(index, respondOnce, rawPathname, search, hit, ownHosts)) return null;
  return hit;
}

/**
 * Language-aware wrapper around `matchRedirect`.
 *
 * Rules are authored once for the canonical (un-prefixed, PL) path, exactly
 * like the route tree. A request on a language-prefixed URL ("/en/about-us")
 * first tries a literal match (so an operator can still write an /en-specific
 * rule), then falls back to matching the canonical path and re-applies the
 * same language prefix to the relative destination:
 *
 *   "/en/about-us"  --rule "/about-us" -> "/o-nas"--  "/en/o-nas"
 *
 * Without this, every legacy English URL under "/en" stayed a 404 even though
 * its rule existed, and the PL variant silently dropped visitors out of their
 * language.
 */
export function matchRedirectForPath(
  index: RedirectIndex,
  rawPathname: string,
  search = "",
  ownHosts: readonly string[] = [],
): RedirectMatch | null {
  const hit = respondOnceForPath(index, rawPathname, search);
  if (!hit || entersLoop(index, respondOnceForPath, rawPathname, search, hit, ownHosts)) {
    return null;
  }
  return hit;
}

// ---------------------------------------------------------------------------
// Wykrywanie pętli przy zapisie (formularz, przełącznik, import CSV)
// ---------------------------------------------------------------------------

/** Skoki po POJEDYNCZYCH regułach, które przeglądarka zdoła przejść (20 x 5). */
const MAX_RULE_HOPS = MAX_BROWSER_REDIRECTS * MAX_CHAIN_HOPS;

/** Reszta ścieżki pod wildcardem, której nie zna żadna reguła. */
const WILDCARD_PROBE = "~x~";

/** Jeden skok po jednej regule - surowo, bez zwijania łańcucha i odmów. */
function ruleHop(
  index: RedirectIndex,
  rawPathname: string,
  search: string,
): { rule: RedirectRule; target: string } | null {
  const pathname = cleanPathname(rawPathname);
  if (isProtectedPath(pathname)) return null;
  let hit = firstHit(index, pathname, search);
  let target = hit?.target ?? "";
  if (!hit) {
    const { lang, pathname: canonical } = stripLangPrefix(pathname);
    hit = lang ? firstHit(index, cleanPathname(canonical), search) : null;
    if (!hit || !lang) return null;
    const next = splitTarget(hit.target);
    target = isAbsoluteUrl(hit.target)
      ? hit.target
      : `${addLangPrefix(next.pathname, lang)}${next.search}`;
  }
  if (search && !hit.queryConsumed && !target.includes("?")) target = `${target}${search}`;
  return { rule: hit.rule, target };
}

/** Reguły pętli, w którą wpada adres startowy, w kolejności skoków; `null` = łańcuch się kończy. */
function loopFrom(
  index: RedirectIndex,
  start: string,
  ownHosts: readonly string[],
): RedirectRule[] | null {
  let { pathname, search } = splitTarget(start);
  let key = `${cleanPathname(pathname)}${search}`;
  const seen = new Map<string, number>([[key, 0]]);
  const path: RedirectRule[] = [];
  while (path.length < MAX_RULE_HOPS) {
    const hop = ruleHop(index, pathname, search);
    if (!hop || hop.rule.status_code === 410) return null;
    path.push(hop.rule);
    const next = ownLocation(hop.target, ownHosts);
    if (!next) return null;
    ({ pathname, search } = next);
    const nextKey = `${cleanPathname(pathname)}${search}`;
    // Skok w miejscu serwer pomija i podaje stronę, więc "/sekcja/* -> /sekcja"
    // i "/foo -> /en/foo" kończą się tutaj poprawnie.
    if (nextKey === key) return null;
    key = nextKey;
    const at = seen.get(key);
    if (at !== undefined) return [...new Set(path.slice(at))];
    seen.set(key, path.length);
  }
  // Cel rośnie bez końca: pętlą są reguły z ogona, dobieg do niej już nie.
  return [...new Set(path.slice(MAX_RULE_HOPS / 2))];
}

/** Reguła, której każdy adres prowadzi na siebie ("/a -> https://nasza-domena/a"). */
function pointsAtItself(
  index: RedirectIndex,
  start: string,
  ownHosts: readonly string[],
): RedirectRule | null {
  const { pathname, search } = splitTarget(start);
  const hop = ruleHop(index, pathname, search);
  const next = hop && hop.rule.status_code !== 410 ? ownLocation(hop.target, ownHosts) : null;
  if (!hop || !next) return null;
  const same =
    `${cleanPathname(next.pathname)}${next.search}` === `${cleanPathname(pathname)}${search}`;
  return same ? hop.rule : null;
}

/**
 * Wszystkie pętle zestawu reguł. Adresy próbne to źródła samych reguł: reguły
 * przepisują tylko POCZĄTEK ścieżki, więc w każdej pętli jest krok, którego
 * reszta ścieżki nie bierze udziału w dopasowaniu - i ten krok zaczyna się od
 * źródła jednej z reguł.
 */
export function findRedirectLoops(
  rules: readonly RedirectRule[],
  ownHosts: readonly string[] = [],
): RedirectRule[][] {
  const index = buildRedirectIndex(rules);
  const usesLangPrefix = rules.some(
    (rule) => stripLangPrefix(rule.source_path).lang || stripLangPrefix(rule.target_path).lang,
  );
  const prefixes = usesLangPrefix ? ["", ...PREFIXED_LANGS.map((lang) => `/${lang}`)] : [""];
  const loops = new Map<string, RedirectRule[]>();
  const remember = (loop: RedirectRule[]) => {
    const key = loop
      .map((rule) => rule.source_path)
      .sort()
      .join("\n");
    if (!loops.has(key)) loops.set(key, loop);
  };
  for (const rule of rules) {
    if (rule.status_code === 410) continue;
    const source = rule.source_path;
    const prefix = isWildcardSource(source) ? source.slice(0, -WILDCARD_SUFFIX.length) : null;
    const own = prefix === null ? source : `${prefix}/${WILDCARD_PROBE}`;
    const itself = pointsAtItself(index, own, ownHosts);
    if (itself) remember([itself]);
    for (const start of prefix === null ? [own] : [prefix, own]) {
      for (const langPrefix of prefixes) {
        const loop = loopFrom(index, `${langPrefix}${start}`, ownHosts);
        if (loop) remember(loop);
      }
    }
  }
  return [...loops.values()];
}

/** "/a/* -> /b/* -> /a/*" - ślad pętli do komunikatu, od wskazanej reguły. */
export function describeRedirectLoop(loop: readonly RedirectRule[], startSource?: string): string {
  const at = Math.max(
    0,
    loop.findIndex((rule) => rule.source_path === startSource),
  );
  const ordered = [...loop.slice(at), ...loop.slice(0, at)];
  return [...ordered.map((rule) => rule.source_path), ordered.at(-1)?.target_path ?? ""].join(
    " -> ",
  );
}

// ---------------------------------------------------------------------------
// CSV import/export (admin UI + WP migration tooling)
// ---------------------------------------------------------------------------

interface RedirectCsvRow {
  source_path: string;
  target_path: string;
  status_code: RedirectStatusCode;
  note: string | null;
}

interface RedirectCsvIssue {
  line: number;
  reason: "invalid_source" | "invalid_target" | "invalid_status" | "self_redirect" | "loop";
  /** Dla `loop`: ślad pętli ("/a/* -> /b/* -> /a/*"). */
  detail?: string;
}

export type RedirectCsvIssueReason = RedirectCsvIssue["reason"];

export interface RedirectCsvResult {
  rows: RedirectCsvRow[];
  issues: RedirectCsvIssue[];
  /** Numer wiersza pliku, z którego pochodzi reguła o danym źródle. */
  lineOf: ReadonlyMap<string, number>;
}

const CSV_DELIMITERS = [",", ";", "\t"] as const;

/**
 * Separator po pierwszym niepustym wierszu, poza cudzysłowami. Excel z polskimi
 * ustawieniami zapisuje "CSV" ze średnikami, a wtedy każdy wiersz przy samym
 * przecinku byłby jedną kolumną bez celu.
 */
function detectCsvDelimiter(text: string): string {
  const line = (text.split(/\r?\n/).find((l) => l.trim()) ?? "").replace(/"[^"]*"/g, "");
  let best: string = CSV_DELIMITERS[0];
  for (const candidate of CSV_DELIMITERS) {
    if (line.split(candidate).length > line.split(best).length) best = candidate;
  }
  return best;
}

/** Pole w cudzysłowie od `start` (za otwierającym znakiem); `null`, gdy nie ma zamknięcia. */
function readQuotedField(text: string, start: number): { value: string; end: number } | null {
  let value = "";
  for (let i = start; i < text.length; i++) {
    if (text[i] !== '"') value += text[i];
    else if (text[i + 1] === '"') {
      value += '"';
      i++;
    } else return { value, end: i + 1 };
  }
  return null;
}

/**
 * Rekordy CSV z numerem wiersza pliku, od którego się zaczynają. Cudzysłów na
 * początku pola obejmuje też znak końca wiersza - bez tego notatka z dwóch
 * linii, zapisana przez nasz własny eksport, wracała jako urwana reguła
 * i wiersz-śmieć. Niedomknięty cudzysłów zostaje zwykłym znakiem: inaczej jeden
 * taki znak połknąłby resztę pliku.
 */
function parseCsvRecords(text: string): Array<{ line: number; fields: string[] }> {
  const delimiter = detectCsvDelimiter(text);
  const records: Array<{ line: number; fields: string[] }> = [];
  let line = 1;
  let recordLine = 1;
  let fields: string[] = [];
  let current = "";
  const endRecord = () => {
    fields.push(current.trim());
    if (fields.length > 1 || fields[0]) records.push({ line: recordLine, fields });
    fields = [];
    current = "";
  };
  for (let i = 0; i < text.length;) {
    const ch = text[i];
    const quoted = ch === '"' && !current.trim() ? readQuotedField(text, i + 1) : null;
    if (quoted) {
      current = quoted.value;
      line += quoted.value.split("\n").length - 1;
      i = quoted.end;
      continue;
    }
    if (ch === delimiter) {
      fields.push(current.trim());
      current = "";
    } else if (ch === "\n") {
      endRecord();
      line += 1;
      recordLine = line;
    } else {
      current += ch;
    }
    i += 1;
  }
  endRecord();
  return records;
}

/**
 * Parse a "source,target,status,note" CSV (status and note optional; header
 * row detected and skipped). Duplicate sources keep the LAST occurrence so a
 * re-exported file round-trips cleanly. `allowedHosts` gates absolute-URL
 * targets exactly like normalizeTargetPath.
 */
export function parseRedirectsCsv(
  text: string,
  allowedHosts?: readonly string[],
): RedirectCsvResult {
  const rows = new Map<string, RedirectCsvRow>();
  const lineOf = new Map<string, number>();
  const issues: RedirectCsvIssue[] = [];
  for (const { line, fields } of parseCsvRecords(text)) {
    const [rawSource, rawTarget, rawStatus, rawNote] = fields;
    if (line === 1 && /^(source|source_path|from|old)/i.test(rawSource ?? "")) continue;
    const source = normalizeSourcePath(rawSource ?? "");
    if (!source) {
      issues.push({ line, reason: "invalid_source" });
      continue;
    }
    const status = rawStatus ? Number(rawStatus) : 301;
    if (!Number.isInteger(status) || !isRedirectStatusCode(status)) {
      issues.push({ line, reason: "invalid_status" });
      continue;
    }
    const target =
      status === 410
        ? (normalizeTargetPath(rawTarget ?? "", allowedHosts) ?? "/")
        : normalizeTargetPath(rawTarget ?? "", allowedHosts);
    if (!target) {
      issues.push({ line, reason: "invalid_target" });
      continue;
    }
    if (target === source) {
      issues.push({ line, reason: "self_redirect" });
      continue;
    }
    rows.set(source, {
      source_path: source,
      target_path: target,
      status_code: status,
      note: rawNote || null,
    });
    lineOf.set(source, line);
  }
  return { rows: [...rows.values()], issues, lineOf };
}

/**
 * Wiersze importu bez tych, które zamykają pętlę - między sobą albo z regułami,
 * które już działają (`existing`). Z każdej pętli wypada OSTATNI wiersz pliku,
 * który w niej bierze udział: reszta wchodzi, a powód wraca jak każdy inny
 * problem wiersza. Pętle złożone z samych istniejących reguł nie blokują
 * importu. Po usunięciu wiersza wraca reguła, którą miał nadpisać, więc sprawdzenie
 * powtarza się do skutku.
 */
export function dropLoopingCsvRows(
  parsed: RedirectCsvResult,
  existing: readonly RedirectRule[],
  ownHosts: readonly string[] = [],
): RedirectCsvResult {
  const issues = [...parsed.issues];
  let rows = parsed.rows;
  for (;;) {
    const sources = new Set(rows.map((row) => row.source_path));
    const merged = [
      ...existing.filter((rule) => !sources.has(rule.source_path)),
      ...rows.map((row) => ({ ...row, id: row.source_path })),
    ];
    const dropped = new Set<string>();
    for (const loop of findRedirectLoops(merged, ownHosts)) {
      if (loop.some((rule) => dropped.has(rule.source_path))) continue;
      const last = loop
        .filter((rule) => sources.has(rule.source_path))
        .map((rule) => ({ rule, line: parsed.lineOf.get(rule.source_path) ?? 0 }))
        .sort((a, b) => b.line - a.line)[0];
      if (!last) continue;
      dropped.add(last.rule.source_path);
      const detail = describeRedirectLoop(loop, last.rule.source_path);
      issues.push({ line: last.line, reason: "loop", detail });
    }
    if (dropped.size === 0) break;
    rows = rows.filter((row) => !dropped.has(row.source_path));
  }
  issues.sort((a, b) => a.line - b.line);
  return { rows, issues, lineOf: parsed.lineOf };
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function serializeRedirectsCsv(
  rows: readonly {
    source_path: string;
    target_path: string;
    status_code: number;
    note?: string | null;
  }[],
): string {
  const lines = ["source,target,status,note"];
  for (const row of rows) {
    lines.push(
      [
        csvField(row.source_path),
        csvField(row.target_path),
        String(row.status_code),
        csvField(row.note ?? ""),
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
