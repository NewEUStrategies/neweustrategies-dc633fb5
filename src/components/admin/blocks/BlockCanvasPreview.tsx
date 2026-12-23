// Blok w kanwie narysowany TYM SAMYM kodem co na stronie, więc redaktor widzi
// efekt, a nie formularz. Ustawia się go w opcjach po lewej: podgląd jest
// `inert`, dlatego klik w link albo pole nie robi nic poza zaznaczeniem bloku.
import { createContext, memo, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { RenderErrorBoundary } from "@/components/error/RenderErrorBoundary";
import {
  BlocksAuthoringProvider,
  BlockView,
  precomputeFootnotes,
} from "@/components/blocks/renderer";
import { useCurrentPostCtx } from "@/lib/content-model/postContext";
import { createCounter } from "@/lib/footnotes";
import type { Block } from "@/lib/blocks/types";
import { useBlockEditorLang } from "./BlockEditorContext";

const NO_BLOCKS: readonly Block[] = [];

/**
 * Wszystkie bloki dokumentu - dla spisu treści, który zbiera nagłówki. Osobny
 * kontekst, bo zmienia się z każdą literą, a czyta go tylko ten jeden blok.
 */
export const CanvasBlocksContext = createContext<readonly Block[]>(NO_BLOCKS);

/** Ślad, że blok coś narysował, choć nie ma w nim tekstu (obraz, szkielet…). */
const VISIBLE =
  "img,picture,video,audio,iframe,svg,canvas,input,hr,[aria-busy],[class*='animate-']";

/** Czy pod podglądem nic nie widać (pusty blok albo brak danych na stronie). */
function useNothingDrawn(): [React.RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [nothing, setNothing] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const check = () => setNothing(!node.textContent?.trim() && !node.querySelector(VISIBLE));
    check();
    // Bloki z danymi (ostatnie wpisy, zespół) dorysowują się po odpowiedzi bazy.
    const observer = new MutationObserver(check);
    observer.observe(node, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);
  return [ref, nothing];
}

export function BlockCanvasPreview({ block }: { block: Block }) {
  const { t } = useTranslation();
  const [ref, nothing] = useNothingDrawn();
  const name = t(`blocks.types.${block.type}`);
  return (
    <>
      <div
        ref={ref}
        inert
        data-block-preview
        data-block-view
        className="blocks-content cms-rich-content prose prose-lg dark:prose-invert min-w-0 w-full max-w-full"
      >
        {block.type === "toc" ? <WithDocument block={block} /> : <PublicBlock block={block} />}
      </div>
      {nothing ? (
        <p className="my-4 rounded-md border border-dashed border-border px-3 py-4 text-center text-[13px] text-muted-foreground">
          {t("blocks.preview.empty", { name })}
        </p>
      ) : null}
    </>
  );
}

function WithDocument({ block }: { block: Block }) {
  return <PublicBlock block={block} allBlocks={useContext(CanvasBlocksContext)} />;
}

/** `memo`: zaznaczenie bloku nie rysuje ponownie jego zawartości. */
const PublicBlock = memo(function PublicBlock({
  block,
  allBlocks = NO_BLOCKS,
}: {
  block: Block;
  allBlocks?: readonly Block[];
}) {
  const { t } = useTranslation();
  const lang = useBlockEditorLang();
  const postId = useCurrentPostCtx()?.id;
  // Blok ukryty na stronie redaktor nadal widzi - przygaszony przez wiersz. Wiersz niesie też
  // odstępy z opcji.
  const shown = useMemo<Block>(
    () => ({
      ...block,
      style: { ...block.style, hidden: false, marginTop: undefined, marginBottom: undefined },
    }),
    [block],
  );
  const fnHtml = useMemo(() => {
    const html = new Map<string, string>();
    precomputeFootnotes([shown], createCounter(1), html, undefined, lang);
    return html;
  }, [shown, lang]);
  return (
    <RenderErrorBoundary
      label={`canvas:${block.type}:${block.id}`}
      fallback={<p className="text-sm text-destructive">{t("blocks.preview.failed")}</p>}
    >
      <BlocksAuthoringProvider>
        <BlockView
          block={shown}
          fnHtml={fnHtml}
          lang={lang}
          postId={postId}
          allBlocks={[...allBlocks]}
        />
      </BlocksAuthoringProvider>
    </RenderErrorBoundary>
  );
});
