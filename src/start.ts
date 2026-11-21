import { createStart, createMiddleware, createCsrfMiddleware } from "@tanstack/react-start";

import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { gpcMiddleware } from "@/lib/consent/gpc.server";
import { isLocalizablePath, localizedPath, normalizeLang } from "@/lib/i18n/localePath";
import { langCookieHeaderValue, resolveHomepageLang } from "@/lib/i18n/langNegotiation";
import { maybeLog404, resolveRedirectForRequest } from "@/lib/seo/redirects.server";
import { wordpressFeedLocation } from "@/lib/routing/resolvePublicPath";
import { documentCacheMiddleware } from "@/lib/http/documentCache.server";
import { isPreviewHost, wwwCanonicalRedirectLocation } from "@/lib/http/host";
import { tenantAssertionMiddleware } from "@/lib/http/tenantAssertionCookie.server";
import { planDefaultCacheControl } from "@/lib/http/defaultCacheControl";
import { readCrawlerUnavailable, readRouteCacheDirective } from "@/lib/http/responseHeaders";
import { crawlerUnavailableResponse } from "@/lib/http/crawlerUnavailable";
import { runAfterResponse } from "@/lib/http/waitUntil.server";
import { loadSsrTimingServer } from "@/lib/http/serverOnlyLoaders";
import { renderErrorPage } from "@/lib/error-page";
import { getMiddlewareResponse, withMiddlewareResponse } from "@/lib/http/middlewareResult";

/**
 * Trasy platformowe (`/platform/*` - webhooki e-mail, kolejka, preview szablonów)
 * uwierzytelniają się same (podpis webhooka / klucz API), więc muszą omijać
 * redirecty SEO i kanonizację języka - inaczej dostawca dostaje 301/302 zamiast 200.
 *
 * `/lovable/email/*` to aliasy zgodności na czas przepięcia adresów u dostawcy
 * (PR #168 przeniósł te powierzchnie na `/platform/*`) - muszą omijać dokładnie
 * to samo, inaczej stary adres oddawałby redirect zamiast przekazać żądanie.
 */
function isInternalPlatformPath(pathname: string): boolean {
  return (
    pathname.startsWith("/platform/") ||
    pathname.startsWith("/lovable/email/") ||
    pathname === "/email/unsubscribe"
  );
}

/**
 * Ostatnia linia obrony przed dispatchem routera: łapie synchronowe i
 * asynchronowe rzuty w middleware/loaderach, przepuszcza wyjątki niosące
 * `statusCode`/Response (redirecty, 401/302 rzucane celowo przez framework),
 * a resztę zamienia na przyjazną stronę 500 (bez wycieku stacka do usera;
 * pełny błąd trafia do Server Logs). Nie ingeruje w normalne odpowiedzi.
 * Jej `no-store` zostaje na drucie: granica odpowiedzi
 * (`fetchWithFrameworkPreloads`) nie nadaje dyrektywy loadera odpowiedziom
 * innym niż `ok`.
 *
 * Zerwanie klienta NIE jest błędem aplikacji. Start (1.169) obserwuje
 * `request.signal` i po zerwaniu sam rzuca `signal.reason` niezależnie od
 * tego, co zwróci to middleware (`runNext` w `createStartHandler.ts`), a
 * `src/server.ts` zamienia jego odpowiedź na 499 bez strony błędu
 * (`isClientAbort`). Bez wczesnego przepuszczenia każde zerwanie lądowałoby
 * tu w `console.error` jako fałszywy błąd 500 (obok wpisu, który Start robi
 * sam) i płaciło render strony błędu, której nikt nie odbierze.
 */
