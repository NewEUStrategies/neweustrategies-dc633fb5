// Warianty widgetu „Newsletter": jedno źródło dla renderera, panelu i prefetchu.

export const NEWSLETTER_VARIANTS = ["icon-only", "icon", "inline", "card", "minimal"] as const;
export type NewsletterVariant = (typeof NEWSLETTER_VARIANTS)[number];

/** Wariant widgetu bez zapisanego wyboru - tak wyglądał od początku. */
export const NEWSLETTER_FALLBACK_VARIANT: NewsletterVariant = "icon";

/** Dawne zapisy: polskie etykiety zamiast wartości i `link` ze starego nagłówka. */
const LEGACY_VARIANTS: Readonly<Record<string, NewsletterVariant>> = {
  "sama ikona": "icon-only",
  "ikona + tekst": "icon",
  "inline (email + przycisk)": "inline",
  "karta z formularzem": "card",
  link: "minimal",
};

/**
 * Zapisany wariant -> wariant, który widget zna. Nieznana wartość wraca do
 * domyślnej, zwartej: pełny formularz w wąskim pasku nagłówka rozsadzał układ.
 */
export function normalizeNewsletterVariant(value: unknown): NewsletterVariant {
  if (typeof value !== "string") return NEWSLETTER_FALLBACK_VARIANT;
  return (
    NEWSLETTER_VARIANTS.find((variant) => variant === value) ??
    LEGACY_VARIANTS[value] ??
    NEWSLETTER_FALLBACK_VARIANT
  );
}

/** Czy wariant pokazuje formularz od razu (reszta otwiera go po kliknięciu). */
export function newsletterShowsForm(value: unknown): boolean {
  const variant = normalizeNewsletterVariant(value);
  return variant === "inline" || variant === "card";
}

/** Czy wariant rysuje ikonę - wtedy panel pokazuje jej nazwę i rozmiar. */
export function newsletterShowsIcon(content: Readonly<Record<string, unknown>>): boolean {
  const variant = normalizeNewsletterVariant(content.variant);
  return variant === "icon" || variant === "icon-only";
}
