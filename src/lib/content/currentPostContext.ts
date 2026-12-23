// Dane bieżącego wpisu dla bloków, które je pokazują (tytuł, data, autor,
// kategorie, okruszki…), poza trasą wpisu: we wpisie doczytanym po przewinięciu
// i w podglądzie po tokenie. Bez nich te bloki znikały bez słowa.
import { buildBreadcrumbs, fetchPageBreadcrumbs, type BreadcrumbRow } from "@/lib/breadcrumbs";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchPublicAuthorOverlay,
  fetchPublicAuthorProfiles,
} from "@/lib/authors/publicAuthorProfiles";
import type { CurrentPostCtx } from "@/lib/content-model/postContext";
import { preferCanonicalBio } from "@/lib/profile/canonicalBio";
import { buildPostAuthors, type PostCategory, type ResolvedContent } from "@/lib/queries/public";

type PostAuthor = Extract<ResolvedContent, { kind: "post" }>["author"];
type PostTag = { slug: string; name: string };
export type PostTerm = Pick<PostCategory, "slug" | "name_pl" | "name_en">;

/** Autor i ścieżka strony-rodzica - publiczne odczyty, wspólne dla obu miejsc. */
export interface PostSurroundings {
  author: PostAuthor;
  crumbs: BreadcrumbRow[];
}

export interface PostRelations extends PostSurroundings {
  readMinutes: number | null;
  tags: PostTag[];
  categories: PostTerm[];
}

/** Brak autora albo okruszków nie może zabrać czytelnikowi samej treści. */
export async function fetchPostSurroundings(post: {
  authorId: string | null;
  parentPageId: string | null;
}): Promise<PostSurroundings> {
  const { authorId, parentPageId } = post;
  const [profiles, overlay, crumbs] = await Promise.allSettled([
    fetchPublicAuthorProfiles([authorId]),
    authorId ? fetchPublicAuthorOverlay(authorId) : null,
    parentPageId ? fetchPageBreadcrumbs(parentPageId) : [],
  ]);
  const { author } = buildPostAuthors({
    orderedAuthorIds: authorId ? [authorId] : [],
    profileRows: profiles.status === "fulfilled" ? profiles.value : [],
    mainAuthorId: authorId,
    overlay: overlay.status === "fulfilled" ? overlay.value : null,
  });
  return { author, crumbs: crumbs.status === "fulfilled" ? crumbs.value : [] };
}

/** Wszystko, czego lista „następny wpis" nie niesie, dla wpisu już doczytanego. */
export async function fetchPostRelations(
  postId: string,
  parentPageId: string,
): Promise<PostRelations | null> {
  const { data, error } = await supabase
    .from("posts")
    .select(
      "read_minutes, author_id, post_tags(tags(slug, name)), post_categories(categories(slug, name_pl, name_en))",
    )
    .eq("id", postId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const surroundings = await fetchPostSurroundings({ authorId: data.author_id, parentPageId });
  return {
    ...surroundings,
    readMinutes: data.read_minutes,
    tags: (data.post_tags ?? []).flatMap((r) => r.tags ?? []),
    categories: (data.post_categories ?? []).flatMap((r) => r.categories ?? []),
  };
}

export interface PostContextInput {
  post: {
    /** Podgląd po tokenie nie podaje id ani adresu wpisu, którego nie ma na stronie. */
    id?: string;
    slug?: string;
    title_pl: string | null;
    title_en: string | null;
    excerpt_pl: string | null;
    excerpt_en: string | null;
    cover_image_url: string | null;
    published_at?: string | null;
  };
  /** Adres wpisu na stronie; brak, gdy wpis nie jest jeszcze opublikowany. */
  href?: string;
  /** Czas czytania policzony z treści albo wpisany przez redakcję. */
  readMinutes: number | null;
  /** `null`, dopóki dane wpisu się wczytują albo gdy ich nie znamy. */
  relations: Omit<PostRelations, "readMinutes"> | null;
  lang: "pl" | "en";
}

/**
 * Autor w kształcie, który czytają bloki i widgety. Bez adresu e-mail: publiczna
 * nakładka autora nie niesie danych kontaktowych, a własny adres redakcja wpisuje
 * w ustawieniach bloku.
 */
export function contextAuthor(author: PostAuthor | undefined): CurrentPostCtx["author"] {
  if (!author) return null;
  const profile = author.author_profile;
  return {
    id: author.id,
    name:
      author.display_name ||
      [author.first_name, author.last_name].filter(Boolean).join(" ") ||
      undefined,
    slug: author.slug ?? undefined,
    avatarUrl: profile?.avatar_url ?? author.avatar_url ?? undefined,
    jobTitle: profile?.job_title ?? undefined,
    company: profile?.company ?? undefined,
    bio_pl: preferCanonicalBio(author.bio_pl, profile?.bio_pl) ?? undefined,
    bio_en: preferCanonicalBio(author.bio_en, profile?.bio_en) ?? undefined,
    websiteUrl: profile?.website_url ?? undefined,
    xUrl: profile?.x_url ?? undefined,
    linkedinUrl: profile?.linkedin_url ?? undefined,
    facebookUrl: profile?.facebook_url ?? undefined,
    instagramUrl: profile?.instagram_url ?? undefined,
    spotifyUrl: profile?.spotify_url ?? undefined,
    customSocials: profile?.custom_socials ?? undefined,
  };
}

/** Ten sam kształt, który bloki dostają na stronie wpisu (`routes/$.tsx`). */
export function buildPostContext(input: PostContextInput): CurrentPostCtx {
  const { post, href, readMinutes, relations, lang } = input;
  const localized = (pl: string | null, en: string | null) =>
    (lang === "en" ? en || pl : pl || en) ?? "";
  return {
    kind: "post",
    id: post.id,
    slug: post.slug,
    href,
    title_pl: post.title_pl ?? undefined,
    title_en: post.title_en ?? undefined,
    excerpt_pl: post.excerpt_pl ?? undefined,
    excerpt_en: post.excerpt_en ?? undefined,
    coverUrl: post.cover_image_url ?? undefined,
    publishedAt: post.published_at ?? undefined,
    readingTimeMin: readMinutes ?? undefined,
    author: contextAuthor(relations?.author),
    tags: relations?.tags ?? [],
    categories: (relations?.categories ?? []).map((c) => ({
      slug: c.slug,
      name: localized(c.name_pl, c.name_en),
    })),
    breadcrumbs: relations
      ? buildBreadcrumbs(relations.crumbs, lang, localized(post.title_pl, post.title_en))
      : [],
  };
}