const errorMiddleware = createMiddleware().server(async ({ request, next }) => {
  try {
    return await next();
  } catch (error) {
    if (request.signal.aborted) throw error;
    // Rzuty niosące własną Response/statusCode to intencjonalne short-circuity
    // (np. redirect, notFound) - nie przykrywajmy ich stroną błędu.
    if (error instanceof Response) throw error;
    if (
      error &&
      typeof error === "object" &&
      (typeof (error as { statusCode?: unknown }).statusCode === "number" ||
        typeof (error as { status?: unknown }).status === "number")
    ) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
});

/**
 * Czy klient rozmawia z nami po https - od tego zależy atrybut `Secure`
 * ciasteczka języka. Za proxy/CDN `url.protocol` opisuje tylko odcinek
 * proxy -> origin, więc rozstrzyga pierwszy (najbliższy klientowi) wpis
 * `x-forwarded-proto`; pusty albo brak -> schemat samego żądania. Jedna
 * definicja dla obu middleware'ów językowych: dawniej każdy parsował nagłówek
 * osobno, a dwie kopie mogły się rozjechać i zapisać różne warianty tego
 * samego ciasteczka zależnie od wejścia.
 */
function isHttpsRequest(request: Request, url: URL): boolean {
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    url.protocol.replace(":", "");
  return proto === "https";
}

/**
 * Alias `www.` marki -> apex jednym STAŁYM 301 (`wwwCanonicalRedirectLocation`).
 * Stoi tuż pod nagłówkami bezpieczeństwa, przed jakimkolwiek odczytem z bazy i
 * przed negocjacją języka: inaczej `www/` dostawał najpierw 302 na `/en`, a
 * dopiero potem zmianę hosta - dwa skoki, z czego pierwszy tymczasowy. Tylko
 * GET/HEAD: POST (serverFn z otwartej karty www) po 301 zamieniłby się w GET.
 */
const wwwCanonicalHostMiddleware = createMiddleware().server(async ({ request, next }) => {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return next();
  const location = wwwCanonicalRedirectLocation(request.url);
  if (!location) return next();
  return new Response(null, {
    status: 301,
    headers: { Location: location, "Cache-Control": "public, max-age=86400" },
  });
});

// Legacy `?lang=` deep links predate URL-path i18n. Redirect them to the
// canonical, path-prefixed URL so link equity consolidates on one URL per
// language and the destination is edge-cacheable. Localizable paths map the
// language into the path ("/post?lang=en" -> "/en/post", a permanent 301); on
// non-localizable app pages the language can only live in the preference cookie,
// so we set it and 302 to the cleaned URL.
const legacyLangQueryMiddleware = createMiddleware().server(async ({ request, next }) => {
  const url = new URL(request.url);
  if (isInternalPlatformPath(url.pathname)) return next();
  // W panelu admina `?lang=pl|en` to stan aplikacji, nie legacy deep-link SEO:
  // lista wpisów przekazuje nim język edytorowi (validateSearch w
  // admin.posts.$slug). Kanonizacja 302 zjadała parametr przy twardym
  // przeładowaniu edytora i przypinała PUBLICZNE cookie językowe czytelnika
  // językiem panelu. Admin jest noindex/no-store, więc nie ma tu nic do
  // kanonizowania.
  if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) return next();
  const lang = normalizeLang(url.searchParams.get("lang"));
  if (!lang) return next();

  url.searchParams.delete("lang");
  const query = url.searchParams.toString();
  const suffix = `${query ? `?${query}` : ""}${url.hash}`;

  if (isLocalizablePath(url.pathname)) {
    return new Response(null, {
      status: 301,
      headers: { Location: `${localizedPath(url.pathname, lang)}${suffix}` },
    });
  }
  // Ten sam serializer co negocjacja "/" - jedno źródło atrybutów ciasteczka.
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${url.pathname}${suffix}`,
      "Set-Cookie": langCookieHeaderValue(lang, isHttpsRequest(request, url)),
    },
  });
});

/**
 * Language preference for the BARE homepage, decided on the server before any
 * rendering (dawniej: efekt kliencki po hydracji -> migotanie tekstu i
 * hydration mismatch). Cookie wygrywa, w przeciwnym razie decyduje
 * Accept-Language i wynik jest utrwalany. Decyzja równa językowi domyślnemu to
 * no-op, więc "/" pozostaje jednym, współdzielonym wpisem cache. Sam redirect
 * jest `no-store` + `Vary`, żeby nigdy nie trafił do cache brzegowego.
 *
 * Stoi PRZED `redirectMiddleware` (audyt F14): decyzja jest czysta (cookie /
 * Accept-Language), więc odwiedzający EN dostaje 302 na /en bez płacenia dwóch
 * odczytów planu service-role (katalog tenantów + reguły), które i tak nie
 * miałyby czego dopasować - właściwe żądanie /en przejdzie przez nie za chwilę.
 */
const homepageLangMiddleware = createMiddleware().server(async ({ request, next }) => {
  if (request.method !== "GET" && request.method !== "HEAD") return next();
  const url = new URL(request.url);
  if (url.pathname !== "/") return next();
  if (!(request.headers.get("accept") ?? "").includes("text/html")) return next();
  // Jawne `?lang=` to legacy deep-link i należy do `legacyLangQueryMiddleware`
  // (niżej w łańcuchu). Bez tej bramki negocjacja nagłówkiem utrwaliłaby
  // cookie `pl` odwiedzającemu, który właśnie prosił o `/?lang=en`.
  if (normalizeLang(url.searchParams.get("lang"))) return next();

  const decision = resolveHomepageLang(
    url.pathname,
    request.headers.get("cookie"),
    request.headers.get("accept-language"),
  );
  if (!decision.lang) return next();

  const headers = new Headers();
  if (decision.persistCookie) {
    headers.append(
      "Set-Cookie",
      langCookieHeaderValue(decision.lang, isHttpsRequest(request, url)),
    );
  }

  if (!decision.location) {
    // Zostajemy na "/" - tylko utrwalamy wykrytą preferencję na kolejne wizyty.
    if (!decision.persistCookie) return next();
    const result = await next();
    const response = getMiddlewareResponse(result);
    if (!response) return result;
    const merged = new Headers(response.headers);
    for (const cookie of headers.getSetCookie()) merged.append("Set-Cookie", cookie);
    merged.append("Vary", "Accept-Language");
    return withMiddlewareResponse(
      result,
      new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: merged,
      }),
    );
  }

  headers.set("Location", `${decision.location}${url.search}`);
  headers.set("Cache-Control", "no-store");
  headers.set("Vary", "Cookie, Accept-Language");
  return new Response(null, { status: 302, headers });
});

/**
 * Baseline security headers: HSTS for every https response plus the document
 * set (CSP / X-Frame-Options / nosniff / referrer / permissions) for HTML. The
 * CSP is the defense-in-depth layer behind output escaping (see safeJsonLd):
 * even if an escape is missed somewhere, no third-party script beyond the
 * allow-listed vendors (Stripe.js, Google tag) can load, nothing can frame
 * the site, <base> cannot be hijacked and plugins are dead.
 *
 * Zakres 'unsafe-inline':
 * - script-src trzyma 'unsafe-inline' wyłącznie dla framework'owych snippetów
 *   hydratacji TanStack Start i skryptu inicjalizacji motywu (__root.tsx) -
 *   zainstalowana wersja nie wspiera nonce'ów dla własnych skryptów. JSON-LD
 *   (type="application/ld+json") to bloki danych, nie skrypty wykonywalne -
 *   script-src ich nie dotyczy.
 * - script-src-attr 'none' domyka realny wektor stored-XSS: inline handlery
 *   (onerror=, onclick=) w treści redakcyjnej są martwe niezależnie od
 *   'unsafe-inline' w script-src (React podpina zdarzenia addEventListenerem,
 *   więc 'none' niczego nie psuje).
 * - connect-src jest zawężony do 'self' + origin Supabase (https + realtime
 *   websocket) + NBP/Stripe + kolektory tagu Google (GOOGLE_TAG_CONNECT_SRC) -
 *   własne beacons (vitals, client-errors) idą przez 'self'. Gdy origin
 *   Supabase jest nieznany w runtime (brak env na edge'u), wraca szeroki
 *   wariant - lepsza słabsza polityka niż zerwanie połączenia z bazą.
 * - Google Fonts jest na allowliście stylów/fontów dla podglądu czcionek
 *   w adminie (FontPicker wstrzykuje <link> do fonts.googleapis.com).
 */
/**
 * Hosty edytora/podglądu osadzają aplikację w iframe z innego originu.
 * `frame-ancestors 'self'` + `X-Frame-Options: SAMEORIGIN` blokują takie
 * osadzenie (pusty podgląd), a narzędzia podglądu potrzebują też `eval`.
 * Rozluźnienie dotyczy WYŁĄCZNIE domen podglądu - produkcyjny origin
 * (neweuropeanstrategies.com) zostaje przy pełnej polityce.
 *
 * Rozpoznanie podglądu ma JEDNĄ definicję dla całej aplikacji: `isPreviewHost()`
 * z `lib/http/host.ts` (lokalny dev + domeny hostingu + `PREVIEW_HOST_SUFFIXES`
 * z env). Wcześniej siedział tu drugi, niezależny regex z wpisanymi na sztywno
 * domenami dostawcy - dwie listy allowlisty CSP, które mogły się rozjechać.
 */
function isPreviewRequest(request: Request): boolean {
  try {
    return isPreviewHost(new URL(request.url).hostname);
  } catch {
    return false;
  }
}

/**
 * Tag Google (gtag.js -> GA4 + Google Ads): hosty wg przewodnika Google „Use
 * Google tag with a Content Security Policy". Bez tych wpisów CSP blokowało
 * gtag.js i beacony `/g/collect` na produkcji od wejścia polityki
 * (2026-09-13): GA4 nie odebrał ani jednego trafienia („Zbieranie danych nie
 * jest włączone w Twojej witrynie"), choć weryfikator Google widział snippet
 * w HTML - detektor czyta HTML serwerowo i nagłówek CSP go nie dotyczy.
 * `img-src https:` i `frame-src https:` obejmują już piksele i ramki Google,
 * więc rozszerzamy wyłącznie `script-src` i `connect-src`. Test regresji:
 * `__tests__/startPipeline.test.ts`.
 */
const GOOGLE_TAG_SCRIPT_SRC =
  "https://*.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com";
// `/* @__PURE__ */`: politykę składa wyłącznie serwer (`contentSecurityPolicy`),
// ale ten plik jest też w bundlu przeglądarki, a bundler nie umie dowieść, że
// `.join` nie ma skutków ubocznych - bez adnotacji lista zostawała w chunku
// startowym klienta jako gołe wywołanie (342 bajty). Wartość bez zmian.
const GOOGLE_TAG_CONNECT_SRC = /* @__PURE__ */ [
  "https://*.googletagmanager.com",
  "https://*.google-analytics.com",
  "https://*.analytics.google.com",
  "https://analytics.google.com",
  "https://stats.g.doubleclick.net",
  "https://www.google.com",
  "https://googleads.g.doubleclick.net",
  "https://www.googleadservices.com",
  "https://pagead2.googlesyndication.com",
  "https://td.doubleclick.net",
  // Pomiar Google Ads (ccm/s/collect) po zgodzie na marketing.
  "https://ad.doubleclick.net",
].join(" ");

/**
 * Piksel Meta (fbevents.js): skrypt z connect.facebook.net, zdarzenia do
 * www.facebook.com/tr. Ładuje go wyłącznie `ConsentScriptInjector` po zgodzie
 * na marketing - wpis w CSP tylko na to pozwala, niczego nie uruchamia.
 */
const META_PIXEL_SCRIPT_SRC = "https://connect.facebook.net";
const META_PIXEL_CONNECT_SRC = "https://connect.facebook.net https://www.facebook.com";
/**
 * Paczkę kilku zdarzeń (np. ViewContent + PageView przy przejściu) piksel
 * wysyła formularzem POST do ukrytej ramki - bez tego wpisu `form-action`
 * blokował ją i zdarzenia przeglądarki ginęły.
 */
const META_PIXEL_FORM_ACTION = "https://www.facebook.com";

/**
 * LinkedIn Insight Tag: insight.min.js z snap.licdn.com, zdarzenia (fetch/
 * beacon) do *.ads.linkedin.com; piksele obrazkowe obejmuje `img-src https:`.
 * Ładuje go wyłącznie `ConsentScriptInjector` po zgodzie na marketing.
 */
const LINKEDIN_INSIGHT_SCRIPT_SRC = "https://snap.licdn.com";
const LINKEDIN_INSIGHT_CONNECT_SRC =
  "https://px.ads.linkedin.com https://px4.ads.linkedin.com https://dc.ads.linkedin.com";

/**
 * Piksel X Ads: uwt.js z static.ads-twitter.com. Zdarzenia wysyła przede
 * wszystkim `navigator.sendBeacon`/XHR (connect-src) do t.co/1/i/adsct i
 * analytics.twitter.com (analytics.x.com na domenach x.com), a dopiero po
 * zablokowaniu beacona spada na piksel obrazkowy. Bez hostów X w connect-src
 * CSP odrzucał beacony i X Pixel Helper zgłaszał „pixel script was detected
 * but no pixel was fired". Lista hostów wg wymagań X Pixel Helper + hosty
 * użyte w uwt.js. Ładuje go wyłącznie `ConsentScriptInjector` po zgodzie na
 * marketing - wpisy w CSP tylko na to pozwalają, niczego nie uruchamiają.
 */
const X_PIXEL_HOSTS = /* @__PURE__ */ [
  "https://static.ads-twitter.com",
  "https://ads-twitter.com",
  "https://ads-api.twitter.com",
  "https://analytics.twitter.com",
  "https://analytics.x.com",
  "https://t.co",
].join(" ");
const X_PIXEL_SCRIPT_SRC = X_PIXEL_HOSTS;
const X_PIXEL_CONNECT_SRC = X_PIXEL_HOSTS;

/**
 * Microsoft Clarity: znacznik z www.clarity.ms, właściwy skrypt ze
 * scripts.clarity.ms, dane do <litera>.clarity.ms/collect. Ładuje go
 * wyłącznie `ConsentScriptInjector` po zgodzie analitycznej.
 */
const CLARITY_SCRIPT_SRC = "https://www.clarity.ms https://scripts.clarity.ms";
const CLARITY_CONNECT_SRC = "https://*.clarity.ms";

function contentSecurityPolicy(request?: Request): string {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
  let supabaseOrigins = "";
  try {
    if (supabaseUrl) {
      const u = new URL(supabaseUrl);
      supabaseOrigins = `${u.origin} wss://${u.host}`;
    }
  } catch {
    /* malformed env - omit */
  }
  const preview = request ? isPreviewRequest(request) : false;
  // Kurs EUR/PLN w koszyku pobieramy bezpośrednio z NBP (Tabela A), a Stripe.js
  // odpytuje własne API - bez tych origin-ów CSP blokuje checkout w przeglądarce.
  const extraOrigins = `https://api.nbp.pl https://api.stripe.com ${GOOGLE_TAG_CONNECT_SRC} ${META_PIXEL_CONNECT_SRC} ${LINKEDIN_INSIGHT_CONNECT_SRC} ${X_PIXEL_CONNECT_SRC} ${CLARITY_CONNECT_SRC}`;
  const connectSrc = supabaseOrigins
    ? `connect-src 'self' ${supabaseOrigins} ${extraOrigins}${preview ? " https: wss:" : ""}`
    : "connect-src 'self' https: wss:";

  return [
    "default-src 'self'",
    // Stripe.js MUSI pochodzić z js.stripe.com (wymóg PCI - Stripe nie
    // wspiera self-hostingu tego skryptu). Bez tego wpisu CSP blokuje
    // ładowanie SDK i checkout nie startuje.
    `script-src 'self' 'unsafe-inline' https://js.stripe.com ${GOOGLE_TAG_SCRIPT_SRC} ${META_PIXEL_SCRIPT_SRC} ${LINKEDIN_INSIGHT_SCRIPT_SRC} ${X_PIXEL_SCRIPT_SRC} ${CLARITY_SCRIPT_SRC}${preview ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    connectSrc,
    "media-src 'self' https: blob:",
    "frame-src https:",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' ${META_PIXEL_FORM_ACTION}`,
    preview ? "frame-ancestors 'self' https:" : "frame-ancestors 'self'",
    "upgrade-insecure-requests",
  ].join("; ");
}

