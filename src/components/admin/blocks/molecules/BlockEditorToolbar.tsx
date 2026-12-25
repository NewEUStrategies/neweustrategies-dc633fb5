// Pasek nad kanwą bloków: wersja językowa, narzędzia dokumentu, historia.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { ExternalLink, FileCode2 } from "lucide-react";
import { EditorLangSwitch } from "@/components/admin/atoms/EditorLangSwitch";
import { HistoryButtons } from "@/components/admin/editor-panel";
import type { BlocksHistory } from "../hooks/useBlocksHistory";
import { InlineEntitiesManagerButton } from "../inlineEntities/InlineEntitiesManagerButton";
import { CodeViewDialog } from "./CodeViewDialog";

interface Props {
  lang: "pl" | "en";
  onLangChange: (lang: "pl" | "en") => void;
  history: BlocksHistory;
  /** Adres podglądu wpisu; bez niego nie ma przycisku. */
  previewHref?: string;
}

export function BlockEditorToolbar({ lang, onLangChange, history, previewHref }: Props) {
  const { t } = useTranslation();
  const [codeOpen, setCodeOpen] = useState(false);
  return (
    <div className="sticky top-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-t-lg border-b border-border bg-card p-2">
      <div data-tour="blocks-lang">
        <EditorLangSwitch lang={lang} onLangChange={onLangChange} />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {previewHref ? (
          <a
            href={previewHref}
            target="_blank"
            rel="noopener noreferrer"
            className="cms-tb-btn text-xs font-medium"
          >
            <ExternalLink />
            {t("blocks.actions.preview")}
          </a>
        ) : null}
        <InlineEntitiesManagerButton />
        <button
          type="button"
          onClick={() => setCodeOpen(true)}
          title={t("blocks.codeView.title")}
          className="cms-tb-btn text-xs font-medium"
        >
          <FileCode2 />
          {t("blocks.codeView.button")}
        </button>
        <div data-tour="blocks-history" className="ml-1">
          <HistoryButtons
            canUndo={history.canUndo}
            canRedo={history.canRedo}
            onUndo={history.undo}
            onRedo={history.redo}
          />
        </div>
      </div>
      <CodeViewDialog doc={history.doc} lang={lang} open={codeOpen} onOpenChange={setCodeOpen} />
    </div>
  );
}
