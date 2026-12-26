import type { AnalyzedContent } from "@/components/admin/seo/content-analysis/useContentAnalysis";
import { activeContent } from "@/lib/content/contentEngine";
import type { PostEditorFormApi } from "../hooks";
import type { PostForm } from "../types";

/**
 * Wpis tak, jak ocenia go analiza treści. Czyta ten dokument, który zobaczy
 * czytelnik: po zmianie edytora wiersz trzyma dalej treść poprzedniego.
 */
export function analyzedPost(
  form: PostForm,
  id: string,
  formApi: Pick<PostEditorFormApi, "autosave">,
): AnalyzedContent {
  const stored = {
    editor: form.editor,
    html: { pl: form.content_pl, en: form.content_en },
    blocks: form.blocks_data,
    builder: form.builder_data,
  };
  return {
    entity: { kind: "post", id },
    slug: form.slug,
    pathSourcePageId: form.parent_page_id,
    noindex: form.seo_noindex ?? false,
    title: { pl: form.title_pl, en: form.title_en },
    excerpt: { pl: form.excerpt_pl, en: form.excerpt_en },
    seoTitle: { pl: form.seo_title_pl, en: form.seo_title_en },
    seoDescription: { pl: form.seo_description_pl, en: form.seo_description_en },
    content: { pl: activeContent(stored, "pl"), en: activeContent(stored, "en") },
    takeaways: { pl: form.takeaways_pl, en: form.takeaways_en },
    authorCount: form.author_id ? 1 : 0,
    published: form.status === "published",
    publishedAt: form.published_at,
    updatedAt: form.updated_at ?? null,
    saved: !formApi.autosave.isDirty,
  };
}
