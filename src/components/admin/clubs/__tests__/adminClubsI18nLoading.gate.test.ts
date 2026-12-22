// @vitest-environment node
//
// KAŻDY EKRAN KLUBÓW MA SWOJE TEKSTY W SŁOWNIKU, KTÓRY SAM ŁADUJE.
//
// Klucze `club.*` i `adminClubs.*` mieszkają w dwóch plikach: `i18n-club.ts`
// pobiera każda strona klubu, `i18n-clubs-admin.ts` tylko panel. Klucz
// przeniesiony do złego pliku jest dla pozostałych bramek niewidzialny:
//   * parytet porównuje PL z EN, a klucz jest w obu językach;
//   * `i18nKeyDrift` scala WSZYSTKIE nakładki naraz, więc klucz znajduje.
// Czytelnik widzi wtedy goły klucz, a CI jest zielone. Ten test liczy to, co
// liczy przeglądarka: trasa (i każdy moduł doładowany przez `import()`) ma
// tylko te słowniki, które są w jej grafie importów.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// Sprawdzamy literały słowników i graf plików, nie zachowanie `t()`.
vi.mock("@/lib/i18n", () => ({ default: { addResourceBundle: () => undefined } }));

import { maskComments, scanKeyUsage } from "@/lib/ci/i18nKeyUsage";
import type { ResourceTree } from "@/lib/ci/i18nParity";
import { buildImportGraph } from "@/lib/ci/moduleImportGraph";
import { clubEn, clubPl } from "@/lib/i18n-club";
import { clubElementsEn, clubElementsPl } from "@/lib/i18n-club-elements";
import { clubGateEn, clubGatePl } from "@/lib/i18n-club-gate";
import { adminClubsEn, adminClubsPl } from "@/lib/i18n-clubs-admin";

const PUBLIC_DICTIONARY = "src/lib/i18n-club.ts";
const ADMIN_DICTIONARY = "src/lib/i18n-clubs-admin.ts";

const DICTIONARIES: Readonly<Record<string, { pl: ResourceTree; en: ResourceTree }>> = {
  [PUBLIC_DICTIONARY]: { pl: clubPl, en: clubEn },
  [ADMIN_DICTIONARY]: { pl: adminClubsPl, en: adminClubsEn },
  "src/lib/i18n-club-gate.ts": { pl: clubGatePl, en: clubGateEn },
  "src/lib/i18n-club-elements.ts": { pl: clubElementsPl, en: clubElementsEn },
};
const ROOTS = ["club", "adminClubs", "clubGate", "clubElements"] as const;

/**
 * Klucze `i18n-club.ts`, które dziś czyta tylko panel, a zostają przy
 * rodzeństwie czytanym publicznie: rozcięcie gałęzi oszczędza kilkadziesiąt
 * bajtów, a pierwszy publiczny `club.threadStatus.${status}` pokazałby klucz.
 */
const KEPT_WITH_SIBLINGS: readonly string[] = [
  "club.pinnedThread",
  "club.subscription.mute",
  "club.threadStatus.deleted",
  "club.threadStatus.dormant",
  "club.threadStatus.hidden",
  "club.threadStatus.open",
];

const PRODUCTION_SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const NOT_PRODUCTION = /(^|\/)(__tests__|test)\/|\.(test|spec|stories)\.|\.d\.ts$/;
const ADMIN_ROUTE = /^src\/routes\/admin[.\-_]/;

const files = (readdirSync("src", { recursive: true }) as string[])
  .map((entry) => `src/${entry.split("\\").join("/")}`)
  .filter((path) => PRODUCTION_SOURCE.test(path) && !NOT_PRODUCTION.test(path))
  .filter((path) => path !== "src/routeTree.gen.ts")
  .sort();
const sources = new Map(files.map((path) => [path, readFileSync(path, "utf8")]));

