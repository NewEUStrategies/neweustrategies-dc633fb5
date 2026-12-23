// Rejestr wpisów pokazanych na stronie - podstawa opcji „Nie powtarzaj wpisów”.
//
// Każdy widget z wpisami zgłasza to, co POKAZUJE, pod własnym identyfikatorem,
// a zgłoszenie zastępuje jego poprzednie (zmiana języka, odświeżenie danych).
// Widget z włączoną opcją pomija wpisy widgetów stojących WCZEŚNIEJ
// w dokumencie - nigdy własne, bo przy drugim przeliczeniu lista chowałaby
// sama siebie, i nigdy późniejsze, bo dwie listy wykluczałyby się nawzajem.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { BuilderDocument, ColumnNode } from "@/lib/builder/types";

export interface UsedPostIdsRegistry {
  /** Zastępuje listę wpisów pokazywanych przez widget. */
  publish: (widgetId: string, ids: readonly string[]) => void;
  /** Zwalnia wpisy odmontowanego widgetu. */
  release: (widgetId: string) => void;
  /** Kolejność widgetów w dokumencie (rozstrzyga, kto jest „wcześniej”). */
  setOrder: (widgetIds: readonly string[]) => void;
  /** Wpisy widgetów wcześniejszych od podanego, sklejone przecinkiem. */
  shownBefore: (widgetId: string) => string;
  subscribe: (listener: () => void) => () => void;
}

export function createUsedPostIdsRegistry(): UsedPostIdsRegistry {
  // `Map` trzyma kolejność pierwszego zgłoszenia - rozstrzyga ona o widgetach
  // spoza dokumentu dostawcy (np. osadzonych wzorcach).
  const shown = new Map<string, readonly string[]>();
  let order = new Map<string, number>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const positionOf = (widgetId: string) => order.get(widgetId) ?? Number.MAX_SAFE_INTEGER;

  return {
    publish: (widgetId, ids) => {
      const next = ids.filter(Boolean);
      const previous = shown.get(widgetId);
      if (previous && previous.join(",") === next.join(",")) return;
      shown.set(widgetId, next);
      notify();
    },
    release: (widgetId) => {
      if (shown.delete(widgetId)) notify();
    },
    setOrder: (widgetIds) => {
      if (widgetIds.length === order.size && widgetIds.every((id, i) => order.get(id) === i)) {
        return;
      }
      order = new Map(widgetIds.map((id, i) => [id, i]));
      notify();
    },
    shownBefore: (widgetId) => {
      const own = positionOf(widgetId);
      const ids = new Set<string>();
      let ownSeen = false;
      for (const [owner, ownerIds] of shown) {
        if (owner === widgetId) {
          ownSeen = true;
          continue;
        }
        const position = positionOf(owner);
        if (position < own || (position === own && !ownSeen)) {
          for (const id of ownerIds) ids.add(id);
        }
      }
      return Array.from(ids).join(",");
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Identyfikatory widgetów w kolejności czytania dokumentu. */
export function documentWidgetIds(doc: BuilderDocument): string[] {
  const out: string[] = [];
  const addColumn = (column: ColumnNode | null | undefined) =>
    (column?.children ?? []).forEach((widget) => {
      if (widget) out.push(widget.id);
    });
  for (const section of doc.sections) {
    for (const child of section.children ?? []) {
      if (!child) continue;
      if (child.kind === "column") addColumn(child);
      else (child.columns ?? []).forEach(addColumn);
    }
  }
  return out;
}

const UsedPostIdsContext = createContext<UsedPostIdsRegistry | null>(null);

/**
 * Jeden rejestr na dokument. Kanwa kreatora rysuje każdą sekcję osobnym
 * `BuilderRenderer`-em, więc zagnieżdżony dostawca oddaje głos zewnętrznemu -
 * inaczej kanwa liczyłaby powtórki w obrębie sekcji, a strona w całości.
 */
export function UsedPostIdsProvider({
  doc,
  children,
}: {
  doc?: BuilderDocument;
  children: ReactNode;
}) {
  const outer = useContext(UsedPostIdsContext);
  const [own] = useState(createUsedPostIdsRegistry);
  const order = useMemo(() => (doc ? documentWidgetIds(doc) : null), [doc]);
  useEffect(() => {
    if (order) own.setOrder(order);
  }, [own, order]);
  return <UsedPostIdsContext.Provider value={outer ?? own}>{children}</UsedPostIdsContext.Provider>;
}

const noSubscription = () => () => {};
const nothingShown = () => "";

/** Rejestr i klucz właściciela; bez dostawcy (np. podgląd w panelu) `null`. */
function useOwnEntry(widgetId: string | undefined) {
  const registry = useContext(UsedPostIdsContext);
  const anonymousId = useId();
  return { registry, owner: widgetId || anonymousId };
}

/** Zgłasza wpisy, które widget pokazuje, i zwalnia je przy odmontowaniu. */
export function usePublishShownPosts(widgetId: string | undefined, ids: readonly string[]): void {
  const { registry, owner } = useOwnEntry(widgetId);
  const key = ids.join(",");
  useEffect(() => {
    registry?.publish(owner, key ? key.split(",") : []);
  }, [registry, owner, key]);
  useEffect(() => () => registry?.release(owner), [registry, owner]);
}

/**
 * Pierwsze `limit` wierszy widgetu, z pominięciem wpisów pokazanych wcześniej
 * na stronie (gdy `unique`), zgłoszone do rejestru.
 *
 * Wykluczenia są wyłącznie po stronie klienta i nie należą do klucza zapytania:
 * HTML serwera i pierwszy render hydratacji widzą pusty rejestr, więc są
 * identyczne, a poprawka po hydratacji bierze wiersze już pobrane na zapas.
 */
export function usePagePosts<T extends { id: string }>({
  widgetId,
  rows,
  limit,
  unique,
}: {
  widgetId: string | undefined;
  rows: readonly T[];
  limit: number;
  unique: boolean;
}): T[] {
  const { registry, owner } = useOwnEntry(widgetId);
  const readExcluded = useCallback(
    () => (unique && registry ? registry.shownBefore(owner) : ""),
    [registry, owner, unique],
  );
  const excluded = useSyncExternalStore(
    registry?.subscribe ?? noSubscription,
    readExcluded,
    nothingShown,
  );
  const visible = useMemo(
    () => dedupeAndSlice(rows, excluded ? excluded.split(",") : [], limit),
    [rows, excluded, limit],
  );
  usePublishShownPosts(
    owner,
    visible.map((row) => row.id),
  );
  return visible;
}

/**
 * Wiersze bez wskazanych wpisów, przycięte do limitu wyświetlania. Czysta
 * funkcja: kontrakt kolejności i unikalności da się sprawdzić bez Reacta i bazy.
 */
export function dedupeAndSlice<T extends { id: string }>(
  rows: readonly T[],
  excludeIds: readonly string[],
  displayLimit: number,
): T[] {
  const exclude = new Set(excludeIds);
  const out: T[] = [];
  for (const row of rows) {
    if (exclude.has(row.id)) continue;
    out.push(row);
    if (out.length >= displayLimit) break;
  }
  return out;
}
