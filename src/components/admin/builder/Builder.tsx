// Edytor „CMS Elementor": wspólny lewy panel (biblioteka, opcje zaznaczonego
// elementu, struktura - `editor-panel`) i kanwa z sekcjami, kolumnami
// i widgetami.
//
// Persistence happens via onChange (called by the parent route on every doc
// mutation; the parent debounces autosave). useHistory wraps onChange so we
// get undo/redo without breaking it.
//
// Tree mutations live in @/lib/builder/operations and are bound to the
// deep-clone + history cycle by useBuilderOperations. This file owns selection
// state and wires the panel, the canvas, the context menu and the keyboard to
// ONE description of what can be done with the selected element (nodeActions).
//
// NOTE: canvas drag & drop is native HTML5 (VisualCanvas sets draggable + wires
// dragstart/dragover/drop to the onMoveWidget* callbacks). There is no @dnd-kit
// DndContext in the builder.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { toast } from "sonner";
import type { BuilderDocument, Device, Mode } from "@/lib/builder/types";
import { emptyDocument, isEmptyDocument } from "@/lib/builder/types";
import { setOnDevice } from "@/lib/builder/deviceValue";
import { nodePath } from "@/lib/builder/nodePath";
import { safeParseBuilderDoc } from "@/lib/builder/schema";
import { normalizeThemeGeometry } from "@/lib/builder/themeGeometry";
import { editDocText } from "@/lib/content/editText";
import { BuilderModeProvider } from "@/lib/content-model/editorCanvas";
import { useCurrentPostCtx } from "@/lib/content-model/postContext";
import { cn } from "@/lib/utils";
import { PageFrame } from "./ui/pageFrame";
import { useTheme } from "@/components/ThemeProvider";
import { findWidget, type NodeKind } from "@/lib/builder/operations";
import * as ops from "@/lib/builder/operations";
import { useHistory } from "@/hooks/useHistory";
import {
  EditorLayout,
  reviewFrame,
  useEditorPanel,
  type PanelView,
  type ReviewFrame,
} from "@/components/admin/editor-panel";
import { WidgetLibrary } from "./WidgetLibrary";
import { Navigator } from "./Navigator";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import {
  Toolbar,
  EmptyState,
  ChromeFrame,
  VisualCanvas,
  type Selection,
} from "./ui/organisms/builder";
import { canvasNodeAt } from "./ui/organisms/builder/canvasNode";
import { ElementOptions } from "./ui/organisms/ElementOptions";
import { elementActions } from "./ui/organisms/elementActions";
import { useContentAccess } from "@/lib/content/contentAccess";
import { nodeActions } from "./ui/organisms/nodeActions";
import { useNodeText } from "./ui/organisms/useNodeText";
import { useBuilderOperations } from "./ui/hooks/useBuilderOperations";
import { useBuilderClipboard } from "./ui/hooks/useBuilderClipboard";
import { useBuilderShortcuts } from "./ui/hooks/useBuilderShortcuts";
import { useGlobalWidgetSync } from "./ui/hooks/useGlobalWidgetSync";
import { InlineSizeToolbar } from "./ui/organisms/InlineSizeToolbar";
import { clearAllLiveWidgetTypography } from "@/lib/builder/liveTypographyBroadcast";
import { ConfirmDeleteDialog } from "./ui/molecules/ConfirmDeleteDialog";
import {
  BuilderContextMenu,
  type BuilderContextMenuActions,
  type CtxTarget,
} from "./ui/molecules/BuilderContextMenu";
import { BulkActionBar } from "./ui/molecules/BulkActionBar";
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
  /** Strona ustawiona jako główna: poza `/` jej treść stoi w zwykłej obudowie strony. */
  homepage?: boolean;
  /** Popup: szerokość okna z ustawień. Kanwa pokazuje je w tej samej szerokości. */
  frameWidth?: number;
  /** Ocena tekstu w zakładce „Ocena". */
  reviewPane?: (frame: ReviewFrame) => ReactNode;
}

type PendingDelete =
  { kind: NodeKind; id: string } | { kind: "widgets"; ids: readonly string[]; count: number };

const NOTHING: Selection = { kind: null, id: null };

const CANVAS_WIDTH: Record<Device, string> = {
  desktop: "max-w-[1440px]",
  tablet: "max-w-[820px]",
  mobile: "max-w-[390px]",
};

