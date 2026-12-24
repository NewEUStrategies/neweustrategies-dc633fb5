// Wspólna biblioteka elementów: „menu widgetów" obu edytorów.
//
// Każdy edytor podaje swoją listę elementów (`LibraryElement[]`) i reakcję na
// wybór; wyszukiwanie, kategorie, ostatnio używane, przeciąganie, szablony
// i obsługa klawiatury są tutaj - raz, więc nie mogą się rozjechać.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { MapPin, Search, X } from "lucide-react";
import { groupByElementCategory } from "@/lib/content-model/elementCategories";
import type { ElementCategory } from "@/lib/content-model/elementCategories";
import { normalizeElementText, searchElements } from "@/lib/content-model/elementSearch";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ElementTileGrid } from "./ElementTileGrid";
import { LibrarySection } from "./LibrarySection";
import { readStoredList, writeStored } from "./storage";
import type { LibraryElement } from "./types";
import { useCollapsedSections } from "./useCollapsedSections";

/** Dodatek do kategorii, który nie jest kafelkiem (np. wybór układu kolumn). */
export interface LibraryExtra {
  id: string;
  category: ElementCategory;
  /** Nagłówek dodatku. */
  label: string;
  terms: readonly string[];
  node: ReactNode;
}

/** Druga zakładka biblioteki: szablony sekcji, wzorce, widgety globalne. */
export interface LibraryTemplates {
  /** Ile pozycji pasuje do zapytania (już znormalizowanego). */
  count: (query: string) => number;
  render: (query: string) => ReactNode;
}

export interface LibraryTarget {
  /** Opis miejsca, np. „za elementem „Nagłówek"". */
  place: string;
  onClear: () => void;
}

interface Props {
  /** Przedrostek kluczy pamięci przeglądarki (osobny dla każdego silnika). */
  storageKey: string;
  elements: readonly LibraryElement[];
  onPick: (element: LibraryElement) => void;
  onDragStart?: (element: LibraryElement, data: DataTransfer) => void;
  extras?: readonly LibraryExtra[];
  templates?: LibraryTemplates;
  target?: LibraryTarget | null;
}

const RECENT_MAX = 4;