const securityHeadersMiddleware = createMiddleware().server(async ({ request, next }) => {
  const result = await next();
  const response = getMiddlewareResponse(result);
  if (!response) return result;
  return withMiddlewareResponse(result, applySecurityHeaders(request, response));
});

/**
 * NAZWA METRYKI odcinka routingu krawędziowego w nagłówku `Server-Timing`.
 * Jedno miejsce, bo czytają ją RUM i testy, a literał powtórzony w dwóch
 * plikach rozjeżdża się po cichu.
 */
export const EDGE_ROUTING_PHASE = "edge-routing";

/**
 * Telemetria fazy - server-only i best-effort. Import DYNAMICZNY za bramką
 * `import.meta.env.SSR`, dokładnie jak w `documentCache.server.ts`: ten plik
 * jest osiągalny w grafie klienta, a `ssrTiming.server.ts` dotyka statycznie
 * `@tanstack/react-start/server`, którego import-protection Vite nie
 * przepuszcza do bundla przeglądarki.
 */
async function recordEdgeRoutingPhase(request: Request, durationMs: number): Promise<void> {
  if (!import.meta.env.SSR) return;
  try {
    const timing = await loadSsrTimingServer();
    timing.recordRequestPhase(request, EDGE_ROUTING_PHASE, durationMs);
  } catch {
    /* pomiar nigdy nie może zerwać potoku dokumentu */
  }
}

