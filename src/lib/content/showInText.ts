// Pokazanie fragmentu treści na kanwie edytora: przewinięcie i krótkie
// podświetlenie. Podświetla przeglądarka (CSS Custom Highlight API), bez
// dokładania znaczników - w edytowanym polu trafiłyby one do zapisu.
import { preferredScrollBehavior } from "@/lib/a11y/reducedMotion";
import { findText } from "./textRange";

/** Atrybut kanwy z tekstem; wartość to jej wersja językowa. */
export const EDITOR_TEXT_ATTR = "data-editor-text";
/** Nazwa z reguły `::highlight()` w `admin-styles.css`. */
const HIGHLIGHT = "editor-finding";
const SHOWN_MS = 6_000;
/** Edytor dociąga się po przejściu do kroku „Treść"; na kanwę czekamy tyle. */
const WAIT_MS = 8_000;
const POLL_MS = 100;

const canvases = (lang: string): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(`[${EDITOR_TEXT_ATTR}="${lang}"]`)].filter((canvas) =>
    canvas.textContent?.trim(),
  );

async function readyCanvases(lang: string): Promise<HTMLElement[]> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const found = canvases(lang);
    if (found.length > 0 || Date.now() > deadline) return found;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

let hide = 0;

function paint(range: Range): boolean {
  if (typeof Highlight === "undefined" || !CSS.highlights) return false;
  CSS.highlights.set(HIGHLIGHT, new Highlight(range));
  window.clearTimeout(hide);
  hide = window.setTimeout(() => CSS.highlights.delete(HIGHLIGHT), SHOWN_MS);
  return true;
}

function reveal(range: Range, canvas: HTMLElement): void {
  const own = range.startContainer.parentElement ?? canvas;
  // Fragment w zwiniętej zakładce albo akordeonie nie ma miejsca na ekranie -
  // prowadzimy wtedy do elementu, w którym jest schowany.
  let seen = own;
  while (seen !== canvas && seen.getClientRects().length === 0) seen = seen.parentElement ?? canvas;
  seen.scrollIntoView({ block: "center", behavior: preferredScrollBehavior() });
  if (seen === own && paint(range)) return;
  seen.animate([{ outline: "2px solid var(--brand)" }, { outline: "2px solid transparent" }], {
    duration: 2_000,
    easing: "ease-in",
  });
}

/** `false`, gdy fragmentu nie ma na kanwie (stoi w tytule, opisie albo w innym języku). */
export async function showInText(text: string, lang: "pl" | "en"): Promise<boolean> {
  for (const canvas of await readyCanvases(lang)) {
    const range = findText(canvas, text);
    if (!range) continue;
    reveal(range, canvas);
    return true;
  }
  return false;
}
