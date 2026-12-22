// Słownik bloku „Dyskusja w klubie" pod artykułem (PL/EN).
//
// OSOBNY PLIK, NIE `i18n-club.ts`: słownik klubów waży ponad 40 KB gzip, a tu
// potrzeba kilku zdań. Import słownika klubów kazałby każdemu czytelnikowi
// artykułu pobrać teksty paneli, których nigdy nie otworzy.
//
// Napisy idą w języku ARTYKUŁU, nie interfejsu, dlatego wywołania podają jawne
// `{ lng: lang }` (wzorzec `i18n-post-experience.ts`).
import i18n from "./i18n";

const pl = {
  postClub: {
    heading: "Dyskusja w klubie",
    listLabel: "Wątki klubowe powiązane z tym artykułem",
    replies_one: "{{count}} odpowiedź",
    replies_few: "{{count}} odpowiedzi",
    replies_many: "{{count}} odpowiedzi",
    replies_other: "{{count}} odpowiedzi",
    lastActivity: "Ostatnia aktywność: {{date}}",
    lead: "Omów ten artykuł z członkami swojego klubu.",
    start: "Rozpocznij dyskusję w klubie",
    chooseClub: "Wybierz klub, w którym chcesz rozpocząć dyskusję",
    startIn: "Rozpocznij dyskusję w klubie: {{club}}",
  },
};

const en = {
  postClub: {
    heading: "Club discussion",
    listLabel: "Club threads linked to this article",
    replies_one: "{{count}} reply",
    replies_other: "{{count}} replies",
    lastActivity: "Last activity: {{date}}",
    lead: "Discuss this article with members of your club.",
    start: "Start a club discussion",
    chooseClub: "Choose the club where you want to start the discussion",
    startIn: "Start a discussion in the club: {{club}}",
  },
};

i18n.addResourceBundle("pl", "translation", pl, true, true);
i18n.addResourceBundle("en", "translation", en, true, true);

export {};
