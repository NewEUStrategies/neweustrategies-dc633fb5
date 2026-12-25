// Teksty ekranu personalizacji, które wskazują, gdzie ustawia się przycisk
// obserwowania w archiwach (rdzeń panelu ma tu tylko nagłówek sekcji).
import i18n from "@/lib/i18n";

const pl = {
  adminPersonalized: {
    archiveFollow:
      "Przycisk obserwowania na stronie kategorii i tagu włączysz w układzie archiwum:",
    archiveCategory: "archiwum kategorii",
    archiveTag: "archiwum tagów",
  },
};

const en: typeof pl = {
  adminPersonalized: {
    archiveFollow: "Turn the follow button on category and tag pages on in the archive layout:",
    archiveCategory: "category archive",
    archiveTag: "tag archive",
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
