// Zgody i informacja dla kandydatów (/zatrudniamy) - JEDNO ŹRÓDŁO PRAWDY.
//
// PODSTAWA ROZWIĄZANIA (docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md, L1, L3, L4):
//  * Rekrutacja NIE stoi na zgodzie. Bieżący proces to art. 6 ust. 1 lit. b
//    RODO (działania przed zawarciem umowy) oraz - przy umowie o pracę -
//    art. 6 ust. 1 lit. c RODO w zw. z art. 22¹ § 1 KP. Wcześniejsza
//    obowiązkowa „zgoda na przetwarzanie danych w celu rekrutacji" była
//    warunkiem wysyłki, więc nie była dobrowolna (art. 7 ust. 4 RODO), a jej
//    wycofanie formalnie wywracało proces. Kandydat dostaje teraz INFORMACJĘ
//    (art. 13 RODO) z linkiem do klauzuli - bez pola wyboru, bo zapoznanie się
//    z informacją nie jest zgodą.
//  * Zgoda pozostaje tam, gdzie jest właściwą podstawą: przyszłe rekrutacje
//    (art. 6 ust. 1 lit. a RODO) i dane ponad katalog art. 22¹ KP (art. 22¹ᵃ
//    KP). Oba pola są nieobowiązkowe i domyślnie niezaznaczone.
//
// DLACZEGO TREŚCI ŻYJĄ TU, A NIE W SŁOWNIKU i18n: zapis zgody jest dowodem
// (art. 7 ust. 1 RODO). Serwer zastępuje tekst z przeglądarki treścią
// kanoniczną wersji (`canonicalizeRecruitmentConsents`), więc rejestr zgód
// nigdy nie przyjmie tekstu, którego kandydat nie widział, a zmiana
// tłumaczenia nie zmieni po cichu treści już udzielonych zgód. Nowa treść =
// nowa wersja; stare wersje zostają w mapie, żeby dało się odtworzyć dowód.
//
// Moduł jest czysty (bez zależności serwerowych) - czyta go formularz
// publiczny, funkcja serwerowa i testy.

export type RecruitmentLang = "pl" | "en";

/** Wersja klauzuli informacyjnej pokazywanej przy formularzu. */
export const RECRUITMENT_NOTICE_VERSION = "recruitment-notice-2026-11";

/** Zgoda na udział w przyszłych rekrutacjach (baza kandydatów). */
export const RECRUITMENT_FUTURE_KEY = "recruitment_future";
export const RECRUITMENT_FUTURE_VERSION = "recruitment-future-2026-11";

/** Zgoda na dane wykraczające poza art. 22¹ KP (np. zdjęcie w CV). */
export const RECRUITMENT_EXTRA_KEY = "recruitment_extra_data";
export const RECRUITMENT_EXTRA_VERSION = "recruitment-extra-2026-11";

/**
 * Okres ważności zgody na przyszłe rekrutacje (decyzja D2). Liczba jest
 * częścią treści zgody, więc jej zmiana wymaga NOWEJ wersji treści.
 */
export const RECRUITMENT_FUTURE_MONTHS = 12;

/**
 * Okres przechowywania zgłoszenia po zamknięciu procesu bez zgody na
 * przyszłe rekrutacje (decyzja D1) - wartość OPUBLIKOWANA w klauzuli.
 * Wykonanie i wiadomości E0/E1 czytają ustawienie najemcy
 * (`career_settings.cv_retention_days`, domyślnie
 * `RECRUITMENT_RETENTION_DEFAULT_DAYS`); panel ostrzega, gdy ustawienie
 * odbiega od klauzuli.
 */
export const RECRUITMENT_RETENTION_AFTER_CLOSE_MONTHS = 12;
export const RECRUITMENT_RETENTION_DEFAULT_DAYS = 365;

/** Data w strefie administratora - kandydat czyta dzień, nie znacznik czasu. */
export function formatRecruitmentDate(date: Date, lang: RecruitmentLang): string {
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "pl-PL", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Warsaw",
  }).format(date);
}

function plCount(n: number, one: string, few: string, many: string): string {
  if (n === 1) return `${n} ${one}`;
  const mod10 = n % 10;
  const mod100 = n % 100;
  return `${n} ${mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? few : many}`;
}

/**
 * Okres przechowywania z ustawienia najemcy (dni) słowami, tak jak w
 * klauzuli: pełne lata jako miesiące (365 -> „12 miesięcy"), reszta w dniach.
 */
export function formatRetentionPeriod(days: number, lang: RecruitmentLang): string {
  const safe =
    Number.isFinite(days) && days > 0 ? Math.round(days) : RECRUITMENT_RETENTION_DEFAULT_DAYS;
  if (safe % 365 === 0) {
    const months = (safe / 365) * 12;
    return lang === "en" ? `${months} months` : plCount(months, "miesiąc", "miesiące", "miesięcy");
  }
  return lang === "en"
    ? `${safe} ${safe === 1 ? "day" : "days"}`
    : plCount(safe, "dzień", "dni", "dni");
}

export type RecruitmentConsentKey = typeof RECRUITMENT_FUTURE_KEY | typeof RECRUITMENT_EXTRA_KEY;

