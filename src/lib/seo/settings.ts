// Site-wide SEO / GEO / AEO settings, stored as one JSON blob under the
// site_settings key "seo". One Zod schema + defaults shared by the admin
// screen (useSettings), the public head() (resolveSetting on the bulk map) and
// the server routes (robots.txt, feeds, news sitemap), so every consumer
// agrees on shape and fallbacks.
//
// Polityka crawlerów AI (grupy robots.txt, warunki cytowania) mieszka
// w `robots.ts`: ten moduł jest w chunku startowym klienta, a import
// `robots.ts` stąd wciągał do niego builder robots.txt. Nie importuj tu
// `robots.ts` (zapadka: `bootAdminLeaves.gate.test.ts`).
import { z } from "zod";
import { SITE_DEFAULT_DESCRIPTION, SITE_DEFAULT_TITLE, SITE_NAME } from "@/lib/seo/meta";

export const SEO_SETTINGS_KEY = "seo";

/** Zakres liczby pozycji RSS i limit profili - wspólny dla schematu i formularza. */
export const RSS_ITEM_COUNT = { min: 5, max: 100 } as const;
export const SAME_AS_LIMIT = 20;

const ProfileUrlSchema = z
  .string()
  .url()
  .max(500)
  .regex(/^https?:\/\//i);

/** Dzieli wpisy `sameAs` na poprawne adresy http(s) i całą resztę. */
export function splitProfileUrls(entries: readonly unknown[]): {
  urls: string[];
  invalid: string[];
} {
  const urls: string[] = [];
  const invalid: string[] = [];
  for (const entry of entries) {
    const line = typeof entry === "string" ? entry.trim() : String(entry);
    if (line === "") continue;
    (ProfileUrlSchema.safeParse(line).success ? urls : invalid).push(line);
  }
  return { urls, invalid };
}

export const SeoSettingsSchema = z.object({
  /**
   * NAZWA SERWISU (site name) - krótka nazwa marki, NIE tytuł strony głównej.
   *
   * To są dwie różne rzeczy i mylenie ich jest źródłem konkretnej awarii:
   * Google rysuje nazwę serwisu w OSOBNEJ LINII nad niebieskim linkiem i bierze
   * ją z `WebSite.name` (dane strukturalne strony głównej) oraz `og:site_name`.
   * Tytuł to zdanie opisujące stronę; nazwa to sama marka. Gdy nazwa jest
   * nieustawiona, w linii nazwy ląduje to, co Google wywnioskuje z tytułu -
   * i wtedy z tytułu ZDEJMUJE powtórzony prefiks marki.
   *
   * Puste = stały fallback marki (`SITE_NAME` z meta.ts).
   */
  site_name: z.string().max(120),
  /** Nazwa alternatywna / skrót ("NES") - `WebSite.alternateName`. */
  site_name_alternate: z.string().max(120),
  /** Redakcyjny tytuł serwisu (pusty = stały fallback marki z meta.ts). */
  site_title_pl: z.string().max(120),
  site_title_en: z.string().max(120),
  /** Redakcyjny opis serwisu (pusty = stały fallback marki z meta.ts). */
  site_description_pl: z.string().max(320),
  site_description_en: z.string().max(320),
  /** Append " - <site name>" to derived document titles. */
  title_suffix_enabled: z.boolean(),
  /** Custom suffix; empty falls back to the site name. */
  title_suffix: z.string().max(120),
  /** Site-wide RSS feeds (/rss.xml, /en/rss.xml). */
  rss_enabled: z.boolean(),
  rss_item_count: z.number().int().min(RSS_ITEM_COUNT.min).max(RSS_ITEM_COUNT.max),
  /** Google News sitemap (/news-sitemap.xml). */
  news_sitemap_enabled: z.boolean(),
  /** Stable publication name for <news:name>; empty falls back to site name. */
  news_publication_name: z.string().max(120),
  /** llms.txt - the site guide for AI assistants (GEO). */
  llms_txt_enabled: z.boolean(),
  /** Allow AI SEARCH crawlers (citations / AI answers). Keep on for GEO. */
  ai_search_crawlers_allowed: z.boolean(),
  /** Allow AI TRAINING crawlers (model training, no citation value). */
  ai_training_crawlers_allowed: z.boolean(),
  /** Organization sameAs profile URLs (one per line in the admin). */
  organization_same_as: z.array(ProfileUrlSchema).max(SAME_AS_LIMIT),
  /** Publisher logo for NewsArticle/Organization JSON-LD (~600x60 or square). */
  publisher_logo_url: z.string().max(2048),
  /** Optional X/Twitter handle ("@brand") for twitter:site. */
  twitter_site: z.string().max(60),
  /** Domyślna karta społecznościowa (og:image) - 1200x630. Puste = plik marki
   *  `public/og-default.jpg`. Używana wszędzie tam, gdzie strona nie ma
   *  własnej okładki: strona główna, listingi, strony kodowe, dokumenty błędu. */
  default_og_image_url: z.string().max(2048),
  /** og:image:alt domyślnej karty (opis dla czytników ekranu i scraperów). */
  default_og_image_alt: z.string().max(300),
  /**
   * Typ karty X/Twittera. `summary_large_image` to karta pełnowymiarowa
   * (1200x630), `summary` to mały kwadrat obok tekstu. Wybór jest redakcyjny:
   * karta duża zabiera więcej miejsca w osi czasu, ale ma wyższy CTR.
   */
  twitter_card_type: z.enum(["summary_large_image", "summary"]),
});

export type SeoSettings = z.infer<typeof SeoSettingsSchema>;

export const DEFAULT_SEO_SETTINGS: SeoSettings = {
  site_name: "",
  site_name_alternate: "",
  site_title_pl: "",
  site_title_en: "",
  site_description_pl: "",
  site_description_en: "",
  title_suffix_enabled: true,
  title_suffix: "",
  rss_enabled: true,
  rss_item_count: 30,
  news_sitemap_enabled: true,
  news_publication_name: "",
  llms_txt_enabled: true,
  ai_search_crawlers_allowed: true,
  ai_training_crawlers_allowed: true,
  organization_same_as: [],
  publisher_logo_url: "",
  twitter_site: "",
  default_og_image_url: "",
  default_og_image_alt: "",
  twitter_card_type: "summary_large_image",
};

/** Redakcyjna nazwa serwisu ("" = użyj stałego fallbacku marki). */
export function siteNameOverride(settings: SeoSettings): string {
  return settings.site_name.trim();
}

/**
 * Efektywna nazwa serwisu na powierzchniach maszynowych: redakcyjna albo stała
 * marki. Jedno wyrażenie dla robots.txt i llms.txt (przez `robotsUsagePolicy`),
 * żeby warunek atrybucji obu plików jednego hosta nazywał to samo źródło.
 */
export function effectiveSiteName(settings: SeoSettings): string {
  return siteNameOverride(settings) || SITE_NAME;
}

/** Redakcyjny tytuł serwisu dla języka ("" = użyj fallbacku marki). */
export function siteTitleOverride(settings: SeoSettings, lang: "pl" | "en"): string {
  return (lang === "en" ? settings.site_title_en : settings.site_title_pl).trim();
}

/** Redakcyjny opis serwisu dla języka ("" = użyj fallbacku marki). */
export function siteDescriptionOverride(settings: SeoSettings, lang: "pl" | "en"): string {
  return (lang === "en" ? settings.site_description_en : settings.site_description_pl).trim();
}

/**
 * Efektywny tytuł serwisu z bloba ustawień: nadpisanie redakcji albo stała
 * marki - ta sama wartość, którą serwer czyta przez `siteTitle()` (root loader
 * zapamiętuje dokładnie te pola). W PRZEGLĄDARCE czytamy ją stąd, nie przez
 * `siteTitle()`: pamięć per host jest tam pusta i oddałaby samą stałą.
 */
export function effectiveSiteTitle(settings: SeoSettings, lang: "pl" | "en"): string {
  return siteTitleOverride(settings, lang) || SITE_DEFAULT_TITLE[lang];
}

/** Efektywny opis serwisu - patrz `effectiveSiteTitle`. */
export function effectiveSiteDescription(settings: SeoSettings, lang: "pl" | "en"): string {
  return siteDescriptionOverride(settings, lang) || SITE_DEFAULT_DESCRIPTION[lang];
}

/** Effective <title> suffix (null = disabled). */
export function effectiveTitleSuffix(settings: SeoSettings): string | null {
  if (!settings.title_suffix_enabled) return null;
  return settings.title_suffix.trim() || SITE_NAME;
}

/** Effective Google News publication name. */
export function effectiveNewsPublicationName(settings: SeoSettings): string {
  return settings.news_publication_name.trim() || SITE_NAME;
}

/**
 * Odczyt bloba `seo`: każde pole sprawdzane OSOBNO, błędne spada na swoją
 * wartość domyślną. Sprawdzany w całości, blob z jednym niedokończonym adresem
 * w `sameAs` po cichu wyłączał tytuł serwisu, przełączniki RSS i zakazy dla
 * robotów AI. Z `sameAs` odpada tylko błędna linia.
 */
export function parseSeoSettings(raw: unknown): SeoSettings {
  if (!raw || typeof raw !== "object") return DEFAULT_SEO_SETTINGS;
  const stored = raw as Record<string, unknown>;
  const out: Record<string, unknown> = { ...DEFAULT_SEO_SETTINGS };
  for (const key of Object.keys(SeoSettingsSchema.shape) as (keyof SeoSettings)[]) {
    let value = stored[key];
    if (key === "organization_same_as" && Array.isArray(value)) {
      value = splitProfileUrls(value).urls.slice(0, SAME_AS_LIMIT);
    }
    const field = SeoSettingsSchema.shape[key].safeParse(value);
    if (field.success) out[key] = field.data;
  }
  return out as SeoSettings;
}