const staticEdges = new Map<string, string[]>();
const dynamicEdges = new Map<string, string[]>();
for (const edge of buildImportGraph(files, (path) => sources.get(path) as string)) {
  const edges = edge.dynamic ? dynamicEdges : staticEdges;
  edges.set(edge.from, [...(edges.get(edge.from) ?? []), edge.to]);
}

/** Ścieżki liści drzewa (`club.hub.sections.threads`); formy mnogie bez sufiksu. */
function leaves(tree: ResourceTree, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([name, value]) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? leaves(value as ResourceTree, `${prefix}${name}.`)
      : [`${prefix}${name}`.replace(/_(zero|one|two|few|many|other)$/, "")],
  );
}

const keysOf = new Map(
  Object.entries(DICTIONARIES).map(([path, { pl, en }]) => {
    const english = new Set(leaves(en));
    // Klucz liczy się dopiero, gdy ma tekst w OBU językach.
    return [path, new Set(leaves(pl).filter((key) => english.has(key)))] as const;
  }),
);
const allKeys = [...new Set([...keysOf.values()].flatMap((keys) => [...keys]))];

/** Klucz sklejany poza `t()`: `labelKey: `club.planTier.${tier}``. */
const TEMPLATE_REFERENCE = /`((?:club|adminClubs|clubGate|clubElements)\.[\w.]*)\$\{/g;

/**
 * Klucze słowników, których dotyka plik: wprost, przez gałąź albo początek
 * nazwy. `unknown` to zapisy, którym żaden słownik nie daje tekstu PL i EN.
 */
function keysRead(file: string): { keys: string[]; unknown: string[] } {
  const source = sources.get(file) as string;
  const keys = new Set<string>();
  const unknown: string[] = [];
  const collect = (key: string, start: string): void => {
    const hit = allKeys.filter((known) => known === key || known.startsWith(start));
    for (const known of hit) keys.add(known);
    if (hit.length === 0) unknown.push(`${file}: ${key}`);
  };
  for (const { key, kind } of scanKeyUsage(file, source, { referencePrefixes: ROOTS })) {
    if (!ROOTS.some((root) => key.startsWith(`${root}.`))) continue;
    collect(key, kind === "partial" ? key : `${key}.`);
  }
  for (const [, head] of maskComments(source).matchAll(TEMPLATE_REFERENCE)) collect(head, head);
  return { keys: [...keys], unknown };
}

const readers = new Map(
  files
    .filter((path) => !(path in DICTIONARIES) && !path.startsWith("src/lib/ci/"))
    .filter((path) =>
      /["'`](club|adminClubs|clubGate|clubElements)\./.test(sources.get(path) ?? ""),
    )
    .map((path) => [path, keysRead(path)] as const),
);

function reach(start: readonly string[], graphs: readonly Map<string, string[]>[]): Set<string> {
  const seen = new Set(start);
  const queue = [...start];
  for (let from = queue.pop(); from !== undefined; from = queue.pop()) {
    for (const graph of graphs) {
      for (const to of graph.get(from) ?? []) {
        if (seen.has(to) || ADMIN_ROUTE.test(to)) continue;
        seen.add(to);
        queue.push(to);
      }
    }
  }
  return seen;
}

const closures = new Map<string, Set<string>>();
function staticClosure(entry: string): Set<string> {
  const known = closures.get(entry) ?? reach([entry], [staticEdges]);
  closures.set(entry, known);
  return known;
}

/** Klucze trasy (i modułów doładowywanych z niej), których nie ma w załadowanych słownikach. */
function missingOnScreen(route: string): string[] {
  const missing = new Set<string>();
  const done = new Set<string>();
  const visit = (entry: string, inherited: readonly string[]): void => {
    const closure = staticClosure(entry);
    const loaded = [...new Set([...inherited, ...[...closure].filter((path) => keysOf.has(path))])];
    const state = `${entry}|${loaded.sort().join()}`;
    if (done.has(state)) return;
    done.add(state);
    for (const path of closure) {
      for (const key of readers.get(path)?.keys ?? []) {
        if (!loaded.some((dictionary) => keysOf.get(dictionary)?.has(key))) {
          missing.add(`${key} <- ${path}${entry === route ? "" : ` (import() ${entry})`}`);
        }
      }
      for (const lazy of dynamicEdges.get(path) ?? []) visit(lazy, loaded);
    }
  };
  visit(route, []);
  return [...missing].sort();
}

