// Osobny plik, bo potrzebuje go kod startowy strony, a `archives.ts` to
// kilkanaście kilobajtów zapytań wyszukiwarki i archiwów.

/** Wymiary taksonomii filtrowane przez tablicę id termów (`_terms`, AND). */
export const TAXONOMY_DIMS = [
  "category",
  "pub_type",
  "region",
  "topic",
  "project",
  "series",
  "organization",
] as const;

/** Podzbiór wymiarów opartych na kontrolowanej taksonomii (categories.kind). */
export type TaxonomyDim = (typeof TAXONOMY_DIMS)[number];
