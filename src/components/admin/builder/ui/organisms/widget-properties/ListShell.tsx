// Atom-level shell for list editors (header + add button + empty state).
import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Item } from "./shared";
import "@/lib/i18n-builder";

interface Props {
  title: string;
  items: Item[];
  onAdd: () => void;
  children: ReactNode;
}

export function ListShell({ title, items, onAdd, children }: Props) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-semibold">{title}</span>
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex min-h-7 items-center gap-1 rounded-md border border-border px-2 text-[12px] font-medium hover:border-brand hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus aria-hidden className="h-3.5 w-3.5" />
          {t("common.add")}
        </button>
      </div>
      {items.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">{t("builder.listShell.empty")}</p>
      ) : (
        children
      )}
    </div>
  );
}
