// Podgląd szkicu po tokenie (B5): /preview/$token - dostęp bez konta dla
// prasy/partnerów/rady przed premierą. Treść zwraca server fn fetchPreviewPost
// (service role + twarda walidacja tokenu i expiry); trasa renderuje
// uproszczony widok czytelniczy (bez reklam, komentarzy, related) z wyraźnym
// banerem embarga i pełnym noindex.
import { useRef } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { EyeOff } from "lucide-react";
import { fetchPreviewPost, type PreviewPostPayload } from "@/lib/content/previewTokens.functions";
import { ContentRenderer } from "@/components/content/ContentRenderer";
import { parseBuilderDoc } from "@/lib/builder/parse";
import type { BlocksDoc, LocalizedBlocks } from "@/lib/blocks/types";
import { PostContentStyle } from "@/components/PostContentStyle";
import { sanitizeHtml } from "@/lib/sanitize";
import { prepareContentForRender } from "@/lib/content/prepareContent";
import { FootnotesList, FootnoteTooltips } from "@/components/Footnotes";
import { formatDateTime } from "@/lib/i18n/format";
import {
  buildPostContext,
  fetchPostSurroundings,
  type PostSurroundings,
} from "@/lib/post/currentPostContext";
import { excerptForReadingTime, resolveReadMinutes } from "@/lib/readingTime";
import { useReadingTimeSettings } from "@/hooks/useReadingTimeSettings";

const COPY = {
  pl: {
    banner: "Podgląd roboczy pod embargiem - nie udostępniaj tego linku publicznie.",
    expires: "Link wygasa",
    notFound: "Link podglądu wygasł lub jest nieprawidłowy.",
    notFoundHint: "Poproś redakcję o nowy link.",
  },
  en: {
    banner: "Embargoed draft preview - do not share this link publicly.",
    expires: "Link expires",
    notFound: "This preview link has expired or is invalid.",
    notFoundHint: "Ask the editorial team for a fresh link.",
  },
} as const;

interface PreviewData {
  post: PreviewPostPayload | null;
  around: PostSurroundings | null;
}

const NOT_FOUND: PreviewData = { post: null, around: null };

