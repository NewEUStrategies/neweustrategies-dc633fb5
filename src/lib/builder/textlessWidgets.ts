// Widgety, które nie rysują na stronie żadnego napisu. Sekcja „Typografia”
// niczego by w nich nie zmieniła, więc panel jej nie pokazuje. Listy pilnuje
// `textlessWidgets.test.tsx`: renderuje widgety i sprawdza, że są bez tekstu.
import type { WidgetType } from "./types";

export const TEXTLESS_WIDGETS: ReadonlySet<WidgetType> = new Set<WidgetType>([
  "divider",
  "icon",
  "map",
  "spacer",
  "video",
]);
