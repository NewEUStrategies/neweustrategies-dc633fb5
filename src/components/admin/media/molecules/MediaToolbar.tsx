import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Upload,
  Loader2,
  FolderPlus,
  Undo,
  Redo,
  Copy,
  Scissors,
  ClipboardPaste,
  Trash2,
  LayoutGrid,
  List,
  Info,
  Search,
} from "@/lib/lucide-shim";
import type { ViewMode } from "../types";

interface MediaToolbarProps {
  busy: boolean;
  viewMode: ViewMode;
  infoOpen: boolean;
  search: string;
  hasSelection: boolean;
  canPaste: boolean;
  canUndo: boolean;
  canRedo: boolean;
  atRoot: boolean;
  onUpload: () => void;
  onNewFolder: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCopy: () => void;
  onCut: () => void;
  onPaste: () => void;
  onDelete: () => void;
  onSetViewMode: (v: ViewMode) => void;
  onToggleInfo: () => void;
  onSearch: (v: string) => void;
}

/**
 * Molecule: the media manager toolbar - upload, new folder, undo/redo,
 * clipboard, delete, view switch, info toggle and search. Purely presentational;
 * every action is delegated to the orchestrator.
 */
export function MediaToolbar({
  busy,
  viewMode,
  infoOpen,
  search,
  hasSelection,
  canPaste,
  canUndo,
  canRedo,
  atRoot,
  onUpload,
  onNewFolder,
  onUndo,
  onRedo,
  onCopy,
  onCut,
  onPaste,
  onDelete,
  onSetViewMode,
  onToggleInfo,
  onSearch,
}: MediaToolbarProps) {
  const { t } = useTranslation();
  const deleteLabel = hasSelection
    ? t("admin.media.deleteSelected")
    : t("admin.media.deleteCurrentFolder");
  return (
    <div data-nomarquee>
      <AdminPageHeader
        title={t("admin.nav.media")}
        className="mb-3"
        actions={
          <>
            <Button variant="outline" onClick={onNewFolder}>
              <FolderPlus aria-hidden="true" />
              {t("admin.media.newFolder")}
            </Button>
            <Button onClick={onUpload} disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  {t("admin.media.uploading")}
                </>
              ) : (
                <>
                  <Upload aria-hidden="true" />
                  {t("admin.media.upload")}
                </>
              )}
            </Button>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-60">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={t("admin.list.searchMedia")}
            aria-label={t("admin.list.searchMedia")}
            className="w-full pl-8"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <ToolbarAction
            label={t("admin.media.undo")}
            title="Ctrl+Z"
            onClick={onUndo}
            disabled={!canUndo}
          >
            <Undo aria-hidden="true" />
          </ToolbarAction>
          <ToolbarAction
            label={t("admin.media.redo")}
            title="Ctrl+Shift+Z"
            onClick={onRedo}
            disabled={!canRedo}
          >
            <Redo aria-hidden="true" />
          </ToolbarAction>
          <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
          <ToolbarAction
            label={t("admin.media.copy")}
            title="Ctrl+C"
            onClick={onCopy}
            disabled={!hasSelection}
          >
            <Copy aria-hidden="true" />
          </ToolbarAction>
          <ToolbarAction
            label={t("admin.media.cutAction")}
            title="Ctrl+X"
            onClick={onCut}
            disabled={!hasSelection}
          >
            <Scissors aria-hidden="true" />
          </ToolbarAction>
          <ToolbarAction
            label={t("admin.media.paste")}
            title="Ctrl+V"
            onClick={onPaste}
            disabled={!canPaste}
          >
            <ClipboardPaste aria-hidden="true" />
          </ToolbarAction>
          <ToolbarAction
            label={deleteLabel}
            title={deleteLabel}
            onClick={onDelete}
            disabled={!hasSelection && atRoot}
            className="text-destructive"
          >
            <Trash2 aria-hidden="true" />
          </ToolbarAction>
        </div>
        <div
          role="group"
          aria-label={t("admin.media.viewMode")}
          className="flex items-center gap-1 sm:ml-auto"
        >
          <ToolbarAction
            label={t("admin.media.viewGrid")}
            title={t("admin.media.viewGrid")}
            pressed={viewMode === "grid"}
            onClick={() => onSetViewMode("grid")}
          >
            <LayoutGrid aria-hidden="true" />
          </ToolbarAction>
          <ToolbarAction
            label={t("admin.media.viewList")}
            title={t("admin.media.viewList")}
            pressed={viewMode === "list"}
            onClick={() => onSetViewMode("list")}
          >
            <List aria-hidden="true" />
          </ToolbarAction>
          <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
          <ToolbarAction
            label={t("admin.media.getInfo")}
            title={t("admin.media.getInfo")}
            pressed={infoOpen}
            onClick={onToggleInfo}
          >
            <Info aria-hidden="true" />
          </ToolbarAction>
        </div>
      </div>
    </div>
  );
}

/** Przycisk-ikona paska: nazwa dostępna mówi co robi, podpowiedź podaje skrót. */
function ToolbarAction({
  label,
  title,
  pressed,
  onClick,
  disabled,
  className,
  children,
}: {
  label: string;
  title: string;
  /** Tylko dla przełączników (widok, panel informacji). */
  pressed?: boolean;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant={pressed ? "secondary" : "ghost"}
      aria-label={label}
      aria-pressed={pressed}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={className}
    >
      {children}
    </Button>
  );
}
