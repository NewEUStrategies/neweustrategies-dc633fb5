// Pomocniki dla pól bloków przechowujących INLINE HTML (np. treść nagłówka).
//
// Nagłówki w CMS builderze są edytowane przez TipTap, więc `data.text` może
// zawierać znaczniki inline (<strong>, <em>, <span style="color:…">). Renderer
// publiczny musi to rozpoznać i wstawić jako HTML - a nie jako tekst - stąd
// jedno, wspólne miejsce prawdy dla obu stron. Zero `any` / `as any`.
import { decodeHtmlEntities } from "@/lib/text/cleanExcerpt";

/**
 * Czy string wygląda na inline HTML (a nie zwykły tekst). Encja też o tym
 * świadczy: pole edytowane w kanwie zapisuje „R&D" jako `R&amp;D`, a wypisane
 * jako tekst pokazywało na stronie dosłowne `&amp;`.
 */
export function looksLikeInlineHtml(value: string): boolean {
  return /<\/?[a-z][\s\S]*>|&(?:[a-z]+|#\d+|#x[\da-f]+);/i.test(value);
}

/**
 * Escapuje tekst przed wstawieniem do treści bloku jako HTML. Wspólne miejsce
 * prawdy dla transformacji i dla ścieżek, w których treść pochodzi od
 * użytkownika (np. znak wpisany po zaznaczeniu wielu bloków) - bez tego `<`
 * z klawiatury stawałby się znacznikiem, a nie znakiem.
 */
export function escapeInlineText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Usuwa pojedynczy zewnętrzny wrapper `<p>…</p>`, który TipTap zawsze dokłada
 * wokół treści jednoakapitowego dokumentu. Wielolinijkowa zawartość (dwa i
 * więcej akapitów) jest sklejana `<br>`, bo nagłówek to jeden wiersz treści.
 */
export function stripParagraphWrapper(html: string): string {
  const trimmed = html.trim();
  if (!trimmed) return "";
  const parts = trimmed.match(/<p[^>]*>([\s\S]*?)<\/p>/gi);
  if (!parts) return trimmed;
  const inner = parts
    .map((p) => p.replace(/^<p[^>]*>/i, "").replace(/<\/p>$/i, ""))
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== "<br>" && s !== "<br/>");
  return inner.join("<br>");
}

const MEDIA_TAG = /<(?:img|picture|video|audio|iframe|svg|canvas|object|embed|hr|input|math)\b/i;

/** Treść bez tekstu i mediów (białe znaki, `&nbsp;`, `<br>`, puste znaczniki). */
export function isBlankHtml(html: string): boolean {
  if (MEDIA_TAG.test(html)) return false;
  return (
    html.replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;|&#xa0;|[\s\u00a0\u200b\ufeff]/gi, "") === ""
  );
}

/** Owija inline HTML w `<p>` na potrzeby dokumentu TipTap. */
export function toParagraphDoc(inline: string): string {
  return `<p>${inline}</p>`;
}

/**
 * Zamienia inline HTML na czysty tekst (spisy treści, kotwice, podglądy).
 * Znacznik zaczyna się literą: „Wzrost < 5% i spadek > 3%" to zwykły tekst.
 */
export function inlineHtmlToText(html: string): string {
  return decodeHtmlEntities(html.replace(/<br\s*\/?>/gi, " ").replace(/<\/?[a-z][^>]*>/gi, ""))
    .replace(/\s+/g, " ")
    .trim();
}

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const VAR_RE = /^var\(--[a-z0-9-]+(?:,\s*[^();]+)?\)$/i;

/**
 * Zwraca kolor tylko wtedy, gdy jest bezpieczny do wstawienia w atrybut
 * `style` (hex lub token `var(--…)`). Blokuje `url()`, `expression()` itd.
 */
export function safeCssColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  if (!v) return undefined;
  if (HEX_RE.test(v) || VAR_RE.test(v)) return v;
  return undefined;
}
