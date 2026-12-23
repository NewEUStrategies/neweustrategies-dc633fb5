// Warianty listy i karuzeli wpisów: które oferuje panel, które ustawienia
// w nich działają i jak czytać zapisany wariant.
//
// Jedno źródło dla panelu, zapytania i widoku. Karuzela rysuje wyłącznie karty,
// więc sześć wariantów listy wyglądało w niej identycznie jak „Karty”, a panel
// pokazywał dla nich pola (kolumny, numeracja), które niczego nie zmieniały.
import { asOneOf } from "@/lib/content-model/contentValue";
import type { WidgetContent } from "@/lib/builder/types";

export type PostListWidgetType = "post-list" | "carousel";

export const POST_LIST_VARIANTS = [
  "card",
  "boxed-grid",
  "minimal",
  "classic",
  "flex-grid",
  "overlay",
  "list",
  "boxed-list",
  "numbered",
  "ranked",
] as const;
export type PostListVariant = (typeof POST_LIST_VARIANTS)[number];

const CAROUSEL_VARIANTS: readonly PostListVariant[] = ["card", "boxed-grid", "minimal", "overlay"];

export const postListVariants = (widget: PostListWidgetType): readonly PostListVariant[] =>
  widget === "carousel" ? CAROUSEL_VARIANTS : POST_LIST_VARIANTS;

/** Ustawienia, których działanie zależy od wariantu. */
export type PostListField =
  "columns" | "mobileScroll" | "imageAspect" | "cover" | "excerpt" | "numbering";

const LIST_FIELDS: Record<PostListVariant, readonly PostListField[]> = {
  card: ["columns", "mobileScroll", "imageAspect", "cover", "excerpt"],
  "boxed-grid": ["columns", "mobileScroll", "imageAspect", "cover", "excerpt"],
  minimal: ["columns", "mobileScroll", "imageAspect", "cover", "excerpt"],
  // Wpis bez okładki rysuje się jako karta, więc zajawka działa i tutaj.
  overlay: ["columns", "mobileScroll", "imageAspect", "cover", "excerpt"],
  "boxed-list": ["columns", "mobileScroll", "imageAspect", "cover", "excerpt"],
  classic: ["imageAspect", "cover", "excerpt"],
  list: ["imageAspect", "cover", "excerpt"],
  numbered: ["imageAspect", "cover", "excerpt", "numbering"],
  "flex-grid": ["cover", "excerpt"],
  ranked: ["numbering"],
};
const CAROUSEL_FIELDS: readonly PostListField[] = ["imageAspect", "cover", "excerpt"];

export function postListVariantUses(
  widget: PostListWidgetType,
  variant: PostListVariant,
  field: PostListField,
): boolean {
  return (widget === "carousel" ? CAROUSEL_FIELDS : LIST_FIELDS[variant]).includes(field);
}

/**
 * Zapisany wariant tak, jak rysuje go widget. Stare karuzele z wariantem listy
 * (np. „Ranking”) zawsze wyglądały jak karty - i tak zostają.
 */
export const postListVariant = (c: WidgetContent, widget: PostListWidgetType): PostListVariant =>
  asOneOf(c.variant, postListVariants(widget), "card");
