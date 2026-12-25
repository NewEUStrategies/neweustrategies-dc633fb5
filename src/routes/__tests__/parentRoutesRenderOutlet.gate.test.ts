// @vitest-environment node
//
// Bramka: trasa, która ma dzieci w wygenerowanym drzewie, musi oddać im miejsce przez `<Outlet/>`.
//
// PO CO. W TanStack Router plik `x.$id.tsx` jest DZIECKIEM `x.tsx`. Gdy `x.tsx` renderuje samą
// listę bez `<Outlet/>`, kliknięcie zmienia adres, a na ekranie zostaje lista - bez błędu
// w konsoli, w typach ani w budowaniu. Tak nie działały „Nowa organizacja" i „Zarządzaj"
// w `/admin/organizations`, sesja `/qa/<slug>` i `/network/mutual/<id>`: ich testy montowały
// dziecko jako trasę samodzielną, więc były zielone.
//
// NAPRAWA, gdy test obleje: albo wyjmij dziecko spod rodzica (`x_.$id.tsx`, wzór
// `admin.events_.$eventId.tsx`), albo zamień rodzica w układ z `<Outlet/>` i przenieś jego treść
// do `x.index.tsx` (wzór `admin.seo.tsx`).
//
// i18n: brak treści dla użytkownika - narzędzie CI.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const SRC = resolve(ROOT, "src");
const ROUTES = resolve(SRC, "routes");

const IMPORT_RE = /^import \{ Route as (\w+)Import \} from '\.\/routes\/([^']+)'/gm;
const UPDATE_RE = /^const (\w+) =\s+(\w+)Import\.update\(\{[^]*?getParentRoute: \(\) => (\w+),/gm;

/** Rodzic -> dzieci (ścieżki plików względem `src/routes`), z wygenerowanego drzewa tras. */
function childrenByParent(tree: string): Map<string, string[]> {
  const fileOf = new Map([...tree.matchAll(IMPORT_RE)].map((m) => [m[1], m[2]]));
  const out = new Map<string, string[]>();
  for (const [, , importName, parentConst] of tree.matchAll(UPDATE_RE)) {
    const child = fileOf.get(importName);
    // Dzieci korzenia pomijamy: `rootRouteImport` nie jest stałą `...Route` z drzewa,
    // a `__root.tsx` bez `<Outlet/>` wywróciłby cały serwis.
    const parent = fileOf.get(parentConst);
    if (child === undefined || parent === undefined) continue;
    out.set(parent, [...(out.get(parent) ?? []), child]);
  }
  return out;
}

function moduleFile(base: string): string | null {
  return (
    [base, `${base}.tsx`, `${base}.ts`, `${base}/index.tsx`, `${base}/index.ts`].find(
      (candidate) => /\.tsx?$/.test(candidate) && existsSync(candidate),
    ) ?? null
  );
}

function resolveImport(specifier: string, from: string): string | null {
  if (specifier.startsWith("@/")) return moduleFile(resolve(SRC, specifier.slice(2)));
  if (specifier.startsWith(".")) return moduleFile(resolve(dirname(from), specifier));
  return null;
}

interface ModuleInfo {
  readonly file: string;
  /** Deklaracje najwyższego poziomu: nazwa -> węzeł. */
  readonly locals: ReadonlyMap<string, ts.Node>;
  /** Nazwa lokalna -> specyfikator i nazwa eksportu. */
  readonly imports: ReadonlyMap<string, { readonly from: string; readonly name: string }>;
  readonly source: ts.SourceFile;
}

const moduleCache = new Map<string, ModuleInfo>();

function parseModule(file: string, text = readFileSync(file, "utf8")): ModuleInfo {
  const cached = moduleCache.get(file);
  if (cached) return cached;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const locals = new Map<string, ts.Node>();
  const imports = new Map<string, { from: string; name: string }>();
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const from = statement.moduleSpecifier.text;
      const clause = statement.importClause;
      if (clause?.name) imports.set(clause.name.text, { from, name: "default" });
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const element of clause.namedBindings.elements) {
          imports.set(element.name.text, {
            from,
            name: (element.propertyName ?? element.name).text,
          });
        }
      }
    } else if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) {
      if (statement.name) locals.set(statement.name.text, statement);
      if (statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) {
        locals.set("default", statement);
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) locals.set(declaration.name.text, declaration);
      }
    } else if (ts.isExportAssignment(statement)) {
      locals.set("default", statement.expression);
    }
  }
  const info: ModuleInfo = { file, locals, imports, source };
  moduleCache.set(file, info);
  return info;
}

/**
 * Czy węzeł albo cokolwiek, czego używa (funkcje z tego pliku, komponenty z `@/...`, także za
 * `lazy(() => import(...))`), sięga po `Outlet` z routera.
 */
