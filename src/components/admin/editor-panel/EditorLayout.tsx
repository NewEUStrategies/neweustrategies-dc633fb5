// Wspólny układ obu edytorów treści: PANEL PO LEWEJ, kanwa po prawej.
//
// Panel ma zawsze tę samą budowę, niezależnie od silnika:
//   1. zakładki „Widgety | Opcje" (we wpisie także „Dokument", a tam, gdzie
//      jest co ocenić - „Ocena"),
//   2. treść wybranej zakładki,
//   3. „Struktura" - drzewo dokumentu wysuwane od dołu.
//
// Zwinięty panel to pasek ikon; poniżej `lg` pasek ikon jest jedyną stałą
// postacią, a treść otwiera się jako arkusz - wyłącznie na życzenie, nigdy
// sama po zaznaczeniu elementu (zasłaniałaby to, co redaktor właśnie klika).
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import {
  ChevronDown,
  ChevronUp,
  FileText,
  LayoutGrid,
  ListChecks,
  ListTree,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { PanelResizeHandle } from "./PanelResizeHandle";
import type { PanelIcon, PanelView } from "./types";
import { EDITOR_ROOT_ATTR, EDITOR_SHEET_ATTR, ownsShortcut } from "./shortcutScope";
import { useAvailableHeight } from "./useAvailableHeight";
import type { EditorPanelController } from "./useEditorPanel";

interface Props {
  panel: EditorPanelController;
  library: ReactNode;
  /** Opcje zaznaczonego elementu; `null`, gdy nic nie jest zaznaczone. */
  options: ReactNode | null;
  /** Nazwa zaznaczonego elementu - podpowiedź na pasku ikon. */
  selectionLabel?: string | null;
  /** Ustawienia dokumentu (zakładka istnieje tylko, gdy jest co pokazać). */
  documentPane?: ReactNode;
  /** Ocena tekstu na kanwie; renderowana dopiero po otwarciu zakładki. */
  reviewPane?: ReactNode;
  structure: ReactNode;
  /** Kotwice przewodnika (`data-tour`) - każdy edytor ma własne kroki. */
  tourAnchor: string;
  structureTourAnchor?: string;
  className?: string;
  children: ReactNode;
}

const VIEW_ICON: Record<PanelView, PanelIcon> = {
  library: LayoutGrid,
  options: SlidersHorizontal,
  document: FileText,
  review: ListChecks,
};

export function EditorLayout({
  panel,
  library,
  options,
  selectionLabel,
  documentPane,
  reviewPane,
  structure,
  tourAnchor,
  structureTourAnchor,
  className,
  children,
}: Props) {
  const { t } = useTranslation();
  const asideRef = useRef<HTMLElement | null>(null);
  const { compact, toggleStructure } = panel;
  const railOnly = compact || !panel.visible;
  useAvailableHeight(asideRef, !railOnly);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.shiftKey || !e.altKey || e.code !== "KeyO") return;
      if (!ownsShortcut(e, asideRef.current)) return;
      e.preventDefault();
      toggleStructure();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleStructure]);

  const views: PanelView[] = ["library", "options"];
  if (documentPane) views.push("document");
  if (reviewPane) views.push("review");

  const body = (
    <PanelBody
      panel={panel}
      views={views}
      library={library}
      options={options}
      documentPane={documentPane}
      reviewPane={reviewPane}
      structure={structure}
      structureTourAnchor={structureTourAnchor}
    />
  );

  return (
    <TooltipProvider delayDuration={250}>
      <div
        {...{ [EDITOR_ROOT_ATTR]: "" }}
        style={
          { "--editor-panel-w": railOnly ? "44px" : `${panel.width}px` } as React.CSSProperties
        }
        className={cn(
          "grid grid-cols-[var(--editor-panel-w)_minmax(0,1fr)] items-start gap-3",
          className,
        )}
      >
        <aside
          ref={asideRef}
          data-tour={tourAnchor}
          aria-label={t("editorPanel.label")}
          className={cn(
            "editor-panel sticky top-3 z-30 min-w-0 self-start rounded-md border border-border bg-card",
            railOnly ? "flex flex-col" : "h-[var(--editor-panel-h,calc(100dvh-1.5rem))]",
          )}
        >
          {railOnly ? (
            <PanelRail
              panel={panel}
              views={views}
              hasSelection={options !== null}
              selectionLabel={selectionLabel}
              structureTourAnchor={structureTourAnchor}
            />
          ) : (
            <>
              {body}
              <PanelResizeHandle width={panel.width} onChange={panel.setWidth} />
            </>
          )}
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
      {compact ? (
        <Sheet open={panel.visible} onOpenChange={(next) => (next ? panel.open() : panel.close())}>
          <SheetContent
            side="left"
            {...{ [EDITOR_SHEET_ATTR]: "" }}
            aria-describedby={undefined}
            className="editor-panel flex w-[min(92vw,380px)] flex-col gap-0 p-0 sm:max-w-none"
          >
            <SheetTitle className="sr-only">{t("editorPanel.label")}</SheetTitle>
            {body}
          </SheetContent>
        </Sheet>
      ) : null}
    </TooltipProvider>
  );
}