/**
 * Redirect manager (front-half): match GET/HEAD requests against per-tenant
 * rules from `public.redirects` BEFORE the router runs. A hit short-circuits
 * with the configured 301/302/307/308/410 - preserving link equity through
 * WP migrations and letting the admin at /admin/redirects actually do
 * something. Failures are swallowed: the SSR chain must not depend on a DB
 * lookup succeeding for every document.
 *
 * Licznik trafień reguły (`record_redirect_hit`) planuje sam
 * `resolveRedirectForRequest` - pod `runAfterResponse`, ZA odpowiedzią -
 * więc ten middleware nie czeka na niego i zegar `edge-routing` niżej go nie
 * obejmuje.
 */
const redirectMiddleware = createMiddleware().server(async ({ request, next }) => {
  const { pathname } = new URL(request.url);
  if (isInternalPlatformPath(pathname)) return next();
  // Stare kanały WordPressa (`/category/<slug>/feed/`, `/tag/<slug>/feed/`,
  // `/feed/rss2/`) -> JEDEN 301 na kanał RSS, zanim router znormalizuje
  // końcowy ukośnik odpowiedzią 307 (przegląd 2026-10: było 307 -> 301).
  // Decyzja czysta (`wordpressFeedLocation`), więc stoi przed odczytem reguł
  // z bazy; cache jak w `feed.ts`.
  if (request.method === "GET" || request.method === "HEAD") {
    const feedLocation = wordpressFeedLocation(pathname);
    if (feedLocation) {
      return new Response(null, {
        status: 301,
        headers: { Location: feedLocation, "Cache-Control": "public, max-age=86400" },
      });
    }
  }
  try {
    // ZEGAR NA CAŁYM ODCINKU ROUTINGU KRAWĘDZIOWEGO (`edge-routing`).
    //
    // `resolveRedirectForRequest` robi DWA odczyty planu service-role:
    // host -> tenant (katalog tenantów) i reguły przekierowań. Na zimnym
    // izolacie od 2026-10-22 biegną RÓWNOLEGLE (reguły wszystkich tenantów
    // lecą razem z katalogiem; szeregowo ten zegar mierzył 456-1291 ms),
    // szeregowo już tylko w zejściu do odczytu per tenant. Oba mają własne
    // terminy po 1 500 ms, oba stoją PRZED
    // `documentCacheMiddleware` - czyli przed jakimkolwiek trafieniem w cache
    // dokumentów - i ŻADEN z nich nie wchodzi do `db;dur`, bo ta metryka
    // mierzy wyłącznie plan anon. Do tej pory ten odcinek był w telemetrii
    // niewidzialny: mieścił się w różnicy `app;dur - ssr;dur` razem z siecią,
    // middleware bezpieczeństwa i samym cache'em, więc pytanie „czy TTFB
    // 3 s to zimny odczyt routingu" nie miało odpowiedzi opartej na pomiarze.
    //
    // Pomiar jest czysto obserwacyjny: nie zmienia ani jednej decyzji potoku.
    const routingStartedAt = Date.now();
    const hit = await resolveRedirectForRequest(request);
    void recordEdgeRoutingPhase(request, Date.now() - routingStartedAt);
    if (hit) {
      if (hit.status === 410) {
        return new Response("Gone", { status: 410 });
      }
      return new Response(null, {
        status: hit.status,
        headers: { Location: hit.target, "Cache-Control": "no-store" },
      });
    }
  } catch (e) {
    console.warn("[redirects] middleware error:", e);
  }
  return next();
});

