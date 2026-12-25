// Skanowanie nagłówków wyrenderowanej treści - wspólny silnik KLIENCKIEGO
// nadawania kotwic. Konsumenci: pływający spis treści (`FloatingShareBar`)
// oraz widget spisu treści buildera (`TocWidget`). Mieszka w lib/content, bo
// to CZYSTA logika nad DOM-em: da się ją przetestować jednostkowo bez
// montowania komponentów, a kotwice liczy tym samym modułem co silniki
// serwerowe (lib/content/anchorSlug), więc `#kotwica` z serwera i z klienta
// zawsze wskazuje ten sam nagłówek.

import { createAnchorAllocator, legacyAnchorVariants, slugifyAnchor } from "./anchorSlug";

export type HeadingLevel = 1 | 2 | 3 | 4 | 5;

export interface ScannedHeading {
  id: string;
  text: string;
  level: HeadingLevel;
}

/** Selektor nagłówków branych do spisu treści (H6 celowo pominięty). */
export const HEADING_SELECTOR = "h1, h2, h3, h4, h5";

/**
 * Klasa tytułu etykiety sekcji buildera (`h2.cms-sl`, sectionLabelVariants).
 * To nagłówek dla czytników ekranu, ale NIE pozycja spisu treści: dawniej
 * był to `span`, którego żaden skaner nie widział. Wykluczamy go tu, w
 * jednym miejscu, więc każdy konsument (pływający spis, widget spisu, dowolny
 * własny `selector`) zachowuje się jak przed zmianą - bez wpisu i bez `id`.
 */
export const SECTION_LABEL_TITLE_CLASS = "cms-sl";

/**
 * Nagłówki poza spisem: etykiety sekcji oraz tytuły w `[data-toc-skip]`, które
 * czytelnik widzi na zmianę (środek interaktywnego koła). Link do takiego tytułu
 * prowadziłby do tekstu, którego akurat nie widać.
 */
const SKIPPED = `.${SECTION_LABEL_TITLE_CLASS}, [data-toc-skip] *`;

/**
 * Kanoniczna kotwica nagłówka. Re-eksport, żeby konsumenci skanera (i test
 * parytetu międzysilnikowego) nie musieli znać ścieżki do `anchorSlug`.
 */
export const slugifyHeading = slugifyAnchor;

/** Korzeń treści artykułu - kolejność selektorów od najbardziej do najmniej jawnego. */
export function getArticleRoot(doc: Document = document): HTMLElement | null {
  return (
    doc.querySelector<HTMLElement>(".article-body") ??
    doc.querySelector<HTMLElement>("[data-cms-prose]") ??
    doc.querySelector<HTMLElement>("article")
  );
}

export interface ScanHeadingsOptions {
  /** Selektor nagłówków; domyślnie `HEADING_SELECTOR` (h1-h5). */
  selector?: string;
  /**
   * Nagłówki zawarte w przodku pasującym do tego selektora są pomijane w
   * całości (bez wpisu na liście i bez nadawania id). Widget spisu treści
   * wyklucza tak własny chrome: `[data-widget-toc]`.
   */
  excludeAncestor?: string;
  /**
   * Nagłówek o dokładnie tej treści (porównanie po `trim`, bez rozróżniania
   * wielkości liter) jest pomijany - np. autorski nagłówek "Spis treści",
   * który dublowałby tytuł widgetu.
   */
  skipText?: string;
}

/**
 * Zbiera nagłówki z korzenia treści i - gdy nagłówek nie ma `id` - nadaje mu
 * kanoniczną kotwicę.
 *
 * Kontrakt:
 *  - istniejące `id` (z SSR: silnik richtext / bloków) jest zachowywane, więc już
 *    opublikowane linki działają bez zmian. Wyjątek: `id`, które wcześniej na
 *    stronie ma inny element (dwa widgety z treścią i taki sam nagłówek w obu).
 *    Link i tak prowadził do tamtego, więc nagłówek dostaje własne, a poprzednie
 *    zostaje w `data-anchor` dla odnośników z tego samego dokumentu
 *    (`useScopedAnchorClicks`);
 *  - nowo nadane `id` są kanoniczne i deduplikowane wspólnym alokatorem
 *    (`tytul`, `tytul-2`, `tytul-3` - bez dawnego narastania `tytul-2-2`);
 *  - nowo nadane `id` nigdy nie przejmują identyfikatora istniejącego GDZIE
 *    INDZIEJ w dokumencie (np. `<main id="main">`) - id wewnątrz korzenia są
 *    zarezerwowane wprost, więc każde trafienie `getElementById` to kolizja
 *    zewnętrzna i alokator wydaje kolejny sufiks;
 *  - stara `#kotwica` (sprzed ujednolicenia) nadal trafia w cel, patrz
 *    `revealLegacyAnchor`. Skaner nie dokłada nic do nagłówków, o które adres
 *    strony nie pyta: mogą leżeć we fragmencie, którego React jeszcze nie
 *    przejął, a obcy węzeł każe mu wyrzucić gotowy HTML i narysować go od nowa.
 */
