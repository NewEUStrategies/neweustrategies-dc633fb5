// Przyciski i pola: 6 px zaokrąglenia i jedna wspólna wysokość (reguła z AGENTS.md).
//
// Motyw narzucał kiedyś wysokość pól regułą poza warstwami CSS. Wygrywała z klasą
// pola, a przycisk obok miał własny wymiar: 35 px stało przy 44 px, ikona poza osią.
import { globSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { themeOptionsStyleCss } from "@/components/theme/css/themeOptionsCss";
import { buttonVariants } from "@/components/ui/button";
import { parseCssRules } from "@/test/cssRules";

type Tag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
interface Row {
  at: string;
  fields: string[];
  buttons: string[];
}

const FIELD =
  /^<(?:Input|SelectTrigger|PlatformSelect|DateInput|TimeInput|select|input(?![^>]*type="(?:checkbox|radio|range|color|file|hidden)"))[\s/>]/;
const OWN_HEIGHT = /(?<![\w:-])(?:h|size)-(?:\d|\[\d)/;
const RADIUS = /(?<![\w:-])rounded(?:-[\w[\]]+)?(?![\w-])/g;
/** Wysokość pola w klasie jest tu zamierzona. */
const OWN_HEIGHT_ALLOWED = /components\/(?:chat|events\/scanner)\/|ContactFormView\.tsx:/;

const tags: { at: string; tag: string }[] = [];
const rows: Row[] = [];
for (const file of globSync("src/{components,routes,lib}/**/*.tsx")) {
  const text = readFileSync(file, "utf8");
  if (
    /__tests__|\.test\./.test(file) ||
    !/<(?:Button|Input|input|SelectTrigger|DateInput|TimeInput)\b/.test(text)
  )
    continue;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const where = (node: ts.Node) =>
    `${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`;
  const opening = (node: ts.Node): Tag | undefined =>
    ts.isJsxElement(node)
      ? node.openingElement
      : ts.isJsxSelfClosingElement(node)
        ? node
        : undefined;
  /** Elementy leżące wprost w rzędzie, także za warunkiem i w pętli. */
  const items = (row: ts.JsxElement): ts.Node[] => {
    const found: ts.Node[] = [];
    const walk = (node: ts.Node) => {
      if (opening(node)) found.push(node);
      else ts.forEachChild(node, walk);
    };
    row.children.forEach(walk);
    return found;
  };
  const fieldsIn = (node: ts.Node, depth: number): string[] => {
    const own = opening(node)?.getText(source);
    if (own && FIELD.test(own)) return [own];
    return ts.isJsxElement(node) && depth > 0
      ? items(node).flatMap((child) => fieldsIn(child, depth - 1))
      : [];
  };
  const visit = (node: ts.Node) => {
    const own = opening(node);
    if (own) tags.push({ at: where(node), tag: own.getText(source) });
    if (ts.isJsxElement(node)) {
      const layout = /className="([^"]*)"/.exec(node.openingElement.getText(source))?.[1] ?? "";
      if (/(?<![\w:-])flex(?![\w-])/.test(layout) && !/(?<![\w:-])flex-col/.test(layout)) {
        const children = items(node);
        rows.push({
          at: where(node),
          fields: children.flatMap((child) => fieldsIn(child, 2)),
          buttons: children
            .map((child) => opening(child)?.getText(source) ?? "")
            .filter((tag) => /^<Button[\s/>]/.test(tag)),
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
const short = (tag: string) => tag.replace(/\s+/g, " ").slice(0, 160);

describe("przyciski i pola", () => {
  it("motyw podaje wysokość pola jako wymiar, a nie jako regułę mocniejszą od klasy", () => {
    const theme = parseCssRules(themeOptionsStyleCss({ text_fields: { height: 48 } }));
    expect(theme.some((rule) => rule.declarations.get("--to-input-height") === "48px")).toBe(true);
    expect(
      theme.filter(
        ({ selectors, declarations }) =>
          /input|select/.test(selectors.join()) &&
          (declarations.has("height") || declarations.has("min-height")),
      ),
    ).toEqual([]);

    const page = parseCssRules(readFileSync("src/styles.css", "utf8"));
    const token = page.filter((rule) => rule.declarations.has("--form-field-height"));
    expect(token.map((rule) => rule.declarations.get("--form-field-height"))).toEqual([
      "var(--to-input-height, 35px)",
      "max(44px, var(--to-input-height, 35px))",
    ]);
    const base = page.find(
      ({ selectors, declarations }) =>
        selectors.includes(":where(select)") && declarations.has("height"),
    );
    expect(base?.context).toEqual(["@layer components"]);
  });

  it("przycisk ma jedno zaokrąglenie 6 px, a domyślny i z ikoną także wysokość pola", () => {
    for (const size of ["default", "sm", "lg", "icon"] as const)
      expect(buttonVariants({ size }).match(RADIUS)).toEqual(["rounded-[6px]"]);
    for (const size of ["default", "icon"] as const)
      expect(buttonVariants({ size }).split(" ")).toContain("h-(--form-field-height)");
  });

  it("żaden przycisk z atomu nie zmienia zaokrąglenia na inne niż 6 px", () => {
    const buttons = tags.filter(({ tag }) => /^<Button[\s/>]|cms-button/.test(tag));
    expect(buttons.length).toBeGreaterThan(1500);
    // `rounded-lg` to także 6 px, 4 px ma segment w ramce 6 px, a 0 przycisk doklejony do pola.
    const other = buttons.filter(({ tag }) =>
      (tag.match(RADIUS) ?? []).some((name) => !/-(?:\[6px\]|lg|\[4px\]|none)$/.test(name)),
    );
    expect(other.map(({ at, tag }) => `${at} ${short(tag)}`)).toEqual([]);
  });

  it("miejsce na ikonę i flagę w polu idzie zmienną, bo własny odstęp przegrywa z motywem", () => {
    const rules = parseCssRules(readFileSync("src/styles.css", "utf8"));
    const forced = rules.filter(({ selectors, declarations }) => {
      const gap = declarations.get("padding-inline") ?? declarations.get("padding") ?? "";
      return gap.includes("!important") && selectors.some((s) => s.startsWith(".input-group >"));
    });
    expect(forced.map(({ declarations }) => declarations.get("padding-inline"))).toEqual([
      "var(--field-start, 0.9rem) var(--field-end, 0.9rem) !important",
    ]);
    // Etykieta leżąca w polu kończy się tam, gdzie tekst.
    const label = rules.find(
      ({ selectors, declarations }) =>
        selectors.includes(".input-group > .user-label") && declarations.has("max-width"),
    );
    expect(label?.declarations.get("max-width")).toContain("var(--field-end");
  });

  it("pole nie ma własnej wysokości, a przycisk w jego rzędzie nie odstaje", () => {
    // Klasa pola daty i godziny trafia na opakowanie, więc wysokość przesuwa samą ikonę.
    const fields = tags.filter(
      ({ tag }) => /^<(?:Input|input|DateInput|TimeInput)[\s/>]/.test(tag) && FIELD.test(tag),
    );
    expect(fields.length).toBeGreaterThan(500);
    const classes = (tag: string) => /className=(?:"[^"]*"|\{[\s\S]*?\}(?=\s|\/|>))/.exec(tag)?.[0];
    const own = fields.filter(
      ({ at, tag }) => !OWN_HEIGHT_ALLOWED.test(at) && OWN_HEIGHT.test(classes(tag) ?? ""),
    );
    expect(own.map(({ at, tag }) => `${at} ${short(tag)}`)).toEqual([]);

    const mixed = rows.filter(
      (row) => row.fields.length && row.buttons.length && !OWN_HEIGHT_ALLOWED.test(row.at),
    );
    expect(mixed.length).toBeGreaterThan(80);
    const uneven = mixed.flatMap(({ at, buttons }) =>
      buttons
        .filter((tag) => /size="(?:sm|lg)"/.test(tag) || OWN_HEIGHT.test(classes(tag) ?? ""))
        .map((tag) => `${at} ${short(tag)}`),
    );
    expect(uneven).toEqual([]);
  });
});