/**
 * Redirect manager (back-half): once the router responded, feed 404 HTML
 * responses into the seo_404_hits monitor so /admin/redirects can surface
 * broken links and the operator can create a rule with one click. Runs
 * post-response and never awaits before returning - the log is best-effort.
 */
const seo404Middleware = createMiddleware().server(async ({ request, next }) => {
  const result = await next();
  const response = getMiddlewareResponse(result);
  if (response) {
    // Fire-and-forget, ale pod ctx.waitUntil: na Workers praca "za odpowiedzią"
    // bez waitUntil bywa ubijana wraz z domknięciem żądania, więc log ginął.
    runAfterResponse(maybeLog404(request, response).catch(() => undefined));
  }
  return result;
});

/**
 * Domyślny Cache-Control publicznych dokumentów (polityka:
 * `lib/http/defaultCacheControl.ts`). Siedzi NAJBLIŻEJ routera - poniżej
 * documentCacheMiddleware - żeby NES Edge Cache widział już wzbogaconą
 * odpowiedź i mógł ją zapisać. Trasa, która ustawiła własny nagłówek
 * (degradacja home -> no-store, preview, personalized), zawsze wygrywa.
 *
 * Intencja trasy dociera tu kanałem per żądanie (`readRouteCacheDirective`),
 * nie nagłówkiem odpowiedzi: `setCacheControlHeader` z loadera nie dotyka
 * odpowiedzi, a na drut dyrektywę nakłada dopiero granica odpowiedzi
 * (`fetchWithFrameworkPreloads` w `src/server.ts`) - czyli ZA tym middleware
 * I ZA `documentCacheMiddleware`. Do 2026-09-01 (gdy tę rolę pełniło scalenie
 * nagłówków zdarzenia h3) skutkiem był pełny rozjazd: czytelnik dostawał
 * `private, no-store`, a do L1/L2 wchodziło domyślne
 * `s-maxage=900, stale-while-revalidate=86400` - pusta powłoka zamarzała na
 * brzegu na 24 h. Dowód mechanizmu i pełny opis: `responseHeaders.ts`
 * (`routeCacheDirectives`).
 */
