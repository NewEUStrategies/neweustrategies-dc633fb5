// Edytor bloków („CMS Gutenberg"): ten sam układ co CMS Elementor - panel po
// lewej (widgety, opcje bloku, dokument, struktura), kanwa po prawej.
//
// Dwie wersje językowe mają osobne stosy historii. Kanwa jest kluczowana
// językiem: tłumaczenie AI kopiuje bloki z tymi samymi id, więc wspólny edytor
// tekstu przenosił polską treść do wersji angielskiej.
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { useBlockTablePaste } from "@/components/admin/charts/blockTablePaste";
import {
  EditorLayout,
  reviewFrame,
  useEditorPanel,
  type ReviewFrame,
} from "@/components/admin/editor-panel";
import { CoachmarkTour } from "@/components/admin/onboarding/CoachmarkTour";
import { isTextEntryBlockType } from "@/lib/blocks/focus";
import { mirrorInlineEntities } from "@/lib/blocks/inlineEntities/registry";
import { insertionPointFor, type InsertionPoint } from "@/lib/blocks/insertion";
import { containerLists } from "@/lib/blocks/nested";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import { blockPath, updateBlock } from "@/lib/blocks/tree";
import type { BlocksDoc, LocalizedBlocks } from "@/lib/blocks/types";
import type { ClipboardTable } from "@/lib/charts/clipboardTable";
import { editDocText } from "@/lib/content/editText";
import { CurrentPostProvider, useCurrentPostCtx } from "@/lib/content-model/postContext";
import { PLACEHOLDER_POST_CTX } from "@/lib/content-model/postContextPreview";
import { BLOCK_TOUR_STEPS } from "@/lib/onboarding/tours";
import { useOnboardingTour } from "@/lib/onboarding/useOnboardingTour";
import { BlockCanvas } from "./BlockCanvas";
import { BlockEditorProvider } from "./BlockEditorContext";
import { BlockLibrary } from "./BlockLibrary";
import { BlockStructure } from "./BlockStructure";
import { useBlockActions } from "./hooks/useBlockActions";
import { useBlockEditorShortcuts } from "./hooks/useBlockEditorShortcuts";
import { useBlockText } from "./hooks/useBlockText";
import { useBlockTree } from "./hooks/useBlockTree";
import { useImageSizes } from "./hooks/useImageSizes";
import { useLocalizedBlocksHistory, type BlocksLang } from "./hooks/useLocalizedBlocksHistory";
import { InlineEntitiesProvider } from "./inlineEntities/InlineEntitiesProvider";
import { BlockEditorToolbar } from "./molecules/BlockEditorToolbar";
import { BlockOptions } from "./options/BlockOptions";
import { PastedTableContext } from "./options/pastedTable";

const OTHER_LANG: Readonly<Record<BlocksLang, BlocksLang>> = { pl: "en", en: "pl" };

const TARGET_TEXT = {
  before: "editorPanel.library.targetBefore",
  after: "editorPanel.library.targetAfter",
  inside: "editorPanel.library.targetInside",
} as const;

/** Dokument, który widać na kanwie, dla tego, co ją otacza (układ wpisu, przypisy). */
export interface CanvasFrame {
  lang: BlocksLang;
  doc: BlocksDoc;
  /** Zmiana z ramki idzie przez historię edytora, więc Ctrl+Z ją cofa. */
  onChange: (next: BlocksDoc) => void;
}

interface Props {
  value: LocalizedBlocks | null;
  onChange: (next: LocalizedBlocks) => void;
  /** Ustawienia dokumentu w zakładce „Dokument". */
  documentPane: ReactNode;
  /** Ocena tekstu w zakładce „Ocena". */
  reviewPane?: (frame: ReviewFrame) => ReactNode;
  /** Owija kanwę (np. układem wpisu). */
  canvasWrap?: (canvas: ReactNode, frame: CanvasFrame) => ReactNode;
  /** Adres podglądu wpisu, otwierany w nowej karcie. */
  previewHref?: string;
  /** Wersja językowa pokazana na początku. */
  initialLang?: BlocksLang;
  /** Wklejone obrazy, które rodzic wgrał już do biblioteki (`data:` -> adres pliku). */
  uploadedImages?: Map<string, string>;
}

