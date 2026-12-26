// Regeneruje src/lib/icons/lucideIconNodes.generated.ts z zainstalowanej
// wersji lucide-react. Uruchom po każdym podbiciu lucide-react:
//   bun run scripts/gen-lucide-icon-nodes.mjs
//
// Dlaczego własny plik danych zamiast importów z pakietu: KAŻDA forma
// referencji do rejestru ikon (namespace-import barrela, deep-import
// icons/index.js, mapa dynamicIconImports) kończyła się umieszczeniem przez
// Rollupa wszystkich ~1690 modułów ikon w bundlu WEJŚCIOWYM (zmierzone -
// ~640 KB raw na każdej stronie). Czysty plik danych węzłów SVG nie ma tej
// właściwości. Aplikacja nie importuje go zresztą wprost: na końcu tego
// skryptu `generate-icon-chunks.mjs` tnie go na 4 porcje danych
// (src/lib/icons/chunks), które `lazyNamedIcon.ts` dociąga leniwie, po jednej
// na żądanie, oraz zapisuje sam katalog nazw (iconNames.generated.json).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isRetiredIconName } from "../src/lib/icons/retiredIconNames.ts";

const ICONS_DIR = "node_modules/lucide-react/dist/esm/icons";
const OUT = "src/lib/icons/lucideIconNodes.generated.ts";

const version = JSON.parse(readFileSync("node_modules/lucide-react/package.json", "utf8")).version;

const out = {};
const aliases = {};
const inlineAliases = {};
let failed = 0;
for (const fn of readdirSync(ICONS_DIR).sort()) {
  if ((!fn.endsWith(".js") && !fn.endsWith(".mjs")) || fn === "index.js" || fn === "index.mjs")
    continue;
  const name = fn.replace(/\.m?js$/, "");
  const src = readFileSync(join(ICONS_DIR, fn), "utf8");
  // lucide-react <1: `const __iconNode = [...]`; >=1: `const __iconData = { name, size, node: [...] }`.
  const m =
    /const __iconNode\S* = (\[[\s\S]*?\]);\n/.exec(src) ??
    /const __iconData\S* = \{[\s\S]*?\n  node: (\[[\s\S]*?\n  \]|\[[^\n]*\])(?:,\n  aliases: (\[[^\n]*\]))?\n\};\n/.exec(
      src,
    );
  if (!m) {
    // Pliki-aliasy re-eksportują kanoniczną ikonę: zapisz mapowanie nazw.
    const alias = /export \{ default(?: as \w+)? \} from '\.\/([a-z0-9-]+)\.m?js'/.exec(src);
    if (alias) aliases[name] = alias[1];
    else failed++;
    continue;
  }
  // Węzły to czysty JSON po zacytowaniu kluczy atrybutów.
  const arr = m[1].replace(/([,{[]\s*)([a-zA-Z][a-zA-Z0-9-]*)\s*:/g, '$1"$2":');
  try {
    out[name] = JSON.parse(arr);
  } catch {
    failed++;
    continue;
  }
  // lucide-react >=1 trzyma część starych nazw tylko w `aliases` danych ikony
  // (bez osobnego pliku); zachowujemy je, żeby nazwy zapisane w treściach CMS
  // nadal wskazywały tę samą ikonę.
  if (m[2]) {
    for (const alias of JSON.parse(m[2])) inlineAliases[alias] = name;
  }
}

// Lucide 1.x usunął ikony marek; treści CMS nadal używają tych nazw, więc
// katalog dostaje te same glify co `src/lib/icons/brandIcons.ts`.
const { BRAND_ICON_NODES, LEGACY_BRAND_ICON_NODES } =
  await import("../src/lib/icons/brandIconNodes.mjs");
for (const [name, node] of Object.entries({ ...BRAND_ICON_NODES, ...LEGACY_BRAND_ICON_NODES })) {
  if (!out[name]) out[name] = node;
}

for (const [alias, target] of Object.entries(inlineAliases)) {
  if (!out[alias] && !aliases[alias]) aliases[alias] = target;
}

// Ikony wycofane z serwisu nie wracają przy podbiciu lucide-react.
for (const catalogue of [out, aliases]) {
  for (const name of Object.keys(catalogue)) if (isRetiredIconName(name)) delete catalogue[name];
}

const names = Object.keys(out);
if (names.length < 1000) {
  console.error(`✗ Podejrzanie mało ikon (${names.length}) - zmienił się format dist lucide?`);
  process.exit(1);
}

const header = `// WYGENEROWANE przez scripts/gen-lucide-icon-nodes.mjs z lucide-react v${version}.
// Nie edytować ręcznie; po podbiciu lucide-react uruchom generator ponownie.
// Dane węzłów SVG wszystkich ikon - celowo BEZ importów z rejestru pakietu
// (patrz komentarz w generatorze; przeglądarka dostaje porcje z lib/icons/chunks).
/* eslint-disable */
import type { IconNode } from "lucide-react";

export const LUCIDE_ICON_NODES: Record<string, IconNode> = `;

writeFileSync(
  OUT,
  header +
    JSON.stringify(out) +
    " as unknown as Record<string, IconNode>;\n\n" +
    "/** Nazwy-aliasy (stare/alternatywne) -> kanoniczna nazwa ikony. */\n" +
    "export const LUCIDE_ICON_ALIASES: Record<string, string> = " +
    JSON.stringify(aliases) +
    ";\n",
);
console.log(
  `✓ ${OUT}: ${names.length} ikon + ${Object.keys(aliases).length} aliasów (pominięto ${failed}), lucide-react v${version}`,
);

// Keep the public per-bucket registry aligned with the editor catalogue.
await import("./generate-icon-chunks.mjs");