const defaultCacheControlMiddleware = createMiddleware().server(async ({ request, next }) => {
  const result = await next();
  const response = getMiddlewareResponse(result);
  if (!response) return result;
  const defaultPolicy = planDefaultCacheControl(request, response, readRouteCacheDirective());
  if (!defaultPolicy) return result;
  // Nowa Response: nagłówki odpowiedzi routera mogą być immutable (patrz
  // applySecurityHeaders) - przebudowa daje własną, mutowalną listę nagłówków
  // bez naruszania strumieniowanego body.
  const headers = new Headers(response.headers);
  headers.set("cache-control", defaultPolicy);
  return withMiddlewareResponse(
    result,
    new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    }),
  );
});

/**
 * Strona główna bez treści dla crawlera indeksującego -> 503 + `Retry-After`
 * (uzasadnienie: `lib/http/crawlerUnavailable.ts`). Siedzi NAJGŁĘBIEJ w
 * łańcuchu, więc `defaultCacheControlMiddleware` i `documentCacheMiddleware`
 * widzą już 503 - a polityka zapisu NES Edge Cache przepuszcza wyłącznie 200.
 * Decyzję podejmuje loader (`markCrawlerUnavailable`), bo tylko on wie, że
 * treść nie zdążyła; tu jest wyłącznie przepisanie statusu. `no-store` 503
 * przeżywa granicę odpowiedzi: publiczną dyrektywę loadera strony głównej
 * dostają wyłącznie odpowiedzi `ok`.
 */