export function PostBlockEditor({ value, onChange, initialLang, uploadedImages, ...props }: Props) {
  // Rejestr encji inline (`meta.inlineEntities`) jest lustrzany w PL i EN:
  // każda propagacja aktywnej wersji kopiuje zmiany rejestru do drugiej, więc
  // encja edytowana w jednym języku jest aktualna w obu, a obie wersje
  // publikują się razem z wpisem. `mirrorInlineEntities` zwraca TEN SAM
  // obiekt, gdy nie ma czego lustrzyć - zwykłe pisanie nie tworzy nowych
  // referencji drugiej wersji.
  const langRef = useRef<BlocksLang>("pl");
  // Pisanie zmienia bloki, nie `meta` - gdy obie strony niosą te same obiekty
  // `meta` co przy ostatnim lustrze, nie ma czego porównywać (INP przy długich
  // tekstach: zero pracy na klawisz).
  const lastMirrorRef = useRef<{ active?: unknown; other?: unknown }>({});
  const onChangeMirrored = useCallback(
    (next: LocalizedBlocks) => {
      const active = langRef.current;
      const other = OTHER_LANG[active];
      const last = lastMirrorRef.current;
      if (next[active].meta === last.active && next[other].meta === last.other) {
        onChange(next);
        return;
      }
      const mirrored = mirrorInlineEntities(next[active], next[other]);
      lastMirrorRef.current = { active: next[active].meta, other: mirrored.meta };
      onChange(mirrored === next[other] ? next : { ...next, [other]: mirrored });
    },
    [onChange],
  );

  const localized = useLocalizedBlocksHistory(value, onChangeMirrored, {
    initialLang,
    uploadedImages,
  });
  langRef.current = localized.lang;
  // Bloki zależne od wpisu (autor, okładka, okruszki) pokazują dane wpisu, który
  // podał gospodarz, a bez niego (treść widgetu) - oznaczoną próbkę.
  const post = useCurrentPostCtx() ?? PLACEHOLDER_POST_CTX;
  return (
    <CurrentPostProvider value={post}>
      <Workspace {...props} {...localized} />
    </CurrentPostProvider>
  );
}

