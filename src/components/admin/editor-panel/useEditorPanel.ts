// Stan wspólnego lewego panelu: który widok jest otwarty, czy panel jest
// zwinięty, jak szeroki i czy pokazuje strukturę.
//
// REGUŁA WIDOKU (jedna dla obu edytorów):
//  * zaznaczenie elementu otwiera „Opcje" - po to redaktor go klika;
//  * odznaczenie wraca do widoku spoczynkowego, czyli ostatnio wybranego przez
//    redaktora spośród „Widgety" i „Dokument";
//  * przejście z elementu na element też otwiera „Opcje", CHYBA że nowy element
//    to blok tekstowy (`keepViewOnSelect`): pisząc, redaktor przechodzi między
//    akapitami i nie może tracić otwartej biblioteki przy każdym kliknięciu.
import { useCallback, useEffect, useMemo, useState } from "react";
import { readStored, writeStored } from "./storage";
import type { PanelView } from "./types";
import { useCompactEditor } from "./useCompactEditor";

type RestingView = Exclude<PanelView, "options">;

export const PANEL_WIDTH = { min: 300, max: 560, initial: 320, step: 16 } as const;

const KEYS = {
  width: "editor.panel.width",
  collapsed: "editor.panel.collapsed",
  structure: "editor.panel.structure",
  resting: "editor.panel.resting",
} as const;

export function clampPanelWidth(width: number): number {
  if (!Number.isFinite(width)) return PANEL_WIDTH.initial;
  return Math.min(PANEL_WIDTH.max, Math.max(PANEL_WIDTH.min, Math.round(width)));
}

export interface UseEditorPanelInput {
  /** Id zaznaczonego elementu albo `null`. */
  selectionId: string | null;
  /** Zaznaczony element nie wymusza przejścia do „Opcji" (blok tekstowy). */
  keepViewOnSelect?: boolean;
  /** Edytor ma zakładkę „Dokument". */
  hasDocument?: boolean;
}

export interface EditorPanelController {
  view: PanelView;
  /** Widok wybrany przez redaktora w zakładkach panelu. */
  setView: (view: PanelView) => void;
  /**
   * Widok po wstawieniu z biblioteki, wołany RAZEM z zaznaczeniem nowego
   * elementu: opcje widgetu, ale biblioteka po wstawieniu sekcji - pusty układ
   * czeka na widgety. Na wąskim ekranie zamyka arkusz, bo wstawiony element ma
   * być widoczny, nie zasłonięty.
   */
  afterInsert: (view: PanelView) => void;
  /** Otwiera opcje NA ŻYCZENIE - także ze zwiniętego panelu i na wąskim ekranie. */
  openOptions: () => void;
  /** Wąski ekran: na stałe zostaje pasek ikon, treść jest w arkuszu. */
  compact: boolean;
  /** Treść panelu jest na ekranie (nie sam pasek ikon). */
  visible: boolean;
  open: () => void;
  close: () => void;
  structureOpen: boolean;
  setStructureOpen: (open: boolean) => void;
  /** Przy schowanym panelu najpierw go pokazuje - skrót nie może działać w ukryciu. */
  toggleStructure: () => void;
  width: number;
  setWidth: (width: number) => void;
}

export function useEditorPanel({
  selectionId,
  keepViewOnSelect = false,
  hasDocument = false,
}: UseEditorPanelInput): EditorPanelController {
  const [resting, setResting] = useState<RestingView>(() =>
    hasDocument && readStored(KEYS.resting) === "document" ? "document" : "library",
  );
  const [view, setViewState] = useState<PanelView>(() => (selectionId ? "options" : resting));
  const [collapsed, setCollapsedState] = useState(() => readStored(KEYS.collapsed) === "1");
  const [structureOpen, setStructureState] = useState(() => readStored(KEYS.structure) === "1");
  const [width, setWidthState] = useState(() => {
    const stored = Number(readStored(KEYS.width));
    return stored > 0 ? clampPanelWidth(stored) : PANEL_WIDTH.initial;
  });

  // Zmiana zaznaczenia przełącza widok W RENDERZE (stan z poprzedniego propsa),
  // więc nie ma klatki z biblioteką w miejscu opcji ani efektu do posprzątania.
  const [seenSelection, setSeenSelection] = useState(selectionId);
  const [inserted, setInserted] = useState<PanelView | null>(null);
  if (seenSelection !== selectionId) {
    setSeenSelection(selectionId);
    if (inserted) setViewState(inserted);
    else if (selectionId === null) setViewState(resting);
    else if (seenSelection === null || !keepViewOnSelect) setViewState("options");
  }
  // Wybór dotyczy tylko tego jednego wstawienia, nie następnych zaznaczeń.
  useEffect(() => {
    if (inserted) setInserted(null);
  }, [inserted]);

  const setView = useCallback((next: PanelView) => {
    setViewState(next);
    if (next === "options") return;
    setResting(next);
    writeStored(KEYS.resting, next);
  }, []);
  const compact = useCompactEditor();
  const [overlayOpen, setOverlayOpen] = useState(false);
  const visible = compact ? overlayOpen : !collapsed;
  const setVisible = useCallback(
    (next: boolean) => {
      if (compact) {
        setOverlayOpen(next);
        return;
      }
      setCollapsedState(!next);
      writeStored(KEYS.collapsed, next ? "0" : "1");
    },
    [compact],
  );
  const open = useCallback(() => setVisible(true), [setVisible]);
  const close = useCallback(() => setVisible(false), [setVisible]);
  const afterInsert = useCallback((next: PanelView) => {
    setInserted(next);
    setViewState(next);
    setOverlayOpen(false);
  }, []);
  const openOptions = useCallback(() => {
    setViewState("options");
    open();
  }, [open]);
  const setStructureOpen = useCallback((next: boolean) => {
    setStructureState(next);
    writeStored(KEYS.structure, next ? "1" : "0");
  }, []);
  const toggleStructure = useCallback(() => {
    setStructureOpen(visible ? !structureOpen : true);
    open();
  }, [visible, structureOpen, setStructureOpen, open]);
  const setWidth = useCallback((next: number) => {
    const clamped = clampPanelWidth(next);
    setWidthState(clamped);
    writeStored(KEYS.width, String(clamped));
  }, []);

  // „Dokument" istnieje tylko w edytorze wpisu - zapamiętany tam wybór nie może
  // zostawić pustego panelu w edytorze, który tej zakładki nie ma.
  const effectiveView: PanelView = view === "document" && !hasDocument ? "library" : view;

  return useMemo(
    () => ({
      view: effectiveView,
      setView,
      afterInsert,
      openOptions,
      compact,
      visible,
      open,
      close,
      structureOpen,
      setStructureOpen,
      toggleStructure,
      width,
      setWidth,
    }),
    [
      effectiveView,
      setView,
      afterInsert,
      openOptions,
      compact,
      visible,
      open,
      close,
      structureOpen,
      setStructureOpen,
      toggleStructure,
      width,
      setWidth,
    ],
  );
}
