// Nakładka i18n NAGŁÓWKA DOKUMENTU strony decyzji kandydata o zgodzie na
// przyszłe rekrutacje (`/rekrutacja/zgoda`, docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md).
//
// OSOBNY PLIK, NIE `i18n-career-consent`: `head()` trasy jedzie w chunku
// startowym każdej strony czytelnika, więc tu stoją tylko dwa zdania
// nagłówka; słownik strony ładuje się z jej chunku. Precedens:
// `i18n-newsletter-keep-head`.
//
// UWAGA NA ARKUSZ CSS: plik skanuje generator arkusza publicznego - żadne
// angielskie słowo niżej nie jest nazwą klasy Tailwinda.
import i18n from "@/lib/i18n";

const pl = {
  careerConsent: {
    metaTitle: "Rekrutacja - zgoda na przyszłe rekrutacje",
    metaDescription:
      "Wyraź, przedłuż albo wycofaj zgodę na udział w przyszłych rekrutacjach Fundacji New European Strategies.",
  },
};

const en: typeof pl = {
  careerConsent: {
    metaTitle: "Recruitment - consent to future recruitment",
    metaDescription:
      "Give, extend or withdraw your consent to future recruitment by Fundacja New European Strategies.",
  },
};

i18n.addResourceBundle("pl", "translation", pl, true, true);
i18n.addResourceBundle("en", "translation", en, true, true);