function Workspace({
  documentPane,
  reviewPane,
  canvasWrap,
  previewHref,
  lang,
  setLang,
  history,
  safe,
}: Pick<Props, "documentPane" | "reviewPane" | "canvasWrap" | "previewHref"> &
  ReturnType<typeof useLocalizedBlocksHistory>) {
  const { t } = useTranslation();
  const describe = useBlockText(lang);
  const { doc, setDoc } = history;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  // Zaznaczenie wielu bloków najwyższego poziomu - wspólne dla kanwy i struktury.
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  // Miejsce wskazane przyciskiem „+"; każda zmiana zaznaczenia je unieważnia.
  const [point, setPoint] = useState<InsertionPoint | null>(null);
  // Zakładka opcji zostaje przy przejściu na inny blok, jak w CMS Elementor.
  const [optionTab, setOptionTab] = useState("content");

  const activate = useCallback((id: string | null) => {
    setActiveId(id);
    setPoint(null);
  }, []);
  const selectMany = useCallback((ids: readonly string[]) => {
    setSelectedIds(ids);
    setActiveId(null);
    setPoint(null);
  }, []);
  /** Zaznaczenie z panelu: jeden blok albo nic. */
  const select = useCallback(
    (id: string | null) => {
      setSelectedIds([]);
      activate(id);
    },
    [activate],
  );

  const path = blockPath(doc.blocks, activeId);
  const active = path[path.length - 1] ?? null;
  const panel = useEditorPanel({
    selectionId: active?.id ?? null,
    keepViewOnSelect: active !== null && isTextEntryBlockType(active.type),
    hasDocument: true,
    hasReview: reviewPane !== undefined,
  });
  const { setView, open, openOptions } = panel;
  const browse = useCallback(
    (next: InsertionPoint | null) => {
      setPoint(next);
      setView("library");
      open();
    },
    [setView, open],
  );

  // Tabela wklejona przy zaznaczonym wykresie albo mapie trafia do ich arkusza.
  const [pastedTable, setPastedTable] = useState<ClipboardTable | null>(null);
  const pasted = useMemo(
    () => ({ table: pastedTable, done: () => setPastedTable(null) }),
    [pastedTable],
  );
  useBlockTablePaste(active?.id ?? null, (table) => {
    setOptionTab("content");
    openOptions();
    setPastedTable(table);
  });

  const tree = useBlockTree({ doc, activeId, onChange: setDoc, onSelect: select });
  const { ops } = tree;
  const actions = useBlockActions(tree);
  useBlockEditorShortcuts({ rootRef, history, ops, activeId });
  useImageSizes(history);
  const tour = useOnboardingTour({ id: "blocks", steps: BLOCK_TOUR_STEPS });

  const insertAt = point ?? (active ? insertionPointFor(active) : null);
  // Wskazany blok mógł zniknąć (cofnięcie) - wtedy wstawiamy na końcu i panel
  // też nie obiecuje innego miejsca.
  const targetBlock = insertAt ? blockPath(doc.blocks, insertAt.id).at(-1) : undefined;
  const canvas = (
    <BlockCanvas
      key={lang}
      doc={doc}
      activeId={activeId}
      onSelect={activate}
      onChange={setDoc}
      selectedIds={selectedIds}
      onSelectedIdsChange={setSelectedIds}
    />
  );
  return (
    <BlockEditorProvider lang={lang} browse={browse}>
      <InlineEntitiesProvider
        activeDoc={doc}
        otherDoc={safe[OTHER_LANG[lang]]}
        lang={lang}
        update={(next) => setDoc(next, true)}
        rootRef={rootRef}
      >
        <EditorLayout
          panel={panel}
          tourAnchor="blocks-sidebar"
          selectionLabel={active ? describe(active).label : null}
          documentPane={documentPane}
          reviewPane={reviewPane?.(
            reviewFrame(panel, lang, (edit) => {
              const next = editDocText(doc, lang, edit);
              if (next) setDoc(next, true);
              return next !== null;
            }),
          )}
          library={
            <BlockLibrary
              target={
                insertAt && targetBlock
                  ? {
                      place: t(TARGET_TEXT[insertAt.place], { name: describe(targetBlock).label }),
                      onClear: () => select(null),
                    }
                  : null
              }
              onPickBlock={(type) => {
                ops.insert(insertAt, [BLOCK_SPECS[type].create()], "start");
                // Pusty kontener czeka na bloki, więc biblioteka zostaje otwarta.
                panel.afterInsert(containerLists(type).length > 0 ? "library" : "options");
              }}
              onPickPattern={(blocks) => {
                ops.insert(insertAt, blocks);
                panel.afterInsert("library");
              }}
            />
          }
          options={
            active ? (
              <PastedTableContext.Provider value={pasted}>
                <BlockOptions
                  path={path}
                  tab={optionTab}
                  onTabChange={setOptionTab}
                  actions={actions(active.id)}
                  onSelect={select}
                  // Do wersji językowej i bloku z chwili zmiany: wgrany obraz
                  // wraca także wtedy, gdy panel pokazuje już co innego.
                  onChange={(change) => setDoc((now) => updateBlock(now, active.id, change))}
                />
              </PastedTableContext.Provider>
            ) : null
          }
          structure={
            <BlockStructure
              blocks={doc.blocks}
              activeId={activeId}
              selectedIds={selectedIds}
              onSelect={select}
              onSelectMany={selectMany}
              ops={ops}
            />
          }
        >
          <div ref={rootRef} className="rounded-lg border border-border bg-muted/20">
            <BlockEditorToolbar
              lang={lang}
              onLangChange={(next) => {
                setLang(next);
                select(null);
              }}
              history={history}
              previewHref={previewHref}
            />
            <div
              className="p-4"
              // Kliknięcie w tło obok strony odznacza blok. `mousedown`, bo
              // zaznaczanie myszą przez kilka bloków kończy się tu `click`iem.
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) select(null);
              }}
            >
              <div
                data-tour="blocks-canvas"
                data-editor-text={lang}
                className="min-w-0 bg-background p-4 shadow-lg ring-1 ring-border"
              >
                {canvasWrap
                  ? canvasWrap(canvas, { lang, doc, onChange: (next) => setDoc(next, true) })
                  : canvas}
              </div>
            </div>
          </div>
        </EditorLayout>
        <CoachmarkTour controller={tour} />
      </InlineEntitiesProvider>
    </BlockEditorProvider>
  );
}