export function ElementLibrary({
  storageKey,
  elements,
  onPick,
  onDragStart,
  extras = [],
  templates,
  target,
}: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"elements" | "templates">("elements");
  const [recentIds, setRecentIds] = useState(() => readStoredList(`${storageKey}.recent`));
  const { isOpen, toggle } = useCollapsedSections(`${storageKey}.collapsed`);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  const normalized = normalizeElementText(query);
  const found = useMemo(() => searchElements(elements, query), [elements, query]);
  const groups = useMemo(() => groupByElementCategory(elements), [elements]);
  const recent = useMemo(
    () =>
      recentIds.flatMap((id) => {
        const element = elements.find((candidate) => candidate.id === id);
        return element ? [element] : [];
      }),
    [recentIds, elements],
  );
  const foundExtras = normalized
    ? extras.filter((extra) =>
        [extra.label, ...extra.terms].some((term) =>
          normalizeElementText(term).includes(normalized),
        ),
      )
    : extras;
  const templateCount = templates?.count(normalized) ?? 0;
  const elementCount = found.length + (normalized ? foundExtras.length : 0);

  const pick = (element: LibraryElement) => {
    const next = [element.id, ...recentIds.filter((id) => id !== element.id)].slice(0, RECENT_MAX);
    setRecentIds(next);
    writeStored(`${storageKey}.recent`, JSON.stringify(next));
    onPick(element);
  };

  const actionLabel = (element: LibraryElement) =>
    t("editorPanel.library.insert", { name: element.label });
  const grid = (label: string, items: readonly LibraryElement[]) => (
    <ElementTileGrid
      label={label}
      elements={items}
      actionLabel={actionLabel}
      onPick={pick}
      onDragStart={onDragStart}
    />
  );
  const extraNode = (extra: LibraryExtra) => (
    <div key={extra.id} className="space-y-1.5">
      <p className="text-[12px] font-medium text-muted-foreground">{extra.label}</p>
      {extra.node}
    </div>
  );

  const clear = () => {
    setQuery("");
    searchRef.current?.focus();
  };

  const onSearchKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && query) {
      e.preventDefault();
      e.stopPropagation();
      setQuery("");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      bodyRef.current?.querySelector<HTMLElement>('[data-element-tile][tabindex="0"]')?.focus();
    } else if (e.key === "Enter" && normalized && mode === "elements" && found[0]) {
      e.preventDefault();
      pick(found[0]);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 space-y-2 border-b border-border p-3">
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            aria-label={t("editorPanel.library.search")}
            placeholder={t("editorPanel.library.searchPh")}
            className="px-8"
          />
          {query ? (
            <button
              type="button"
              onClick={clear}
              aria-label={t("editorPanel.library.clear")}
              title={t("editorPanel.library.clear")}
              className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {templates ? (
          <div
            role="group"
            aria-label={t("editorPanel.library.modes")}
            className="grid grid-cols-2 gap-0.5 rounded-[6px] bg-muted p-0.5"
          >
            {(["elements", "templates"] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={mode === key}
                onClick={() => setMode(key)}
                className={cn(
                  "flex h-7 items-center justify-center gap-1.5 rounded px-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  mode === key
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(`editorPanel.library.${key}`)}
                {normalized ? (
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {key === "elements" ? elementCount : templateCount}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}

        {target ? (
          <p className="flex items-center gap-1.5 rounded-md bg-brand/10 px-2 py-1">
            <MapPin aria-hidden className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1 text-[12px]">
              {t("editorPanel.library.target", { place: target.place })}
            </span>
            <button
              type="button"
              onClick={target.onClear}
              aria-label={t("editorPanel.library.targetClear")}
              title={t("editorPanel.library.targetClear")}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </p>
        ) : null}
      </div>

      <p role="status" className="sr-only">
        {normalized && mode === "elements"
          ? t("editorPanel.library.results", { count: elementCount })
          : ""}
      </p>

      <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto">
        {mode === "templates" && templates ? (
          normalized && templateCount === 0 ? (
            <NoResults
              query={query}
              otherLabel={
                elementCount > 0
                  ? t("editorPanel.library.inElements", { count: elementCount })
                  : null
              }
              onOther={() => setMode("elements")}
            />
          ) : (
            templates.render(normalized)
          )
        ) : normalized ? (
          elementCount === 0 ? (
            <NoResults
              query={query}
              otherLabel={
                templateCount > 0
                  ? t("editorPanel.library.inTemplates", { count: templateCount })
                  : null
              }
              onOther={() => setMode("templates")}
            />
          ) : (
            <div className="space-y-3 p-3">
              {found.length > 0 ? grid(t("editorPanel.library.elements"), found) : null}
              {foundExtras.map(extraNode)}
            </div>
          )
        ) : (
          <>
            {target ? null : (
              <p className="px-3 pt-2.5 text-[11px] text-muted-foreground">
                {t("editorPanel.library.hint")}
              </p>
            )}
            {recent.length > 0 ? (
              <LibrarySection
                title={t("editorPanel.library.recent")}
                open={isOpen("recent")}
                onToggle={() => toggle("recent")}
              >
                {grid(t("editorPanel.library.recent"), recent)}
              </LibrarySection>
            ) : null}
            {groups.map(({ category, items }) => {
              const title = t(`editorPanel.categories.${category}`);
              return (
                <LibrarySection
                  key={category}
                  title={title}
                  count={items.length}
                  open={isOpen(category)}
                  onToggle={() => toggle(category)}
                >
                  {grid(title, items)}
                  {foundExtras.filter((extra) => extra.category === category).map(extraNode)}
                </LibrarySection>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

function NoResults({
  query,
  otherLabel,
  onOther,
}: {
  query: string;
  otherLabel: string | null;
  onOther: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2 px-6 py-8 text-center">
      <p className="text-[13px] font-medium [overflow-wrap:anywhere]">
        {t("editorPanel.library.noResults", { query })}
      </p>
      <p className="text-[12px] text-muted-foreground">{t("editorPanel.library.noResultsHint")}</p>
      {otherLabel ? (
        <button
          type="button"
          onClick={onOther}
          className="rounded-[6px] border border-border px-3 py-1.5 font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {otherLabel}
        </button>
      ) : null}
    </div>
  );
}
