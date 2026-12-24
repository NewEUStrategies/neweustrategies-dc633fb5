// Teksty wspólnych zabezpieczeń ekranów ustawień: błąd odczytu, brak
// uprawnień do zapisu, konflikt zapisów i pola, które nie działają na stronie.
import i18n from "@/lib/i18n";

const pl = {
  adminSettingsGuard: {
    loadError:
      "Nie udało się wczytać zapisanych ustawień. Zapis jest zablokowany, żeby nie nadpisać tego, co jest w bazie.",
    notLoaded: "Ustawienia nie są jeszcze wczytane, więc nic nie zapisano.",
    saveConflict:
      "Te ustawienia zapisuje w tej chwili także ktoś inny. Nic nie zapisano - spróbuj jeszcze raz.",
    saveDenied: "Baza odrzuciła zapis: Twoja rola nie pozwala zmieniać tych ustawień.",
    readOnly: {
      admin: "Te ustawienia może zapisać tylko administrator. Możesz je przeglądać.",
      editor: "Te ustawienia może zapisać tylko administrator lub redaktor. Możesz je przeglądać.",
      super_admin: "Te ustawienia może zapisać tylko super administrator. Możesz je przeglądać.",
    },
    inert: {
      field: "To pole nie wpływa jeszcze na serwis. Wartość zapisze się, ale strona jej nie używa.",
      section:
        "Te opcje nie wpływają jeszcze na serwis. Wartości zapiszą się, ale strona ich nie używa.",
    },
    seoForm: {
      fixFirst: "Nic nie zapisano. Popraw pola zaznaczone na czerwono.",
      rssCount: "Wpisz liczbę całkowitą od {{min}} do {{max}}.",
      sameAsInvalid: "To nie są pełne adresy http(s): {{lines}}",
      sameAsTooMany: "Najwyżej {{limit}} adresów, a jest ich {{count}}.",
    },
  },
};

const en = {
  adminSettingsGuard: {
    loadError:
      "The saved settings could not be loaded. Saving is blocked so that it does not overwrite what is in the database.",
    notLoaded: "The settings have not loaded yet, so nothing was saved.",
    saveConflict:
      "Someone else is saving these settings at the same moment. Nothing was saved - please try again.",
    saveDenied: "The database rejected the save: your role cannot change these settings.",
    readOnly: {
      admin: "Only an administrator can save these settings. You can view them.",
      editor: "Only an administrator or an editor can save these settings. You can view them.",
      super_admin: "Only a super administrator can save these settings. You can view them.",
    },
    inert: {
      field:
        "This field does not affect the site yet. The value is saved, but the site does not use it.",
      section:
        "These options do not affect the site yet. The values are saved, but the site does not use them.",
    },
    seoForm: {
      fixFirst: "Nothing was saved. Fix the fields marked in red.",
      rssCount: "Enter a whole number from {{min}} to {{max}}.",
      sameAsInvalid: "These are not full http(s) addresses: {{lines}}",
      sameAsTooMany: "At most {{limit}} addresses, there are {{count}}.",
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
