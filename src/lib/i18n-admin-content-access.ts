// Teksty o uprawnieniach na ekranach treści (kategorie, tagi, programy,
// podcasty, Web Stories, komentarze): odmowa zapisu bez błędu bazy i zdanie,
// dlaczego rola nie widzi akcji albo listy.
import i18n from "@/lib/i18n";

const pl = {
  adminContentAccess: {
    writeRejected:
      "Nic nie zmieniono. Twoja rola nie pozwala na tę zmianę albo ktoś usunął już ten element.",
    loadError: "Nie udało się wczytać danych. To nie znaczy, że lista jest pusta.",
    retry: "Spróbuj ponownie",
    readOnly: {
      editor: "Zmiany może tu wprowadzać tylko administrator lub redaktor. Możesz przeglądać.",
      admin: "Zmiany może tu wprowadzać tylko administrator. Możesz przeglądać.",
      ownPodcasts:
        "Możesz edytować odcinki, które masz przypisane. Pozostałe odcinki i programy zmienia administrator lub redaktor.",
      storyDelete: "Usuwać historie może tylko administrator.",
      foreignPost:
        "To wpis innej osoby. Zmienić go może jego autor, redaktor lub administrator. Możesz przeglądać.",
      pageAccess: "Dostęp do strony ustawia administrator lub redaktor. Możesz przeglądać.",
    },
  },
};

const en = {
  adminContentAccess: {
    writeRejected:
      "Nothing was changed. Your role does not allow this change, or someone has already removed this item.",
    loadError: "The data could not be loaded. This does not mean the list is empty.",
    retry: "Try again",
    readOnly: {
      editor: "Only an administrator or an editor can make changes here. You can view the list.",
      admin: "Only an administrator can make changes here. You can view the list.",
      ownPodcasts:
        "You can edit episodes assigned to you. Other episodes and shows are changed by an administrator or an editor.",
      storyDelete: "Only an administrator can delete stories.",
      foreignPost:
        "This post belongs to someone else. Its author, an editor or an administrator can change it. You can view it.",
      pageAccess:
        "Access to a page is set by an administrator or an editor. You can view the current rule.",
    },
  },
};

// Jawna rejestracja musi przeżyć tree shaking Vite i Nitro (wzorzec sąsiadów).
let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
ensureI18n();
