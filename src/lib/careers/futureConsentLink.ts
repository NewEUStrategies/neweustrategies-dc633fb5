// Link decyzji kandydata (zgoda na przyszłe rekrutacje): adresy, budowa linku
// do maila i stan strony z odpowiedzi endpointu.
//
// Liść BEZ zależności: czyta go publiczna strona `/rekrutacja/zgoda` (chunk
// czytelnika) oraz serwer, który buduje link w wiadomościach E0-E4.
// Wzorzec: `src/lib/privacy/newsletterKeep.ts`.

/** Publiczny endpoint (GET: walidacja / 303 na stronę, POST: decyzja). */
export const CAREER_CONSENT_API_PATH = "/api/public/careers/consent";
/** Strona z przyciskami, na którą GET z przeglądarki robi 303. */
export const CAREER_CONSENT_PAGE_PATH = "/rekrutacja/zgoda";

/** Akcja, którą wiadomość podpowiada (strona i tak pokazuje oba przyciski). */
export type CareerConsentIntent = "grant" | "withdraw";

/** Ważność linku zaproszenia do bazy kandydatów (E1) w dniach. */
export const CAREER_CONSENT_INVITE_TTL_DAYS = 30;

/** Link do maila: endpoint API z tokenem, językiem i podpowiedzianą akcją. */
export function careerConsentUrl(
  origin: string,
  token: string,
  lang: "pl" | "en",
  intent: CareerConsentIntent,
): string {
  const url = new URL(CAREER_CONSENT_API_PATH, origin);
  url.searchParams.set("token", token);
  url.searchParams.set("lang", lang);
  url.searchParams.set("intent", intent);
  return url.toString();
}

/** Stan strony `/rekrutacja/zgoda`. */
export type CareerConsentPageState =
  | "loading"
  | "confirm"
  | "granted"
  | "extended"
  | "withdrawn"
  | "notActive"
  | "stale"
  | "gone"
  | "expired"
  | "invalid"
  | "rateLimited"
  | "error";

/** Ciało odpowiedzi endpointu (bez danych osoby). */
export interface CareerConsentResponseBody {
  ok?: boolean;
  result?: string;
  /** Data końca zgody (ISO) - do pokazania na stronie po udzieleniu. */
  until?: string | null;
  error?: string;
}

/**
 * Odpowiedź endpointu -> stan strony. Kody są kontraktem trasy
 * `api.public.careers.consent.ts`; nieznany kod = ogólny błąd z ponowieniem.
 */
export function careerConsentStateOf(
  status: number,
  body: CareerConsentResponseBody,
): CareerConsentPageState {
  if (body.ok) {
    switch (body.result) {
      case "granted":
        return "granted";
      case "extended":
        return "extended";
      case "withdrawn":
        return "withdrawn";
      default:
        return "confirm";
    }
  }
  switch (body.error) {
    case "not_active":
      return "notActive";
    case "stale":
      return "stale";
    case "not_found":
      return "gone";
    case "expired":
      return "expired";
    case "invalid_token":
      return "invalid";
    case "rate_limited":
      return "rateLimited";
    default:
      return status === 429 ? "rateLimited" : "error";
  }
}
