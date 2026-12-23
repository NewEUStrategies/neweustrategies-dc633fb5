// Ikony lucide używane WYŁĄCZNIE przez panel redakcyjny (chunk `vendor-lucide-admin`).
//
// `vendor-lucide` zbiera wszystkie ikony spoza bootu, więc czytelnik, którego strona potrzebowała
// jednej z nich, pobierał też ikony biblioteki widgetów i tras /admin (artefakt z 2026-12-23: 111
// z 253). Podział liczymy z grafu modułów, tą samą zasadą co klasyfikacja PUBLIC w
// scripts/check-bundle-size.ts: kod czytelnika to wszystko, do czego da się dojść z wejścia bez
// przechodzenia przez komponent trasy /admin.
//
// Barrel `lucide-react` nie mówi, KTO używa ikony (importerem ikony jest sam barrel), dlatego
// nazwy bierzemy z instrukcji importu modułów czytelnika. Każda niepewność rozstrzyga się na
// korzyść czytelnika: ikona zostaje w `vendor-lucide`, a nadmiar pokaże budżet PUBLIC.
import { posix } from "node:path";

import type { Rolldown } from "vite";

/** Tyle grafu, ile potrzebuje podział - `ctx` grupy Rolldowna albo atrapa w teście. */
export type ModuleGraph = Pick<Rolldown.ChunkingContext, "getModuleInfo">;

const BARREL_RE = /\/node_modules\/lucide-react\/dist\/esm\/lucide-react\.m?js$/;

/** Część trasy /admin wydzielona do własnego chunku (`admin.tsx`, `admin.*.tsx`). */
const ADMIN_ROUTE_RE = /\/src\/routes\/admin\.(?:[^/?]*\.)?tsx\?(?:.*&)?tsr-split=/;

const BARREL_ICON_RE = /export\s*\{([^}]*)\}\s*from\s*["']\.(\/icons\/[^"'/]+)["']/g;
const NAMED_RE =
  /\b(?:import|export)\s*(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*["']lucide-react["']/g;
/** Cała przestrzeń nazw albo `import()` - nie wiadomo, których ikon użyje moduł. */
const WHOLE_BARREL_RE =
  /\*\s*(?:as\s+[\w$]+\s*)?from\s*["']lucide-react["']|\bimport\s*\(\s*["'`]lucide-react["'`]/;

const names = (list: string, side: 0 | -1): string[] =>
  list
    .split(",")
    .map((part) => part.trim().split(/\s+as\s+/))
    .map((parts) => parts.at(side) ?? "")
    .filter(Boolean);

/** Nazwa eksportu barrela -> id modułu ikony (aliasy `Star`, `StarIcon` i `LucideStar` to jeden moduł). */
export function barrelIcons(barrelId: string, code: string): Map<string, string> {
  const base = posix.dirname(barrelId);
  const out = new Map<string, string>();
  for (const [, list = "", file = ""] of code.matchAll(BARREL_ICON_RE)) {
    for (const name of names(list, -1)) out.set(name, `${base}${file}`);
  }
  return out;
}

function reach(start: string, next: (id: string) => readonly string[]): Set<string> {
  const seen = new Set([start]);
  const stack = [start];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    for (const other of next(id)) {
      if (seen.has(other)) continue;
      seen.add(other);
      stack.push(other);
    }
  }
  return seen;
}

/** Id ikon, po które sięga kod czytelnika; `null`, gdy nie da się tego ustalić. */
export function readerIcons(graph: ModuleGraph, barrelId: string): ReadonlySet<string> | null {
  const barrel = graph.getModuleInfo(barrelId);
  const icons = barrelIcons(barrelId, barrel?.code ?? "");
  if (!barrel || icons.size === 0) return null;

  const above = reach(barrelId, (id) => {
    const info = graph.getModuleInfo(id);
    return info ? [...info.importers, ...info.dynamicImporters] : [];
  });
  const entries = [...above].filter((id) => graph.getModuleInfo(id)?.isEntry);
  if (entries.length === 0) return null;

  const readers = new Set<string>();
  for (const entry of entries) {
    const reached = reach(entry, (id) => {
      const info = ADMIN_ROUTE_RE.test(id) ? null : graph.getModuleInfo(id);
      return info ? [...info.importedIds, ...info.dynamicallyImportedIds] : [];
    });
    for (const id of reached) if (!ADMIN_ROUTE_RE.test(id)) readers.add(id);
  }

  const used = new Set<string>();
  for (const id of [...barrel.importers, ...barrel.dynamicImporters]) {
    if (!readers.has(id)) continue;
    const code = graph.getModuleInfo(id)?.code;
    if (code == null || WHOLE_BARREL_RE.test(code)) return null;
    for (const [, list = ""] of code.matchAll(NAMED_RE)) {
      for (const name of names(list, 0)) {
        const icon = icons.get(name);
        if (icon) used.add(icon);
      }
    }
  }
  return used;
}

const CACHE = new WeakMap<ModuleGraph, ReadonlySet<string> | null>();

/** Czy ikona o danym id nie jest potrzebna żadnemu modułowi, który może pobrać czytelnik. */
export function isAdminOnlyIcon(id: string, graph: ModuleGraph): boolean {
  if (!/\/lucide-react\/dist\/esm\/icons\/[^/]+$/.test(id)) return false;
  let used = CACHE.get(graph);
  if (used === undefined) {
    const barrelId = graph.getModuleInfo(id)?.importers.find((from) => BARREL_RE.test(from));
    // Ikona bez barrela wśród importerów nie mówi nic o pozostałych - nie zapamiętuj.
    if (!barrelId) return false;
    used = readerIcons(graph, barrelId);
    CACHE.set(graph, used);
  }
  return used !== null && !used.has(id);
}
