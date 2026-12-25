// Wspólny słownik GLOBALNEGO OBSZARU WGRYWANIA (`@/components/ui/upload-area`).
//
// Obszary wgrywania stoją na kilkunastu powierzchniach (media, CRM, newsletter,
// wydarzenia, kariera, wygląd, wykresy) i przed ujednoliceniem każda miała
// własne mikro-teksty: raz „Wgraj", raz „Kliknij aby wybrac plik", raz sam
// przycisk bez zdania o dozwolonych formatach. Tu stoi WSPÓLNY rdzeń tej
// kopii - zdania o formatach i błędach, etykiety urządzeń podglądu i opisy
// obszarów per rodzaj pliku, które powtarzają się między powierzchniami. Kopia
// charakterystyczna dla jednej powierzchni zostaje w jej własnym słowniku.
//
// Tu stoją zdania, które widzi też czytelnik (profil). Resztę, używaną tylko
// w panelu, ma `i18n-admin-upload-area`.
//
// KLUCZ WCHODZI TU RAZEM Z POWIERZCHNIĄ, KTÓRA GO CZYTA. Zasiane „na zapas”
// ogólne CTA, podmiana i usunięcie pliku, stany wysyłki i przetwarzania,
// zdanie o przeciąganiu i limit rozmiaru (także w wariantach dla wielu
// plików) oraz opisy obszarów audio, danych i dokumentu nie miały ani jednego
// czytelnika - powierzchnie podają własne etykiety przycisków. Tłumacz
// utrzymywał je w dwóch językach, a poprawka wniesiona w nie nie zmieniała
// żadnego ekranu. Pilnuje tego src/lib/__tests__/overlayReaders.test.ts.
//
// Nakładka rejestruje się side-effectem importu; plik, który używa kluczy
// `uploadArea.*`, MUSI ją zaimportować.
import i18n from "./i18n";

const pl = {
  uploadArea: {
    badType: "Ten plik ma niedozwolony typ ({{name}}). Wgraj plik z listy dozwolonych formatów.",
    image: {
      description: "Przeciągnij obraz tutaj albo wybierz go z dysku.",
    },
  },
};

const en = {
  uploadArea: {
    badType: "This file has a disallowed type ({{name}}). Upload one of the allowed formats.",
    image: {
      description: "Drag an image here, or pick one from your disk.",
    },
  },
};

i18n.addResourceBundle("pl", "translation", pl, true, true);
i18n.addResourceBundle("en", "translation", en, true, true);

export {};
