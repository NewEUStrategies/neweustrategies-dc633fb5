// Zasoby i18n dla /admin/crop-sizes - edytor globalnych presetów kadrowania.
import i18n from "@/lib/i18n";

const pl = {
  adminCropSizes: {
    pageTitle: "Rozmiary kadrów",
    intro: "Proporcje i rozmiary, w których serwis podaje obrazy z biblioteki mediów.",
    sectionEdit: "Edycja",
    sectionNew: "Nowy preset",
    name: "Nazwa",
    namePlaceholder: "np. card-4-3",
    ratioW: "Proporcja - szerokość",
    ratioH: "Proporcja - wysokość",
    width: "Szerokość (px)",
    height: "Wysokość (px)",
    order: "Kolejność",
    presets: "Presety ({{count}})",
    regenerate: "Regeneruj miniatury",
    regenerating: "Regenerowanie…",
    presetsHeading: "Presety",
    regenStatus: "Media: {{media}} | rozmiary: {{sizes}} | OK: {{ok}} | błędy: {{failed}}",
    edit: "Edytuj",
    remove: "Usuń",
    empty: "Brak presetów - dodaj pierwszy powyżej.",
    removeConfirmTitle: "Usunąć preset?",
    removeConfirmLabel: "Usuń",
  },
};

const en = {
  adminCropSizes: {
    pageTitle: "Crop sizes",
    intro: "Ratios and sizes in which the site serves images from the media library.",
    sectionEdit: "Edit",
    sectionNew: "New preset",
    name: "Name",
    namePlaceholder: "e.g. card-4-3",
    ratioW: "Ratio - width",
    ratioH: "Ratio - height",
    width: "Width (px)",
    height: "Height (px)",
    order: "Order",
    presets: "Presets ({{count}})",
    regenerate: "Regenerate thumbnails",
    regenerating: "Regenerating…",
    presetsHeading: "Presets",
    regenStatus: "Media: {{media}} | sizes: {{sizes}} | OK: {{ok}} | errors: {{failed}}",
    edit: "Edit",
    remove: "Delete",
    empty: "No presets yet.",
    removeConfirmTitle: "Delete preset?",
    removeConfirmLabel: "Delete",
  },
};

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
