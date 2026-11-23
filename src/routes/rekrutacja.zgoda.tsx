// Strona decyzji kandydata o zgodzie na przyszłe rekrutacje
// (docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md, D.6, T7).
//
// Wiadomości E0-E4 linkują do endpointu API (`careerConsentUrl`), który GET
// z przeglądarki przekierowuje 303 tutaj z `?token=…&lang=…&intent=…`. Strona
// najpierw sprawdza token (GET walidacyjny - bez zmian w bazie), a decyzję
// zapisuje dopiero kliknięcie przycisku (POST). Skaner linków w bramce
// pocztowej wykonuje wyłącznie GET, więc nie udzieli ani nie wycofa zgody za
// kandydata. Strona pokazuje treść kanoniczną zgody - tę samą, którą zapisze
// rejestr zgód.
//
// Język: endpoint przekierowuje na ścieżkę w języku wiadomości
// (`/en/rekrutacja/zgoda` dla EN), więc cały dokument - `html lang`, nagłówek,
// stopka - jest w języku kandydata. Parametr `lang` z linku zostaje jako
// pierwszeństwo dla karty; czyta go SSR i klient (`validateSearch`), więc
// napisy nie zmieniają się przy hydratacji.
//
// Cache: adres niesie token decyzji (poświadczenie udzielenia albo wycofania
// zgody), więc dokument deklaruje `private, no-store` sam (`beforeLoad`,
// wzorzec `/admin`) - tylko przeglądarka kandydata, żaden wspólny cache.
// Nie przez `PUBLIC_DOCUMENT_DENY_PREFIXES`: ta lista jedzie w regułach
// spekulacyjnych w `<head>` KAŻDEJ strony, a na tę stronę nic nie linkuje.
//
// Chunk startowy: `head()` i `validateSearch` czytają wyłącznie maleńką
// nakładkę nagłówka i literał ścieżki; słownik strony i logika odpowiedzi
// trafiają do chunku strony (wzorzec `/newsletter/keep`).
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Loader2, UserCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import i18n from "@/lib/i18n";
import { ensureI18n } from "@/lib/i18n-career-consent";
import "@/lib/i18n-career-consent-head";
import { normalizeLang, type AppLang } from "@/lib/i18n/localePath";
import { cacheControlHeader } from "@/lib/http/cachePolicy";
import { setCacheControlHeader } from "@/lib/http/responseHeaders";
import {
  CAREER_CONSENT_API_PATH,
  careerConsentStateOf,
  type CareerConsentIntent,
  type CareerConsentPageState,
  type CareerConsentResponseBody,
} from "@/lib/careers/futureConsentLink";
import {
  formatRecruitmentDate,
  RECRUITMENT_FUTURE_KEY,
  recruitmentConsentText,
  recruitmentNoticeHref,
} from "@/lib/careers/recruitmentConsent";
import { LEGAL_CONTACT_EMAIL } from "@/lib/legal/entity";
import { activeLang } from "@/lib/seo/head";
import { buildContentHead, SITE_NAME } from "@/lib/seo/meta";
import { getRequestUrl } from "@/lib/seo/request";

/** Polityka dokumentu z tokenem - stała modułu, żeby nie liczyć jej co żądanie. */
const NO_STORE = /* @__PURE__ */ cacheControlHeader({ cacheable: false });

interface ConsentSearch {
  token?: string;
  lang?: AppLang;
  intent?: CareerConsentIntent;
}

export const Route = createFileRoute("/rekrutacja/zgoda")({
  validateSearch: (search: Record<string, unknown>): ConsentSearch => ({
    token: typeof search.token === "string" && search.token ? search.token : undefined,
    lang: normalizeLang(typeof search.lang === "string" ? search.lang : null) ?? undefined,
    intent: search.intent === "grant" || search.intent === "withdraw" ? search.intent : undefined,
  }),
  beforeLoad: () => {
    if (import.meta.env.SSR || import.meta.env.DEV) setCacheControlHeader(NO_STORE);
  },
  head: () => {
    const url = getRequestUrl() || "/rekrutacja/zgoda";
    let lang = activeLang(url);
    try {
      lang = normalizeLang(new URL(url, "http://x").searchParams.get("lang")) ?? lang;
    } catch {
      // Nieparsowalny adres - zostaje język interfejsu.
    }
    const t = i18n.getFixedT(lang);
    return buildContentHead({
      url,
      lang,
      type: "website",
      title: `${t("careerConsent.metaTitle")} - ${SITE_NAME}`,
      description: t("careerConsent.metaDescription"),
      robots: "noindex, nofollow",
    });
  },
  component: CareerConsentPage,
});

async function readBody(response: Response): Promise<CareerConsentResponseBody> {
  try {
    return (await response.json()) as CareerConsentResponseBody;
  } catch {
    return {};
  }
}

type FinalState = Exclude<CareerConsentPageState, "loading" | "confirm">;

const TITLE_KEY: Record<FinalState, string> = {
  granted: "careerConsent.grantedTitle",
  extended: "careerConsent.extendedTitle",
  withdrawn: "careerConsent.withdrawnTitle",
  notActive: "careerConsent.notActiveTitle",
  stale: "careerConsent.staleTitle",
  gone: "careerConsent.goneTitle",
  expired: "careerConsent.expiredTitle",
  invalid: "careerConsent.invalidTitle",
  rateLimited: "careerConsent.errorTitle",
  error: "careerConsent.errorTitle",
};

const BODY_KEY: Record<FinalState, string> = {
  granted: "careerConsent.grantedBody",
  extended: "careerConsent.extendedBody",
  withdrawn: "careerConsent.withdrawnBody",
  notActive: "careerConsent.notActiveBody",
  stale: "careerConsent.staleBody",
  gone: "careerConsent.goneBody",
  expired: "careerConsent.expiredBody",
  invalid: "careerConsent.invalidBody",
  rateLimited: "careerConsent.rateLimitedBody",
  error: "careerConsent.errorBody",
};

