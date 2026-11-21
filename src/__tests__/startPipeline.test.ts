// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startInstance, applySecurityHeaders } from "../start";
import { markCrawlerUnavailable, setCacheControlHeader } from "../lib/http/responseHeaders";
import { contentCacheControl } from "../lib/http/cachePolicy";
import { fetchWithFrameworkPreloads } from "../lib/http/frameworkPreloads.server";
import { getMiddlewareResponse } from "../lib/http/middlewareResult";
import { startRequestScope } from "@/test/startRequestScope";

const h = vi.hoisted(() => ({ redirect: vi.fn(), log404: vi.fn(), background: vi.fn() }));
vi.mock("@/lib/seo/redirects.server", () => ({
  resolveRedirectForRequest: h.redirect,
  maybeLog404: h.log404,
}));
vi.mock("@/lib/http/waitUntil.server", () => ({ runAfterResponse: h.background }));

type Input = { request: Request; next: () => Promise<unknown>; handlerType: "router" | "serverFn" };
type ServerMiddleware = { options: { server: (input: Input) => unknown } };
const options = await startInstance.getOptions();
const middleware = options.requestMiddleware as unknown as ServerMiddleware[];
const HTML = { "content-type": "text/html; charset=utf-8" };
const document = () => new Response("<html>treść</html>", { headers: HTML });
const request = (path = "/blog", headers: HeadersInit = {}, method = "GET") =>
  new Request(`https://example.org${path}`, { headers, method });
async function run(
  index: number,
  req: Request,
  next: () => Promise<unknown> = async () => document(),
) {
  return middleware[index].options.server({ request: req, next, handlerType: "router" });
}
const response = (result: unknown): Response => {
  const res = getMiddlewareResponse(result);
  if (!res) throw new Error("Expected a Response");
  return res;
};

