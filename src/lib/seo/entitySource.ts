// Wydarzenie, kategoria, program albo profil autora w kształcie panelu SEO:
// tytuł i opis, które strona wyprowadza sama, oraz tekst do analizy - ten,
// który czytelnik dostaje na stronie encji. Tylko panel administracyjny.
import { supabase } from "@/integrations/supabase/client";
import { buildEventTabHead } from "@/lib/events/eventTabHead";
import { fetchExpertHubCached } from "@/lib/experts/queries";
import { isIndexableProfile } from "@/lib/experts/publicVisibility";
import i18n from "@/lib/i18n";
import { ensureI18n as ensureProgramsI18n } from "@/lib/i18n-programs";
import { normalizeQuestions } from "@/lib/programs/shape";
import { htmlToPlainText } from "@/lib/sanitizePure";
import { authorPageText, categoryPageText, programPageText } from "@/lib/seo/entityPageText";
import type { SeoEntityType } from "@/lib/seo/entitySeo";
import type { Lang } from "@/lib/seo/meta";

type Localized<T> = { pl: T; en: T };

export interface EntitySource {
  /** Klucz w `entity_seo`; dla autora id profilu autorskiego, nie konta. */
  id: string;
  slug: string;
  /** Publiczna ścieżka bez ukośnika na początku. */
  path: string;
  name: Localized<string>;
  /** Tytuł i opis strony bez nadpisań redakcji. */
  defaults: Localized<{ title: string; description: string }>;
  html: Localized<string>;
  published: boolean;
  /** Trasa sama nie wpuszcza tej strony do indeksu (profil bez dorobku). */
  hiddenByRoute: boolean;
  publishedAt: string | null;
  updatedAt: string | null;
}

const inBoth = <T>(of: (lang: Lang) => T): Localized<T> => ({ pl: of("pl"), en: of("en") });

const escapeText = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Te pola strona pokazuje jako zwykły tekst z zachowanymi wierszami. */
const paragraphs = (text: string | null): string =>
  htmlToPlainText(text)
    .split("\n")
    .filter((part) => part.trim() !== "")
    .map((part) => `<p>${escapeText(part.trim())}</p>`)
    .join("");

async function eventSource(id: string, tenantId: string): Promise<EntitySource | null> {
  const { data, error } = await supabase
    .from("events")
    .select(
      "id, slug, title_pl, title_en, description_pl, description_en, status, published_at, updated_at",
    )
    .eq("tenant_id", tenantId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const path = `events/${data.slug}`;
  return {
    id: data.id,
    slug: data.slug,
    path,
    name: { pl: data.title_pl, en: data.title_en },
    defaults: inBoth((lang) => {
      const { meta } = buildEventTabHead({
        tab: "overview",
        url: `/${path}`,
        lang,
        event: { titlePl: data.title_pl, titleEn: data.title_en, cover: null },
      });
      return {
        title: meta.find((tag) => tag.title)?.title ?? "",
        description: meta.find((tag) => tag.name === "description")?.content ?? "",
      };
    }),
    html: { pl: paragraphs(data.description_pl), en: paragraphs(data.description_en) },
    published: data.status === "published",
    hiddenByRoute: false,
    publishedAt: data.published_at,
    updatedAt: data.updated_at,
  };
}

async function categorySource(id: string, tenantId: string): Promise<EntitySource | null> {
  const { data, error } = await supabase
    .from("categories")
    .select("id, slug, name_pl, name_en, description_pl, description_en, created_at")
    .eq("tenant_id", tenantId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    slug: data.slug,
    path: `category/${data.slug}`,
    name: { pl: data.name_pl, en: data.name_en },
    defaults: inBoth((lang) => categoryPageText(data, lang, "…")),
    html: { pl: paragraphs(data.description_pl), en: paragraphs(data.description_en) },
    published: true,
    hiddenByRoute: false,
    publishedAt: data.created_at,
    // Tabela nie notuje daty edycji kategorii.
    updatedAt: null,
  };
}

async function programSource(id: string, tenantId: string): Promise<EntitySource | null> {
  const { data, error } = await supabase
    .from("programs")
    .select(
      "id, slug, name_pl, name_en, tagline_pl, tagline_en, scope_pl, scope_en, research_questions, status, created_at, updated_at",
    )
    .eq("tenant_id", tenantId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  ensureProgramsI18n();
  const questions = normalizeQuestions(data.research_questions);
  return {
    id: data.id,
    slug: data.slug,
    path: `programs/${data.slug}`,
    name: { pl: data.name_pl, en: data.name_en },
    defaults: inBoth((lang) => programPageText(data, lang)),
    // Ten sam układ, co na stronie programu: hasło, teza, pytania badawcze.
    html: inBoth((lang) => {
      const t = i18n.getFixedT(lang);
      const scope = paragraphs(data[`scope_${lang}`]);
      const asked = questions.flatMap((question) =>
        question[lang].trim() ? [`<li>${escapeText(question[lang])}</li>`] : [],
      );
      return [
        paragraphs(data[`tagline_${lang}`]),
        scope && `<h2>${escapeText(t("programs.thesis"))}</h2>${scope}`,
        asked.length > 0 &&
          `<h2>${escapeText(t("programs.researchQuestions"))}</h2><ul>${asked.join("")}</ul>`,
      ]
        .filter(Boolean)
        .join("");
    }),
    published: data.status === "published",
    hiddenByRoute: false,
    publishedAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

async function authorSource(userId: string, tenantId: string): Promise<EntitySource | null> {
  const [author, profile] = await Promise.all([
    supabase
      .from("author_profiles")
      .select(
        "id, full_bio_pl, full_bio_en, bio_pl, bio_en, job_title, company, created_at, updated_at",
      )
      .eq("tenant_id", tenantId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("slug, display_name")
      .eq("tenant_id", tenantId)
      .eq("id", userId)
      .maybeSingle(),
  ]);
  if (author.error) throw author.error;
  if (profile.error) throw profile.error;
  if (!author.data || !profile.data) return null;
  const { data } = author;
  const slug = profile.data.slug ?? userId;
  // Projekcja publiczna rozstrzyga, czy strona istnieje i czy trasa ją indeksuje.
  const hub = await fetchExpertHubCached(slug);
  const text = { ...data, display_name: profile.data.display_name };
  const name = profile.data.display_name ?? "";
  return {
    id: data.id,
    slug,
    path: `author/${slug}`,
    name: { pl: name, en: name },
    defaults: inBoth((lang) => authorPageText(text, hub?.areas ?? [], lang)),
    html: {
      pl: paragraphs(data.full_bio_pl || data.bio_pl),
      en: paragraphs(data.full_bio_en || data.bio_en),
    },
    published: hub !== null,
    hiddenByRoute:
      hub !== null &&
      !isIndexableProfile({
        isExpert: hub.expert.is_expert,
        materialCount: hub.materials.length,
        programCount: hub.programs.length,
        areaCount: hub.areas.length,
        mediaMentionCount: hub.mediaMentions.length,
      }),
    publishedAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

const SOURCES: Record<
  SeoEntityType,
  (id: string, tenantId: string) => Promise<EntitySource | null>
> = {
  event: eventSource,
  category: categorySource,
  program: programSource,
  author: authorSource,
};

/** `null` = nie ma takiej encji (dla autora: profil autorski jeszcze pusty). */
export const loadEntitySource = (
  type: SeoEntityType,
  id: string,
  tenantId: string,
): Promise<EntitySource | null> => SOURCES[type](id, tenantId);
