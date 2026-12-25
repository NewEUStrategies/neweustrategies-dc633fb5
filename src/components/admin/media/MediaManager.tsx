/**
 * iOS Files-style media manager for /admin/media.
 *
 * This is the orchestrator: it owns navigation/UI state and composes the
 * atomic-design layers - pure lib helpers, logic hooks (data / selection /
 * mutations / marquee / keyboard / drag&drop) and the atoms/molecules/organisms
 * that render them. All data access is tenant-scoped (see hooks/useMediaData),
 * so one workspace can never read another workspace's assets.
 *
 * Feature set:
 * - Folders & subfolders (virtual, tenant-scoped, `media_folders` table).
 * - Multi-select: click / Cmd|Ctrl+click (toggle) / Shift+click (range) / marquee drag.
 * - Right-click context menu on files, folders and empty canvas.
 * - Keyboard: Del, F2, Ctrl+A, Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+Z, Ctrl+Shift+Z.
 * - Drag & drop: OS files -> upload; selected items onto a folder -> move.
 * - Rename, info panel, undo/redo, grid & list layouts, copy/cut/paste.
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-media";
import { toast } from "sonner";
import { useAuth, useRequiredTenant } from "@/hooks/useAuth";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ConfirmDeleteState, ContextMenuState, MediaRow, ViewMode } from "./types";
import { directChildFolders, folderName } from "./lib/mediaPaths";
import { buildContextMenuItems, type ContextMenuDeps } from "./lib/contextMenuItems";
import { useMediaData } from "./hooks/useMediaData";
import { brandedMediaUrl } from "@/lib/media/publicUrl";
import { useMediaSelection } from "./hooks/useMediaSelection";
import { useMediaMutations } from "./hooks/useMediaMutations";
import { useMarqueeSelection } from "./hooks/useMarqueeSelection";
import { useMediaDragDrop } from "./hooks/useMediaDragDrop";
import { useMediaKeyboardShortcuts } from "./hooks/useMediaKeyboardShortcuts";
import { useImageNaturalSize } from "./hooks/useImageNaturalSize";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { MediaToolbar } from "./molecules/MediaToolbar";
import { MediaBreadcrumbs } from "./molecules/MediaBreadcrumbs";
import { MediaContextMenu } from "./molecules/MediaContextMenu";
import { MediaDialogs } from "./molecules/MediaDialogs";
import { MediaEmptyState } from "./atoms/MediaEmptyState";
import { MarqueeBox } from "./atoms/MarqueeBox";
import { MediaFolderTree } from "./organisms/MediaFolderTree";
import { MediaGridView } from "./organisms/MediaGridView";
import { MediaListView } from "./organisms/MediaListView";
import { MediaInfoPanel } from "./organisms/MediaInfoPanel";
import { MediaPreviewDialog } from "./organisms/MediaPreviewDialog";

export type { MediaRow } from "./types";

export function MediaManager() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const tenantId = useRequiredTenant();

  // ---------- Navigation / UI state ----------
  const [currentPath, setCurrentPath] = useState<string>("/");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [search, setSearch] = useState("");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [infoOpen, setInfoOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<MediaRow | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteState | null>(null);
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renamingFolderDraft, setRenamingFolderDraft] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  // ---------- Tenant-scoped data ----------
  // Pliki czytamy per folder i stronami; fraza idzie do bazy po debounce, a do
  // tego czasu wczytane wiersze filtruje klient (natychmiastowa odpowiedź).
  const debouncedSearch = useDebouncedValue(search, 250);
  const { foldersQuery, folderPathsQuery, mediaQuery, media, invalidate } = useMediaData(tenantId, {
    folder: currentPath,
    search: debouncedSearch,
  });

  // ---------- Derived views ----------
  const currentFolderChildren = useMemo(
    () =>
      directChildFolders(
        currentPath,
        (foldersQuery.data ?? []).map((f) => f.path),
        folderPathsQuery.data ?? [],
      ),
    [foldersQuery.data, folderPathsQuery.data, currentPath],
  );

  const filesInCurrent = useMemo(() => {
    const q = search.trim().toLowerCase();
    return media
      .filter((m) => m.folder_path === currentPath)
      .filter((m) => (q ? m.filename.toLowerCase().includes(q) : true));
  }, [media, currentPath, search]);

  // ---------- Selection ----------
  const selection = useMediaSelection(filesInCurrent);
  const { selectedIds, setSelectedIds, clearSelection, toggleSelect, selectAll, selectOnly } =
    selection;

  const selectedRows = useMemo(
    () => media.filter((m) => selectedIds.has(m.id)),
    [media, selectedIds],
  );
  const infoTarget = selectedRows.length === 1 ? selectedRows[0] : null;
  const imgSize = useImageNaturalSize(infoTarget);

  // ---------- Mutations (server ops + clipboard + undo/redo) ----------
  const mutations = useMediaMutations({
    media,
    tenantId,
    userId: user?.id,
    currentPath,
    setCurrentPath,
    invalidate,
    clearSelection,
  });

  // ---------- Interaction hooks ----------
  const marquee = useMarqueeSelection({ canvasRef, selectedIds, setSelectedIds, clearSelection });
  const dnd = useMediaDragDrop({
    currentPath,
    selectedIds,
    setSelectedIds,
    uploadFiles: mutations.uploadFiles,
    doMove: mutations.doMove,
  });

  const beginRename = (id: string) => {
    const row = media.find((m) => m.id === id);
    if (row) {
      setRenamingId(id);
      setRenameDraft(row.filename);
    }
  };

  // Reguła dostępności akcji mieszka w `lib/contextMenuItems` (czysta,
  // testowalna); tutaj zostaje wyłącznie spięcie jej ze stanem organizmu.
  const contextMenuDeps: ContextMenuDeps = {
    t,
    media,
    selectedIds,
    canPaste: mutations.canPaste,
    openFile: (row) => window.open(row.public_url, "_blank"),
    copyUrl: (row) => {
      void navigator.clipboard.writeText(brandedMediaUrl(row.public_url));
      toast.success(t("admin.media.urlCopied"));
    },
    download: (row) => {
      const a = document.createElement("a");
      a.href = row.public_url;
      a.download = row.filename;
      a.click();
    },
    beginRename,
    showInfo: (id) => {
      selectOnly(id);
      setInfoOpen(true);
    },
    requestDeleteFiles: (ids) => setConfirmDelete({ kind: "files", ids }),
    copy: mutations.copy,
    cut: mutations.cut,
    openFolder: setCurrentPath,
    beginRenameFolder: (path, suggestedName) => {
      setRenamingFolder(path);
      setRenamingFolderDraft(suggestedName);
    },
    requestDeleteFolder: (folder) => setConfirmDelete({ kind: "folder", folder }),
    newFolder: () => setNewFolderOpen(true),
    uploadFiles: () => fileInputRef.current?.click(),
    paste: () => void mutations.doPaste(),
    selectAll,
  };

  useMediaKeyboardShortcuts({
    hasSelection: selectedIds.size > 0,
    singleSelectionId: selectedIds.size === 1 ? (Array.from(selectedIds)[0] ?? null) : null,
    canPaste: mutations.canPaste,
    selectAll,
    copySelection: () => mutations.copy(Array.from(selectedIds)),
    cutSelection: () => mutations.cut(Array.from(selectedIds)),
    paste: () => void mutations.doPaste(),
    undo: () => void mutations.undo(),
    redo: () => void mutations.redo(),
    requestDeleteSelection: () => setConfirmDelete({ kind: "files", ids: Array.from(selectedIds) }),
    beginRename,
    closeContextMenu: () => setContextMenu(null),
    clearSelection,
  });

  // Close the context menu on any outside click.
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [contextMenu]);

  // ---------- Handlers ----------
  const openContext = (e: ReactMouseEvent, target: ContextMenuState["target"], id?: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (target === "file" && id && !selectedIds.has(id)) selectOnly(id);
    setContextMenu({ x: e.clientX, y: e.clientY, target, targetId: id });
  };

  const onFilesPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    void mutations.uploadFiles(Array.from(e.target.files), currentPath);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const openFolder = (path: string) => {
    setCurrentPath(path);
    clearSelection();
  };

  const requestToolbarDelete = () => {
    if (selectedIds.size) {
      setConfirmDelete({ kind: "files", ids: Array.from(selectedIds) });
    } else if (currentPath !== "/") {
      setConfirmDelete({ kind: "folder", folder: currentPath });
    }
  };

  const commitConfirmDelete = () => {
    if (confirmDelete?.kind === "files") void mutations.doDelete(confirmDelete.ids);
    else if (confirmDelete?.kind === "folder")
      void mutations.doDeleteFolder(confirmDelete.folder, true);
    setConfirmDelete(null);
  };

  const commitCreateFolder = () => {
    void mutations.doCreateFolder(newFolderName).then((ok) => {
      if (ok) {
        setNewFolderOpen(false);
        setNewFolderName("");
      }
    });
  };

  const commitRenameFolder = () => {
    if (!renamingFolder) return;
    void mutations.doRenameFolder(renamingFolder, renamingFolderDraft).then((ok) => {
      if (ok) {
        setRenamingFolder(null);
        setRenamingFolderDraft("");
      }
    });
  };

  // ---------- Render ----------
  const loadError = mediaQuery.error ?? foldersQuery.error ?? folderPathsQuery.error;
  const isEmpty = !filesInCurrent.length && !currentFolderChildren.length;

  return (
    <div className="flex min-h-[500px] flex-col md:h-[calc(100dvh-6rem)]">
      <MediaToolbar
        busy={mutations.busy}
        viewMode={viewMode}
        infoOpen={infoOpen}
        search={search}
        hasSelection={selectedIds.size > 0}
        canPaste={mutations.canPaste}
        canUndo={mutations.canUndo}
        canRedo={mutations.canRedo}
        atRoot={currentPath === "/"}
        onUpload={() => fileInputRef.current?.click()}
        onNewFolder={() => setNewFolderOpen(true)}
        onUndo={() => void mutations.undo()}
        onRedo={() => void mutations.redo()}
        onCopy={() => mutations.copy(Array.from(selectedIds))}
        onCut={() => mutations.cut(Array.from(selectedIds))}
        onPaste={() => void mutations.doPaste()}
        onDelete={requestToolbarDelete}
        onSetViewMode={setViewMode}
        onToggleInfo={() => setInfoOpen((o) => !o)}
        onSearch={setSearch}
      />
      <input ref={fileInputRef} type="file" multiple hidden onChange={onFilesPicked} />

      {/* Body: sidebar + main + info */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
        <aside
          aria-label={t("admin.media.folders")}
          className="max-h-40 shrink-0 overflow-y-auto rounded-md border border-border bg-card md:max-h-none md:w-56"
          data-nomarquee
        >
          <MediaFolderTree
            folders={foldersQuery.data ?? []}
            currentPath={currentPath}
            onSelect={setCurrentPath}
            onRename={(p) => {
              setRenamingFolder(p);
              setRenamingFolderDraft(folderName(p));
            }}
            onDelete={(p) => setConfirmDelete({ kind: "folder", folder: p })}
            onDropFolder={dnd.onFolderDrop}
          />
        </aside>

        <section
          className="flex min-h-80 min-w-0 flex-1 flex-col overflow-hidden rounded-md border border-border bg-card"
          onDragOver={dnd.onCanvasDragOver}
          onDragLeave={dnd.onCanvasDragLeave}
          onDrop={dnd.onCanvasDrop}
        >
          <MediaBreadcrumbs
            currentPath={currentPath}
            onNavigate={setCurrentPath}
            onFolderDrop={dnd.onFolderDrop}
            selectedCount={selectedIds.size}
            itemCount={filesInCurrent.length + currentFolderChildren.length}
          />

          <div
            ref={canvasRef}
            className={cn(
              "relative flex-1 overflow-auto p-3",
              dnd.dragOver && "bg-brand/5 outline-2 outline-dashed outline-brand",
            )}
            onContextMenu={(e) => {
              const el = e.target as HTMLElement;
              if (el.closest("[data-media-item]")) return;
              if (el.closest("[data-folder-item]")) return;
              openContext(e, "empty");
            }}
            onPointerDown={marquee.onCanvasPointerDown}
            onPointerMove={marquee.onCanvasPointerMove}
            onPointerUp={marquee.onCanvasPointerUp}
          >
            {viewMode === "grid" ? (
              <MediaGridView
                folders={currentFolderChildren}
                files={filesInCurrent}
                selectedIds={selectedIds}
                renamingId={renamingId}
                renameDraft={renameDraft}
                onRenameDraft={setRenameDraft}
                onRenameCommit={(id) => {
                  void mutations.doRename(id, renameDraft.trim() || renameDraft);
                  setRenamingId(null);
                }}
                onRenameCancel={() => setRenamingId(null)}
                onOpenFolder={openFolder}
                onSelect={toggleSelect}
                onContextFile={(e, id) => openContext(e, "file", id)}
                onContextFolder={(e, id) => openContext(e, "folder", id)}
                onDragStart={dnd.onItemDragStart}
                onDropFolder={dnd.onFolderDrop}
                onPreviewFile={setPreviewFile}
              />
            ) : (
              <MediaListView
                folders={currentFolderChildren}
                files={filesInCurrent}
                selectedIds={selectedIds}
                onOpenFolder={openFolder}
                onSelect={toggleSelect}
                onContextFile={(e, id) => openContext(e, "file", id)}
                onContextFolder={(e, id) => openContext(e, "folder", id)}
                onDragStart={dnd.onItemDragStart}
                onDropFolder={dnd.onFolderDrop}
                onPreviewFile={setPreviewFile}
              />
            )}

            {mediaQuery.hasNextPage && (
              <div className="flex justify-center pt-4" data-nomarquee>
                <Button
                  type="button"
                  variant="outline"
                  disabled={mediaQuery.isFetchingNextPage}
                  onClick={() => void mediaQuery.fetchNextPage()}
                >
                  {mediaQuery.isFetchingNextPage
                    ? t("admin.media.loadingMore")
                    : t("admin.media.loadMore")}
                </Button>
              </div>
            )}

            {loadError ? (
              // Błąd odczytu to nie pusty folder: zachęta do wgrania pliku
              // sugerowałaby, że biblioteka jest pusta.
              <AdminLoadError
                message={loadError.message}
                onRetry={() => {
                  void mediaQuery.refetch();
                  void foldersQuery.refetch();
                  void folderPathsQuery.refetch();
                }}
                retrying={
                  mediaQuery.isFetching || foldersQuery.isFetching || folderPathsQuery.isFetching
                }
              />
            ) : isEmpty && mediaQuery.isLoading ? (
              <p role="status" className="py-10 text-center text-muted-foreground">
                {t("admin.loading")}
              </p>
            ) : isEmpty && search.trim() ? (
              <p className="py-10 text-center text-muted-foreground">
                {t("admin.media.noMatches")}
              </p>
            ) : isEmpty ? (
              <MediaEmptyState
                busy={mutations.busy}
                onFiles={(files) => void mutations.uploadFiles(files, currentPath)}
              />
            ) : null}
            {marquee.marquee && <MarqueeBox rect={marquee.marquee} />}
          </div>
        </section>

        {infoOpen && (
          <aside
            aria-label={t("admin.media.getInfo")}
            className="shrink-0 overflow-y-auto rounded-md border border-border bg-card p-4 text-xs md:w-72"
            data-nomarquee
          >
            <MediaInfoPanel target={infoTarget} imgSize={imgSize} onSaveAlt={mutations.updateAlt} />
          </aside>
        )}
      </div>

      {contextMenu && (
        <MediaContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={buildContextMenuItems(contextMenu, contextMenuDeps)}
          onClose={() => setContextMenu(null)}
        />
      )}

      <MediaDialogs
        newFolderOpen={newFolderOpen}
        newFolderName={newFolderName}
        onNewFolderNameChange={setNewFolderName}
        onNewFolderClose={() => setNewFolderOpen(false)}
        onCreateFolder={commitCreateFolder}
        renamingFolder={renamingFolder}
        renamingFolderDraft={renamingFolderDraft}
        onRenamingFolderDraftChange={setRenamingFolderDraft}
        onRenamingFolderClose={() => setRenamingFolder(null)}
        onRenameFolder={commitRenameFolder}
        confirmDelete={confirmDelete}
        onConfirmDeleteClose={() => setConfirmDelete(null)}
        onConfirmDelete={commitConfirmDelete}
      />

      <MediaPreviewDialog file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
}