const crawlerUnavailableMiddleware = createMiddleware().server(async ({ next }) => {
  const result = await next();
  if (!readCrawlerUnavailable()) return result;
  const response = getMiddlewareResponse(result);
  if (!response) return result;
  return withMiddlewareResponse(result, crawlerUnavailableResponse(response));
});

/**
 * Add response headers without mutating a framework/fetch-owned Headers object.
 * Responses created by the Worker runtime (redirects and proxied fetches in
 * particular) can use the Web Platform `immutable` header guard. Calling
 * `response.headers.set()` on those responses throws after the route has
 * rendered, which Start then hides behind its generic HTTPError 500. Rebuilding
 * the Response gives us an owned, mutable header list while preserving the
 * original streaming body, status and existing headers.
 */
export function applySecurityHeaders(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  // HSTS pins the whole origin (RFC 6797), so it goes on EVERY https response,
  // not only HTML - the first response the browser sees is the one that counts.
  // Guarded by the actual request protocol (proxy-aware) so a plain-http dev /
  // preview server never pins localhost.
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const scheme = forwardedProto || new URL(request.url).protocol.replace(":", "");
  if (scheme === "https" && !headers.has("Strict-Transport-Security")) {
    headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  }
  // nosniff belongs on EVERY response (JSON APIs, beacons, assets - not only
  // HTML): it stops a browser from MIME-sniffing a response into a type the
  // server never intended, a classic exfil/execution vector on API payloads.
  headers.set("X-Content-Type-Options", "nosniff");
  const contentType = headers.get("content-type") ?? "";
  if (contentType.includes("text/html")) {
    const preview = isPreviewRequest(request);
    if (!headers.has("Content-Security-Policy")) {
      headers.set("Content-Security-Policy", contentSecurityPolicy(request));
    }
    // X-Frame-Options nie zna allowlisty - w podglądzie zdejmujemy je i
    // polegamy na frame-ancestors z CSP.
    if (preview) headers.delete("X-Frame-Options");
    else headers.set("X-Frame-Options", "SAMEORIGIN");

    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    // Permissions-Policy: deny powerful features by default and opt OUT of the
    // Topics API (browsing-topics=()) so the browser never derives/attaches
    // ad-topics for this origin - a privacy default, not just a feature gate.
    //
    // `payment` musi być delegowane do ramek operatora płatności: Embedded
    // Checkout renderuje formularz w iframe z js.stripe.com, a Link / Apple Pay
    // / Google Pay wołają Payment Request API WEWNĄTRZ tej ramki. Przy
    // `payment=(self)` przeglądarka odrzucała je z "payment is not allowed in
    // this document" i portfele znikały z checkoutu.
    headers.set(
      "Permissions-Policy",
      [
        // Nagrania głosowe w czacie i skaner kodów wymagają mikrofonu/kamery
        // na własnej domenie; `()` blokowało je bez pytania użytkownika.
        "camera=(self)",
        "microphone=(self)",
        "geolocation=()",
        'payment=(self "https://js.stripe.com" "https://checkout.stripe.com" "https://m.stripe.network" "https://b.stripecdn.com" "https://hooks.stripe.com" "https://pay.google.com")',
        "browsing-topics=()",
      ].join(", "),
    );
    // COOP severs window.opener from cross-origin openers (tabnabbing) and
    // closes the cross-window XS-Leak surface by isolating this document's
    // browsing-context group.
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// CSRF middleware dla wywołań serverFn: TanStack Start ostrzega, że bez
// niego endpointy RPC są narażone na cross-site requesty. Filter zawęża
// walidację do serverFn - dokumenty SSR i /api/public/* przechodzą bez
// zmian. Domyślnie akceptujemy same-origin (Sec-Fetch-Site + Origin).
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  // Middleware order matters:
  //   1. securityHeaders wraps everything so even 301/302/410 responses carry
  //      HSTS on https.
  //   1a. wwwCanonicalHostMiddleware: alias www marki -> apex jednym 301,
  //      zanim cokolwiek przeczyta bazę albo zaproponuje 302 językowe.
  //   2. seo404Middleware sits above the router so it observes the final
  //      response after the redirect matcher had its chance (matched requests
  //      never reach the router, so a redirected path is not double-counted
  //      as a 404).
  //   3. homepageLangMiddleware stoi PRZED redirectMiddleware (audyt F14):
  //      negocjacja języka gołej strony głównej jest czysta (cookie /
  //      Accept-Language) i nie dotyka bazy, więc odwiedzający EN dostaje 302
  //      na /en zanim ktokolwiek zapłaci dwa odczyty planu service-role.
  //      Jawne `?lang=` middleware pomija - to domena punktu 5.
  //   4. redirectMiddleware short-circuits WP-legacy paths.
  //   5. legacyLangQueryMiddleware canonicalises `?lang=` before route dispatch.
  //   6. documentCacheMiddleware (NES Edge Cache) sits right above the router
  //      (behind it only the default-cache-control decorator), so redirects and
  //      language canonicalisation always run first, and a memory HIT replays
  //      only the router's own render while the outer middleware (security
  //      headers, 404 log) re-decorates every response, cached or not.
  //   7. gpcMiddleware siedzi POWYŻEJ documentCacheMiddleware: odbija
  //      `Sec-GPC` w cookie transportowym i dokłada `Vary: Sec-GPC` PO
  //      odtworzeniu wpisu z cache'a, więc `Set-Cookie` nigdy nie wchodzi do
  //      zapisanego dokumentu (patrz lib/consent/gpc.server.ts).
  //   8. tenantAssertionMiddleware - ta sama doktryna i z tego samego powodu:
  //      podaje przeglądarce poświadczenie hosta w cookie transportowym PO
  //      odtworzeniu wpisu z cache'a, więc poświadczenie jednego hosta nie ma
  //      jak wejść do dokumentu zapisanego dla innego
  //      (patrz lib/http/tenantAssertionCookie.server.ts).
  //   9. defaultCacheControlMiddleware is INNERMOST: dokłada domyślny
  //      Cache-Control publicznym dokumentom ZANIM odpowiedź wróci do
  //      documentCacheMiddleware - dzięki temu polityka zapisu NES Edge Cache
  //      (public + s-maxage) obejmuje także trasy bez własnego nagłówka.
  //
  // All DB-touching middleware wraps its work in try/catch and swallows
  // failures - the SSR document path stays deterministic even if Supabase is
  // briefly unavailable (the earlier comment about DB lookups in the SSR chain
  // still holds; that risk is why these middleware never throw upward).
  requestMiddleware: [
    // errorMiddleware NAJZEWNĘTRZNIEJ (uruchamiane pierwsze, kończone ostatnie),
    // żeby złapać rzuty z każdego kolejnego middleware i z routera. Rzuty z
    // Response/statusCode są przepuszczane - redirecty i notFound działają dalej.
    errorMiddleware,
    securityHeadersMiddleware,
    // www -> apex (301) przed wszystkim, co czyta bazę albo negocjuje język.
    wwwCanonicalHostMiddleware,
    // CSRF: chroni endpointy serverFn (RPC same-origin) przed cross-site
    // wywołaniami. Zawężone do handlerType === 'serverFn' - klasyczne
    // dokumenty (SSR) i publiczne API pod /api/public/* (webhooki, cron)
    // muszą przyjmować requesty spoza origin.
    csrfMiddleware,
    seo404Middleware,
    homepageLangMiddleware,
    redirectMiddleware,
    legacyLangQueryMiddleware,
    gpcMiddleware,
    tenantAssertionMiddleware,
    documentCacheMiddleware,
    defaultCacheControlMiddleware,
    crawlerUnavailableMiddleware,
  ],
  functionMiddleware: [attachSupabaseAuth],
}));
