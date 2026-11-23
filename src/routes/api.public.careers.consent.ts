// Publiczny endpoint decyzji kandydata o zgodzie na przyszłe rekrutacje:
// /api/public/careers/consent?token=...&lang=...&intent=...
// (docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md, D.6, T7).
//
// WZORZEC /api/public/newsletter/keep:
//   * GET z przeglądarki (Accept: text/html) -> 303 na stronę
//     /rekrutacja/zgoda z przyciskami; GET z fetch -> walidacja podpisu
//     i terminu tokenu BEZ dostępu do bazy. GET NIGDY NIE MUTUJE: skanery
//     linków w bramkach pocztowych wykonują GET na każdym adresie z maila -
//     gdyby GET udzielał zgody, skaner „przedłużałby" ją za kandydata, który
//     maila nie otworzył (zgoda = wyraźne działanie osoby, art. 4 pkt 11
//     i art. 7 ust. 1 RODO; brak reakcji nigdy nie jest zgodą - motyw 32);
//   * POST (przycisk na stronie) -> limiter per IP -> RPC
//     `career_future_consent_decide` (tylko service_role): nonce z tokenu
//     musi być bieżący (link jednorazowy), decyzja trafia do rejestru zgód,
//     a kandydat dostaje potwierdzenie E4 (udzielenie / przedłużenie) albo E5
//     (wycofanie). Awaria bazy -> 500 (nie cichy sukces).
//
// Treść zgody przy udzieleniu jest KANONICZNA (`recruitmentConsent.ts`), nie
// z ciała żądania. Odpowiedzi nie zawierają adresu e-mail ani niczego, co
// identyfikuje kandydata.
import { createFileRoute } from "@tanstack/react-router";
import { localizedPath, normalizeLang } from "@/lib/i18n/localePath";
import { CAREER_CONSENT_PAGE_PATH, careerConsentUrl } from "@/lib/careers/futureConsentLink";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";

function wantsHtml(accept: string | null): boolean {
  return !!accept && accept.includes("text/html");
}

/**
 * Limit per IP: decyzja to jedno-dwa kliknięcia. 10 na 10 minut jak strony
 * wypisu i potwierdzenia newslettera; brak IP -> fail-open (wycofanie zgody
 * nie może się nie udać człowiekowi zza nietypowego proxy).
 */
const LIMIT = { scope: "careers.consent", max: 10, windowMinutes: 10 } as const;

async function passesRateLimit(request: Request): Promise<boolean> {
  const { rateLimitIpSubject } = await import("@/lib/http/rateLimit");
  const subject = rateLimitIpSubject(request.headers);
  if (subject === "unknown") return true;
  const { rateLimit } = await import("@/lib/server/rate-limit.server");
  return rateLimit({
    scope: LIMIT.scope,
    subjectId: subject,
    max: LIMIT.max,
    windowMinutes: LIMIT.windowMinutes,
  });
}

interface DecisionBody {
  token: string | null;
  decision: "grant" | "withdraw" | null;
  lang: "pl" | "en";
}

async function readBody(request: Request): Promise<DecisionBody> {
  const url = new URL(request.url);
  let token: string | null = url.searchParams.get("token");
  let decision: unknown = null;
  let lang: unknown = url.searchParams.get("lang");
  try {
    if ((request.headers.get("content-type") ?? "").includes("application/json")) {
      const body: unknown = await request.json();
      if (typeof body === "object" && body !== null) {
        const record = body as Record<string, unknown>;
        if (typeof record.token === "string" && record.token) token = record.token;
        decision = record.decision;
        if (typeof record.lang === "string") lang = record.lang;
      }
    }
  } catch {
    // Puste albo nieparsowalne ciało - decyzji nie ma, odpowiedź 400.
  }
  return {
    token,
    decision: decision === "grant" || decision === "withdraw" ? decision : null,
    lang: normalizeLang(typeof lang === "string" ? lang : null) ?? "pl",
  };
}