beforeEach(() => {
  vi.clearAllMocks();
  h.redirect.mockResolvedValue(null);
  h.log404.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("registered request middleware", () => {
  it("retains auth attacher and the registered request chain", () => {
    expect(options.functionMiddleware).toHaveLength(1);
    // 12 = crawlerUnavailable (2026-10-09): najgłębiej, pod defaultCacheControl;
    // 2 = www -> apex (2026-10-11), tuż pod nagłówkami bezpieczeństwa.
    expect(middleware).toHaveLength(13);
  });
  it.each([new Response(null, { status: 401 }), { statusCode: 404 }, { status: 403 }])(
    "preserves intentional HTTP short circuits: %s",
    async (error) => {
      await expect(
        run(0, request(), async () => {
          throw error;
        }),
      ).rejects.toBe(error);
    },
  );
  it("rethrows a client abort without logging it or rendering the error page", async () => {
    // Start (1.169) i tak rzuca `signal.reason` po zerwaniu, cokolwiek zwróci
    // to middleware; `src/server.ts` robi z tego 499 bez strony błędu.
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const controller = new AbortController();
    const req = new Request("https://example.org/blog", { signal: controller.signal });
    const reason = new DOMException("The operation was aborted.", "AbortError");
    controller.abort(reason);
    await expect(
      run(0, req, async () => {
        throw reason;
      }),
    ).rejects.toBe(reason);
    expect(error).not.toHaveBeenCalled();
  });
  it.each([new Error("private stack"), null, "failure", { status: "broken" }])(
    "normalizes unexpected errors without leaking details",
    async (error) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const res = response(
        await run(0, request(), async () => {
          throw error;
        }),
      );
      expect(res.status).toBe(500);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.text()).not.toContain("private stack");
    },
  );
  it("passes a successful result and preserves middleware envelopes", async () => {
    const envelope = { response: document(), serverSsrCleanup: "stream", dispose: vi.fn() };
    expect(await run(0, request(), async () => envelope)).toBe(envelope);
    const secured = (await run(1, request(), async () => envelope)) as typeof envelope;
    expect(secured.dispose).toBe(envelope.dispose);
    expect(secured.response.body).toBe(envelope.response.body);
    expect(secured.response.headers.get("x-content-type-options")).toBe("nosniff");
  });
  // Indeksy łańcucha (audyt F14, 2026-09-20; +1 od www -> apex 2026-10-11):
  // 5 = homepageLang, 6 = redirect, 7 = legacyLangQuery. Negocjacja języka strony głównej stoi PRZED matcherem
  // przekierowań, bo jest czysta, a matcher kosztuje dwa odczyty bazy.
  it.each([1, 4, 5, 7, 11])("passes a non-response result through middleware %s", async (index) => {
    const token = { handled: true };
    const req = request("/", { accept: "text/html", "accept-language": "pl" });
    expect(await run(index, req, async () => token)).toBe(token);
  });
  it("negotiates the homepage language BEFORE the redirect matcher touches the database", async () => {
    const next = vi.fn();
    const res = response(
      await run(5, request("/", { accept: "text/html", "accept-language": "en" }), next),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/en");
    expect(next).not.toHaveBeenCalled();
    expect(h.redirect).not.toHaveBeenCalled();
    // Kolejne ogniwo to matcher przekierowań - dopiero ono woła bazę.
    await run(6, request("/", { accept: "text/html", "accept-language": "en" }));
    expect(h.redirect).toHaveBeenCalledOnce();
  });
  it("leaves an explicit `?lang=` on the homepage to the legacy query middleware", async () => {
    // Bez tej bramki negocjacja nagłówkiem utrwaliłaby cookie `pl` komuś, kto
    // właśnie poprosił o `/?lang=en` - a 301 z ogniwa 6 dostałby Set-Cookie.
    const next = vi.fn(async () => document());
    const res = response(
      await run(5, request("/?lang=en", { accept: "text/html", "accept-language": "pl" }), next),
    );
    expect(next).toHaveBeenCalledOnce();
    expect(res.headers.get("set-cookie")).toBeNull();
    const canonical = response(await run(7, request("/?lang=en")));
    expect(canonical.status).toBe(301);
    expect(canonical.headers.get("location")).toBe("/en");
  });
  it("does not wait for 404 telemetry", async () => {
    h.log404.mockReturnValue(new Promise(() => {}));
    const res = document();
    expect(await run(4, request(), async () => res)).toBe(res);
    expect(h.background).toHaveBeenCalledWith(expect.any(Promise));
  });
  it("consumes failed telemetry without an unhandled rejection", async () => {
    h.log404.mockRejectedValue(new Error("offline"));
    await run(4, request());
    await expect(h.background.mock.calls[0][0]).resolves.toBeUndefined();
  });
  it.each(["/platform/email/send", "/lovable/email/send", "/email/unsubscribe"])(
    "internal route %s bypasses SEO and language redirects",
    async (path) => {
      for (const index of [5, 6]) {
        const next = vi.fn(async () => document());
        await run(index, request(path + "?lang=en"), next);
        expect(next).toHaveBeenCalledOnce();
      }
      expect(h.redirect).not.toHaveBeenCalled();
    },
  );
  it.each([301, 302, 307, 308, 410])("applies a configured %s redirect", async (status) => {
    h.redirect.mockResolvedValue({ status, target: "/destination" });
    const next = vi.fn();
    const res = response(await run(6, request(), next));
    expect(res.status).toBe(status);
    expect(next).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(status === 410 ? null : "/destination");
  });
  it.each([
    ["/category/geopolityka/feed/", "/category/geopolityka/rss.xml"],
    ["/en/tag/nato/feed/rss2/", "/en/tag/nato/rss.xml"],
    ["/feed/atom/", "/rss.xml"],
  ])(
    "answers the old WordPress feed %s with ONE 301 before the router (no 307 for the slash)",
    async (path, target) => {
      const next = vi.fn();
      const res = response(await run(6, request(path), next));
      expect(res.status).toBe(301);
      expect(res.headers.get("location")).toBe(target);
      expect(res.headers.get("cache-control")).toBe("public, max-age=86400");
      expect(next).not.toHaveBeenCalled();
      // Decyzja czysta - bez odczytu reguł z bazy.
      expect(h.redirect).not.toHaveBeenCalled();
    },
  );
  it("leaves non-GET feed-like requests and ordinary paths to the rest of the chain", async () => {
    const res = response(await run(6, request("/category/geopolityka/feed/", {}, "POST")));
    expect(res.status).toBe(200);
    expect(response(await run(6, request("/category/feed/"))).status).toBe(200);
  });
  it("continues rendering when the redirect database is unavailable", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.redirect.mockRejectedValue(new Error("offline"));
    expect(response(await run(6, request())).status).toBe(200);
  });
  it.each(["/admin?lang=en", "/admin/posts?lang=en", "/blog?lang=de", "/blog"])(
    "preserves app/unsupported query state: %s",
    async (path) => {
      const next = vi.fn(async () => document());
      await run(7, request(path), next);
      expect(next).toHaveBeenCalledOnce();
    },
  );
  it.each([
    ["/blog?lang=en&page=2", "/en/blog?page=2"],
    ["/en/blog?lang=pl", "/blog"],
  ])("canonicalizes %s without losing search", async (path, location) => {
    const res = response(await run(7, request(path)));
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(location);
  });
  it.each(["https", "http"])(
    "stores language for a non-localizable app path (%s)",
    async (proto) => {
      const res = response(
        await run(7, request("/profile?lang=en&tab=about", { "x-forwarded-proto": proto })),
      );
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/profile?tab=about");
      expect(res.headers.get("set-cookie")).toContain("=en;");
      expect(res.headers.get("set-cookie")!.includes("Secure")).toBe(proto === "https");
    },
  );
  it("falls back to the request scheme without x-forwarded-proto", async () => {
    for (const [origin, secure] of [
      ["https://example.org", true],
      ["http://example.org", false],
    ] as const) {
      const res = response(await run(7, new Request(`${origin}/profile?lang=en`)));
      expect(res.headers.get("set-cookie")!.endsWith("; Secure")).toBe(secure);
    }
  });
  it.each([
    ["https://example.org", undefined, true],
    ["https://example.org", "", true],
    ["http://example.org", "https", true],
    ["http://example.org", "https, http", true],
    ["http://example.org", undefined, false],
    ["https://example.org", "http", false],
    // `Secure` tylko dla jawnego "https": inny schemat nie może go dostać, bo
    // przeglądarka odrzuca ciasteczko `Secure` z niezabezpieczonego połączenia
    // i preferencja języka przepadłaby po cichu.
    ["https://example.org", "HTTP", false],
  ])(
    "both language middlewares write the same cookie bytes for %s (x-forwarded-proto %j)",
    async (origin, proto, secure) => {
      // Jedno źródło Set-Cookie: ogniwo 4 (negocjacja "/") i ogniwo 6 (legacy
      // `?lang=`) muszą zapisać preferencję identycznie - inaczej przeglądarka
      // trzyma dwa warianty atrybutów tego samego ciasteczka zależnie od wejścia.
      const forwarded: Record<string, string> =
        proto === undefined ? {} : { "x-forwarded-proto": proto };
      for (const lang of ["pl", "en"]) {
        const expected = `nes_lang=${lang}; Path=/; Max-Age=31536000; SameSite=Lax${secure ? "; Secure" : ""}`;
        const homepage = response(
          await run(
            5,
            new Request(`${origin}/`, {
              headers: { ...forwarded, accept: "text/html", "accept-language": lang },
            }),
          ),
        );
        const legacy = response(
          await run(7, new Request(`${origin}/profile?lang=${lang}`, { headers: forwarded })),
        );
        expect(homepage.headers.getSetCookie()).toEqual([expected]);
        expect(legacy.headers.getSetCookie()).toEqual([expected]);
      }
    },
  );
  it.each([
    ["/blog", "GET", "text/html"],
    ["/", "POST", "text/html"],
    ["/", "GET", "application/json"],
    ["/", "GET", undefined],
  ])("skips homepage negotiation for %s %s %s", async (path, method, accept) => {
    const original = document();
    const next = vi.fn(async () => original);
    // Accept-Language EN: bez bramki każdy z tych przypadków dostałby 302 na /en.
    const headers: Record<string, string> = { "accept-language": "en" };
    if (accept) headers.accept = accept;
    expect(await run(5, request(path, headers, method), next)).toBe(original);
    expect(next).toHaveBeenCalledOnce();
  });
  it("negotiates EN with an uncacheable redirect preserving search", async () => {
    const res = response(
      await run(5, request("/?utm_source=mail", { accept: "text/html", "accept-language": "en" })),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/en?utm_source=mail");
    expect(res.headers.get("vary")).toBe("Cookie, Accept-Language");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  it("persists PL without changing body identity or another cookie", async () => {
    const original = document();
    original.headers.append("set-cookie", "other=1");
    const res = response(
      await run(
        5,
        request("/", { accept: "text/html", "accept-language": "pl" }),
        async () => original,
      ),
    );
    expect(res.body).toBe(original.body);
    expect(res.headers.getSetCookie()).toHaveLength(2);
    expect(res.headers.get("vary")).toContain("Accept-Language");
  });
  it.each(["pl", "en"])(
    "uses the existing %s preference instead of Accept-Language",
    async (lang) => {
      const res = response(
        await run(
          5,
          request("/", {
            accept: "text/html",
            cookie: `nes_lang=${lang}`,
            "accept-language": "pl",
          }),
        ),
      );
      expect(res.status).toBe(lang === "en" ? 302 : 200);
      expect(res.headers.get("set-cookie")).toBeNull();
    },
  );
  it("returns the downstream result untouched for a stored default (PL) preference", async () => {
    // Odpowiedź zależy tu tylko od ciasteczka, więc nie dokładamy ani
    // Set-Cookie, ani `Vary: Accept-Language` (rozbijałoby wpis cache "/").
    const original = document();
    const res = await run(
      5,
      request("/", { accept: "text/html", cookie: "nes_lang=pl", "accept-language": "en" }),
      async () => original,
    );
    expect(res).toBe(original);
    expect(original.headers.get("vary")).toBeNull();
  });
  it("redirects a stored EN preference (also the legacy cookie name) preserving search", async () => {
    for (const cookie of ["theme=dark; nes_lang=en", "lovable_lang=en"]) {
      const next = vi.fn();
      const res = response(
        await run(
          5,
          request("/?utm_source=mail&page=2", {
            accept: "text/html",
            cookie,
            "accept-language": "pl",
          }),
          next,
        ),
      );
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/en?utm_source=mail&page=2");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("vary")).toBe("Cookie, Accept-Language");
      // Preferencja już jest - nie przepisujemy jej ciasteczkiem.
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(next).not.toHaveBeenCalled();
    }
  });
  it("negotiates HEAD like GET", async () => {
    const res = response(
      await run(5, request("/", { accept: "text/html", "accept-language": "de" }, "HEAD")),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/en");
  });
  it("returns the downstream result untouched when nothing is known about the visitor", async () => {
    const original = document();
    const res = await run(5, request("/", { accept: "text/html" }), async () => original);
    expect(res).toBe(original);
    expect(original.headers.get("set-cookie")).toBeNull();
  });
  it("merges the persisted cookie and Vary into the downstream response and envelope", async () => {
    const original = new Response("<html>treść</html>", {
      status: 203,
      statusText: "Partial",
      headers: { ...HTML, vary: "Accept-Encoding" },
    });
    const envelope = { response: original, serverSsrCleanup: "stream", dispose: vi.fn() };
    const out = (await run(
      5,
      request("/", { accept: "text/html", "accept-language": "pl-PL,pl;q=0.9" }),
      async () => envelope,
    )) as typeof envelope;
    expect(out.dispose).toBe(envelope.dispose);
    expect(out.serverSsrCleanup).toBe("stream");
    expect(out.response.body).toBe(original.body);
    expect(out.response.status).toBe(203);
    expect(out.response.statusText).toBe("Partial");
    expect(out.response.headers.get("vary")).toBe("Accept-Encoding, Accept-Language");
    expect(out.response.headers.getSetCookie()).toEqual([
      "nes_lang=pl; Path=/; Max-Age=31536000; SameSite=Lax; Secure",
    ]);
  });
  it.each([
    ["https://example.org/", undefined, true],
    ["http://example.org/", "https", true],
    ["http://example.org/", "https, http", true],
    ["http://example.org/", undefined, false],
    ["https://example.org/", "http", false],
  ])(
    "persists the negotiated cookie for %s (x-forwarded-proto %s) with Secure=%s",
    async (url, proto, secure) => {
      const headers: Record<string, string> = { accept: "text/html", "accept-language": "de" };
      if (proto) headers["x-forwarded-proto"] = proto;
      const res = response(await run(5, new Request(url, { headers })));
      expect(res.status).toBe(302);
      const cookie = res.headers.get("set-cookie")!;
      expect(cookie).toMatch(/^nes_lang=en; Path=\/; Max-Age=31536000; SameSite=Lax/);
      expect(cookie.endsWith("; Secure")).toBe(secure);
    },
  );
  it("a corrupted language cookie does not turn the homepage into a 500", async () => {
    // decodeURIComponent na `nes_lang=%E0%A4%A` rzucał URIError -> errorMiddleware
    // -> strona 500 na "/" dla tego odwiedzającego, na rok (tyle żyje cookie),
    // a klient nie miał jak go naprawić, bo nie dostawał aplikacji.
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const req = request("/", {
      accept: "text/html",
      cookie: "nes_lang=%E0%A4%A",
      "accept-language": "en",
    });
    const res = response(await run(0, req, async () => run(5, req)));
    expect(error).not.toHaveBeenCalled();
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/en");
    // Zepsuta wartość = brak preferencji: wykryta trafia do cookie i je nadpisuje.
    expect(res.headers.get("set-cookie")).toMatch(/^nes_lang=en;/);
    // Nazwa zapasowa wciąż decyduje, gdy nowa jest zepsuta.
    const legacy = request("/", { accept: "text/html", cookie: "nes_lang=%; lovable_lang=en" });
    const fromLegacy = response(await run(0, legacy, async () => run(5, legacy)));
    expect(fromLegacy.status).toBe(302);
    expect(fromLegacy.headers.get("set-cookie")).toBeNull();
  });
  it("turns the loader's out-of-band no-store into an actual Response header", async () => {
    const handler = startRequestScope(async (req) =>
      response(
        await run(11, req, async () => {
          setCacheControlHeader("private, no-store");
          return document();
        }),
      ),
    );
    // Już W ŁAŃCUCHU (dla polityki zapisu NES Edge Cache), nie dopiero na granicy.
    const res = await handler(request(), {});
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });
  it("preserves explicit policies and does not put cache headers on APIs", async () => {
    const res = document();
    res.headers.set("cache-control", "no-store");
    expect(await run(11, request(), async () => res)).toBe(res);
    const api = Response.json({ ok: true });
    expect(await run(11, request("/api/health"), async () => api)).toBe(api);
  });
  it("gives an anonymous document its default policy", async () => {
    const res = response(await run(11, request()));
    expect(res.headers.get("cache-control")).toContain("s-maxage=900");
  });
});

// Strona główna bez treści dla crawlera indeksującego -> 503 (zgłoszenie
// 2026-10-09, `lib/http/crawlerUnavailable.ts`). Decyzję podejmuje loader;
// ogniwo 12 tylko przepisuje status, i to WYŁĄCZNIE dla oznaczonego żądania.
describe("crawler bez treści strony głównej (ogniwo 12)", () => {
  /** Ogniwo 12 w zasięgu żądania i ZA nim granica odpowiedzi z `src/server.ts`. */
  const throughBoundary = (loader: () => void) => {
    const req = request("/");
    const handler = startRequestScope(async (scoped) =>
      response(
        await run(12, scoped, async () => {
          loader();
          return document();
        }),
      ),
    );
    return fetchWithFrameworkPreloads(handler, req);
  };

  it("żądanie oznaczone przez loader dostaje 503 z Retry-After i no-store", async () => {
    const res = await throughBoundary(() => markCrawlerUnavailable());
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("120");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toContain("treść");
  });

  it("publiczna dyrektywa loadera NIE nadpisuje no-store 503 na granicy odpowiedzi", async () => {
    // Loader strony głównej deklaruje świeżość treści przy KAŻDYM renderze.
    // Gdyby nagłówki trasy szły stanem pomocników Start (uzgadnianym dla
    // każdego statusu), 503 wyszłoby z publicznym `s-maxage` - CDN trzymałby
    // dokument bez treści dla crawlera.
    const res = await throughBoundary(() => {
      setCacheControlHeader(contentCacheControl());
      markCrawlerUnavailable();
    });
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("żądanie NIEoznaczone przechodzi bez zmian (czytelnik dostaje 200 z dyrektywą loadera)", async () => {
    const res = await throughBoundary(() => setCacheControlHeader(contentCacheControl()));
    expect(res.status).toBe(200);
    expect(res.headers.get("retry-after")).toBeNull();
    expect(res.headers.get("cache-control")).toBe(contentCacheControl());
  });

  it("wynik bez Response (envelope innego typu) przechodzi bez zmian", async () => {
    const token = { handled: true };
    expect(await run(12, request("/"), async () => token)).toBe(token);
  });
});

describe("security headers across deployment modes", () => {
  it.each(["https://db.example.org", "invalid", ""])("handles Supabase URL %s", (value) => {
    vi.stubEnv("VITE_SUPABASE_URL", value);
    vi.stubEnv("SUPABASE_URL", "");
    const res = applySecurityHeaders(request(), document());
    expect(res.headers.get("content-security-policy")).toContain(
      value.startsWith("https") ? "wss://db.example.org" : "connect-src 'self' https: wss:",
    );
  });
  it("dopuszcza tag Google: gtag.js w script-src, kolektory GA4 i Google Ads w connect-src", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://db.example.org");
    vi.stubEnv("SUPABASE_URL", "");
    const csp =
      applySecurityHeaders(request(), document()).headers.get("content-security-policy") ?? "";
    const directive = (name: string) =>
      csp
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${name} `)) ?? "";

    expect(directive("script-src")).toContain("https://*.googletagmanager.com");
    expect(directive("script-src")).toContain("https://www.googleadservices.com");
    // example.org nie jest hostem podglądu: produkcja bez 'unsafe-eval' i bez
    // otwartego `https:` - tylko wskazane hosty.
    expect(directive("script-src")).not.toContain("'unsafe-eval'");
    expect(directive("script-src")).not.toMatch(/\shttps:(\s|$)/);
    for (const host of [
      "https://*.google-analytics.com",
      "https://*.analytics.google.com",
      "https://analytics.google.com",
      "https://www.google.com",
      "https://googleads.g.doubleclick.net",
      "https://pagead2.googlesyndication.com",
      "https://ad.doubleclick.net",
    ]) {
      expect(directive("connect-src")).toContain(host);
    }
    expect(directive("connect-src")).not.toMatch(/\shttps:(\s|$)/);
  });
  it("dopuszcza piksel Meta: fbevents.js w script-src, zdarzenia /tr w connect-src", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://db.example.org");
    vi.stubEnv("SUPABASE_URL", "");
    const csp =
      applySecurityHeaders(request(), document()).headers.get("content-security-policy") ?? "";
    const directive = (name: string) =>
      csp
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${name} `)) ?? "";
    expect(directive("script-src")).toContain("https://connect.facebook.net");
    expect(directive("connect-src")).toContain("https://www.facebook.com");
    // Paczki kilku zdarzeń piksel wysyła formularzem POST do www.facebook.com/tr.
    expect(directive("form-action")).toBe("form-action 'self' https://www.facebook.com");
  });
  it("dopuszcza LinkedIn Insight: insight.min.js w script-src, zdarzenia w connect-src", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://db.example.org");
    vi.stubEnv("SUPABASE_URL", "");
    const csp =
      applySecurityHeaders(request(), document()).headers.get("content-security-policy") ?? "";
    const directive = (name: string) =>
      csp
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${name} `)) ?? "";
    expect(directive("script-src")).toContain("https://snap.licdn.com");
    expect(directive("connect-src")).toContain("https://px.ads.linkedin.com");
    expect(directive("connect-src")).not.toMatch(/\shttps:(\s|$)/);
  });
  it("dopuszcza piksel X: uwt.js w script-src, beacony zdarzeń w connect-src, piksele przez img-src https:", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://db.example.org");
    vi.stubEnv("SUPABASE_URL", "");
    const csp =
      applySecurityHeaders(request(), document()).headers.get("content-security-policy") ?? "";
    const directive = (name: string) =>
      csp
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${name} `)) ?? "";
    // Hosty wymagane przez X Pixel Helper + hosty beaconów uwt.js (t.co/adsct).
    for (const host of [
      "https://static.ads-twitter.com",
      "https://ads-twitter.com",
      "https://ads-api.twitter.com",
      "https://analytics.twitter.com",
      "https://analytics.x.com",
      "https://t.co",
    ]) {
      expect(directive("script-src")).toContain(host);
      expect(directive("connect-src")).toContain(host);
    }
    expect(directive("connect-src")).not.toMatch(/\shttps:(\s|$)/);
    expect(directive("img-src")).toContain("https:");
  });
  it("dopuszcza Microsoft Clarity: znacznik i skrypt w script-src, dane w connect-src", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://db.example.org");
    vi.stubEnv("SUPABASE_URL", "");
    const csp =
      applySecurityHeaders(request(), document()).headers.get("content-security-policy") ?? "";
    const directive = (name: string) =>
      csp
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${name} `)) ?? "";
    expect(directive("script-src")).toContain("https://www.clarity.ms");
    expect(directive("script-src")).toContain("https://scripts.clarity.ms");
    expect(directive("connect-src")).toContain("https://*.clarity.ms");
  });
  it("preserves existing CSP and HSTS", () => {
    const res = document();
    res.headers.set("content-security-policy", "default-src 'none'");
    res.headers.set("strict-transport-security", "max-age=10");
    const out = applySecurityHeaders(request(), res);
    expect(out.headers.get("content-security-policy")).toBe("default-src 'none'");
    expect(out.headers.get("strict-transport-security")).toBe("max-age=10");
  });
  it("permits framing only for preview hosts and omits HSTS on HTTP", () => {
    const res = document();
    res.headers.set("x-frame-options", "DENY");
    const out = applySecurityHeaders(new Request("http://localhost/"), res);
    expect(out.headers.get("x-frame-options")).toBeNull();
    expect(out.headers.get("strict-transport-security")).toBeNull();
    expect(out.headers.get("content-security-policy")).toContain("'unsafe-eval'");
  });
});

describe("www -> apex canonical host", () => {
  it("answers a permanent 301 to the apex, keeping path and query", async () => {
    const next = vi.fn(async () => document());
    const res = response(
      await run(2, new Request("https://www.neweuropeanstrategies.com/analizy/x?utm=1"), next),
    );
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://neweuropeanstrategies.com/analizy/x?utm=1");
    expect(next).not.toHaveBeenCalled();
  });
  it("redirects HEAD as well, but lets non-GET methods through", async () => {
    const head = new Request("https://www.neweuropeanstrategies.com/", { method: "HEAD" });
    expect(response(await run(2, head)).status).toBe(301);
    const post = new Request("https://www.neweuropeanstrategies.com/_serverFn/x", {
      method: "POST",
    });
    expect(response(await run(2, post)).status).toBe(200);
  });
  it("is a no-op on the apex and on other hosts", async () => {
    expect(response(await run(2, new Request("https://neweuropeanstrategies.com/"))).status).toBe(
      200,
    );
    expect(response(await run(2, new Request("https://www.example.org/"))).status).toBe(200);
  });
});
