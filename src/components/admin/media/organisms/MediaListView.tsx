import type { DragEvent, MouseEvent as ReactMouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Folder } from "@/lib/lucide-shim";
import type { MediaRow } from "../types";
import { folderName } from "../lib/mediaPaths";
import { MediaListRow } from "../molecules/MediaListRow";

interface MediaListViewProps {
  folders: string[];
  files: MediaRow[];
  selectedIds: Set<string>;
  onOpenFolder: (path: string) => void;
  onSelect: (id: string, ev?: ReactMouseEvent) => void;
  onContextFile: (e: ReactMouseEvent, id: string) => void;
  onContextFolder: (e: ReactMouseEvent, path: string) => void;
  onDragStart: (id: string) => (e: DragEvent) => void;
  onDropFolder: (path: string) => (e: DragEvent) => void;
  onPreviewFile: (file: MediaRow) => void;
}

/** Organism: the dense table view. Folders render first, then files. */
export function MediaListView({
  folders,
  files,
  selectedIds,
  onOpenFolder,
  onSelect,
  onContextFile,
  onContextFolder,
  onDragStart,
  onDropFolder,
  onPreviewFile,
}: MediaListViewProps) {
  const { t } = useTranslation();
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-xs">
        <thead>
          <tr>
            <th className="text-left px-3 py-2 font-medium">{t("admin.media.colName")}</th>
            <th className="text-left px-3 py-2 font-medium">{t("admin.media.colType")}</th>
            <th className="text-right px-3 py-2 font-medium">{t("admin.media.colSize")}</th>
            <th className="text-left px-3 py-2 font-medium">{t("admin.media.colDate")}</th>
          </tr>
        </thead>
        <tbody>
          {folders.map((p) => (
            <tr
              key={p}
              data-folder-item={p}
              onDoubleClick={() => onOpenFolder(p)}
              onClick={() => onOpenFolder(p)}
              onContextMenu={(e) => onContextFolder(e, p)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={onDropFolder(p)}
              className="border-t border-border cursor-pointer hover:bg-muted/40"
            >
              <td className="px-3 py-1.5">
                <span className="flex items-center gap-2">
                  <Folder className="size-4 shrink-0 text-brand" aria-hidden="true" />
                  {folderName(p)}
                </span>
              </td>
              <td className="px-3 py-1.5 text-muted-foreground">{t("admin.media.folder")}</td>
              <td className="px-3 py-1.5 text-right text-muted-foreground">-</td>
              <td className="px-3 py-1.5 text-muted-foreground">-</td>
            </tr>
          ))}
          {files.map((file) => (
            <MediaListRow
              key={file.id}
              file={file}
              selected={selectedIds.has(file.id)}
              onSelect={onSelect}
              onContext={onContextFile}
              onDragStart={onDragStart}
              onPreview={onPreviewFile}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