export function scanHeadings(
  root: HTMLElement,
  options: ScanHeadingsOptions = {},
): ScannedHeading[] {
  const doc = root.ownerDocument;
  followLegacyAnchors(doc);
  const skipText = options.skipText?.trim().toLowerCase() ?? "";
  const nodes = Array.from(
    root.querySelectorAll<HTMLElement>(options.selector ?? HEADING_SELECTOR),
  ).filter((node) => !node.matches(SKIPPED));
  const allocator = createAnchorAllocator();
  // Najpierw rezerwujemy WSZYSTKIE istniejące id (także nagłówków wykluczonych
  // i pomijanych), żeby kotwica nadana nagłówkowi bez id nie przechwyciła
  // identyfikatora nagłówka występującego dalej ani kotwicy aliasowej
  // wyemitowanej przez serwerowy silnik bloków.
  for (const node of nodes) allocator.reserve(node.id);
  for (const alias of root.querySelectorAll<HTMLElement>("[data-anchor-alias]")) {
    allocator.reserve(alias.id);
  }

  const out: ScannedHeading[] = [];
  for (const node of nodes) {
    if (options.excludeAncestor && node.closest(options.excludeAncestor)) continue;
    const text = (node.textContent ?? "").trim();
    if (!text) continue;
    if (skipText && text.toLowerCase() === skipText) continue;
    const level = headingLevel(node.tagName);
    if (level === null) continue;

    let id = node.id;
    if (!id || (doc.getElementById(id) ?? node) !== node) {
      if (id) node.dataset.anchor = id;
      id = allocator.allocate(text);
      while (doc.getElementById(id)) id = allocator.allocate(text);
      node.id = id;
    }
    out.push({ id, text, level });
  }
  revealLegacyAnchor(doc);
  return out;
}

function headingLevel(tagName: string): HeadingLevel | null {
  const n = Number(tagName.slice(1));
  return n === 1 || n === 2 || n === 3 || n === 4 || n === 5 ? n : null;
}

/** Fragment z adresu strony, odkodowany; pusty napis, gdy go nie ma. */
function requestedAnchor(doc: Document): string {
  const raw = doc.defaultView?.location.hash.slice(1) ?? "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Adres wskazuje kotwicę, której dokument nie zna, a dawniej miał ją któryś
 * nagłówek: dokłada na jego początku niewidoczny cel. Te same aliasy emituje
 * od razu serwerowy silnik bloków. Zwraca nowy cel albo `null`.
 */
function revealLegacyAnchor(doc: Document): HTMLElement | null {
  const wanted = requestedAnchor(doc);
  if (!wanted || doc.getElementById(wanted)) return null;
  const heading = Array.from(doc.querySelectorAll<HTMLElement>(HEADING_SELECTOR)).find(
    (node) =>
      node.id !== "" &&
      !node.matches(SKIPPED) &&
      legacyAnchorVariants((node.textContent ?? "").trim()).includes(wanted),
  );
  if (!heading) return null;
  const alias = doc.createElement("span");
  alias.id = wanted;
  alias.dataset.anchorAlias = heading.id;
  alias.setAttribute("aria-hidden", "true");
  heading.prepend(alias);
  return alias;
}

const followed = new WeakSet<Document>();

/** Klik w link do dawnej kotwicy na otwartej stronie; jeden nasłuch na dokument. */
function followLegacyAnchors(doc: Document): void {
  if (followed.has(doc)) return;
  followed.add(doc);
  doc.defaultView?.addEventListener("hashchange", () => revealLegacyAnchor(doc)?.scrollIntoView());
}
