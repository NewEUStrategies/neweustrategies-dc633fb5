// Unified public content façade. ONE entry point that dispatches a piece of
// content to one of three render strategies (builder / blocks / sanitized html),
// replacing the three-way conditional that used to live inline in every content
// route.
//
// Honest architecture note: this is a single FAÇADE over three strategies, not
// a single rendering engine. The builder is the canonical page-composition
// engine; the blocks renderer still renders rich article bodies (and is embedded
// inside the builder via the `rich-text` widget, so the builder can host it);
// legacy/markdown content falls back to sanitized HTML. What is genuinely shared
// is the cross-cutting infrastructure - sanitization (lib/sanitize), the
// footnote pipeline (lib/footnotes), and per-node render-error isolation
// (RenderErrorBoundary, now wrapping both builder widgets AND blocks). Footnote/
// TOC processing happens upstream in the route; this component is purely the
// strategy switch so the decision lives in exactly one place
// (`resolveContentEngine`).
import type { BuilderDocument } from "@/lib/builder/types";
import type { BlocksDoc } from "@/lib/blocks/types";

import { BuilderRenderer } from "@/components/builder/organisms/BuilderRenderer";
import { BlocksRenderer } from "@/components/blocks/BlocksRenderer";
import { CurrentPostProvider, type CurrentPostCtx } from "@/lib/content-model/postContext";
import { sanitizeMarkdownHtml } from "@/lib/sanitize";
import { enhanceContentImages } from "@/lib/content/enhanceImages";
import { decorateStandaloneShortcodes } from "@/lib/content/shortcodes";
import { resolveContentEngine } from "@/lib/content/contentEngine";

interface Props {
  /** Stored editor kind of the content ("builder" | "blocks" | "richtext" | …). */
  editor?: string | null;
  /** Parsed (and footnote-processed) builder document. */
  builderDoc: BuilderDocument;
  /** Localized blocks document for the active language, if any. */
  blocksDoc: BlocksDoc | null;
  /** Pre-processed (footnotes/TOC applied) HTML for the legacy/markdown path. */
  html: string;
  lang: "pl" | "en";
  /** Current post id - lets blocks like `liveblog` subscribe per post. */
  postId?: string;
  /** Dynamic-tag widgets (post-title, post-meta, …) read the current post here. */
  currentPostCtx?: CurrentPostCtx;
  /**
   * Suspense-stream below-the-fold builder sections (forwarded to
   * BuilderRenderer). Only the builder engine honours it; blocks/html bodies are
   * already a single streamed subtree. Defaults off.
   */
  stream?: boolean;
  /**
   * Pierwszy obraz treści jako kandydat LCP (tylko silnik legacy-HTML, patrz
   * enhanceContentImages). Trasa włącza to, gdy układ nie renderuje okładki
   * nad treścią - wtedy pierwszy obraz artykułu bywa elementem LCP.
   */
  eagerFirstImage?: boolean;
  /**
   * Silnik buildera wyznacza kandydata LCP strony (P1.4, `BuilderRenderer`
   * `lcpOwner`). Domyślnie TAK: ten komponent jest główną treścią swojej
   * trasy. Trasa wyłącza to, gdy element LCP maluje kto inny - wpis z okładką
   * nad treścią (`$.tsx`), bo okładka jest wtedy jedynym kandydatem.
   */
  lcpOwner?: boolean;
}

export function ContentRenderer({
  editor,
  builderDoc,
  blocksDoc,
  html,
  lang,
  postId,
  currentPostCtx,
  stream = false,
  eagerFirstImage = false,
  lcpOwner = true,
}: Props) {
  const engine = resolveContentEngine({ editor, builderDoc, blocksDoc });

  if (engine === "blocks") {
    const tree = <BlocksRenderer doc={blocksDoc} lang={lang} postId={postId} />;
    return currentPostCtx ? (
      <CurrentPostProvider value={currentPostCtx}>{tree}</CurrentPostProvider>
    ) : (
      tree
    );
  }

  if (engine === "builder") {
    const tree = (
      <BuilderRenderer
        doc={builderDoc}
        lang={lang}
        stream={stream}
        lcpOwner={lcpOwner}
        deviceFromWindow
      />
    );
    return currentPostCtx ? (
      <CurrentPostProvider value={currentPostCtx}>{tree}</CurrentPostProvider>
    ) : (
      tree
    );
  }

  return (
    <article
      className="single-post-content prose prose-lg dark:prose-invert min-w-0 w-full max-w-full"
      // enhanceContentImages runs AFTER the sanitizer (never instead of it):
      // it only adds loading/decoding/srcset to <img> tags, closing the
      // lazy-loading + responsive-candidates gap in imported WordPress bodies.
      // decorateStandaloneShortcodes też PO sanitizerze (który usuwa iframe):
      // akapit z samym shortcode'em WordPressa staje się osadzeniem dostawcy
      // z listy `parseEmbedUrl`, a nieznany shortcode znika dla czytelnika.
      dangerouslySetInnerHTML={{
        __html: decorateStandaloneShortcodes(
          enhanceContentImages(sanitizeMarkdownHtml(html), { eagerFirstImage }),
        ),
      }}
    />
  );
}
