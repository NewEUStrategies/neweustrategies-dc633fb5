// Szkic zmian strony, których serwer nie przyjął z powodu konfliktu edycji.
// Ten sam kształt i magazyn co przy wpisie; inne są tylko pola formularza.
import { same, type ConflictDraft, type DraftFields } from "./conflictDraft";

/** Status i termin celowo poza listą: powrót tekstu nie publikuje strony. */
export const PAGE_DRAFT_FIELDS = [
  "slug",
  "title_pl",
  "title_en",
  "content_pl",
  "content_en",
  "excerpt_pl",
  "excerpt_en",
  "cover_image_url",
  "builder_data",
  "parent_id",
  "menu_order",
  "template_type",
  "header_override",
  "toc_override",
  "takeaways_pl",
  "takeaways_en",
  "takeaways_variant",
  "seo_title_pl",
  "seo_title_en",
  "seo_description_pl",
  "seo_description_en",
  "seo_canonical_url",
  "seo_noindex",
  "seo_og_image_url",
] as const;

export type PageDraftSource = { id: string } & Record<(typeof PAGE_DRAFT_FIELDS)[number], unknown>;

/** Pola strony różne od wersji wyjściowej. Bez wersji wyjściowej - wszystkie. */
export function changedPageFields(
  form: PageDraftSource,
  base: PageDraftSource | null,
): DraftFields {
  const changed = PAGE_DRAFT_FIELDS.filter((key) => base === null || !same(form[key], base[key]));
  return Object.fromEntries(changed.map((key) => [key, form[key]])) as DraftFields;
}

/** Zmiany ze szkicu, których nie ma jeszcze w podanej wersji strony. */
export function pendingPageDraft(draft: ConflictDraft, current: PageDraftSource): ConflictDraft {
  const stored = draft.fields as Partial<Record<string, unknown>>;
  const keys = PAGE_DRAFT_FIELDS.filter((key) => key in stored && !same(stored[key], current[key]));
  return {
    ...draft,
    fields: Object.fromEntries(keys.map((key) => [key, stored[key]])) as DraftFields,
    taxonomy: {},
  };
}
