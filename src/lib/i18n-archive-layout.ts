// i18n stron archiwum kategorii i tagów. Napisy panelu są w `i18n-admin-archive-layout`.
import i18n from "./i18n";

const pl = {
  archiveLayout: {
    breadcrumbs: {
      categories: "Kategorie",
      tags: "Tagi",
    },
    sidebarTitles: {
      popular: "Popularne",
      related: "Powiązane kategorie",
      newsletter: "Newsletter",
      ads: "Reklama",
    },
  },
};

const en: typeof pl = {
  archiveLayout: {
    breadcrumbs: {
      categories: "Categories",
      tags: "Tags",
    },
    sidebarTitles: {
      popular: "Popular",
      related: "Related categories",
      newsletter: "Newsletter",
      ads: "Ad",
    },
  },
};

export {};

// Explicit registration must survive both Vite and Nitro tree shaking.
// Keep the legacy side-effect import contract, and avoid repeated deep merges.
let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
ensureI18n();