export function Builder({
  value,
  onChange,
  lang,
  onLangChange,
  hideChrome = false,
  scope = "page",
  homepage = false,
  frameWidth,
  reviewPane,
}: Props) {
  const { t } = useTranslation();
  const isPost = useCurrentPostCtx()?.kind === "post";
  const pageFrame = scope !== "page" ? "" : homepage ? "home-body" : "article-body";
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
  const [selection, setSelection] = useState<Selection>(NOTHING);
  // Zakładka opcji zostaje przy przejściu na inny element: kto ustawia odstępy
  // trzech widgetów z rzędu, nie wraca za każdym razem z „Treści" do „Stylu".
  const [optionTab, setOptionTab] = useState("content");
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [ctx, setCtx] = useState<CtxTarget | null>(null);
  // Multi-selection of widgets (Shift-click / Ctrl-click / marquee). Coexists
  // with `selection`: whenever the multi-set is non-empty, single-selection is
  // cleared so the panel leaves the options and the bulk-action bar takes over.
  const [multiSelection, setMultiSelection] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const clearMulti = () => setMultiSelection(new Set<string>());
  const applyMultiChange = (ids: ReadonlySet<string>, mode: "replace" | "add" | "toggle") =>
    setMultiSelection((prev) => {
      const next = new Set(mode === "replace" ? [] : prev);
      ids.forEach((id) => (mode === "toggle" && next.has(id) ? next.delete(id) : next.add(id)));
      return next;
    });

  // Purge multi entries that no longer resolve to a widget in the doc (undo,
  // bulk delete, external mutation). Keeps highlights and the bar in sync.
  useEffect(() => {
    if (multiSelection.size === 0) return;
    const stillPresent = new Set([...multiSelection].filter((id) => findWidget(doc, id)));
    if (stillPresent.size !== multiSelection.size) setMultiSelection(stillPresent);
  }, [doc, multiSelection]);

  // All tree mutations (add / remove / move / duplicate / update / toggle).
  const operations = useBuilderOperations({ history, doc, selection, setSelection, device });
  const { update, updateWidget } = operations;

  // Push edited global-widget instances back to their shared records
  // (optimistic cache write + debounced upsert -> synchronized across pages).
  useGlobalWidgetSync(doc);

  // ---------- selected element and the panel ----------
  // Zaznaczenie potrafi przeżyć element (cofnięcie, zmiana z zewnątrz) - liczy
  // się tylko to, co nadal jest w dokumencie.
  const path = nodePath(doc, selection.kind, selection.id);
  const element = path.at(-1) ?? null;
  const panel = useEditorPanel({
    selectionId: element?.node.id ?? null,
    hasReview: reviewPane !== undefined,
  });
  const describe = useNodeText(device, lang);
  const elementName = element ? describe(element).label : null;

  /** Wstawienie z biblioteki; `next` = co panel ma pokazać potem. */
  const inserting =
    <T,>(insert: (item: T) => void, next: PanelView) =>
    (item: T) => {
      insert(item);
      panel.afterInsert(next);
    };

  // ---------- clipboard and bulk actions ----------
  const { copySelection, pasteFromClipboard, hasClipboard } = useBuilderClipboard({
    doc,
    selection,
    setSelection,
    multiSelection,
    update,
  });
  const askRemoveSelected = () => {
    if (multiSelection.size > 0) {
      setPendingDelete({ kind: "widgets", ids: [...multiSelection], count: multiSelection.size });
    } else if (element) {
      setPendingDelete({ kind: element.kind, id: element.node.id });
    }
  };
  // Schowek jest wewnętrzny (nie systemowy), więc bez komunikatu kopiowanie
  // wyglądało jak przycisk, który nic nie robi.
  const copyWithNotice = () => {
    if (copySelection()) toast(t("builder.ops.copied"));
  };
  const cutSelection = () => {
    if (copySelection()) askRemoveSelected();
  };
  // All bulk operations run in a SINGLE `update` so they land as one history
  // entry (single Ctrl+Z undo) and side-step useHistory.set's stale-closure
  // issue when called N times synchronously in a loop.
  const bulkDuplicate = () => {
    update((d) => multiSelection.forEach((id) => ops.duplicateWidget(d, id)), {
      label: t("builder.ops.duplicatedWidgets"),
    });
    clearMulti();
  };
  const confirmDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === "widgets") {
      const { ids } = pendingDelete;
      update((d) => ids.forEach((id) => ops.removeWidget(d, id)), {
        label: t("builder.ops.removedWidgets"),
      });
      clearMulti();
    } else {
      const remove = {
        section: operations.removeSection,
        "inner-section": operations.removeInnerSection,
        column: operations.removeColumn,
        widget: operations.removeWidget,
      }[pendingDelete.kind];
      remove(pendingDelete.id);
      setSelection(NOTHING);
    }
    setPendingDelete(null);
  };

  const { canEdit: canEditGlobals } = useContentAccess();
  const actions: BuilderContextMenuActions = element
    ? nodeActions(element, {
        doc,
        device,
        operations,
        clipboard: {
          copy: copyWithNotice,
          cut: cutSelection,
          paste: pasteFromClipboard,
          hasClipboard,
        },
        openProperties: panel.openOptions,
        canEditGlobals,
        remove: askRemoveSelected,
      })
    : {};

  const canvasRef = useRef<HTMLDivElement | null>(null);
  useBuilderShortcuts({
    rootRef: canvasRef,
    undo,
    redo,
    copySelection: copyWithNotice,
    cutSelection,
    pasteFromClipboard,
    actions,
    onClearSelection: () => setSelection(NOTHING),
    onToggleNavigator: panel.toggleStructure,
    multiSelection,
    onBulkDelete: askRemoveSelected,
    onBulkDuplicate: bulkDuplicate,
    onClearMulti: clearMulti,
  });

  // ---------- right-click context menu ----------
  // Menu dotyczy tego, co kliknięto, więc prawy przycisk najpierw to zaznacza;
  // działania są wtedy dokładnie te, co w nagłówku opcji.
  const onCanvasContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const node = canvasNodeAt(doc, e.target as Element);
    clearMulti();
    setSelection(node ?? NOTHING);
    setCtx({ kind: node?.kind ?? "empty", id: node?.id ?? null, x: e.clientX, y: e.clientY });
  };
  const ctxActions: BuilderContextMenuActions =
    ctx?.kind === "empty"
      ? {
          addSection: () => operations.addSection(1),
          paste: pasteFromClipboard,
          hasClipboard,
        }
      : actions;

  const tour = useOnboardingTour({ id: "builder", steps: BUILDER_TOUR_STEPS });

  return (
    <PageFrame.Provider value={pageFrame}>
      <EditorLayout
        panel={panel}
        tourAnchor="builder-widgets"
        structureTourAnchor="builder-navigator"
        selectionLabel={elementName}
        reviewPane={reviewPane?.(
          reviewFrame(panel, lang, (edit) => {
            const next = editDocText(doc, lang, edit);
            if (next) history.set(next, { label: t("builder.ops.editedText") });
            return next !== null;
          }),
        )}
        library={
          <WidgetLibrary
            onPickWidget={inserting(operations.addWidgetToFocused, "options")}
            onPickGlobal={inserting(operations.addGlobalWidgetToFocused, "options")}
            onPickStructure={inserting(operations.addSection, "library")}
            onPickTemplate={inserting(operations.insertTemplateSection, "library")}
            onPickStarter={inserting(operations.insertStarterTemplate, "library")}
            onPickContainer={inserting(operations.addContainer, "library")}
            target={
              element && elementName
                ? {
                    place: t(
                      element.kind === "widget"
                        ? "editorPanel.library.targetAfter"
                        : "editorPanel.library.targetInside",
                      { name: elementName },
                    ),
                    onClear: () => setSelection(NOTHING),
                  }
                : null
            }
          />
        }
        options={
          element ? (
            <ElementOptions
              path={path}
              lang={lang}
              device={device}
              mode={mode}
              onModeChange={setMode}
              tab={optionTab}
              onTabChange={setOptionTab}
              actions={elementActions(element.kind, actions, t)}
              onSelect={setSelection}
              operations={operations}
            />
          ) : null
        }
        structure={
          <Navigator
            doc={doc}
            selection={selection}
            device={device}
            lang={lang}
            onSelect={setSelection}
            onToggleHidden={operations.toggleHidden}
          />
        }
      >
        <div
          ref={canvasRef}
          className="flex min-w-0 flex-col rounded-lg border border-border bg-muted/20"
        >
          <div data-tour="builder-toolbar" className="cms-builder-compact sticky top-3 z-20">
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
            onClick={() => setSelection(NOTHING)}
            onContextMenu={onCanvasContextMenu}
          >
            <BuilderModeProvider mode={mode}>
              <div
                data-tour="builder-canvas"
                data-page-stage
                className={`mx-auto bg-background shadow-lg ring-1 ring-border transition-all ${CANVAS_WIDTH[device]} ${
                  scope !== "page" ? "rounded-md" : ""
                }`}
              >
                {/* Site chrome - Header preview with hover edit overlay (page editor only) */}
                {!hideChrome && scope === "page" && (
                  <ChromeFrame
                    label={t("builder.chrome.headerFramePage")}
                    editTo="/admin/appearance/header"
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

                {/* Jak na stronie: obudowa niesie wygląd odnośników,
                  a `data-reading` typografię artykułu (tylko wpisy). */}
                <div
                  className={cn(
                    pageFrame,
                    // Telefon i tablet: margines strony (16 px), żeby wiersze łamały się tak samo.
                    scope !== "page"
                      ? "p-0"
                      : device === "desktop"
                        ? "px-2 py-2"
                        : "px-[16px] py-2",
                    frameWidth && "mx-auto my-4 ring-1 ring-border",
                  )}
                  // 32 px to margines popupu od krawędzi okna (`PopupHost`: `p-4`).
                  style={frameWidth ? { maxWidth: `min(${frameWidth}px, 100% - 32px)` } : undefined}
                  data-reading={isPost ? "article" : undefined}
                  data-editor-text={lang}
                >
                  {/* Readable fallback when the document is empty (no sections yet):
                    every scope gets a scope-specific empty state + StructurePicker
                    so the user can create the first section (i.e. start the
                    document). "Load homepage layout" is page-only. */}
                  {isEmptyDocument(doc) && (
                    <EmptyState
                      onAdd={operations.addSection}
                      title={copy.title}
                      hint={copy.hint}
                      onLoadHomepage={scope === "page" ? operations.loadHomepage : undefined}
                    />
                  )}
                  <VisualCanvas
                    doc={doc}
                    lang={lang}
                    device={device}
                    selection={selection}
                    setSelection={setSelection}
                    onInsertSection={operations.insertSectionAt}
                    onInsertSectionToTab={operations.addSectionToTab}
                    onInsertSectionToContainer={operations.addSectionToContainer}
                    onInsertContainer={operations.insertContainerAt}
                    onMoveWidget={operations.moveWidgetTo}
                    onMoveWidgetToColumn={operations.moveWidgetToColumn}
                    onMoveWidgetToSection={operations.moveWidgetToSection}
                    onMoveSection={operations.moveSectionTo}
                    onDropNewWidgetToColumn={operations.addWidgetToColumn}
                    onDropNewWidgetNear={operations.insertWidgetNear}
                    onDropNewWidgetToSection={operations.appendWidgetToSection}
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
                        const height = setOnDevice(w.advanced?.height, dev, heightPx);
                        w.advanced = { ...w.advanced, height };
                      })
                    }
                  />
                </div>

                {!hideChrome && scope === "page" && (
                  <ChromeFrame
                    label={t("builder.chrome.footerFramePage")}
                    editTo="/admin/appearance/footer"
                  >
                    <Footer />
                  </ChromeFrame>
                )}
              </div>
            </BuilderModeProvider>
          </div>
        </div>
      </EditorLayout>
      {/* Floating font-size toolbar for [data-edit-target] elements. Mounted
        OUTSIDE the canvas click-wrapper so clicks inside the (portaled)
        toolbar can never bubble into the "deselect on canvas click" handler
        above — that bubbling was one of the ways the old toolbar vanished. */}
      <InlineSizeToolbar
        doc={doc}
        selection={selection}
        setSelection={setSelection}
        updateWidget={updateWidget}
        onOpenPanel={() => flushSync(panel.openOptions)}
      />
      <ConfirmDeleteDialog
        pending={pendingDelete}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
      <BuilderContextMenu target={ctx} actions={ctxActions} onClose={() => setCtx(null)} />
      <BulkActionBar
        count={multiSelection.size}
        onDuplicate={bulkDuplicate}
        onDelete={askRemoveSelected}
        onCopy={copyWithNotice}
        onClear={clearMulti}
      />
      <CoachmarkTour controller={tour} />
    </PageFrame.Provider>
  );
}