const routes = files.filter((path) => path.startsWith("src/routes/") && path.endsWith(".tsx"));
const adminClubRoutes = routes.filter((path) =>
  path.startsWith("src/routes/admin.community.clubs."),
);
const publicRoutes = routes.filter((path) => !ADMIN_ROUTE.test(path));

describe("ekrany klubów mają teksty w słownikach, które same ładują", () => {
  it("skan widzi ekrany, klucze i oba słowniki (kanarek zasięgu)", () => {
    expect(adminClubRoutes.length).toBeGreaterThanOrEqual(6);
    expect(
      publicRoutes.filter((path) => path.startsWith("src/routes/club.")).length,
    ).toBeGreaterThan(15);
    expect(readers.size).toBeGreaterThan(150);
    // Po jednym pliku na sposób zapisu: gałąź w `t()`, klucz sklejany poza `t()`, błąd z bazy.
    expect(readers.get("src/components/admin/clubs/atoms/ClubBadges.tsx")?.keys).toEqual(
      expect.arrayContaining(["club.status.draft", "club.memberStatus.banned"]),
    );
    expect(readers.get("src/lib/clubs/adminClubInvites.ts")?.keys).toEqual(
      expect.arrayContaining(["adminClubs.invitations.statusName.failed"]),
    );
    expect(readers.get("src/components/clubs/molecules/ClubProposeDialog.tsx")?.keys).toEqual(
      expect.arrayContaining(["adminClubs.create.error.quota"]),
    );
  });

  it("każdy klucz zapisany w kodzie ma tekst PL i EN", () => {
    expect([...readers.values()].flatMap((reader) => reader.unknown)).toEqual([]);
  });

  it.each(adminClubRoutes)("panel: %s", (route) => {
    expect(missingOnScreen(route)).toEqual([]);
  });

  it("strony publiczne nie czytają klucza ze słownika panelu ani z niezaładowanego", () => {
    const broken = publicRoutes
      .map((route) => [route, missingOnScreen(route)] as const)
      .filter(([, missing]) => missing.length > 0);
    expect(Object.fromEntries(broken)).toEqual({});
  });

  it("komponent panelu z kluczem słownika panelu sam woła ensureAdminClubsI18n()", () => {
    const panelOnly = new Set(
      [...(keysOf.get(ADMIN_DICTIONARY) ?? [])].filter(
        (key) => !keysOf.get(PUBLIC_DICTIONARY)?.has(key),
      ),
    );
    const silent = [...readers]
      .filter(([path]) => path.endsWith(".tsx"))
      .filter(([, { keys }]) => keys.some((key) => panelOnly.has(key)))
      .filter(([path]) => !/^\s*ensureAdminClubsI18n\(\);/m.test(sources.get(path) as string))
      .map(([path]) => path);
    expect(silent).toEqual([]);
  });

  it("słownik publiczny nie wozi kluczy, których nie czyta żadna publiczna strona", () => {
    const reachable = reach(["src/router.tsx", ...publicRoutes], [staticEdges, dynamicEdges]);
    const read = new Set(
      [...readers].flatMap(([path, { keys }]) => (reachable.has(path) ? keys : [])),
    );
    const unread = [...(keysOf.get(PUBLIC_DICTIONARY) ?? [])].filter((key) => !read.has(key));
    expect(unread.sort()).toEqual(KEPT_WITH_SIBLINGS);
  });
});
