// Zdanie albo słowa odszukane w drzewie DOM: na kanwie edytora (żeby je pokazać)
// i w rozebranym HTML-u pola (żeby je zmienić).
//
// Analiza zna tekst po sklejeniu znaczników i białych znaków, a w dokumencie to
// samo zdanie bywa pocięte pogrubieniem, linkiem i twardą spacją. Dlatego
// szukamy w tekście sklejonym tak samo, a wynik wraca jako `Range`.

const BLOCK = "p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th, dt, dd, figcaption, summary, div";
const INVISIBLE = /[\u00ad\u200b-\u200d\ufeff]/;
const SPACE = /[\s\u00a0]/;

interface Options {
  /** Selektor miejsc, których nie przeszukujemy (np. istniejące linki). */
  skip?: string;
}

/** Pierwsze wystąpienie tekstu; wielkość liter ma znaczenie tylko przy wyborze lepszego trafienia. */
export function findText(
  root: ParentNode & Node,
  text: string,
  { skip }: Options = {},
): Range | null {
  const needle = squash(text.replace(/…$/, ""));
  const doc = root.ownerDocument;
  if (!needle || !doc) return null;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const at: Array<[node: Text, offset: number]> = [];
  let flat = "";
  let block: Element | null = null;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    // Tekst pozycji listy nie ma nad sobą żadnego elementu.
    if (parent?.closest("script, style, template, textarea")) continue;
    const barred = skip !== undefined && !!parent?.closest(skip);
    const own = parent?.closest(BLOCK) ?? null;
    if ((own !== block || barred) && flat && !flat.endsWith(" ")) {
      // Znak spoza tekstu przerywa dopasowanie przez pominięte miejsce.
      flat += barred ? "\u0000" : " ";
      at.push([node, 0]);
    }
    block = own;
    if (barred) continue;
    for (let i = 0; i < node.data.length; i++) {
      const char = node.data[i];
      if (INVISIBLE.test(char)) continue;
      const space = SPACE.test(char);
      if (space && (flat === "" || flat.endsWith(" "))) continue;
      flat += space ? " " : char;
      at.push([node, i]);
    }
  }
  const exact = flat.indexOf(needle);
  const start = exact >= 0 ? exact : flat.toLowerCase().indexOf(needle.toLowerCase());
  if (start < 0) return null;
  const [from, to] = [at[start], at[start + needle.length - 1]];
  const range = doc.createRange();
  range.setStart(from[0], from[1]);
  range.setEnd(to[0], to[1] + 1);
  return range;
}

const squash = (text: string): string => {
  let out = "";
  for (const char of text) {
    if (INVISIBLE.test(char)) continue;
    if (!SPACE.test(char)) out += char;
    else if (out && !out.endsWith(" ")) out += " ";
  }
  return out.trimEnd();
};

/** Czy zakres mieści się w jednym akapicie - tylko taki wolno zmieniać. */
export function withinOneBlock(range: Range): boolean {
  const blockOf = (node: Node): Element | null =>
    (node as Text).parentElement?.closest(BLOCK) ?? null;
  return blockOf(range.startContainer) === blockOf(range.endContainer);
}
