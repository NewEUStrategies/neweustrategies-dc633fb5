// Nakładka i18n własnej widoczności na listach wydarzenia (`OwnVisibilityArea`), PL/EN.
//
// OSOBNY PLIK, bo te karty stoją na dwóch powierzchniach z dwoma słownikami (lista
// uczestników wydarzenia i katalog giełdy), a nakładki są niepodzielne: kopia
// w obu pozwoliłaby zdaniom o ZGODZIE rozjechać się między ekranami.
//
// ZAKRES ZGODY JEST TEN SAM, CO W PROFILU. `profilePrivacy.discoverableHint`
// w `i18n-chat.ts` powtarza zdania `effects` słowo w słowo i pilnuje tego test -
// zmiana skutku włączenia widoczności wymaga poprawki w obu miejscach.
//
// CZAT: „PRYWATNA ROZMOWA", NIE „WIADOMOŚĆ". Do kręgu (czat grupowy) może dodać
// także osoba spoza sieci kontaktów, niezależnie od tej zgody.
import i18n from "@/lib/i18n";

export const accountVisibilityPl = {
  accountVisibility: {
    area: "Moja widoczność",
    title: "Nie ma Cię na tej liście, bo Twoje konto jest ukryte",
    scope: "Włączenie widoczności działa w całym serwisie, nie tylko na tym wydarzeniu:",
    effects: {
      search:
        "Zalogowani użytkownicy znajdą Cię w wyszukiwarce osób i zobaczą Twój profil: imię i nazwisko, zdjęcie, stanowisko, firmę oraz inne podane informacje, na przykład opis, lokalizację i linki.",
      contact:
        "Będą mogli zaprosić Cię do sieci kontaktów. Prywatną rozmowę na czacie zaczną dopiero, gdy przyjmiesz zaproszenie.",
      events:
        "Pojawisz się na listach uczestników wydarzeń, w których bierzesz udział, z wyjątkiem tych, na których masz wyłączoną widoczność. Jeśli udostępniasz uczestnikom e-mail lub telefon, zobaczą je przy Twoim nazwisku. Tam, gdzie działa giełda spotkań, uczestnicy będą mogli zaprosić Cię na spotkanie.",
      communities:
        "Mogą Cię też zobaczyć osoby przeglądające kluby, do których należysz, i dossier, które obserwujesz. Jeśli masz punkty za aktywność, pojawisz się na tablicy kontrybutorów razem z ich źródłami, na przykład udziałem w wydarzeniach, komentarzami i głosami w ankietach.",
    },
    reversible: "Widoczność możesz wyłączyć w każdej chwili w ustawieniach prywatności profilu.",
    turnOn: "Włącz widoczność konta",
    privacyLink: "Ustawienia prywatności",
    saved: "Twoje konto jest teraz widoczne dla zalogowanych użytkowników.",
    saveError: "Nie udało się włączyć widoczności konta. Spróbuj ponownie.",
    elsewhere: {
      title: "Nie ma Cię na tej liście, bo Twoje konto należy do innego serwisu",
      body: "Na listach tego wydarzenia pokazujemy tylko osoby, które mają konto w tym serwisie. Twój udział w wydarzeniu pozostaje bez zmian.",
    },
  },
} as const;

export const accountVisibilityEn = {
  accountVisibility: {
    area: "My visibility",
    title: "You are not on this list because your account is hidden",
    scope: "Turning visibility on applies across the whole site, not only to this event:",
    effects: {
      search:
        "Signed-in users will find you in the people search and see your profile: name, photo, job title, company and other details you have added, such as your bio, location and links.",
      contact:
        "They will be able to invite you to their contact network. They can start a private chat with you only after you accept.",
      events:
        "You will appear on the attendee lists of the events you take part in, except those where your visibility is turned off. If you share your e-mail or phone with attendees, they will see it next to your name. Where the meeting exchange is running, participants will be able to invite you to a meeting.",
      communities:
        "People browsing the clubs you belong to and the dossiers you follow may also see you. If you have activity points, you will appear on the contributor board together with their sources, for example event attendance, comments and poll votes.",
    },
    reversible: "You can turn visibility off at any time in your profile privacy settings.",
    turnOn: "Turn on account visibility",
    privacyLink: "Privacy settings",
    saved: "Your account is now visible to signed-in users.",
    saveError: "Could not turn on account visibility. Please try again.",
    elsewhere: {
      title: "You are not on this list because your account belongs to another site",
      body: "The lists for this event only show people who have an account on this site. Your place at the event stays the same.",
    },
  },
} as const;

// Explicit registration must survive both Vite and Nitro tree shaking.
// Keep the legacy side-effect import contract, and avoid repeated deep merges.
let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", accountVisibilityPl, true, true);
  i18n.addResourceBundle("en", "translation", accountVisibilityEn, true, true);
}
ensureI18n();