function CareerConsentPage() {
  ensureI18n();
  const search = Route.useSearch();
  const { i18n: instance } = useTranslation();
  const lang: AppLang = search.lang ?? normalizeLang(instance.language) ?? "pl";
  const t = useMemo(() => i18n.getFixedT(lang), [lang]);
  const token = search.token ?? "";
  const [state, setState] = useState<CareerConsentPageState>(token ? "loading" : "invalid");
  const [busy, setBusy] = useState(false);
  const [lastDecision, setLastDecision] = useState<CareerConsentIntent | null>(null);
  const [until, setUntil] = useState<string | null>(null);
  // Ponowienie SPRAWDZENIA linku (awaria sieci przed jakąkolwiek decyzją).
  const [checkAttempt, setCheckAttempt] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch(`${CAREER_CONSENT_API_PATH}?token=${encodeURIComponent(token)}`, {
      headers: { Accept: "application/json" },
    })
      .then(async (response) => {
        const body = await readBody(response);
        if (!cancelled) setState(body.ok ? "confirm" : careerConsentStateOf(response.status, body));
      })
      .catch(() => {
        if (!cancelled) setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [token, checkAttempt]);

  async function decide(decision: CareerConsentIntent) {
    setBusy(true);
    setLastDecision(decision);
    try {
      const response = await fetch(CAREER_CONSENT_API_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, decision, lang }),
      });
      const body = await readBody(response);
      setUntil(typeof body.until === "string" ? body.until : null);
      setState(careerConsentStateOf(response.status, body));
    } catch {
      setState("error");
    } finally {
      setBusy(false);
    }
  }

  const positive = state === "granted" || state === "extended" || state === "withdrawn";
  const retryable = state === "error" || state === "rateLimited";
  // Błąd przed decyzją dotyczy sprawdzenia linku - nic nie zostało zapisane.
  const checkFailed = retryable && lastDecision === null;
  // Ta sama strefa co potwierdzenie E4 (Europe/Warsaw) - jeden dzień w obu.
  const dateLabel = until ? formatRecruitmentDate(new Date(until), lang) : "";
  // Akcja z linku idzie pierwsza, ale strona zawsze pokazuje obie - kandydat
  // decyduje tutaj, nie w mailu.
  const withdrawFirst = search.intent === "withdraw";

  const grantButton = (
    <Button
      key="grant"
      type="button"
      onClick={() => decide("grant")}
      disabled={busy}
      variant={withdrawFirst ? "outline" : "default"}
    >
      {busy && lastDecision === "grant" ? t("careerConsent.working") : t("careerConsent.grantBtn")}
    </Button>
  );
  const withdrawButton = (
    <Button
      key="withdraw"
      type="button"
      onClick={() => decide("withdraw")}
      disabled={busy}
      variant={withdrawFirst ? "default" : "outline"}
    >
      {busy && lastDecision === "withdraw"
        ? t("careerConsent.working")
        : t("careerConsent.withdrawBtn")}
    </Button>
  );

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div
        className="max-w-lg w-full text-center border border-border rounded-xl p-8 bg-card space-y-3"
        aria-live="polite"
      >
        {state === "loading" && (
          <>
            <Loader2 className="w-10 h-10 mx-auto animate-spin text-brand" aria-hidden="true" />
            <p>{t("careerConsent.loading")}</p>
          </>
        )}
        {state === "confirm" && (
          <>
            <UserCheck className="w-10 h-10 mx-auto text-brand" aria-hidden="true" />
            <h1 className="font-display text-2xl">{t("careerConsent.title")}</h1>
            <p className="text-sm text-muted-foreground">{t("careerConsent.body")}</p>
            <blockquote
              data-testid="career-consent-text"
              className="text-left text-sm border-l-2 border-border pl-3 text-muted-foreground"
            >
              {recruitmentConsentText(RECRUITMENT_FUTURE_KEY, lang)}
            </blockquote>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {withdrawFirst ? [withdrawButton, grantButton] : [grantButton, withdrawButton]}
            </div>
          </>
        )}
        {state !== "loading" && state !== "confirm" && (
          <>
            {positive ? (
              <CheckCircle2 className="w-10 h-10 mx-auto text-brand" aria-hidden="true" />
            ) : (
              <XCircle className="w-10 h-10 mx-auto text-destructive" aria-hidden="true" />
            )}
            <h1 className="font-display text-2xl">{t(TITLE_KEY[state])}</h1>
            <p className="text-sm text-muted-foreground">
              {t(checkFailed ? "careerConsent.checkErrorBody" : BODY_KEY[state], {
                date: dateLabel,
                email: LEGAL_CONTACT_EMAIL,
              })}
            </p>
            {retryable && (
              <Button
                type="button"
                onClick={() => {
                  if (lastDecision) {
                    void decide(lastDecision);
                  } else {
                    setState("loading");
                    setCheckAttempt((n) => n + 1);
                  }
                }}
                disabled={busy}
                className="mt-2"
              >
                {busy ? t("careerConsent.working") : t("careerConsent.retryBtn")}
              </Button>
            )}
          </>
        )}
        <p className="text-xs text-muted-foreground">
          <a href={recruitmentNoticeHref(lang)} className="text-brand hover:underline">
            {t("careerConsent.noticeLink")}
          </a>
        </p>
        <Link to="/" className="inline-block mt-2 text-sm text-brand hover:underline">
          {t("careerConsent.backHome")}
        </Link>
      </div>
    </div>
  );
}
