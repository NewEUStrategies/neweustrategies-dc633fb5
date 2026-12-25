// Content editor for the `rich-text` builder widget. Opens the same block
// editor used for article bodies in a modal, bound to the widget's stored
// localized blocks document - so authors compose rich content (callouts, FAQ,
// pros/cons, TOC, embeds, …) without leaving the builder.
import { toJson } from "@/lib/builder/types";
import { lazy, Suspense, useContext } from "react";
import type { Json } from "@/lib/builder/types";
import type { LocalizedBlocks } from "@/lib/blocks/types";
import { EMPTY_BLOCKS_DOC } from "@/lib/blocks/types";
import { useCurrentPostCtx } from "@/lib/content-model/postContext";
import { FileText } from "@/lib/lucide-shim";
import { PropField } from "../../atoms";
import { PageFrame } from "../../pageFrame";
import { EditorParts } from "../EditorParts";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

const PostBlockEditor = lazy(() =>
  import("@/components/admin/blocks/PostBlockEditor").then((m) => ({ default: m.PostBlockEditor })),
);

function readLocalized(raw: Json | undefined): LocalizedBlocks | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return raw as unknown as LocalizedBlocks;
}

interface Props {
  c: Record<string, Json>;
  lang: "pl" | "en";
  setContent: (k: string, v: Json) => void;
}

export function RichTextEditor({ c, lang, setContent }: Props) {
  const { t } = useTranslation();
  const isPost = useCurrentPostCtx()?.kind === "post";
  const pageFrame = useContext(PageFrame);
  const value = readLocalized(c.doc);
  // Liczy wyłącznie TABLICĘ bloków: napis z uszkodzonego zapisu ma `length`
  // i dawał na przycisku liczbę znaków zamiast liczby bloków.
  const countOf = (blocks: unknown): number => (Array.isArray(blocks) ? blocks.length : 0);
  const plCount = countOf(value?.pl?.blocks);
  const enCount = countOf(value?.en?.blocks);

  return (
    <EditorParts>
      <PropField label={t("builder.richTextEditor.field")}>
        <Dialog>
          <DialogTrigger asChild>
            <button
              type="button"
              className="w-full h-8 px-2 text-xs rounded-[6px] border border-border bg-background hover:bg-accent/40 inline-flex items-center justify-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              {t("builder.richTextEditor.edit", { pl: plCount, en: enCount })}
            </button>
          </DialogTrigger>
          <DialogContent
            className="max-w-[1100px] w-[96vw] h-[86vh] overflow-hidden p-0 flex flex-col"
            // Na kanwie Escape zdejmuje zaznaczenie bloków albo zamyka menu „/",
            // więc nie może przy okazji zamknąć całego okna.
            onEscapeKeyDown={(e) => {
              if (e.target instanceof Element && e.target.closest("[data-block-canvas]")) {
                e.preventDefault();
              }
            }}
          >
            <DialogHeader className="px-4 py-3 border-b border-border">
              <DialogTitle className="text-sm">
                {t("builder.richTextEditor.dialogTitle")}
              </DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-auto">
              <Suspense
                fallback={
                  <div className="p-6 text-sm text-muted-foreground">
                    {t("builder.richTextEditor.loading")}
                  </div>
                }
              >
                <PostBlockEditor
                  initialLang={lang}
                  value={value ?? { pl: EMPTY_BLOCKS_DOC, en: EMPTY_BLOCKS_DOC }}
                  onChange={(next: LocalizedBlocks) => setContent("doc", toJson(next))}
                  // Obudowa treści ze strony i korzeń `BuilderRenderer`: okno
                  // stoi poza kanwą, a tekst ma wyglądać jak w widgecie.
                  canvasWrap={(canvas) => (
                    <article className={pageFrame} data-reading={isPost ? "article" : undefined}>
                      <div data-theme-typography data-builder-renderer>
                        {canvas}
                      </div>
                    </article>
                  )}
                  documentPane={
                    <div className="p-3 text-xs text-muted-foreground">
                      {t("builder.richTextEditor.note")}
                    </div>
                  }
                />
              </Suspense>
            </div>
          </DialogContent>
        </Dialog>
      </PropField>
    </EditorParts>
  );
}
