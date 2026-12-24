// Komunikat ekranów pieniędzy i członków, których baza nie odda redaktorowi.
import i18n from "@/lib/i18n";

const pl = {
  adminOnly: {
    title: "Brak uprawnień",
    body: "Te dane widzi wyłącznie administrator serwisu. To nie znaczy, że lista jest pusta - Twoja rola nie ma do niej dostępu.",
  },
};

const en = {
  adminOnly: {
    title: "No permission",
    body: "Only a site administrator can see this data. It does not mean the list is empty - your role cannot access it.",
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
