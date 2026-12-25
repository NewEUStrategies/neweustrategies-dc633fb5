// Przycisk paska edytora bloków: „Firmy i osoby (N)" - otwiera menedżer encji
// materiału. Bez providera (edytor bez encji) nic nie renderuje.

import { useTranslation } from "react-i18next";
import { Contact } from "lucide-react";
import { useInlineEntities } from "./InlineEntitiesContext";
import "@/lib/i18n-admin-blocks";

export function InlineEntitiesManagerButton() {
  const { t } = useTranslation();
  const ctx = useInlineEntities();
  if (!ctx) return null;
  const count = Object.keys(ctx.entities).length;
  return (
    <button
      type="button"
      onClick={ctx.openManager}
      className="cms-tb-btn text-xs font-medium"
      title={t("blocks.inlineEntity.manage")}
    >
      <Contact aria-hidden />
      {t("blocks.inlineEntity.manageShort")}
      {count > 0 ? (
        <span className="rounded-[4px] bg-muted px-1 tabular-nums text-muted-foreground">
          {count}
        </span>
      ) : null}
    </button>
  );
}
