// Co widget rysuje teraz na kanwie: rozmiary napisów (podpowiedzi w pustych
// polach „Typografii”) i to, na co w tym widgecie w ogóle działają wspólne
// ustawienia wyglądu. Panel nie pokazuje pola, które niczego nie zmieni.
//
// Selektory są te same co w regułach strony (szablon na końcu `styles.css`,
// `typographyCss.ts`, kolory ikon ramki); zgodności pilnuje test tego modułu.
import { escapeAttrSelector } from "./editTargets";

export const TITLE_TEXTS =
  '.cms-post-title,[data-title-root],[data-typography-role="title"],h1,h2,h3,h4,h5,h6';
export const DESCRIPTION_TEXTS =
  '.cms-post-excerpt,[data-description-root],[data-typography-role="description"],p,li,dd,blockquote,figcaption,small';
/** Napisy, które „Rozmiar tekstu” obejmuje wprost. */
export const ANY_TEXTS =
  "p,span,a,strong,em,small,li,dt,dd,blockquote,cite,label,button,input,textarea,select,option,figcaption,legend,time,h1,h2,h3,h4,h5,h6,.prose,.prose *";
export const GAP_TARGETS =
  ".cms-post-title ~ .cms-post-excerpt,[data-title-root] ~ [data-description-root],[data-typography-gap-target],a + .cms-post-excerpt";
const ALL_TEXTS = `${TITLE_TEXTS},${DESCRIPTION_TEXTS},${ANY_TEXTS}`;
/** Zajawka i tytuł wpisu nie biorą ogólnego rozmiaru tekstu. */
const OWN_SIZE_FIELD = ".cms-post-title,.cms-post-excerpt";
/** Napisy zwolnione z typografii widgetu (wykres, drobne kontrolki, numery list). */
const EXEMPT = "[data-typography-exempt],.post-list-numbered-index,.rl-num";
/** Tego czytelnik nie widzi albo nie jest napisem widgetu. */
const NOT_A_TEXT = "style,script,noscript,template,svg,.sr-only";
const FIELDS = '[contenteditable="true"],input:not([type="hidden"]),textarea,select';
const TEXT_COLORED = '[stroke="currentColor"],[fill="currentColor"]';
/** Niewybrana zakładka i zamknięty panel; panel z `aria-haspopup` rysuje się poza ramką. */
const CLOSED =
  '[role="tab"][aria-selected="false"],[aria-expanded="false"][aria-controls]:not([aria-haspopup])';

/** Pole rozmiaru w „Typografii”: `fontSize` albo `descriptionFontSize`. */
export type SizeField = "title" | "description";

export interface StyleTargets {
  /** Jest napis: działa krój, grubość i kolor tekstu. */
  text: boolean;
  /** Jest napis bez własnego wyrównania albo interlinii w środku widgetu. */
  align: boolean;
  lineHeight: boolean;
  /** Napis bierze wyrównanie z ramki, czyli z „Wyrównania zawartości”. */
  frameAlign: boolean;
  /** Najmniejszy zestaw pól rozmiaru, który obejmuje wszystkie napisy. */
  sizes: readonly SizeField[];
  /** Opis pod tytułem: działa „Odstęp między tytułem a opisem”. */
  gap: boolean;
  /** Ikona rysowana kolorem tekstu, w tym w odnośniku albo przycisku. */
  icons: boolean;
  activeIcons: boolean;
}

/** Rozmiary w pikselach; bez `targets`, gdy z kanwy nie da się tego odczytać. */
export interface DrawnStyle {
  title?: number;
  description?: number;
  lineHeight?: number;
  letterSpacing?: number;
  targets?: StyleTargets;
}

const fontSize = (element: Element) => window.getComputedStyle(element).fontSize;

const sameLineHeight = (a: CSSStyleDeclaration, b: CSSStyleDeclaration): boolean => {
  const ratio = (style: CSSStyleDeclaration) =>
    Number.parseFloat(style.lineHeight) / Number.parseFloat(style.fontSize);
  // Liczba bez jednostki dziedziczy się jako mnożnik, więc piksele się różnią.
  return a.lineHeight === b.lineHeight || Math.abs(ratio(a) - ratio(b)) < 0.01;
};

/** Element albo jego przodek pasujący do `selector`, nie dalej niż ramka widgetu. */
function closestIn(frame: Element, element: Element, selector: string): Element | null {
  const found = element.closest(selector);
  return found && frame.contains(found) ? found : null;
}

/** Którym polem rozmiaru rządzi się napis; `null` = ma własny, stały rozmiar. */
function sizeOf(element: Element, frame: Element): SizeField | "text" | "excerpt" | null {
  const block = closestIn(frame, element, `${TITLE_TEXTS},${DESCRIPTION_TEXTS}`);
  if (block && fontSize(block) === fontSize(element)) {
    if (block.matches(TITLE_TEXTS)) return "title";
    return block.matches(OWN_SIZE_FIELD) || !block.matches(ANY_TEXTS) ? "excerpt" : "description";
  }
  // Zwykły `div` bierze rozmiar od najbliższego objętego przodka albo od ramki.
  const base = closestIn(frame, element, ANY_TEXTS) ?? frame;
  return fontSize(base) === fontSize(element) ? "text" : null;
}