/** Treści kanoniczne: klucz -> wersja -> język -> tekst. */
export const RECRUITMENT_CONSENT_TEXTS: Readonly<
  Record<RecruitmentConsentKey, Readonly<Record<string, Readonly<Record<RecruitmentLang, string>>>>>
> = {
  [RECRUITMENT_FUTURE_KEY]: {
    [RECRUITMENT_FUTURE_VERSION]: {
      pl: "Wyrażam zgodę na przetwarzanie przez Fundację New European Strategies moich danych osobowych zawartych w zgłoszeniu i CV w celu prowadzenia przyszłych rekrutacji przez 12 miesięcy od dnia wyrażenia zgody. Wiem, że mogę ją wycofać w każdej chwili, a przed jej wygaśnięciem otrzymam pytanie o przedłużenie.",
      en: "I consent to Fundacja New European Strategies processing the personal data contained in my application and CV for the purpose of future recruitment for 12 months from the day I give this consent. I understand that I can withdraw it at any time and that I will be asked whether to extend it before it expires.",
    },
  },
  [RECRUITMENT_EXTRA_KEY]: {
    [RECRUITMENT_EXTRA_VERSION]: {
      pl: "Wyrażam zgodę na przetwarzanie przez Fundację New European Strategies danych zawartych w moim CV, które wykraczają poza zakres wymagany przepisami (np. zdjęcie, zainteresowania), w celu przeprowadzenia tej rekrutacji.",
      en: "I consent to Fundacja New European Strategies processing data in my CV that go beyond the scope required by law (e.g. a photo, interests) for the purpose of this recruitment.",
    },
  },
};

/** Bieżąca wersja każdej zgody - tę pokazuje formularz. */
export const RECRUITMENT_CONSENT_CURRENT: Readonly<Record<RecruitmentConsentKey, string>> = {
  [RECRUITMENT_FUTURE_KEY]: RECRUITMENT_FUTURE_VERSION,
  [RECRUITMENT_EXTRA_KEY]: RECRUITMENT_EXTRA_VERSION,
};

export function recruitmentConsentText(
  key: RecruitmentConsentKey,
  lang: RecruitmentLang,
  version: string = RECRUITMENT_CONSENT_CURRENT[key],
): string | null {
  const byVersion = RECRUITMENT_CONSENT_TEXTS[key];
  if (!Object.prototype.hasOwnProperty.call(byVersion, version)) return null;
  return byVersion[version][lang] ?? null;
}

/** Adres klauzuli informacyjnej dla kandydatów (sekcja polityki prywatności). */
export function recruitmentNoticeHref(lang: RecruitmentLang): string {
  return lang === "en" ? "/en/polityka-prywatnosci#rekrutacja" : "/polityka-prywatnosci#rekrutacja";
}

export interface RecruitmentConsentEntry {
  key: RecruitmentConsentKey;
  text: string;
  version: string;
  given: true;
  lang: RecruitmentLang;
}

/**
 * Pozycje zgód do wysłania z formularza - wyłącznie zaznaczone pola. Brak
 * zaznaczenia nie tworzy wpisu „nie": kandydat niczego nie odmówił, po prostu
 * nie udzielił zgody, a rejestr nie powinien udawać decyzji, której nie było.
 */
export function buildRecruitmentConsents(input: {
  future: boolean;
  extraData: boolean;
  lang: RecruitmentLang;
}): RecruitmentConsentEntry[] {
  const out: RecruitmentConsentEntry[] = [];
  const push = (key: RecruitmentConsentKey) => {
    const version = RECRUITMENT_CONSENT_CURRENT[key];
    const text = recruitmentConsentText(key, input.lang, version);
    if (text) out.push({ key, text, version, given: true, lang: input.lang });
  };
  if (input.future) push(RECRUITMENT_FUTURE_KEY);
  if (input.extraData) push(RECRUITMENT_EXTRA_KEY);
  return out;
}

function isRecruitmentConsentKey(value: string): value is RecruitmentConsentKey {
  return value === RECRUITMENT_FUTURE_KEY || value === RECRUITMENT_EXTRA_KEY;
}

/**
 * Serwerowa normalizacja zgód z formularza rekrutacyjnego.
 *
 * Zostają wyłącznie znane klucze z flagą `given !== false` i ze znaną wersją;
 * tekst jest ZASTĘPOWANY treścią kanoniczną tej wersji w języku zgłoszenia.
 * Wszystko inne odpada - także dawny klucz `recruitment` (obowiązkowa zgoda
 * sprzed 2026-11) i ewentualne wpisy newsletterowe, których ten formularz
 * nie oferuje. Duplikat klucza liczy się raz.
 */
export function canonicalizeRecruitmentConsents(
  entries: ReadonlyArray<{ key: string; text?: string; version?: string; given?: boolean }>,
  lang: RecruitmentLang,
): RecruitmentConsentEntry[] {
  const seen = new Set<RecruitmentConsentKey>();
  const out: RecruitmentConsentEntry[] = [];
  for (const entry of entries) {
    const key = (entry.key ?? "").trim();
    if (!isRecruitmentConsentKey(key) || seen.has(key)) continue;
    if (entry.given === false) continue;
    const version = (entry.version ?? "").trim() || RECRUITMENT_CONSENT_CURRENT[key];
    const text = recruitmentConsentText(key, lang, version);
    if (!text) continue;
    seen.add(key);
    out.push({ key, text, version, given: true, lang });
  }
  return out;
}
