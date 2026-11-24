// i18n strony decyzji kandydata o zgodzie na przyszłe rekrutacje
// (`/rekrutacja/zgoda`, docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md, D.6) - PL/EN.
//
// Nakładka ładowana WYŁĄCZNIE z chunku komponentu strony (`ensureI18n()`
// w komponencie) - napisy nie trafiają do słownika rdzenia. Dwa zdania
// nagłówka dokumentu: `i18n-career-consent-head.ts`.
//
// Treść SAMEJ zgody nie żyje w słowniku: strona pokazuje treść kanoniczną
// wersji z `lib/careers/recruitmentConsent.ts` - tę samą, którą zapisuje
// rejestr zgód.
//
// UWAGA NA ARKUSZ CSS: pliki `src/**` skanuje generator arkusza publicznego -
// żadne angielskie słowo niżej nie jest nazwą klasy Tailwinda.
import i18n from "@/lib/i18n";

const pl = {
  careerConsent: {
    loading: "Sprawdzamy link…",
    title: "Zgoda na udział w przyszłych rekrutacjach",
    body: "Możesz wyrazić albo przedłużyć zgodę na 12 miesięcy od dzisiaj, albo ją wycofać. Treść zgody:",
    grantBtn: "Wyrażam zgodę na 12 miesięcy",
    withdrawBtn: "Wycofuję zgodę",
    working: "Zapisujemy…",
    grantedTitle: "Dziękujemy - zgoda zapisana",
    grantedBody: "Zgoda obowiązuje do {{date}}. Potwierdzenie wysłaliśmy e-mailem.",
    extendedTitle: "Zgoda przedłużona",
    extendedBody: "Zgoda obowiązuje do {{date}}. Potwierdzenie wysłaliśmy e-mailem.",
    withdrawnTitle: "Zgoda wycofana",
    withdrawnBody:
      "Nie będziemy wykorzystywać Twoich danych w przyszłych rekrutacjach. Potwierdzenie i informację o dalszym przechowywaniu danych wysłaliśmy e-mailem.",
    notActiveTitle: "Brak ważnej zgody",
    notActiveBody: "Nie masz u nas ważnej zgody na przyszłe rekrutacje - nie ma czego wycofać.",
    staleTitle: "Link nieaktualny",
    staleBody:
      "Ten link został już użyty albo zastąpiony nowszym. Użyj linku z ostatniej wiadomości od nas.",
    goneTitle: "Dane usunięte",
    goneBody: "Twoje zgłoszenie zostało już usunięte zgodnie z okresem przechowywania.",
    expiredTitle: "Link wygasł",
    expiredBody: "Termin ważności tego linku minął. W sprawie swoich danych napisz na {{email}}.",
    invalidTitle: "Nieprawidłowy link",
    invalidBody:
      "Link jest niepełny albo został zmieniony. Otwórz go ponownie z wiadomości e-mail.",
    errorTitle: "Coś poszło nie tak",
    errorBody: "Nie udało się zapisać Twojej decyzji. Spróbuj ponownie za chwilę.",
    checkErrorBody: "Nie udało się sprawdzić linku. Nic nie zostało zapisane - spróbuj ponownie.",
    rateLimitedBody: "Zbyt wiele prób z tego adresu sieci. Spróbuj ponownie za kilka minut.",
    retryBtn: "Spróbuj ponownie",
    noticeLink: "Informacja o przetwarzaniu danych kandydatów",
    backHome: "Wróć na stronę główną",
  },
};

const en: typeof pl = {
  careerConsent: {
    loading: "Checking the link…",
    title: "Consent to future recruitment",
    body: "You can give or extend your consent for 12 months from today, or withdraw it. Consent wording:",
    grantBtn: "I consent for 12 months",
    withdrawBtn: "I withdraw my consent",
    working: "Saving…",
    grantedTitle: "Thank you - consent saved",
    grantedBody: "The consent is valid until {{date}}. We have sent a confirmation by email.",
    extendedTitle: "Consent extended",
    extendedBody: "The consent is valid until {{date}}. We have sent a confirmation by email.",
    withdrawnTitle: "Consent withdrawn",
    withdrawnBody:
      "We will not use your data in future recruitment. We have sent a confirmation by email, with information on how long the data is kept.",
    notActiveTitle: "No valid consent",
    notActiveBody:
      "You have no valid consent to future recruitment with us - there is nothing to withdraw.",
    staleTitle: "Link no longer valid",
    staleBody:
      "This link has already been used or replaced by a newer one. Please use the link from our latest message.",
    goneTitle: "Data deleted",
    goneBody: "Your application has already been deleted in line with the retention period.",
    expiredTitle: "Link expired",
    expiredBody: "This link is no longer valid. For questions about your data, write to {{email}}.",
    invalidTitle: "Invalid link",
    invalidBody: "The link is incomplete or has been altered. Please open it again from the email.",
    errorTitle: "Something went wrong",
    errorBody: "We could not save your decision. Please try again in a moment.",
    checkErrorBody: "We could not check the link. Nothing has been saved - please try again.",
    rateLimitedBody:
      "Too many attempts from this network address. Please try again in a few minutes.",
    retryBtn: "Try again",
    noticeLink: "Information on how we process candidates' data",
    backHome: "Back to the homepage",
  },
};

// Rejestracja przy imporcie (bramki parytetu ładują nakładki globem) oraz
// jawnie z komponentu (`ensureI18n()`).
let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
ensureI18n();
