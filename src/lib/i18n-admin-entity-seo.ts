// Słownik karty SEO wydarzenia, kategorii, programu i profilu autora.
import i18n from "@/lib/i18n";

const pl = {
  adminEntitySeo: {
    title: "SEO",
    open: "SEO: {{name}}",
    dialogDescription: "Wynik w Google i ocena treści tej strony.",
    intro:
      "Tytuł i opis, które Google pokaże dla tej strony. Puste pole zostawia tekst wyliczony z treści.",
    language: "Wersja językowa",
    titleHint: "Trafia do wyniku w Google i na kartę przeglądarki dokładnie tak, jak go wpiszesz.",
    descriptionHint: "Krótka zapowiedź strony pod tytułem w Google i w podglądzie linku.",
    noindexHint: {
      event:
        "Google nie pokaże strony wydarzenia ani jej zakładek. Adres znika też z mapy witryny.",
      category: "Google nie pokaże strony kategorii. Wpisy z tej kategorii zostają widoczne.",
      program: "Google nie pokaże strony programu. Adres znika też z mapy witryny.",
      author: "Google nie pokaże tego profilu. Adres znika też z mapy witryny.",
    },
    noindexHelp:
      "Prośba do wyszukiwarek, żeby nie pokazywały strony w wynikach. Strona dalej działa i otworzy ją każdy, kto ma link.",
    previewHelp:
      "Tak strona wygląda na liście wyników. Google czasem sam wybiera inny fragment tekstu.",
    hiddenByRoute:
      "Google i tak nie pokazuje jeszcze tego profilu: wymaga odznaki eksperta, obszaru ekspertyzy, programu albo publikacji.",
    analysed: {
      event: "Analiza czyta zapisany opis wydarzenia.",
      category: "Analiza czyta zapisany opis kategorii.",
      program: "Analiza czyta hasło, tezę i pytania badawcze ze strony programu.",
      author: "Analiza czyta zapisany biogram: pełny, a gdy go nie ma - krótki.",
    },
    loadError: "Nie udało się wczytać pól SEO.",
    missing: {
      event: "Nie ma już tego wydarzenia.",
      category: "Nie ma już tej kategorii.",
      program: "Nie ma już tego programu.",
      author:
        "Ta osoba nie ma jeszcze profilu autora. Pola SEO pojawią się, gdy zapisze w nim choćby biogram.",
    },
    notDeployed: "Zapis tytułu i opisu ruszy po wdrożeniu migracji bazy danych.",
    save: "Zapisz SEO",
    saving: "Zapisuję…",
    saved: "Zapisano. Na stronie zmiana pojawi się zwykle w ciągu kwadransa.",
    unsaved: "Masz niezapisane zmiany.",
    saveError: "Nie udało się zapisać. Teksty zostały w polach - spróbuj jeszcze raz.",
  },
};

const en: typeof pl = {
  adminEntitySeo: {
    title: "SEO",
    open: "SEO: {{name}}",
    dialogDescription: "The Google result and the content score of this page.",
    intro:
      "The title and description Google shows for this page. An empty field keeps the text derived from the content.",
    language: "Language version",
    titleHint: "Goes to the Google result and the browser tab exactly as you type it.",
    descriptionHint: "A short preview of the page under the title in Google and in link previews.",
    noindexHint: {
      event:
        "Google will not show the event page or its tabs. The address also leaves the sitemap.",
      category: "Google will not show the category page. Posts in this category stay visible.",
      program: "Google will not show the program page. The address also leaves the sitemap.",
      author: "Google will not show this profile. The address also leaves the sitemap.",
    },
    noindexHelp:
      "A request to search engines not to show the page in results. The page still works for anyone with the link.",
    previewHelp:
      "How the page looks in the list of results. Google sometimes picks another passage itself.",
    hiddenByRoute:
      "Google does not show this profile yet anyway: it needs an expert badge, an area of expertise, a program or a publication.",
    analysed: {
      event: "The analysis reads the saved event description.",
      category: "The analysis reads the saved category description.",
      program: "The analysis reads the tagline, thesis and research questions of the program page.",
      author: "The analysis reads the saved biography: the full one or, without it, the short one.",
    },
    loadError: "Could not load the SEO fields.",
    missing: {
      event: "This event no longer exists.",
      category: "This category no longer exists.",
      program: "This program no longer exists.",
      author:
        "This person has no author profile yet. The SEO fields appear once at least a biography is saved in it.",
    },
    notDeployed: "Saving the title and description starts once the database migration is deployed.",
    save: "Save SEO",
    saving: "Saving…",
    saved: "Saved. The page usually shows the change within a quarter of an hour.",
    unsaved: "You have unsaved changes.",
    saveError: "Could not save. Your texts are still in the fields - try again.",
  },
};

let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
ensureI18n();
