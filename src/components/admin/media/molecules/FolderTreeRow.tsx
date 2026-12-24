import type { DragEvent } from "react";
import { useTranslation } from "react-i18next";
import { Folder, FolderOpen, Pencil, Trash2 } from "@/lib/lucide-shim";
import { cn } from "@/lib/utils";

interface FolderTreeRowProps {
  path: string;
  label: string;
  depth: number;
  active: boolean;
  /** Root has no rename/delete affordances. */
  showActions: boolean;
  onSelect: (path: string) => void;
  onRename: (path: string) => void;
  onDelete: (path: string) => void;
  onDrop: (path: string) => (e: DragEvent) => void;
}

/** Molecule: one row of the sidebar folder tree, indented by depth. */
export function FolderTreeRow({
  path,
  label,
  depth,
  active,
  showActions,
  onSelect,
  onRename,
  onDelete,
  onDrop,
}: FolderTreeRowProps) {
  const { t } = useTranslation();
  return (
    <div
      data-folder-item={path}
      className={cn(
        "flex items-center gap-1 rounded px-1.5 py-1 cursor-pointer hover:bg-muted group",
        active && "bg-muted font-semibold",
      )}
      style={{ paddingLeft: 8 + depth * 12 }}
      onClick={() => onSelect(path)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop(path)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {active ? (
        <FolderOpen className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
      ) : (
        <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      {/* Przycisk, nie `span`: folder musi dać się wybrać z klawiatury. Klik
          obsługuje wiersz (zdarzenie dociera do niego z przycisku). */}
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        className="min-w-0 flex-1 truncate text-left"
        title={label}
      >
        {label}
      </button>
      {showActions && (
        <span className="flex items-center gap-0.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
          <button
            type="button"
            className="inline-flex size-5 items-center justify-center rounded hover:text-brand"
            onClick={(e) => {
              e.stopPropagation();
              onRename(path);
            }}
            aria-label={t("admin.media.rename")}
            title={t("admin.media.rename")}
          >
            <Pencil className="size-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="inline-flex size-5 items-center justify-center rounded hover:text-destructive"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(path);
            }}
            aria-label={t("admin.delete")}
            title={t("admin.delete")}
          >
            <Trash2 className="size-3" aria-hidden="true" />
          </button>
        </span>
      )}
    </div>
  );
}
