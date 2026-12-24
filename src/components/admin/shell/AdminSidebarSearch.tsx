// WYSZUKIWARKA PANELU - filtruje mapę nawigacji, bez sięgania po treści publiczne.
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Search, X } from "@/lib/lucide-shim";
import {
  ADMIN_SIDEBAR_SEARCH_BOX_CLASS,
  ADMIN_SIDEBAR_SEARCH_FIELD_CLASS,
} from "@/components/admin/adminShellGeometry";

type AdminSidebarSearchProps = {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (next: string) => void;
  onSubmit: () => void;
};

export function AdminSidebarSearch({
  inputRef,
  query,
  onQueryChange,
  onSubmit,
}: AdminSidebarSearchProps) {
  const { t } = useTranslation();
  return (
    <div className={ADMIN_SIDEBAR_SEARCH_BOX_CLASS}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") onQueryChange("");
            if (event.key === "Enter") onSubmit();
          }}
          placeholder={t("admin.sidebar.searchPlaceholder")}
          aria-label={t("admin.sidebar.searchLabel")}
          data-admin-nav-search
          className={`${ADMIN_SIDEBAR_SEARCH_FIELD_CLASS} w-full rounded-md border border-border bg-background pl-7 pr-6 text-[12px] text-foreground outline-none transition focus:border-brand focus-visible:ring-2 focus-visible:ring-ring`}
        />
        {query.trim().length > 0 && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label={t("admin.sidebar.searchClear")}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        )}
      </div>
    </div>
  );
}