function reachesOutlet(info: ModuleInfo, node: ts.Node, seen: Set<ts.Node>): boolean {
  if (seen.has(node)) return false;
  seen.add(node);
  let found = false;
  const enterModule = (specifier: string, name: string): void => {
    const file = resolveImport(specifier, info.file);
    if (file === null) return;
    const target = parseModule(file);
    const declaration = target.locals.get(name);
    if (declaration && reachesOutlet(target, declaration, seen)) found = true;
  };
  const visit = (current: ts.Node): void => {
    if (found) return;
    if (ts.isIdentifier(current)) {
      const imported = info.imports.get(current.text);
      if (imported) {
        if (imported.name === "Outlet" && imported.from === "@tanstack/react-router") found = true;
        else enterModule(imported.from, imported.name);
      } else {
        const local = info.locals.get(current.text);
        if (local && reachesOutlet(info, local, seen)) found = true;
      }
    }
    if (
      ts.isCallExpression(current) &&
      current.expression.kind === ts.SyntaxKind.ImportKeyword &&
      current.arguments[0] &&
      ts.isStringLiteral(current.arguments[0])
    ) {
      const file = resolveImport(current.arguments[0].text, info.file);
      if (file !== null) {
        const target = parseModule(file);
        for (const declaration of target.locals.values()) {
          if (reachesOutlet(target, declaration, seen)) found = true;
        }
      }
    }
    ts.forEachChild(current, visit);
  };
  visit(node);
  return found;
}

/** Węzeł opcji `name` z `createFileRoute(...)({...})`; `null`, gdy opcji nie ma. */
function routeOption(info: ModuleInfo, name: string): ts.Node | null {
  let found: ts.Node | null = null;
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isCallExpression(node.expression) &&
      node.expression.expression.getText(info.source) === "createFileRoute"
    ) {
      const options = node.arguments[0];
      if (options && ts.isObjectLiteralExpression(options)) {
        for (const property of options.properties) {
          if (property.name?.getText(info.source) !== name) continue;
          found = ts.isPropertyAssignment(property) ? property.initializer : property;
        }
      }
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(info.source);
  return found;
}

/** Bez `component` router sam renderuje `<Outlet/>`, więc taki rodzic jest poprawny. */
function hidesChildren(info: ModuleInfo): boolean {
  const component = routeOption(info, "component");
  return component !== null && !reachesOutlet(info, component, new Set());
}

/** Trasa maszynowa (`server.handlers`, np. RSS) odpowiada przed renderem i nie potrzebuje rodzica. */
function isRendered(info: ModuleInfo): boolean {
  return routeOption(info, "component") !== null || routeOption(info, "server") === null;
}

describe("rodzic trasy oddaje miejsce dzieciom przez <Outlet/>", () => {
  const tree = readFileSync(resolve(SRC, "routeTree.gen.ts"), "utf8");
  const families = childrenByParent(tree);
  const routeModule = (route: string): ModuleInfo => {
    const file = moduleFile(resolve(ROUTES, route));
    if (file === null) throw new Error(`Brak pliku trasy: ${route}`);
    return parseModule(file);
  };

  it("drzewo jest czytane w całości", () => {
    // Każdy import trasy poza korzeniem ma swoją deklarację - inaczej wzorzec coś przeoczył.
    expect([...tree.matchAll(UPDATE_RE)]).toHaveLength([...tree.matchAll(IMPORT_RE)].length - 1);
    expect(families.get("admin.seo")).toContain("admin.seo.search-console");
  });

  it("żadna trasa z dziećmi nie zasłania ich własnym widokiem", () => {
    const offenders = [...families]
      .map(([parent, children]) => ({
        parent,
        children: children.filter((child) => isRendered(routeModule(child))),
      }))
      .filter(({ parent, children }) => children.length > 0 && hidesChildren(routeModule(parent)))
      .map(({ parent, children }) => `${parent}.tsx zasłania: ${children.join(", ")}`);
    expect(offenders).toEqual([]);
  });
});

describe("rozpoznawanie <Outlet/> (własny test przyrządu)", () => {
  const probe = (name: string, source: string): boolean =>
    hidesChildren(parseModule(resolve(ROUTES, `__probe_${name}.tsx`), source));

  it("widok bez miejsca na dziecko jest wykrywany, komentarz go nie ratuje", () => {
    expect(
      probe(
        "list",
        [
          'import { createFileRoute, Outlet } from "@tanstack/react-router";',
          'export const Route = createFileRoute("/x")({ component: ListPage });',
          "// <Outlet />",
          "function ListPage() { return <ul />; }",
          "function Unused() { return <Outlet />; }",
        ].join("\n"),
      ),
    ).toBe(true);
  });

  it("układ, układ przez funkcję pomocniczą i brak `component` przechodzą", () => {
    const head = 'import { createFileRoute, Outlet } from "@tanstack/react-router";\n';
    expect(
      probe(
        "layout",
        `${head}export const Route = createFileRoute("/x")({ component: L });\nfunction L() { return <Outlet />; }`,
      ),
    ).toBe(false);
    expect(
      probe(
        "nested",
        `${head}export const Route = createFileRoute("/x")({ component: L });\nfunction L() { return <Body />; }\nconst Body = () => <main><Outlet /></main>;`,
      ),
    ).toBe(false);
    expect(probe("bare", `${head}export const Route = createFileRoute("/x")({});`)).toBe(false);
  });
});
