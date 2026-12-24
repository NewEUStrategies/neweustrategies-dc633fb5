// Elementor-style 2-pane builder:
//   LEFT  = contextual panel (widget library when nothing is selected, otherwise
//           Section / Inner / Column / Widget properties) + Navigator drawer.
//   RIGHT = canvas with sections, columns, widgets, floating handles and
//           insertion drop-zones.
// Persistence happens via onChange (called by the parent route on every doc
// mutation; the parent debounces autosave). useHistory wraps onChange so we
// get undo/redo without breaking it.
//
// Tree mutations live in @/lib/builder/operations and are bound to the
// deep-clone + history cycle by useBuilderOperations. This file owns layout,
// selection state, the context menu and keyboard wiring.
//
// NOTE: canvas drag & drop is native HTML5 (VisualCanvas sets draggable + wires
// dragstart/dragover/drop to the onMoveWidget* callbacks). There is no @dnd-kit
// DndContext in the builder; the previous @dnd-kit onDragEnd/sensors here were
// never mounted and have been removed.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { toast } from "sonner";
import {
  Settings as SettingsIcon,
  X,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "@/lib/lucide-shim";
import type { BuilderDocument, Device, Mode } from "@/lib/builder/types";
import { emptyDocument, isEmptyDocument } from "@/lib/builder/types";
import { safeParseBuilderDoc } from "@/lib/builder/schema";
import { normalizeThemeGeometry } from "@/lib/builder/themeGeometry";
import { BuilderModeProvider } from "@/lib/content-model/editorCanvas";
import { useTheme } from "@/components/ThemeProvider";
import { findWidget, findSection, findColumn, findInner } from "@/lib/builder/operations";
import * as ops from "@/lib/builder/operations";
import { useHistory } from "@/hooks/useHistory";
import { SectionProperties } from "./SectionProperties";
import { WidgetProperties } from "./WidgetProperties";
import { ColumnProperties } from "./ColumnProperties";
import { WidgetLibrary } from "./WidgetLibrary";
import { Navigator } from "./Navigator";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import {
  Toolbar,
  CanvasActionBar,
  EmptyState,
  ChromeFrame,
  VisualCanvas,
  type Selection,
} from "./ui/organisms/builder";
import { useBuilderOperations } from "./ui/hooks/useBuilderOperations";
import { useBuilderClipboard } from "./ui/hooks/useBuilderClipboard";
import { useBuilderShortcuts } from "./ui/hooks/useBuilderShortcuts";
import { useGlobalWidgetSync } from "./ui/hooks/useGlobalWidgetSync";
import { useContentAccess } from "@/lib/content/contentAccess";
import { InlineSizeToolbar } from "./ui/organisms/InlineSizeToolbar";
import { clearAllLiveWidgetTypography } from "@/lib/builder/liveTypographyBroadcast";
import { ConfirmDeleteDialog } from "./ui/molecules/ConfirmDeleteDialog";
import { BuilderContextMenu, type CtxTarget } from "./ui/molecules/BuilderContextMenu";
import { BulkActionBar } from "./ui/molecules/BulkActionBar";
import { readClipboard } from "@/lib/builder/clipboard";
import { useOnboardingTour } from "@/lib/onboarding/useOnboardingTour";
import { CoachmarkTour } from "@/components/admin/onboarding/CoachmarkTour";
import { BUILDER_TOUR_STEPS } from "@/lib/onboarding/tours";

interface Props {
  value: BuilderDocument | null;
  onChange: (v: BuilderDocument) => void;
  lang: "pl" | "en";
  onLangChange: (l: "pl" | "en") => void;
  /** Hide the surrounding site Header/Footer preview chrome. */
  hideChrome?: boolean;
  /** Editor scope - controls empty-state copy and drop-zone labels. */
  scope?: "page" | "header" | "footer" | "menu" | "popup";
}

export function Builder({
  value,
  onChange,
  lang,
  onLangChange,
  hideChrome = false,
  scope = "page",
}: Props) {
  const { t } = useTranslation();
  const copy = {
    title: t(`builder.scope.${scope}.title`),
    hint: t(`builder.scope.${scope}.hint`),
    first: t(`builder.scope.${scope}.first`),
    last: t(`builder.scope.${scope}.last`),
  };

  const initial = useMemo(
    () => normalizeThemeGeometry(safeParseBuilderDoc(value ?? emptyDocument())),
    [value],
  );
  const history = useHistory(initial, {
    onChange,
    syncExternal: true,
    isEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  const doc = safeParseBuilderDoc(history.state);
  // Undo/redo restores the DOCUMENT's typography — drop the live typography
  // broadcast first, or its injected <style> keeps shadowing the restored
  // values and the canvas looks like undo "did nothing".
  const { undo: historyUndo, redo: historyRedo } = history;
  const undo = useCallback(() => {
    if (!history.canUndo) return;
    const label = history.lastLabel;
    clearAllLiveWidgetTypography();
    historyUndo();
    toast(label ? t("builder.chrome.undoneLabel", { label }) : t("builder.chrome.undone"));
  }, [history.canUndo, history.lastLabel, historyUndo, t]);
  const redo = useCallback(() => {
    if (!history.canRedo) return;
    const label = history.nextLabel;
    clearAllLiveWidgetTypography();
    historyRedo();
    toast(label ? t("builder.chrome.redoneLabel", { label }) : t("builder.chrome.redone"));
  }, [history.canRedo, history.nextLabel, historyRedo, t]);
  const [device, setDevice] = useState<Device>("desktop");
  // Default canvas preview mode follows the live site theme so the editor
  // shows the same colors/tokens visitors see - keeps admin and prod parity.
  const { theme } = useTheme();
  const [mode, setMode] = useState<Mode>(theme === "dark" ? "dark" : "light");
  const [selection, setSelection] = useState<Selection>({ kind: null, id: null });
  const [showNavigator, setShowNavigator] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{
    kind: "section" | "column" | "widget";
    id: string;
  } | null>(null);
  const [ctx, setCtx] = useState<CtxTarget | null>(null);
  // Multi-selection of widgets (Shift-click / Ctrl-click / marquee). Coexists
  // with `selection`: whenever the multi-set is non-empty, single-selection is
  // cleared so the sidebar switches to the bulk-action bar instead of showing
  // properties for a random widget.
  const [multiSelection, setMultiSelection] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const clearMulti = useCallback(() => setMultiSelection(new Set<string>()), []);
  const applyMultiChange = useCallback(
    (ids: ReadonlySet<string>, mode: "replace" | "add" | "toggle") => {
      setMultiSelection((prev) => {
        if (mode === "replace") return new Set(ids);
        if (mode === "add") {
          const next = new Set(prev);
          ids.forEach((id) => next.add(id));
          return next;
        }
        const next = new Set(prev);
        ids.forEach((id) => (next.has(id) ? next.delete(id) : next.add(id)));
        return next;
      });
    },
    [],
  );
  const [pendingBulkDelete, setPendingBulkDelete] = useState<string[] | null>(null);

  // Purge multi entries that no longer resolve to a widget in the doc (undo,
  // bulk delete, external mutation). Keeps highlights and the bar in sync.
  useEffect(() => {
    if (multiSelection.size === 0) return;
    const stillPresent = new Set<string>();
    for (const id of multiSelection) {
      if (findWidget(doc, id)) stillPresent.add(id);
    }
    if (stillPresent.size !== multiSelection.size) setMultiSelection(stillPresent);
  }, [doc, multiSelection]);

  const askRemoveSection = useCallback(
    (id: string) => setPendingDelete({ kind: "section", id }),
    [],
  );
  const askRemoveColumn = useCallback((id: string) => setPendingDelete({ kind: "column", id }), []);
  const askRemoveWidget = useCallback((id: string) => setPendingDelete({ kind: "widget", id }), []);

  // All tree mutations (add / remove / move / duplicate / update / toggle).
  const {
    update,
    focusedColumn,
    addSection,
    addContainer,
    insertContainerAt,
    loadHomepage,
    insertTemplateSection,
    insertStarterTemplate,
    saveSectionAsTemplate,
    removeSection,
    moveSection,
    duplicateSection,
    insertSectionAt,
    addSectionToTab,
    addSectionToContainer,
    addInnerSection,
    addColumn,
    removeColumn,
    duplicateColumn,
    removeWidget,
    duplicateWidget,
    updateWidget,
    updateSection,
    updateColumn,
    addWidgetToFocused,
    addWidgetToColumn,
    insertWidgetNear,
    appendWidgetToSection,
    addGlobalWidgetToFocused,
    saveWidgetAsGlobal,
    unlinkGlobalWidget,
    startAbTest,
    endAbTest,
    moveWidgetTo,
    moveWidgetToColumn,
    moveWidgetToSection,
    moveSectionTo,
    toggleHidden,
  } = useBuilderOperations({ history, doc, selection, setSelection, device });

  // Push edited global-widget instances back to their shared records
  // (optimistic cache write + debounced upsert -> synchronized across pages).
  useGlobalWidgetSync(doc);
  // Widget globalny jest treścią całego serwisu - zapisuje go redakcja.
  const { canEdit: canEditGlobals } = useContentAccess();

  // ---------- clipboard ----------
  const { copySelection, pasteFromClipboard } = useBuilderClipboard({
    doc,
    selection,
    focusedColumn,
    update,
  });

  // ---------- keyboard shortcuts ----------
  const cutSelection = useCallback(() => {
    if (!selection.id || !selection.kind) return;
    copySelection();
    if (selection.kind === "section") askRemoveSection(selection.id);
    else if (selection.kind === "column") askRemoveColumn(selection.id);
    else if (selection.kind === "widget") askRemoveWidget(selection.id);
  }, [selection, copySelection, askRemoveSection, askRemoveColumn, askRemoveWidget]);

  // ---------- bulk actions on the multi-selection ----------
  // All bulk operations run in a SINGLE `update` so they land as one history
  // entry (single Ctrl+Z undo) and side-step useHistory.set's stale-closure
  // issue when called N times synchronously in a loop.
  const bulkDuplicate = useCallback(() => {
    const ids = Array.from(multiSelection);
    if (ids.length === 0) return;
    update((d) => {
      ids.forEach((id) => ops.duplicateWidget(d, id));
    });
    clearMulti();
  }, [multiSelection, update, clearMulti]);

  const bulkDelete = useCallback(() => {
    const ids = Array.from(multiSelection);
    if (ids.length === 0) return;
    setPendingBulkDelete(ids);
  }, [multiSelection]);

  const bulkCopy = useCallback(() => {
    // Multi-copy isn't backed by the shared clipboard envelope (single node
    // only) - fall back to duplicating in place, which is what "copy across
    // pages" would end up doing after paste anyway.
    bulkDuplicate();
  }, [bulkDuplicate]);

  useBuilderShortcuts({
    selection,
    setSelection,
    undo,
    redo,
    copySelection,
    cutSelection,
    pasteFromClipboard,
    duplicateSection,
    duplicateColumn,
    duplicateWidget,
    askRemoveSection,
    askRemoveColumn,
    askRemoveWidget,
    moveSection,
    onToggleNavigator: () => setShowNavigator((v) => !v),
    multiSelection,
    onBulkDelete: bulkDelete,
    onBulkDuplicate: bulkDuplicate,
    onClearMulti: clearMulti,
  });

  // ---------- left panel content ----------
  const selectedWidget =
    selection.kind === "widget" && selection.id
      ? (findWidget(doc, selection.id)?.widget ?? null)
      : null;
  const selectedSection =
    selection.kind === "section" && selection.id ? findSection(doc, selection.id) : null;
  const selectedColumn =
    selection.kind === "column" && selection.id ? findColumn(doc, selection.id) : null;
  const selectedInner =
    selection.kind === "inner-section" && selection.id ? findInner(doc, selection.id) : null;
  const hasSelection = !!(selectedWidget || selectedSection || selectedColumn || selectedInner);

  // ---------- right-click context menu ----------
  const onCanvasContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement | null;
    if (!t) return;
    const widgetEl = t.closest<HTMLElement>("[data-widget-id]");
    const colEl = t.closest<HTMLElement>("[data-col-id]");
    const innerEl = t.closest<HTMLElement>("[data-inner-id]");
    const secEl = t.closest<HTMLElement>("[data-sec-id]");

    e.preventDefault();
    e.stopPropagation();

    if (widgetEl?.dataset.widgetId) {
      setSelection({ kind: "widget", id: widgetEl.dataset.widgetId });
      setCtx({ kind: "widget", id: widgetEl.dataset.widgetId, x: e.clientX, y: e.clientY });
    } else if (colEl?.dataset.colId) {
      setSelection({ kind: "column", id: colEl.dataset.colId });
      setCtx({ kind: "column", id: colEl.dataset.colId, x: e.clientX, y: e.clientY });
    } else if (innerEl?.dataset.innerId) {
      setSelection({ kind: "inner-section", id: innerEl.dataset.innerId });
      setCtx({ kind: "inner-section", id: innerEl.dataset.innerId, x: e.clientX, y: e.clientY });
    } else if (secEl?.dataset.secId) {
      setSelection({ kind: "section", id: secEl.dataset.secId });
      setCtx({ kind: "section", id: secEl.dataset.secId, x: e.clientX, y: e.clientY });
    } else {
      setSelection({ kind: null, id: null });
      setCtx({ kind: "empty", id: null, x: e.clientX, y: e.clientY });
    }
  }, []);

  const ctxActions = useMemo(() => {
    if (!ctx) return {};
    const hasClipboard = !!readClipboard();
    if (ctx.kind === "empty") {
      return {
        addSection: () => addSection(1),
        paste: () => pasteFromClipboard(),
        hasClipboard,
      };
    }
    if (ctx.kind === "section" && ctx.id) {
      const id = ctx.id;
      const idx = doc.sections.findIndex((s) => s.id === id);
      const target = doc.sections[idx];
      const hidden = !!target?.advanced?.hideOn?.[device];
      const abTest = target?.advanced?.abTest;
      return {
        openProperties: () => setSelection({ kind: "section", id }),
        duplicate: () => duplicateSection(id),
        copy: () => copySelection(),
        cut: () => cutSelection(),
        paste: () => pasteFromClipboard(),
        hasClipboard,
        moveUp: () => moveSection(id, -1),
        moveDown: () => moveSection(id, 1),
        canMoveUp: idx > 0,
        canMoveDown: idx >= 0 && idx < doc.sections.length - 1,
        addColumn: () => addColumn(id),
        addInnerSection: () => addInnerSection(id),
        saveAsTemplate: () => saveSectionAsTemplate(id),
        ...(abTest
          ? {
              abVariant: abTest.variant,
              endAbTestKeepA: () => endAbTest(abTest.experimentId, "a"),
              endAbTestKeepB: () => endAbTest(abTest.experimentId, "b"),
              endAbTestKeepBoth: () => endAbTest(abTest.experimentId, "both"),
            }
          : { startAbTest: () => void startAbTest(id) }),
        toggleHidden: () => toggleHidden(id, "section"),
        hiddenOnDevice: hidden,
        remove: () => askRemoveSection(id),
      };
    }
    if (ctx.kind === "inner-section" && ctx.id) {
      const id = ctx.id;
      const found = findInner(doc, id);
      const hidden = !!found?.advanced?.hideOn?.[device];
      return {
        openProperties: () => setSelection({ kind: "inner-section", id }),
        copy: () => copySelection(),
        paste: () => pasteFromClipboard(),
        hasClipboard,
        toggleHidden: () => toggleHidden(id, "inner-section"),
        hiddenOnDevice: hidden,
      };
    }
    if (ctx.kind === "column" && ctx.id) {
      const id = ctx.id;
      const col = findColumn(doc, id);
      const hidden = !!col?.advanced?.hideOn?.[device];
      return {
        openProperties: () => setSelection({ kind: "column", id }),
        duplicate: () => duplicateColumn(id),
        copy: () => copySelection(),
        cut: () => cutSelection(),
        paste: () => pasteFromClipboard(),
        hasClipboard,
        toggleHidden: () => toggleHidden(id, "column"),
        hiddenOnDevice: hidden,
        remove: () => askRemoveColumn(id),
      };
    }
    if (ctx.kind === "widget" && ctx.id) {
      const id = ctx.id;
      const f = findWidget(doc, id);
      const hidden = !!f?.widget.advanced?.hideOn?.[device];
      const isGlobal = !!f?.widget.globalId;
      return {
        openProperties: () => setSelection({ kind: "widget", id }),
        duplicate: () => duplicateWidget(id),
        copy: () => copySelection(),
        cut: () => cutSelection(),
        paste: () => pasteFromClipboard(),
        hasClipboard,
        toggleHidden: () => toggleHidden(id, "widget"),
        hiddenOnDevice: hidden,
        ...(isGlobal
          ? { unlinkGlobal: () => unlinkGlobalWidget(id) }
          : canEditGlobals
            ? { saveAsGlobal: () => void saveWidgetAsGlobal(id) }
            : {}),
        remove: () => askRemoveWidget(id),
      };
    }
    return {};
  }, [
    ctx,
    doc,
    device,
    addSection,
    duplicateSection,
    moveSection,
    addColumn,
    addInnerSection,
    saveSectionAsTemplate,
    askRemoveSection,
    askRemoveColumn,
    askRemoveWidget,
    duplicateColumn,
    duplicateWidget,
    copySelection,
    cutSelection,
    pasteFromClipboard,
    saveWidgetAsGlobal,
    canEditGlobals,
    unlinkGlobalWidget,
    startAbTest,
    endAbTest,
    toggleHidden,
  ]);

  const tour = useOnboardingTour({ id: "builder", steps: BUILDER_TOUR_STEPS });

  return (
    <>
      <div
        className={`cms-builder-compact grid ${sidebarCollapsed ? "grid-cols-[40px_1fr]" : "grid-cols-[320px_minmax(0,1fr)]"} gap-3 items-start transition-[grid-template-columns] duration-200`}
      >
        {/* LEFT PANEL */}
        <aside
          data-tour="builder-widgets"
          className="bg-card border border-border rounded-lg flex flex-col overflow-hidden sticky top-3 max-h-[calc(100vh-1.5rem)] self-start"
        >
          {sidebarCollapsed ? (
            <button
              onClick={() => setSidebarCollapsed(false)}
              className="flex-1 w-full flex flex-col items-center gap-2 py-3 text-muted-foreground hover:text-foreground hover:bg-muted/40 transition"
              title={t("builder.chrome.expandPanel")}
            >
              <ChevronRight className="w-4 h-4" />
              <span className="text-[10px] font-medium uppercase tracking-wider [writing-mode:vertical-rl] rotate-180">
                {t("builder.chrome.widgets")}
              </span>
            </button>
          ) : (
            <>
              {hasSelection ? (
                <div className="flex-1 flex flex-col overflow-hidden">
                  <div className="h-11 px-3 border-b border-border flex items-center justify-between gap-2 bg-card/95 backdrop-blur-sm">
                    <button
                      onClick={() => setSelection({ kind: null, id: null })}
                      className="text-xs inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> {t("builder.chrome.widgets")}
                    </button>
                    <h3 className="text-xs font-semibold inline-flex items-center gap-1.5">
                      <SettingsIcon className="w-4 h-4" />
                      {selectedWidget
                        ? t("builder.chrome.widget")
                        : selectedColumn
                          ? t("builder.chrome.column")
                          : selectedInner
                            ? t("builder.chrome.innerSectionShort")
                            : t("builder.chrome.section")}
                    </h3>
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => setSelection({ kind: null, id: null })}
                        title={t("builder.chrome.close")}
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setSidebarCollapsed(true)}
                        title={t("builder.chrome.collapsePanel")}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2.5 bg-muted/10">
                    {selectedWidget && (
                      <WidgetProperties
                        widget={selectedWidget}
                        lang={lang}
                        device={device}
                        mode={mode}
                        onModeChange={setMode}
                        onChange={(mut, opts) => updateWidget(selectedWidget.id, mut, opts)}
                      />
                    )}
                    {selectedSection && (
                      <SectionProperties
                        section={selectedSection}
                        device={device}
                        onChange={(mut) => updateSection(selectedSection.id, mut)}
                      />
                    )}
                    {selectedColumn && (
                      <ColumnProperties
                        column={selectedColumn}
                        device={device}
                        mode={mode}
                        onModeChange={setMode}
                        onChange={(mut) => updateColumn(selectedColumn.id, mut)}
                      />
                    )}
                    {selectedInner && (
                      <div className="text-xs text-muted-foreground">
                        {t("builder.chrome.innerSectionHint")}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div className="px-3 py-2 border-b border-border flex items-center justify-between bg-muted/20">
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      {t("builder.chrome.widgets")}
                    </span>
                    <button
                      onClick={() => setSidebarCollapsed(true)}
                      title={t("builder.chrome.collapsePanel")}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto min-h-0">
                    <WidgetLibrary
                      onPickWidget={addWidgetToFocused}
                      onPickStructure={addSection}
                      onPickTemplate={insertTemplateSection}
                      onPickStarter={insertStarterTemplate}
                      onPickGlobal={addGlobalWidgetToFocused}
                      onPickContainer={addContainer}
                    />
                  </div>
                </>
              )}

              <div className="border-t border-border">
                <button
                  onClick={() => setShowNavigator((v) => !v)}
                  data-tour="builder-navigator"
                  className="w-full text-left px-3 py-2 text-xs inline-flex items-center justify-between bg-muted/30 hover:bg-muted"
                >
                  <span className="inline-flex items-center gap-2">Nawigator</span>
                  {showNavigator ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5" />
                  )}
                </button>
                {showNavigator && (
                  <Navigator
                    doc={doc}
                    selection={selection}
                    device={device}
                    onSelect={setSelection}
                    onToggleHidden={toggleHidden}
                  />
                )}
              </div>
            </>
          )}
        </aside>

        {/* CANVAS */}
        <div className="bg-muted/20 border border-border rounded-lg flex flex-col min-w-0">
          <div data-tour="builder-toolbar" className="sticky top-3 z-20">
            <Toolbar
              lang={lang}
              onLangChange={onLangChange}
              device={device}
              setDevice={setDevice}
              mode={mode}
              setMode={setMode}
              canUndo={history.canUndo}
              canRedo={history.canRedo}
              onUndo={undo}
              onRedo={redo}
            />
          </div>

          {/* `.light` (not just the absence of `.dark`) is required: with a dark
            admin theme the dark tokens cascade from <html>, so light preview
            must explicitly re-scope the light tokens for the canvas subtree. */}
          <div
            className={`bg-muted/30 p-4 ${mode === "dark" ? "dark" : "light"}`}
            onClick={() => setSelection({ kind: null, id: null })}
            onContextMenu={onCanvasContextMenu}
          >
            <BuilderModeProvider mode={mode}>
              <div
                data-tour="builder-canvas"
                className={`mx-auto bg-background shadow-lg ring-1 ring-border transition-all ${
                  device === "desktop"
                    ? "max-w-[1440px]"
                    : device === "tablet"
                      ? "max-w-[820px]"
                      : "max-w-[390px]"
                } ${scope !== "page" ? "rounded-md" : ""}`}
              >
                {/* Site chrome - Header preview with hover edit overlay (page editor only) */}
                {!hideChrome && scope === "page" && (
                  <ChromeFrame
                    label={t("builder.chrome.headerFramePage")}
                    editTo="/admin/settings/general"
                  >
                    <Header />
                  </ChromeFrame>
                )}

                {scope !== "page" && (
                  <div className="px-3 py-1.5 border-b border-border bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
                    {t("builder.chrome.editing")}{" "}
                    {scope === "header"
                      ? t("builder.chrome.scopeHeader")
                      : scope === "footer"
                        ? t("builder.chrome.scopeFooter")
                        : scope === "popup"
                          ? t("builder.chrome.scopePopup")
                          : t("builder.chrome.scopeMenu")}
                  </div>
                )}

                <div className={scope === "page" ? "px-2 py-2" : "p-0"}>
                  <CanvasActionBar
                    canUndo={history.canUndo}
                    canRedo={history.canRedo}
                    onUndo={undo}
                    onRedo={redo}
                    selection={selection}
                    onDelete={() => {
                      if (!selection.id) return;
                      if (selection.kind === "section") askRemoveSection(selection.id);
                      else if (selection.kind === "column") askRemoveColumn(selection.id);
                      else if (selection.kind === "widget") askRemoveWidget(selection.id);
                    }}
                  />

                  {/* Readable fallback when the document is empty (no sections yet):
                    every scope gets a scope-specific empty state + StructurePicker
                    so the user can create the first section (i.e. start the
                    document). "Load homepage layout" is page-only. */}
                  {isEmptyDocument(doc) && (
                    <EmptyState
                      onAdd={addSection}
                      title={copy.title}
                      hint={copy.hint}
                      onLoadHomepage={scope === "page" ? loadHomepage : undefined}
                    />
                  )}
                  <VisualCanvas
                    doc={doc}
                    lang={lang}
                    device={device}
                    selection={selection}
                    setSelection={setSelection}
                    onInsertSection={insertSectionAt}
                    onInsertSectionToTab={addSectionToTab}
                    onInsertSectionToContainer={addSectionToContainer}
                    onInsertContainer={insertContainerAt}
                    onRemoveSection={askRemoveSection}
                    onMoveWidget={moveWidgetTo}
                    onMoveWidgetToColumn={moveWidgetToColumn}
                    onMoveWidgetToSection={moveWidgetToSection}
                    onMoveSection={moveSectionTo}
                    onDropNewWidgetToColumn={addWidgetToColumn}
                    onDropNewWidgetNear={insertWidgetNear}
                    onDropNewWidgetToSection={appendWidgetToSection}
                    firstLabel={copy.first}
                    lastLabel={copy.last}
                    multiSelection={multiSelection}
                    onMultiSelectionChange={applyMultiChange}
                    onWidgetContentChange={(wid, key, value) =>
                      updateWidget(wid, (w) => {
                        w.content = { ...w.content, [key]: value };
                      })
                    }
                    onWidgetResize={(wid, heightPx, dev) =>
                      updateWidget(wid, (w) => {
                        const adv = (w.advanced ?? {}) as Record<string, unknown>;
                        const prev = (adv.height ?? {}) as Record<string, number | "auto">;
                        const nextHeight =
                          typeof prev === "object" && prev !== null
                            ? { ...prev, [dev]: heightPx }
                            : { [dev]: heightPx };
                        w.advanced = { ...adv, height: nextHeight };
                      })
                    }
                  />
                </div>

                {!hideChrome && scope === "page" && (
                  <ChromeFrame
                    label={t("builder.chrome.footerFramePage")}
                    editTo="/admin/settings/general"
                  >
                    <Footer />
                  </ChromeFrame>
                )}
              </div>
            </BuilderModeProvider>
          </div>
        </div>
        {/* Floating font-size toolbar for [data-edit-target] elements. Mounted
          OUTSIDE the canvas click-wrapper so clicks inside the (portaled)
          toolbar can never bubble into the "deselect on canvas click" handler
          above — that bubbling was one of the ways the old toolbar vanished. */}
        <InlineSizeToolbar
          doc={doc}
          selection={selection}
          setSelection={setSelection}
          updateWidget={updateWidget}
        />
        <ConfirmDeleteDialog
          pending={pendingDelete}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            if (!pendingDelete) return;
            if (pendingDelete.kind === "section") removeSection(pendingDelete.id);
            else if (pendingDelete.kind === "column") removeColumn(pendingDelete.id);
            else if (pendingDelete.kind === "widget") removeWidget(pendingDelete.id);
            setSelection({ kind: null, id: null });
            setPendingDelete(null);
          }}
        />
        <BuilderContextMenu target={ctx} actions={ctxActions} onClose={() => setCtx(null)} />
        <BulkActionBar
          count={multiSelection.size}
          onDuplicate={bulkDuplicate}
          onDelete={bulkDelete}
          onCopy={bulkCopy}
          onClear={clearMulti}
        />
        <ConfirmDeleteDialog
          pending={pendingBulkDelete ? { kind: "widget", id: pendingBulkDelete[0] ?? "" } : null}
          onCancel={() => setPendingBulkDelete(null)}
          onConfirm={() => {
            const ids = pendingBulkDelete ?? [];
            if (ids.length > 0) {
              update((d) => {
                ids.forEach((id) => ops.removeWidget(d, id));
              });
            }
            clearMulti();
            setPendingBulkDelete(null);
          }}
        />
      </div>
      <CoachmarkTour controller={tour} />
    </>
  );
}
