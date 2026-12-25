// Dlaczego odpowiedzi AI pomijają treść: cztery obszary sprawdzane po kolei
// i narzędzie do każdego sprawdzenia. Podział za A. Lindleyem (Semrush, 2026),
// warunki techniczne za przewodnikiem Google po funkcjach AI.
//
// KOLEJNOŚĆ MA ZNACZENIE. Google pisze, że strona musi być zaindeksowana
// i dopuszczona do wyników z fragmentem tekstu - bez tego reszta nic nie daje.
export const VISIBILITY_AREAS = {
  discoverability: ["indexed", "aiFeatures", "crawlers", "firewall", "links"],
  clarity: ["answer", "rivals", "facts"],
  authority: ["evidence", "author", "mentions"],
  trust: ["current", "sources", "language", "outside"],
} as const;

export type VisibilityArea = keyof typeof VISIBILITY_AREAS;
export type VisibilityCheck = (typeof VISIBILITY_AREAS)[VisibilityArea][number];

/** Ekrany panelu, które robią to sprawdzenie. Bez wpisu: edytor albo narzędzie z zewnątrz. */
export const VISIBILITY_SCREENS = {
  crawlers: "/admin/settings/seo",
  links: "/admin/seo/links",
  rivals: "/admin/seo/search-console",
  facts: "/admin/seo/links",
  current: "/admin/seo/links",
  sources: "/admin/link-monitor",
} as const satisfies Partial<Record<VisibilityCheck, string>>;
