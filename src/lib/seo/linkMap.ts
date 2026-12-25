// Mapa linków wewnętrznych: dokąd prowadzi link z treści i czego nikt nie
// linkuje. Czyste funkcje - dane czyta serwer (`lib/server/linkReport.server.ts`).
//
// „NIE SPRAWDZONO" JEST OSOBNĄ ODPOWIEDZIĄ. Adresu trasy z parametrem
// (`/events/<slug>`) nie da się potwierdzić z samej listy treści, a fałszywy
// alarm uczy redakcję ignorować prawdziwe.
import { stripLangPrefix } from "@/lib/i18n/localePath";
import { CODE_ROUTE_PREFIXES } from "@/lib/routing/codeRoutePrefixes";
import { isCodeRoutePath } from "@/lib/routing/codeRoutes";
import { matchRedirectForPath, type RedirectIndex } from "@/lib/seo/redirects";

const RELATIVE_HOST = "relative.invalid";
const bareHost = (host: string): string => host.toLowerCase().replace(/^www\./, "");

/** Ścieżka bez końcowego ukośnika i bez znaków zakodowanych procentami. */
function cleanPath(pathname: string): string {
  let path = pathname;
  try {
    path = decodeURI(pathname);
  } catch {
    // Uszkodzone kodowanie zostaje takie, jakie jest - i tak nic pod nim nie ma.
  }
  return path.replace(/\/{2,}/g, "/").replace(/(.)\/+$/, "$1");
}

/**
 * Ścieżka linku wewnętrznego bez języka, zapytania i kotwicy; `null` dla linku
 * zewnętrznego, kotwicy na tej samej stronie i adresu, który nie jest stroną.
 * `from` to ścieżka treści, w której link stoi: `<a href="kontakt">` prowadzi
 * w inne miejsce z każdej strony.
 */
export function internalPath(href: string, hosts: readonly string[], from = "/"): string | null {
  const raw = href.trim();
  if (raw === "" || raw.startsWith("#")) return null;
  let url: URL;
  try {
    url = new URL(raw, `https://${RELATIVE_HOST}${from}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = bareHost(url.hostname);
  if (host !== RELATIVE_HOST && !hosts.some((own) => bareHost(own) === host)) return null;
  return cleanPath(stripLangPrefix(url.pathname).pathname);
}

export interface LinkSite {
  /** Ścieżka opublikowanej treści → jej klucz (`post/<id>`). */
  byPath: ReadonlyMap<string, string>;
  /**
   * Ostatni człon starego adresu → dzisiejsza ścieżka. Serwis sam przenosi
   * `/slug-wpisu` i `/dawna-sekcja/slug-wpisu` pod adres wpisu, a stronę
   * główną spod jej sluga na `/`.
   */
  movedBySlug: ReadonlyMap<string, string>;
  redirects: RedirectIndex;
  hosts: readonly string[];
}

export type LinkStatus =
  | "ok"
  /** Działa, ale przez przekierowanie - lepiej podać adres docelowy. */
  | "redirect"
  | "broken"
  /** Adres trasy z parametrem albo pliku: nie wiadomo, czy istnieje. */
  | "unchecked";

export interface ResolvedLink {
  status: LinkStatus;
  /** Klucz treści, do której link dociera; `null`, gdy to nie wpis ani strona. */
  key: string | null;
  /** Adres po przekierowaniu - na niego należy zmienić link. */
  moved: string | null;
}

/** Ta sama kolejność, w której odpowiada serwis: przekierowania, treść, trasy kodu, stare adresy. */
export function resolveLink(path: string, site: LinkSite): ResolvedLink {
  const redirect = matchRedirectForPath(site.redirects, path, "", site.hosts);
  if (redirect) {
    if (redirect.gone) return { status: "broken", key: null, moved: null };
    const target = internalPath(redirect.target, site.hosts);
    // Cel poza serwisem: link działa, tylko okrężną drogą.
    if (target === null) return { status: "redirect", key: null, moved: redirect.target };
    const end = resolveDirect(target, site);
    return end.status === "broken"
      ? end
      : { status: "redirect", key: end.key, moved: end.moved ?? target };
  }
  return resolveDirect(path, site);
}

function resolveDirect(path: string, site: LinkSite): ResolvedLink {
  const key = site.byPath.get(path);
  if (key !== undefined) return { status: "ok", key, moved: null };
  if (path === "/" || isCodeRoutePath(path)) return { status: "ok", key: null, moved: null };
  const segments = path.split("/").filter(Boolean);
  if (segments.length > 1 && CODE_ROUTE_PREFIXES.has(segments[0])) {
    // `/post/<slug>` to stary adres wpisu, więc odpowiedź jest znana.
    if (segments[0] !== "post") return { status: "unchecked", key: null, moved: null };
  }
  const canonical = site.movedBySlug.get(segments[segments.length - 1] ?? "");
  if (canonical !== undefined) {
    return { status: "redirect", key: site.byPath.get(canonical) ?? null, moved: canonical };
  }
  return { status: "broken", key: null, moved: null };
}

export interface ContentLink {
  /** Klucz treści, w której stoi link. */
  source: string;
  lang: "pl" | "en";
  path: string;
  anchor: string;
}

export interface LinkIssue extends ContentLink {
  status: "broken" | "redirect";
  moved: string | null;
}

export interface LinkMap {
  /** Klucz treści → treści, które do niej prowadzą (bez niej samej). */
  inbound: ReadonlyMap<string, ReadonlySet<string>>;
  issues: LinkIssue[];
}

export function buildLinkMap(links: readonly ContentLink[], site: LinkSite): LinkMap {
  const inbound = new Map<string, Set<string>>();
  const issues: LinkIssue[] = [];
  const resolved = new Map<string, ResolvedLink>();
  for (const link of links) {
    let end = resolved.get(link.path);
    if (!end) {
      end = resolveLink(link.path, site);
      resolved.set(link.path, end);
    }
    if (end.key !== null && end.key !== link.source) {
      const sources = inbound.get(end.key) ?? new Set();
      sources.add(link.source);
      inbound.set(end.key, sources);
    }
    if (end.status === "broken" || end.status === "redirect") {
      issues.push({ ...link, status: end.status, moved: end.moved });
    }
  }
  // Najpierw linki, które czytelnika wyprowadzają na stronę błędu.
  issues.sort((a, b) => Number(a.status === "redirect") - Number(b.status === "redirect"));
  return { inbound, issues };
}
