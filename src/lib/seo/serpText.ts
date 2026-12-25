// Tytuł i opis, które Google zobaczy w wyniku - ten sam łańcuch, co `head()` tras
// publicznych: nadpisanie SEO → tytuł/zajawka treści → tekst serwisu. Jedno
// miejsce dla podglądu wyniku i dla analizy treści, żeby oceniały to samo zdanie.
import { metaDescription } from "@/lib/routing/publicSegments";
import { applyTitleSuffix } from "@/lib/seo/fields";
import {
  effectiveSiteDescription,
  effectiveSiteTitle,
  effectiveTitleSuffix,
  type SeoSettings,
} from "@/lib/seo/settings";

type Localized<T> = { pl: T; en: T };

export interface SerpTextInput {
  seoTitle: Localized<string | null>;
  seoDescription: Localized<string | null>;
  title: Localized<string>;
  excerpt: Localized<string | null>;
  slug: string;
  /** `head()` trasy `/` bierze tytuł serwisu i nie dokleja sufiksu. */
  homepage: boolean;
  settings: SeoSettings;
}

export interface SerpText {
  fallbackTitle: string;
  fallbackDescription: string;
  /** Tytuł z sufiksem marki - w tej postaci mierzy go i przycina Google. */
  title: string;
  description: string;
}

/** Wartość w języku, a gdy jej nie ma - w drugim (tak samo robi trasa publiczna). */
const pick = <T>(value: Localized<T>, lang: "pl" | "en"): T =>
  value[lang] || value[lang === "en" ? "pl" : "en"];

export function resolveSerpText(input: SerpTextInput, lang: "pl" | "en"): SerpText {
  const { settings, homepage } = input;
  const excerpt = pick(input.excerpt, lang);
  const fallbackTitle = homepage
    ? effectiveSiteTitle(settings, lang)
    : pick(input.title, lang) || input.slug;
  const fallbackDescription = homepage
    ? metaDescription(excerpt, "") || effectiveSiteDescription(settings, lang)
    : metaDescription(excerpt, fallbackTitle);
  const override = input.seoTitle[lang]?.trim() || null;
  return {
    fallbackTitle,
    fallbackDescription,
    title: applyTitleSuffix(
      override ?? fallbackTitle,
      homepage ? null : effectiveTitleSuffix(settings),
      override !== null,
    ),
    description: input.seoDescription[lang]?.trim() || fallbackDescription,
  };
}
