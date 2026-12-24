// Szybkie filtry listy rozmów: wszystkie / nieprzeczytane / kręgi.
import { useTranslation } from "react-i18next";
import type { InboxFilter } from "@/lib/chat/inbox";
import { TOUCH_TAB } from "@/lib/ui/touchScreen";
import { cn } from "@/lib/utils";
import "@/lib/i18n-chat";

const FILTERS: readonly InboxFilter[] = ["all", "unread", "circles"];

export interface InboxFiltersProps {
  value: InboxFilter;
  onChange: (filter: InboxFilter) => void;
}

export function InboxFilters({ value, onChange }: InboxFiltersProps) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t("chat.filters.label")}
      className="flex items-center gap-1 px-2.5 pb-2 pointer-coarse:pb-3"
    >
      {FILTERS.map((filter) => (
        <button
          key={filter}
          type="button"
          aria-pressed={value === filter}
          onClick={() => onChange(filter)}
          className={cn(
            TOUCH_TAB,
            "rounded-[6px] px-2.5 py-1 pointer-coarse:min-w-11 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === filter
              ? "bg-[var(--brand)]/15 text-foreground"
              : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {t(`chat.filters.${filter}`)}
        </button>
      ))}
    </div>
  );
}