/** Elementy z napisem: węzły tekstowe i pola formularza. */
function* textHolders(frame: Element): Generator<Element> {
  const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (element && node.textContent?.trim() && !element.closest(NOT_A_TEXT)) yield element;
  }
  yield* frame.querySelectorAll(FIELDS);
}

/** Widget ma napisy, których teraz nie rysuje, a w kanwie nie da się ich otworzyć. */
const hasClosedTexts = (frame: Element): boolean =>
  [...frame.querySelectorAll(CLOSED)].some(
    (control) =>
      !closestIn(frame, control, EXEMPT) &&
      (control.matches('[role="tab"]') ||
        !document.getElementById(control.getAttribute("aria-controls") ?? "")),
  );

/**
 * Na co działają wspólne ustawienia wyglądu w narysowanym widgecie. `null`, gdy
 * kanwa tego nie mówi: widget czeka na dane albo pokazuje redakcji podpowiedź.
 */
export function styleTargets(frame: Element): StyleTargets | null {
  if (frame.querySelector("[data-canvas-hint]")) return null;
  const kinds = new Set<ReturnType<typeof sizeOf>>();
  let text = false;
  let align = false;
  let lineHeight = false;
  let frameAlign = false;
  const frameTextAlign = window.getComputedStyle(frame).textAlign;
  for (const element of textHolders(frame)) {
    text = true;
    frameAlign ||= window.getComputedStyle(element).textAlign === frameTextAlign;
    if (closestIn(frame, element, EXEMPT)) continue;
    kinds.add(sizeOf(element, frame));
    // Te ustawienia dostaje ramka i wskazane znaczniki; `div` tylko je dziedziczy.
    const own = window.getComputedStyle(element);
    const base = window.getComputedStyle(closestIn(frame, element, ALL_TEXTS) ?? frame);
    align ||= own.textAlign === base.textAlign;
    lineHeight ||= sameLineHeight(own, base);
  }
  const icons = [...frame.querySelectorAll("svg,.cms-icon")].filter(
    (icon) =>
      !icon.matches("[data-keep-color]") &&
      (icon.matches(`.cms-icon,${TEXT_COLORED}`) || icon.querySelector(TEXT_COLORED) !== null),
  );
  if (!text && icons.length === 0 && !frame.querySelector("img,video,iframe,canvas,svg")) {
    return null;
  }
  const main = kinds.has("title") || kinds.has("text");
  const description = kinds.has("description");
  const excerpt = kinds.has("excerpt");
  const both =
    (main && (description || excerpt)) || (description && excerpt) || hasClosedTexts(frame);
  return {
    text,
    align,
    lineHeight,
    frameAlign,
    sizes: both
      ? ["title", "description"]
      : excerpt
        ? ["description"]
        : main || description
          ? ["title"]
          : [],
    gap: frame.querySelector(GAP_TARGETS) !== null,
    icons: icons.length > 0,
    activeIcons: icons.some((icon) => {
      const control = icon.closest("a,button");
      return control !== null && frame.contains(control);
    }),
  };
}

/** Element widgetu na kanwie; `null` na serwerze i w zamkniętej zakładce sekcji. */
export const drawnWidget = (widgetId: string): Element | null =>
  typeof document === "undefined"
    ? null
    : document.querySelector(
        `[data-visual-canvas] [data-widget-id="${escapeAttrSelector(widgetId)}"]`,
      );

export function measureDrawnStyle(widgetId: string): DrawnStyle {
  const widget = drawnWidget(widgetId);
  if (!widget) return {};
  const styleOf = (selector: string) => {
    const element = widget.querySelector(selector);
    return element ? window.getComputedStyle(element) : null;
  };
  // Długość „normal" (interlinia, światło) nie jest liczbą, więc jej nie zgadujemy.
  const px = (length: string | undefined) => {
    const value = Number.parseFloat(length ?? "");
    return Number.isFinite(value) ? Math.round(value * 10) / 10 : undefined;
  };
  const description = styleOf(DESCRIPTION_TEXTS);
  const title = styleOf(TITLE_TEXTS) ?? description ?? styleOf("span,a,button,label");
  const frame = widget.querySelector("[data-w-id]");
  return {
    title: px(title?.fontSize),
    description: px(description?.fontSize),
    lineHeight: px(title?.lineHeight),
    letterSpacing: title?.letterSpacing === "normal" ? 0 : px(title?.letterSpacing),
    targets: (frame && styleTargets(frame)) ?? undefined,
  };
}
