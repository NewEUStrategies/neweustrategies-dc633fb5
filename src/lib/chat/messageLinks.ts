// Adresy w treści wiadomości: czysty podział tekstu na segmenty, bez HTML-a.
//
// Osobno od `splitInline` klubów, bo tam dokładny wynik steruje podglądami
// linków, a prywatna rozmowa podglądów nie pobiera.
//
// Sklejenie `text`/`raw` wszystkich segmentów odtwarza wejście 1:1.

export type MessageSegment =
  { kind: "text"; text: string } | { kind: "link"; href: string; raw: string };

// Znaki niewidoczne (`\p{Cc}\p{Cf}`, w tym sterujące kierunkiem pisma) oraz `\`
// kończą adres: pozwalałyby pokazać inny adres niż ten, który się otworzy.
// Emotka doklejona do adresu też go kończy, bo trafiłaby do nazwy domeny.
const CANDIDATE = /(?:https?:\/\/|www\.)[^\s<>"`\\\p{Cc}\p{Cf}\p{Extended_Pictographic}]+/giu;
const WORD_CHAR = /[\p{L}\p{N}_]/u;
/** Interpunkcja, która w zdaniu przylega do adresu, ale do niego nie należy. */
const TRAILING = new Set(".,;:!?…'\"„”“‚’‘«»‹›");
const OPENING: Readonly<Record<string, string>> = { ")": "(", "]": "[", "}": "{" };

function countOf(text: string, char: string): number {
  let count = 0;
  for (const c of text) if (c === char) count += 1;
  return count;
}

/** Zdejmuje z końca interpunkcję i nawiasy bez pary - `Unia_(UE)` zostaje cała. */
function trimTrailing(raw: string): string {
  // Nadmiar zamknięć liczony raz, więc koszt jest liniowy także dla `))))...`.
  const surplus = new Map<string, number>();
  for (const [close, open] of Object.entries(OPENING)) {
    surplus.set(close, countOf(raw, close) - countOf(raw, open));
  }
  let end = raw.length;
  while (end > 0) {
    const char = raw.charAt(end - 1);
    const extra = surplus.get(char) ?? 0;
    if (extra > 0) surplus.set(char, extra - 1);
    else if (!TRAILING.has(char)) break;
    end -= 1;
  }
  return raw.slice(0, end);
}

/** Adres dla `href` albo `null`, gdy to nie jest pełny adres strony. */
function toHref(raw: string): string | null {
  const href = /^www\./i.test(raw) ? `https://${raw}` : raw;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  // `https://bank.pl@inny.pl` otwiera inny.pl - klasyczna sztuczka phishingu.
  if (url.username || url.password) return null;
  const here = typeof window === "undefined" ? "" : window.location.host;
  if (url.host !== here && !/^[a-z0-9_-]+(\.[a-z0-9_-]+)+\.?$/i.test(url.hostname)) return null;
  return href;
}

/** Czy adres zaczyna się w tym miejscu tekstu, a nie w środku słowa lub e-maila. */
function startsHere(body: string, index: number, raw: string): boolean {
  if (index === 0) return true;
  // Dwie jednostki wstecz, bo litera spoza BMP zajmuje parę surogatów.
  const before = [...body.slice(Math.max(0, index - 2), index)].at(-1) ?? "";
  if (WORD_CHAR.test(before)) return false;
  return !/^www\./i.test(raw) || !/[@/.-]/.test(before);
}

/** Dzieli treść wiadomości na tekst i linki (`http://`, `https://`, `www.`). */
export function splitMessageLinks(body: string): MessageSegment[] {
  const out: MessageSegment[] = [];
  let last = 0;
  for (const match of body.matchAll(CANDIDATE)) {
    if (!startsHere(body, match.index, match[0])) continue;
    const raw = trimTrailing(match[0]);
    const href = toHref(raw);
    if (href === null) continue;
    if (match.index > last) out.push({ kind: "text", text: body.slice(last, match.index) });
    out.push({ kind: "link", href, raw });
    last = match.index + raw.length;
  }
  if (last < body.length) out.push({ kind: "text", text: body.slice(last) });
  return out;
}
