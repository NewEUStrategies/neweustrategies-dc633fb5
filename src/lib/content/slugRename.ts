// Rodzaje treści, których adres zmienia `renameContentSlug`. Osobny moduł bez
// zależności serwerowych - czytają go panele i walidator funkcji serwerowej.
export const SLUG_RENAME_KINDS = ["program", "podcast", "podcast_show", "web_story"] as const;

export type SlugRenameKind = (typeof SLUG_RENAME_KINDS)[number];
