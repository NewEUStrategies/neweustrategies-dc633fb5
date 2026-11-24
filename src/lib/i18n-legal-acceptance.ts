// Słownik akceptacji regulaminu (PL/EN): pole przy rejestracji, okno
// akceptacji (twarde i miękkie), belka o nadchodzącej zmianie i historia
// w centrum prywatności. Rejestracja leniwa jak w `i18n-public-auth.ts`, bo
// formularze rejestracji z bloków CMS renderują się także w SSR.
//
// REGULAMIN TO UMOWA, NIE ZGODA. Żaden napis tutaj nie mówi o „zgodzie”
// na regulamin ani o akceptacji polityki prywatności: polityka prywatności
// jest informacją (art. 13 RODO), a baner cookies zbiera zgody osobno
// (art. 7 ust. 2 RODO) - patrz projekt w `src/lib/legal/acceptance.ts`.
import i18n from "i18next";

const pl = {
  legalAcceptance: {
    field: {
      acceptPre: "Akceptuję ",
      acceptLink: "Regulamin",
      acceptVersion: " (wersja z {{date}})",
      privacyPre: "Zapoznaj się z ",
      privacyLink: "Polityką prywatności",
      privacySuf: " - wyjaśniamy w niej, jak przetwarzamy Twoje dane.",
      required: "Zaakceptuj Regulamin, aby utworzyć konto.",
    },
    links: {
      terms: "Regulamin",
      privacy: "Polityka prywatności",
    },
    gate: {
      hardTitle: "Zaakceptuj Regulamin, aby korzystać z konta",
      hardBody:
        "Twoje konto jest gotowe. Zanim skorzystasz z jego funkcji, zapoznaj się z Regulaminem w wersji z {{date}} i zaakceptuj go. Jeśli nie chcesz tego robić teraz, wyloguj się - publiczne treści możesz czytać bez konta.",
      softLegacyTitle: "Potwierdź Regulamin",
      softLegacyBody:
        "Porządkujemy dokumentację umów. Potwierdź, proszę, że znasz Regulamin w wersji z {{date}}, który obowiązuje Twoje konto.",
      softChangeTitle: "Od {{date}} obowiązuje nowy Regulamin",
      softChangeBody:
        "Wprowadziliśmy istotne zmiany w Regulaminie. Poniżej najważniejsze z nich. Jeśli ich nie akceptujesz, możesz zamknąć konto - prawa z opłaconego okresu pozostają bez zmian.",
      summaryHeading: "Co się zmienia",
      readFull: "Przeczytaj pełny tekst Regulaminu",
      accept: "Akceptuję",
      accepting: "Zapisuję…",
      signOut: "Wyloguj się",
      later: "Przypomnij później",
      closeAccount: "Nie akceptuję - zamknij konto",
      acceptedToast: "Dziękujemy - akceptacja Regulaminu została zapisana.",
      errorToast: "Nie udało się zapisać akceptacji. Spróbuj ponownie.",
      staleToast: "Regulamin właśnie się zmienił - wyświetlamy aktualną wersję.",
    },
    notice: {
      text: "Od {{date}} obowiązuje nowy Regulamin.",
      details: "Zobacz zmiany",
      acceptNow: "Akceptuję teraz",
      dismiss: "Zamknij informację",
      label: "Informacja o zmianie Regulaminu",
    },
    history: {
      title: "Historia akceptacji dokumentów",
      intro:
        "Zapisujemy, którą wersję Regulaminu zaakceptowałeś i kiedy - to dowód warunków, na jakich korzystasz z konta. Nie zapisujemy przy tym adresu IP.",
      empty: "Brak zapisanych akceptacji.",
      loadError: "Nie udało się wczytać historii akceptacji.",
      colDocument: "Dokument",
      colVersion: "Wersja",
      colDate: "Data akceptacji",
      colSource: "Sposób",
      docTerms: "Regulamin",
      sources: {
        signup_password: "Rejestracja",
        signup_google_gate: "Po rejestracji przez Google",
        reaccept_dialog: "Akceptacja zmian",
        notice_bar: "Akceptacja przed wejściem zmian w życie",
        legacy_confirm: "Potwierdzenie istniejącego konta",
      },
    },
  },
};

const en: typeof pl = {
  legalAcceptance: {
    field: {
      acceptPre: "I accept the ",
      acceptLink: "Terms and Conditions",
      acceptVersion: " (version of {{date}})",
      privacyPre: "Please read our ",
      privacyLink: "Privacy Policy",
      privacySuf: " - it explains how we process your data.",
      required: "Accept the Terms and Conditions to create an account.",
    },
    links: {
      terms: "Terms and Conditions",
      privacy: "Privacy Policy",
    },
    gate: {
      hardTitle: "Accept the Terms to use your account",
      hardBody:
        "Your account is ready. Before using its features, please read and accept the Terms and Conditions (version of {{date}}). If you do not want to do this now, sign out - you can read public content without an account.",
      softLegacyTitle: "Confirm the Terms",
      softLegacyBody:
        "We are tidying up our contract records. Please confirm that you know the Terms and Conditions (version of {{date}}) that apply to your account.",
      softChangeTitle: "New Terms apply from {{date}}",
      softChangeBody:
        "We have made material changes to the Terms and Conditions. The main ones are listed below. If you do not accept them, you can close your account - your rights for any period already paid for remain unchanged.",
      summaryHeading: "What is changing",
      readFull: "Read the full Terms and Conditions",
      accept: "I accept",
      accepting: "Saving…",
      signOut: "Sign out",
      later: "Remind me later",
      closeAccount: "I do not accept - close my account",
      acceptedToast: "Thank you - your acceptance of the Terms has been recorded.",
      errorToast: "Could not record your acceptance. Please try again.",
      staleToast: "The Terms have just changed - showing the current version.",
    },
    notice: {
      text: "New Terms and Conditions apply from {{date}}.",
      details: "See the changes",
      acceptNow: "Accept now",
      dismiss: "Dismiss notice",
      label: "Notice of a change to the Terms",
    },
    history: {
      title: "Document acceptance history",
      intro:
        "We record which version of the Terms you accepted and when - it is the evidence of the conditions on which you use your account. We do not record your IP address.",
      empty: "No acceptances recorded.",
      loadError: "Could not load the acceptance history.",
      colDocument: "Document",
      colVersion: "Version",
      colDate: "Accepted on",
      colSource: "How",
      docTerms: "Terms and Conditions",
      sources: {
        signup_password: "Sign-up",
        signup_google_gate: "After signing up with Google",
        reaccept_dialog: "Accepting changes",
        notice_bar: "Accepted before the changes took effect",
        legacy_confirm: "Confirming an existing account",
      },
    },
  },
};

export const legalAcceptancePl = pl;
export const legalAcceptanceEn = en;

let registered = false;
let scheduled = false;
function register(): void {
  if (registered) return;
  registered = true;
  i18n.off("initialized", register);
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
export function ensureLegalAcceptanceI18n(): void {
  if (i18n.isInitialized) register();
  else if (!scheduled) {
    scheduled = true;
    i18n.on("initialized", register);
  }
}
ensureLegalAcceptanceI18n();
