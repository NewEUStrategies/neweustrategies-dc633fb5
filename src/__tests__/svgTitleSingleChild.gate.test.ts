// `<title>` w JSX musi mieć JEDNO dziecko (napis albo jedno wyrażenie).
//
// Tekst przeplatany wyrażeniami (`{a} → {b}`) to dla Reacta tablica dzieci,
// a tablicę w `<title>` serwer wypisuje jako pusty znacznik. Przeglądarka
// rysuje pełny napis, więc hydratacja odrzuca gotowy HTML całego fragmentu.
// Tak działały wykres przepływów i sieć powiązań.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx") && !file.includes("__tests__") && !/\.test\./.test(file))
  .map((file) => ({ file: join("src", file), text: readFileSync(join("src", file), "utf8") }))
  .filter(({ text }) => text.includes("<title"));

/** Wiersze `<title>` z więcej niż jednym dzieckiem, które coś rysuje. */
function mixedTitles(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === "title") {
      const drawn = node.children.filter(
        (child) =>
          !(ts.isJsxText(child) && child.containsOnlyTriviaWhiteSpaces) &&
          !(ts.isJsxExpression(child) && !child.expression),
      );
      if (drawn.length > 1) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        found.push(`${file}:${line + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("podpowiedzi <title> w rysunkach SVG", () => {
  it("wykrywa tekst przeplatany wyrażeniami, a pojedynczy napis przepuszcza", () => {
    expect(mixedTitles("a.tsx", "const a = <title>{x} → {y}</title>;")).toEqual(["a.tsx:1"]);
    expect(mixedTitles("a.tsx", "const a = <title>{`${x} → ${y}`}</title>;")).toEqual([]);
    expect(mixedTitles("a.tsx", "const a = <title>Napis</title>;")).toEqual([]);
  });

  it("każdy <title> w kodzie produkcyjnym ma jedno dziecko", () => {
    expect(sources.length).toBeGreaterThan(5);
    expect(sources.flatMap(({ file, text }) => mixedTitles(file, text))).toEqual([]);
  });
});