export const Route = createFileRoute("/preview/$token")({
  loader: async ({ params }): Promise<PreviewData> => {
    // Token spoza formatu (za krótki, wklejony fragment, link z literówką) nie
    // jest awarią serwera - to po prostu nieważny link podglądu. Walidator
    // server fn odrzucał go rzutem, co dawało odpowiedź 500 i pusty ekran,
    // więc kształt sprawdzamy TUTAJ i wtedy w ogóle nie wołamy serwera.
    const token = params.token;
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return NOT_FOUND;
    try {
      const post = await fetchPreviewPost({ data: { token } });
      if (!post) return NOT_FOUND;
      const around = await fetchPostSurroundings({
        authorId: post.author_id,
        parentPageId: post.parent_page_id,
      });
      return { post, around };
    } catch {
      return NOT_FOUND;
    }
  },

  head: () => ({
    meta: [
      { title: "Preview" },
      // Podgląd nigdy nie może trafić do indeksu ani cache wyszukiwarek.
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: PreviewPage,
});

function PreviewPage() {
  const { post, around } = Route.useLoaderData() as PreviewData;
  const { i18n } = useTranslation();
  const lang: "pl" | "en" = i18n.language === "en" ? "en" : "pl";
  const c = COPY[lang];
  // Wszystkie hooki PRZED wczesnym returnem - inaczej render bez posta
  // wywołuje ich inną liczbę i React gubi kolejność (rules-of-hooks).
  const articleRef = useRef<HTMLDivElement>(null);
  const readingTime = useReadingTimeSettings();

  if (!post) {
    return (
      <div className="flex-1 max-w-2xl mx-auto px-4 py-24 text-center">
        <EyeOff className="w-8 h-8 mx-auto text-muted-foreground" aria-hidden="true" />
        <h1 className="mt-4 font-display text-2xl">{c.notFound}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{c.notFoundHint}</p>
      </div>
    );
  }

  const title = lang === "en" ? post.title_en || post.title_pl : post.title_pl || post.title_en;
  const excerpt = lang === "en" ? post.excerpt_en || post.excerpt_pl : post.excerpt_pl;
  const rawBuilderDoc = parseBuilderDoc(post.builder_data);
  const localized = (post.blocks_data as LocalizedBlocks | null) ?? null;
  const rawBlocksDoc: BlocksDoc | null = localized
    ? (localized[lang] ?? localized.pl ?? localized.en ?? null)
    : null;
  const rawHtml = lang === "en" ? post.content_en || post.content_pl : post.content_pl;
  // Strefa serwisu, nie maszyny: SSR (Workers, UTC) i przeglądarka redaktora
  // drukowały inną godzinę wygaśnięcia, a React porzucał wtedy serwerowy HTML.
  const expires = formatDateTime(post.expires_at, lang);

  // Ta sama pre-transformacja co na produkcyjnym /$slug: [fn] rozwijane pod
  // wspólnym licznikiem, sekcja przypisów + tooltips zamontowane na dole.
  // Bez tego redaktor widzi surowy `[fn]…[/fn]` w podglądzie, a po publikacji
  // to samo pole pokazuje [N] i pełną listę - dokładnie ten desync z audytu.
  const prepared = prepareContentForRender({
    editor: post.editor,
    builderDoc: rawBuilderDoc,
    blocksDoc: rawBlocksDoc,
    rawHtml: rawHtml ? sanitizeHtml(rawHtml) : "",
    lang,
  });

  // Bloki czytające dane wpisu (autor, data, kategorie, czas czytania…) mają
  // pokazać recenzentowi to samo, co zobaczy czytelnik po publikacji.
  const currentPostCtx = buildPostContext({
    post: { ...post, published_at: post.published_at ?? post.publish_at },
    readMinutes: resolveReadMinutes({
      manual: post.read_minutes,
      sources: {
        html: prepared.html,
        docs: [prepared.builderDoc, prepared.blocksDoc],
        extraText: excerptForReadingTime(post.excerpt_pl, post.excerpt_en, lang),
      },
      lang,
      settings: readingTime,
    }),
    relations: {
      author: around?.author ?? null,
      crumbs: around?.crumbs ?? [],
      tags: post.tags,
      categories: post.categories,
    },
    lang,
  });

  return (
    <div className="flex-1 bg-background text-foreground" data-page-template="preview">
      <PostContentStyle />
      <div
        role="status"
        className="sticky top-0 z-40 bg-brand/95 text-brand-ink text-sm px-4 py-2 text-center font-medium"
      >
        {c.banner} · {c.expires}: {expires}
      </div>
      <article className="max-w-3xl mx-auto px-4 py-10">
        {post.cover_image_url && (
          <img
            src={post.cover_image_url}
            alt=""
            className="w-full rounded-lg mb-6 object-cover max-h-[420px]"
          />
        )}
        <h1 className="font-display text-3xl lg:text-4xl mb-3">{title}</h1>
        {excerpt && <p className="text-lg text-muted-foreground mb-8">{excerpt}</p>}
        {/* Kolumna i typografia tekstu wpisu jak na produkcji (`data-reading`). */}
        <div className="article-body" ref={articleRef} data-reading="article">
          <ContentRenderer
            editor={post.editor}
            builderDoc={prepared.builderDoc}
            blocksDoc={prepared.blocksDoc}
            html={prepared.html}
            lang={lang}
            postId={post.id}
            currentPostCtx={currentPostCtx}
          />
        </div>
        {prepared.footnotes.length > 0 && (
          <>
            <FootnotesList notes={prepared.footnotes} lang={lang} />
            <FootnoteTooltips notes={prepared.footnotes} containerRef={articleRef} />
          </>
        )}
      </article>
    </div>
  );
}
