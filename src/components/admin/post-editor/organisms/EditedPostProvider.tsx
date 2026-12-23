// Dane edytowanego wpisu dla bloków, które je pokazują (tytuł, okładka, data,
// kategorie, okruszki). Bez tego kanwa rysowała w nich próbkę, a redaktor nie
// widział, co zobaczy czytelnik.
import { useMemo, type ReactNode } from "react";
import { CurrentPostProvider, type CurrentPostCtx } from "@/lib/content-model/postContext";
import { PLACEHOLDER_POST_CTX } from "@/lib/content-model/postContextPreview";
import type { PostEditorData } from "../hooks";
import type { PostForm } from "../types";

interface Props {
  form: PostForm;
  data: Pick<PostEditorData, "allCats" | "allTags" | "postCats" | "postTags">;
  lang: "pl" | "en";
  children: ReactNode;
}

const text = (value: string | null): string | undefined => value?.trim() || undefined;

export function EditedPostProvider({ form, data, lang, children }: Props) {
  const { id, slug, title_pl, title_en, excerpt_pl, excerpt_en, cover_image_url } = form;
  const { published_at, publish_at, read_minutes } = form;
  const { allCats, allTags, postCats, postTags } = data;
  const value = useMemo<CurrentPostCtx>(() => {
    const chosenCats = new Set(postCats?.map((row) => row.category_id));
    const chosenTags = new Set(postTags?.map((row) => row.tag_id));
    return {
      // Autor i liczba odsłon zostają próbką: edytor wpisu ich nie wczytuje.
      ...PLACEHOLDER_POST_CTX,
      kind: "post",
      id,
      slug,
      title_pl: text(title_pl),
      title_en: text(title_en),
      excerpt_pl: text(excerpt_pl),
      excerpt_en: text(excerpt_en),
      coverUrl: text(cover_image_url),
      publishedAt: published_at ?? publish_at ?? PLACEHOLDER_POST_CTX.publishedAt,
      readingTimeMin: read_minutes ?? PLACEHOLDER_POST_CTX.readingTimeMin,
      categories: (allCats ?? [])
        .filter((row) => chosenCats.has(row.id))
        .map((row) => ({
          slug: row.id,
          name: lang === "en" ? row.name_en || row.name_pl : row.name_pl || row.name_en,
        })),
      tags: (allTags ?? [])
        .filter((row) => chosenTags.has(row.id))
        .map((row) => ({ slug: row.id, name: row.name })),
      breadcrumbs: [
        { label: lang === "en" ? "Home" : "Start", href: "/" },
        { label: (lang === "en" ? title_en || title_pl : title_pl || title_en) || "…" },
      ],
    };
  }, [
    id,
    slug,
    title_pl,
    title_en,
    excerpt_pl,
    excerpt_en,
    cover_image_url,
    published_at,
    publish_at,
    read_minutes,
    allCats,
    allTags,
    postCats,
    postTags,
    lang,
  ]);
  return <CurrentPostProvider value={value}>{children}</CurrentPostProvider>;
}