function PanelBody({
  panel,
  views,
  library,
  options,
  documentPane,
  reviewPane,
  structure,
  structureTourAnchor,
}: {
  panel: EditorPanelController;
  views: readonly PanelView[];
  library: ReactNode;
  options: ReactNode | null;
  documentPane?: ReactNode;
  reviewPane?: ReactNode;
  structure: ReactNode;
  structureTourAnchor?: string;
}) {
  const { t } = useTranslation();
  return (
    <Tabs
      value={panel.view}
      onValueChange={(next) => panel.setView(next as PanelView)}
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-md"
    >
      <div
        className={cn(
          "flex shrink-0 items-center gap-1 border-b border-border p-1.5",
          // Arkusz ma własny przycisk zamknięcia w prawym górnym rogu.
          panel.compact && "pr-11",
        )}
      >
        <TabsList className="grid h-9 min-w-0 flex-1 auto-cols-fr grid-flow-col gap-0.5 rounded-[6px]">
          {views.map((view) => {
            const Icon = VIEW_ICON[view];
            return (
              <TabsTrigger
                key={view}
                value={view}
                className="editor-panel-tab min-w-0 gap-1 px-1 data-[state=active]:text-foreground"
              >
                {/* Cztery nazwy z ikonami nie mieszczą się w 320 px. */}
                {views.length < 4 && <Icon className="h-3.5 w-3.5 shrink-0" />}
                <span className="truncate text-[12px] leading-normal">
                  {t(`editorPanel.tabs.${view}`)}
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>
        {panel.compact ? null : (
          <button
            type="button"
            onClick={panel.close}
            aria-label={t("editorPanel.collapse")}
            title={t("editorPanel.collapse")}
            className="editor-panel-icon-button shrink-0"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      <TabsContent value="library" className="mt-0 min-h-0 flex-1 overflow-hidden">
        {library}
      </TabsContent>
      <TabsContent value="options" className="mt-0 min-h-0 flex-1 overflow-hidden">
        {options ?? <EmptyOptions onOpenLibrary={() => panel.setView("library")} />}
      </TabsContent>
      {documentPane ? (
        <TabsContent value="document" className="mt-0 min-h-0 flex-1 overflow-y-auto p-3">
          {documentPane}
        </TabsContent>
      ) : null}
      {reviewPane ? (
        <TabsContent value="review" className="mt-0 min-h-0 flex-1 overflow-y-auto">
          {reviewPane}
        </TabsContent>
      ) : null}

      <div
        className={cn(
          "flex shrink-0 flex-col border-t border-border",
          panel.structureOpen && "h-[42%] min-h-40",
        )}
      >
        <button
          type="button"
          data-tour={structureTourAnchor}
          aria-expanded={panel.structureOpen}
          onClick={panel.toggleStructure}
          title={t("editorPanel.structure.shortcut")}
          className="flex h-9 shrink-0 items-center gap-2 px-3 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <ListTree className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="flex-1 text-[12px] font-medium">{t("editorPanel.structure.title")}</span>
          {panel.structureOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
          )}
        </button>
        {panel.structureOpen ? (
          <div className="min-h-0 flex-1 overflow-y-auto border-t border-border">{structure}</div>
        ) : null}
      </div>
    </Tabs>
  );
}

function EmptyOptions({ onOpenLibrary }: { onOpenLibrary: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
      <SlidersHorizontal className="h-6 w-6 text-muted-foreground" />
      <p className="text-[13px] font-medium">{t("editorPanel.options.emptyTitle")}</p>
      <p className="text-[12px] text-muted-foreground">{t("editorPanel.options.emptyHint")}</p>
      <button
        type="button"
        onClick={onOpenLibrary}
        className="mt-1 rounded-[6px] border border-border px-3 py-1.5 font-medium hover:bg-muted"
      >
        {t("editorPanel.options.toLibrary")}
      </button>
    </div>
  );
}

function PanelRail({
  panel,
  views,
  hasSelection,
  selectionLabel,
  structureTourAnchor,
}: {
  panel: EditorPanelController;
  views: readonly PanelView[];
  hasSelection: boolean;
  selectionLabel?: string | null;
  structureTourAnchor?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-1 py-1.5">
      <RailButton icon={PanelLeftOpen} label={t("editorPanel.expand")} onClick={panel.open} />
      <span aria-hidden className="my-0.5 h-px w-6 bg-border" />
      {views.map((view) => (
        <RailButton
          key={view}
          icon={VIEW_ICON[view]}
          label={
            view === "options" && hasSelection && selectionLabel
              ? `${t("editorPanel.tabs.options")}. ${t("editorPanel.selectionMark", { name: selectionLabel })}`
              : t(`editorPanel.tabs.${view}`)
          }
          marked={view === "options" && hasSelection}
          onClick={() => {
            panel.setView(view);
            panel.open();
          }}
        />
      ))}
      <span aria-hidden className="my-0.5 h-px w-6 bg-border" />
      <RailButton
        icon={ListTree}
        label={t("editorPanel.structure.title")}
        tourAnchor={structureTourAnchor}
        onClick={() => {
          panel.setStructureOpen(true);
          panel.open();
        }}
      />
    </div>
  );
}

function RailButton({
  icon: Icon,
  label,
  onClick,
  marked,
  tourAnchor,
}: {
  icon: PanelIcon;
  label: string;
  onClick: () => void;
  marked?: boolean;
  tourAnchor?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-tour={tourAnchor}
          onClick={onClick}
          className="editor-panel-icon-button relative"
        >
          <Icon className="h-4 w-4" />
          {marked ? (
            <span aria-hidden className="absolute right-1 top-1 h-2 w-2 rounded-full bg-brand" />
          ) : null}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