const RESULTS = [
  "granted",
  "extended",
  "withdrawn",
  "not_active",
  "stale",
  "gone",
  "invalid",
] as const;
type DecideResult = (typeof RESULTS)[number];

interface DecideOutcome {
  result: DecideResult;
  /** Najemca zgłoszenia - lista wykluczeń i dziennik wysyłek bez zgadywania z adresu. */
  tenantId: string | null;
  email: string;
  firstName: string;
  lang: "pl" | "en";
  nonce: string;
  until: Date | null;
  closed: boolean;
  retentionUntil: Date | null;
  purged: boolean;
}

function outcomeOf(data: unknown): DecideOutcome | null {
  if (typeof data !== "object" || data === null) return null;
  const row = data as Record<string, unknown>;
  const result = row.result;
  if (!(RESULTS as readonly unknown[]).includes(result)) return null;
  const date = (value: unknown) => {
    if (typeof value !== "string" || !value) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };
  return {
    result: result as DecideResult,
    tenantId: typeof row.tenant_id === "string" && row.tenant_id ? row.tenant_id : null,
    email: typeof row.email === "string" ? row.email : "",
    firstName: typeof row.first_name === "string" ? row.first_name : "",
    lang: row.lang === "en" ? "en" : "pl",
    nonce: typeof row.nonce === "string" ? row.nonce : "",
    until: date(row.until),
    closed: row.closed === true,
    retentionUntil: date(row.retention_until),
    purged: row.purged === true,
  };
}

/** Potwierdzenie E4/E5. Błąd poczty nie cofa decyzji - zostaje w logu. */
async function sendConfirmation(
  request: Request,
  applicationId: string,
  outcome: DecideOutcome,
): Promise<void> {
  if (!outcome.email || outcome.email === "[redacted]") return;
  try {
    const [{ publicFacingOrigin }, consent, emails, token, tx] = await Promise.all([
      import("@/lib/http/host"),
      import("@/lib/careers/recruitmentConsent"),
      import("@/lib/careers/recruitmentEmails"),
      import("@/lib/careers/futureConsentToken.server"),
      import("@/lib/email/transactional.server"),
    ]);
    const origin = publicFacingOrigin(new URL(request.url).host);
    const noticeUrl = `${origin}${consent.recruitmentNoticeHref(outcome.lang)}`;
    let mail: { subject: string; html: string; text: string } | null = null;
    let key = "";
    if ((outcome.result === "granted" || outcome.result === "extended") && outcome.until) {
      const withdrawToken = token.signCareerConsentToken({
        applicationId,
        nonce: outcome.nonce,
        expiresAt: outcome.until,
      });
      mail = emails.buildConsentGrantedEmail({
        lang: outcome.lang,
        firstName: outcome.firstName,
        futureConsentUntil: outcome.until,
        withdrawUrl: careerConsentUrl(origin, withdrawToken, outcome.lang, "withdraw"),
        noticeUrl,
      });
      key = `career_consent:granted:${applicationId}:${outcome.until.toISOString()}`;
    } else if (outcome.result === "withdrawn") {
      mail = emails.buildConsentWithdrawnEmail({
        lang: outcome.lang,
        firstName: outcome.firstName,
        purged: outcome.purged,
        processOpen: !outcome.closed,
        retentionUntil: outcome.retentionUntil,
        noticeUrl,
      });
      key = `career_consent:withdrawn:${applicationId}:${outcome.nonce}`;
    }
    if (!mail) return;
    const sent = await tx.enqueueRawEmail({
      to: outcome.email,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      label: `career_consent_${outcome.result}`,
      category: "transactional",
      tenantId: outcome.tenantId,
      idempotencyKey: key,
    });
    if (!sent.ok && sent.skipped !== "suppressed") {
      console.error("[careers.consent] confirmation not queued", sent.error ?? sent.skipped);
    }
  } catch (err) {
    console.error(
      "[careers.consent] confirmation failed",
      err instanceof Error ? err.message : err,
    );
  }
}

