// Blok ze starego wpisu, który nie ma działania na stronie. Zostaje w treści,
// dopóki redaktor sam go nie usunie, a kanwa mówi wprost, że nic nie robi.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import type { BlockEditorProps } from "./textEditing";

const RULE = "min-w-4 flex-1 border-t-2 border-dashed border-border";

export function RetiredBlock({ block }: BlockEditorProps) {
  const { t } = useTranslation();
  return (
    <p className="m-0 flex items-center gap-3 py-2 text-xs text-muted-foreground">
      <span className={RULE} />
      {t("blocks.editors.retired", { name: t(`blocks.types.${block.type}`) })}
      <span className={RULE} />
    </p>
  );
}
