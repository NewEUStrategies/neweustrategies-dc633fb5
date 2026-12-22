// @vitest-environment node
//
// STRONY KLUBÓW NIE POBIERAJĄ KODU PANELU.
//
// Moduł trafia do paczki w całości: jedna funkcja importowana przez stronę
// publiczną ściąga do przeglądarki czytelnika wszystkie pozostałe z tego pliku.
// Dlatego RPC i hooki panelu mają osobne moduły (`admin*`, `useClubAdmin*`),
// a ten test pilnuje, że żadna publiczna trasa do nich nie dochodzi.
//
// Bariera `useClubs.ts` re-eksportuje obie strony. Bundler bierze z niej tylko
// użyte nazwy, więc test rozwija ją tak samo: po nazwie do modułu z hookiem.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildImportGraph } from "@/lib/ci/moduleImportGraph";

const BARREL = "src/lib/clubs/useClubs.ts";
const PANEL_MODULE = /^src\/lib\/clubs\/(admin[A-Z]|useClubAdmin)\w*\.ts$/;
const ADMIN_ROUTE = /^src\/routes\/admin[.\-_]/;

const files = (readdirSync("src", { recursive: true }) as string[])
  .map((entry) => `src/${entry.split("\\").join("/")}`)
  .filter((path) => /\.(ts|tsx)$/.test(path) && path !== "src/routeTree.gen.ts")
  .filter((path) => !/(^|\/)(__tests__|test)\/|\.(test|spec|stories)\.|\.d\.ts$/.test(path));
const sources = new Map(files.map((path) => [path, readFileSync(path, "utf8")]));

const names = (list: string): string[] =>
  list
    .split(",")
    .map((name) => name.trim().split(/\s+as\s+/)[0])
    .filter((name) => name !== "" && !name.startsWith("type "));

/** Hook z bariery -> moduł domenowy, w którym naprawdę mieszka. */
const barrelHooks = new Map(
  [...(sources.get(BARREL) as string).matchAll(/^export \{([^}]*)\} from "\.\/(\w+)";/gm)].flatMap(
    ([, list, module]) => names(list).map((name) => [name, `src/lib/clubs/${module}.ts`] as const),
  ),
);

const edges = new Map<string, string[]>();
const connect = (from: string, to: string) => edges.set(from, [...(edges.get(from) ?? []), to]);
for (const { from, to } of buildImportGraph(files, (path) => sources.get(path) as string)) {
  if (from !== BARREL) connect(from, to);
}
const BARREL_IMPORT = /^import \{([^}]*)\} from "(?:@\/lib\/clubs|\.)\/useClubs";/gm;
for (const [path, source] of sources) {
  for (const [, list] of source.matchAll(BARREL_IMPORT)) {
    for (const name of names(list)) connect(path, barrelHooks.get(name) ?? BARREL);
  }
}

/** Moduł osiągalny ze stron publicznych -> plik, który go importuje. */
const publicFiles = new Map<string, string>();
const queue = [
  "src/router.tsx",
  ...files.filter((path) => path.startsWith("src/routes/") && !ADMIN_ROUTE.test(path)),
];
for (const root of queue) publicFiles.set(root, root);
for (let from = queue.pop(); from !== undefined; from = queue.pop()) {
  for (const to of edges.get(from) ?? []) {
    if (publicFiles.has(to) || ADMIN_ROUTE.test(to)) continue;
    publicFiles.set(to, from);
    queue.push(to);
  }
}

describe("kod panelu klubów zostaje w panelu", () => {
  it("skan widzi moduły panelu, barierę i strony klubów (kanarek zasięgu)", () => {
    expect(files.filter((path) => PANEL_MODULE.test(path)).length).toBeGreaterThan(15);
    expect(barrelHooks.size).toBeGreaterThan(60);
    expect(publicFiles.has("src/lib/clubs/api.ts")).toBe(true);
    expect(publicFiles.has("src/components/clubs/organisms/ClubHub.tsx")).toBe(true);
  });

  it("żaden moduł panelu nie jest osiągalny ze strony publicznej", () => {
    const leaked = [...publicFiles]
      .filter(([path]) => PANEL_MODULE.test(path))
      .map(([path, importer]) => `${path} <- ${importer}`);
    expect(leaked).toEqual([]);
  });
});