export const Route = createFileRoute("/api/public/careers/consent")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const token = url.searchParams.get("token");
        if (wantsHtml(request.headers.get("accept"))) {
          // Ścieżka w języku wiadomości: `/en/...` daje całemu dokumentowi
          // (html lang, nagłówek, stopka, baner zgód) język kandydata.
          const lang = normalizeLang(url.searchParams.get("lang"));
          const target = new URL(localizedPath(CAREER_CONSENT_PAGE_PATH, lang ?? "pl"), url.origin);
          if (token) target.searchParams.set("token", token);
          if (lang) target.searchParams.set("lang", lang);
          const intent = url.searchParams.get("intent");
          if (intent === "grant" || intent === "withdraw")
            target.searchParams.set("intent", intent);
          return Response.redirect(target.toString(), 303);
        }
        const { verifyCareerConsentToken } =
          await import("@/lib/careers/futureConsentToken.server");
        const check = verifyCareerConsentToken(token);
        if (check.ok) return Response.json({ ok: true });
        return check.reason === "expired"
          ? Response.json({ ok: false, error: "expired" }, { status: 410 })
          : Response.json({ ok: false, error: "invalid_token" }, { status: 400 });
      },
      POST: async ({ request }) => {
        const body = await readBody(request);
        const { verifyCareerConsentToken } =
          await import("@/lib/careers/futureConsentToken.server");
        const check = verifyCareerConsentToken(body.token);
        if (!check.ok) {
          return check.reason === "expired"
            ? Response.json({ ok: false, error: "expired" }, { status: 410 })
            : Response.json({ ok: false, error: "invalid_token" }, { status: 400 });
        }
        if (!body.decision) {
          return Response.json({ ok: false, error: "invalid_decision" }, { status: 400 });
        }
        if (!(await passesRateLimit(request))) {
          return Response.json({ ok: false, error: "rate_limited" }, { status: 429 });
        }
        const { RECRUITMENT_FUTURE_KEY, RECRUITMENT_FUTURE_VERSION, recruitmentConsentText } =
          await import("@/lib/careers/recruitmentConsent");
        let outcome: DecideOutcome | null = null;
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          // RPC spoza wygenerowanych typów - nazwa literałem (bramka kontraktu TS <-> SQL).
          const { data, error } = await (supabaseAdmin as unknown as RpcCallable).rpc(
            "career_future_consent_decide",
            {
              p_application: check.applicationId,
              p_nonce: check.nonce,
              p_decision: body.decision,
              p_consent_text:
                body.decision === "grant"
                  ? recruitmentConsentText(RECRUITMENT_FUTURE_KEY, body.lang)
                  : null,
              p_consent_version: body.decision === "grant" ? RECRUITMENT_FUTURE_VERSION : null,
              // Język treści, którą kandydat zobaczył - wpis w rejestrze zgód
              // zapisuje tekst i jego język razem.
              p_lang: body.lang,
            },
          );
          outcome = error ? null : outcomeOf(data);
          if (outcome === null) {
            // Komunikat Postgresa niesie nazwy tabel - do klienta stały kod.
            console.error("[careers.consent] decide failed", error?.message ?? "bad shape");
          }
        } catch (err) {
          console.error("[careers.consent] decide threw", err instanceof Error ? err.message : err);
        }
        if (outcome === null) {
          return Response.json({ ok: false, error: "update_failed" }, { status: 500 });
        }
        switch (outcome.result) {
          case "granted":
          case "extended":
          case "withdrawn":
            await sendConfirmation(request, check.applicationId, outcome);
            return Response.json({
              ok: true,
              result: outcome.result,
              until: outcome.result === "withdrawn" ? null : (outcome.until?.toISOString() ?? null),
            });
          case "not_active":
            return Response.json({ ok: false, error: "not_active" }, { status: 409 });
          case "stale":
            return Response.json({ ok: false, error: "stale" }, { status: 409 });
          case "gone":
            return Response.json({ ok: false, error: "not_found" }, { status: 404 });
          default:
            return Response.json({ ok: false, error: "invalid_token" }, { status: 400 });
        }
      },
    },
  },
});
