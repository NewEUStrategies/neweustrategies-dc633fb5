// Koniec dokumentu (i pusty dokument): wiersz „Wpisz / aby wybrać blok", który
// zaczyna nowy akapit, i „+" z listą bloków.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { newBlockId } from "@/lib/blocks/types";
import { useBlockTreeContext } from "../BlockEditorContext";
import { BlockInserter } from "../BlockInserter";

export function BlockAppender() {
  const { t } = useTranslation();
  const { ops } = useBlockTreeContext();
  return (
    <div className="mt-5 flex items-center gap-2 pl-8 pr-3">
      <button
        type="button"
        onClick={() =>
          ops.insert(null, [{ id: newBlockId(), type: "paragraph", data: { html: "" } }])
        }
        className="min-h-9 flex-1 cursor-text select-none rounded-[6px] text-left text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {t("blocks.slash.hint")}
      </button>
      <BlockInserter variant="append" point={null} />
    </div>
  );
}
