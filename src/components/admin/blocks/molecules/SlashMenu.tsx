// Menu „/": blok wybiera się bez odrywania rąk od klawiatury. „/" i dalszy tekst
// piszą się DO akapitu i filtrują listę, a fokus zostaje w tekście - dlatego
// strzałki i Enter przychodzą tu z edytora (`onKeyDown`).
import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useState,
  type Ref,
} from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import type { BlockType } from "@/lib/blocks/types";
import { searchElements } from "@/lib/content-model/elementSearch";
import { cn } from "@/lib/utils";
import { useBlockCatalog } from "../hooks/useBlockCatalog";

const MAX_RESULTS = 9;
const MAX_HEIGHT = 288;

/** W dół, a przy dolnej krawędzi ekranu (albo nad klawiaturą telefonu) w górę, bez wychodzenia poza ekran. */
function placement(line: DOMRect): { up: boolean; maxHeight: number } {
  const { offsetTop: start = 0, height = window.innerHeight } = window.visualViewport ?? {};
  const below = start + height - line.bottom;
  const above = line.top - start;
  const up = below < MAX_HEIGHT + 8 && above > below;
  return { up, maxHeight: Math.max(120, Math.min(MAX_HEIGHT, (up ? above : below) - 8)) };
}

export interface SlashMenuHandle {
  /** `true` = klawisz obsłużony przez menu. */
  onKeyDown: (event: KeyboardEvent) => boolean;
}

interface Props {
  ref: Ref<SlashMenuHandle>;
  query: string;
  /** Pole tekstowe z fokusem - czytnik ekranu dowiaduje się z niego o wyborze. */
  input: HTMLElement;
  onPick: (type: BlockType) => void;
  onClose: () => void;
}

export function SlashMenu({ ref, query, input, onPick, onClose }: Props) {
  const { t } = useTranslation();
  const listId = useId();
  const catalog = useBlockCatalog();
  const results = useMemo(
    () => searchElements(catalog, query).slice(0, MAX_RESULTS),
    [catalog, query],
  );
  // Wybór należy do zapytania: nowa litera zaczyna od pierwszego wyniku.
  const [choice, setChoice] = useState({ query, index: 0 });
  const index = choice.query === query ? Math.min(choice.index, results.length - 1) : 0;
  const active = results[index];
  const optionId = active ? `${listId}-${active.id}` : undefined;
  const [{ up, maxHeight }, setPlace] = useState({ up: false, maxHeight: MAX_HEIGHT });
  useLayoutEffect(() => setPlace(placement(input.getBoundingClientRect())), [input]);

  useImperativeHandle(ref, () => ({
    onKeyDown(event) {
      switch (event.key) {
        case "ArrowDown":
        case "ArrowUp": {
          const step = event.key === "ArrowDown" ? 1 : -1;
          const next = Math.max(0, Math.min(results.length - 1, index + step));
          setChoice({ query, index: next });
          return true;
        }
        case "Enter":
          if (event.shiftKey) return false;
          if (active) onPick(active.id);
          return true;
        case "Escape":
          // Wpisany tekst zostaje w akapicie, jak w WordPressie.
          onClose();
          return true;
        default:
          return false;
      }
    },
  }));

  useEffect(() => {
    input.setAttribute("aria-controls", listId);
    return () => input.removeAttribute("aria-controls");
  }, [input, listId]);

  useEffect(() => {
    if (!optionId) return;
    input.setAttribute("aria-activedescendant", optionId);
    document.getElementById(optionId)?.scrollIntoView({ block: "nearest" });
    return () => input.removeAttribute("aria-activedescendant");
  }, [input, optionId]);

  return (
    <div
      id={listId}
      role={active ? "listbox" : "status"}
      aria-label={active ? t("blocks.inserter.resultsLabel") : undefined}
      // Fokus zostaje w akapicie: jego utrata zamknęłaby menu przed kliknięciem.
      onMouseDown={(e) => e.preventDefault()}
      className={cn(
        "editor-panel absolute left-0 z-50 w-72 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg",
        up ? "bottom-full mb-1" : "top-full mt-1",
      )}
      style={{ maxHeight }}
    >
      {results.length === 0 ? (
        <p className="px-2 py-2 text-[12px] text-muted-foreground">{t("blocks.noResults")}</p>
      ) : null}
      {results.map(({ id, label, icon: Icon, description }, i) => (
        <div
          key={id}
          id={`${listId}-${id}`}
          role="option"
          aria-selected={i === index}
          onClick={(e) => {
            e.stopPropagation();
            onPick(id);
          }}
          onMouseEnter={() => setChoice({ query, index: i })}
          className={cn(
            "flex min-h-9 cursor-pointer items-center gap-2 rounded px-2 py-1",
            i === index && "bg-muted",
          )}
        >
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0">
            <span className="block text-[13px] leading-tight">{label}</span>
            {description ? (
              <span className="block truncate text-[11px] leading-tight text-muted-foreground">
                {description}
              </span>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}
