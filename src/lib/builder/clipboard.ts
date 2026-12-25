// Schowek buildera w `sessionStorage`: przeżywa przejście na inną stronę CMS
// w tej samej karcie. Koperta niesie rodzaj węzła, bo od niego zależy miejsce
// wklejenia (`insertion.ts`).
import type { SectionNode, ColumnNode, WidgetNode, InnerSectionNode } from "./types";

const KEY = "builder.clipboard.v1";

export type ClipEnvelope =
  | { kind: "section"; node: SectionNode }
  | { kind: "inner-section"; node: InnerSectionNode }
  | { kind: "column"; node: ColumnNode }
  | { kind: "widget"; node: WidgetNode }
  | { kind: "widgets"; nodes: WidgetNode[] };

const NODE_KINDS: readonly string[] = ["section", "inner-section", "column", "widget"];

function isEnvelope(value: unknown): value is ClipEnvelope {
  if (!value || typeof value !== "object") return false;
  const { kind, node, nodes } = value as { kind?: unknown; node?: unknown; nodes?: unknown };
  if (kind === "widgets") return Array.isArray(nodes) && nodes.length > 0;
  return typeof kind === "string" && NODE_KINDS.includes(kind) && !!node;
}

/**
 * Zapisuje kopertę i zwraca, czy się udało. Nieudany zapis (limit miejsca,
 * tryb prywatny, zablokowane dane witryny) KASUJE poprzednią zawartość -
 * inaczej następne wklejenie cicho wstawiłoby wcześniej skopiowany węzeł
 * zamiast nowego. Wyjątek nie wychodzi poza funkcję (uchwyt Ctrl+C).
 */
export function copyToClipboard(env: ClipEnvelope): boolean {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(env));
    return true;
  } catch {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      /* magazyn niedostępny w całości - nie ma czego czyścić */
    }
    return false;
  }
}

export function readClipboard(): ClipEnvelope | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isEnvelope(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
