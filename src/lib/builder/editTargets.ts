// Single source of truth for inline-editable font-size targets ("edit targets").
//
// Form widgets stamp `data-edit-target="<key>"` on their text elements
// (JoinUsForm / ContactFormView / CustomFieldsRenderer). Two editing surfaces
// consume that attribute and MUST stay in sync:
//   - the floating InlineSizeToolbar on the builder canvas,
//   - the "Rozmiary tekstu" steppers in WidgetProperties (and the widget schemas).
// Keeping labels / ranges / per-widget field lists here prevents the two
// surfaces from drifting apart (e.g. join-us uses `buttonSize` while
// contact-form uses `buttonFontSize`).

import { CONSENT_MIN_FONT_PX } from "@/lib/forms/consentTypography";

export interface EditTargetMeta {
  label: string;
  min: number;
  max: number;
  /** Fallback when the element cannot be measured (SSR, detached node). */
  fallbackPx: number;
}

export const EDIT_TARGET_META: Record<string, EditTargetMeta> = {
  titleSize: { label: "Tytuł", min: 10, max: 96, fallbackPx: 24 },
  descriptionSize: { label: "Podtytuł", min: 8, max: 48, fallbackPx: 14 },
  perkSize: { label: "Korzyści", min: 8, max: 32, fallbackPx: 14 },
  labelSize: { label: "Etykiety", min: 8, max: 24, fallbackPx: 12 },
  placeholderSize: { label: "Tekst w polach", min: 8, max: 24, fallbackPx: 14 },
  buttonSize: { label: "Przycisk", min: 8, max: 28, fallbackPx: 14 },
  buttonFontSize: { label: "Przycisk", min: 8, max: 28, fallbackPx: 14 },
  // Minimum = próg czytelności zgód (RODO art. 7 ust. 2) - formularze i tak
  // podnoszą mniejszą wartość do progu, więc edytor jej nie proponuje.
  consentSize: { label: "Zgody", min: CONSENT_MIN_FONT_PX, max: 20, fallbackPx: 11 },
  // Ikony (✓ przy korzyściach, ikona przycisku, chevron listy). Puste = ikona
  // skaluje się razem z tekstem, przy którym stoi.
  iconSize: { label: "Ikony", min: 8, max: 64, fallbackPx: 16 },
};

/** Panel field lists per widget type (order = display order). */
export const FORM_SIZE_FIELDS = {
  "join-us": [
    { key: "titleSize" },
    { key: "descriptionSize" },
    { key: "perkSize" },
    { key: "labelSize" },
    { key: "placeholderSize" },
    { key: "buttonSize" },
    { key: "consentSize" },
    { key: "iconSize" },
  ],
  "contact-form": [
    { key: "titleSize" },
    { key: "descriptionSize" },
    { key: "labelSize" },
    { key: "placeholderSize" },
    { key: "buttonFontSize" },
    { key: "consentSize" },
  ],
} satisfies Record<string, ReadonlyArray<{ key: string }>>;

/** Form sizes of a widget type; empty for widgets without inline-sized texts. */
export const formSizeKeys = (type: string): ReadonlySet<string> =>
  new Set(
    Object.hasOwn(FORM_SIZE_FIELDS, type)
      ? FORM_SIZE_FIELDS[type as keyof typeof FORM_SIZE_FIELDS].map(({ key }) => key)
      : [],
  );

/** CustomEvent name: canvas toolbar asks the panel to reveal + flash a field. */
export const FOCUS_SIZE_FIELD_EVENT = "cms:focus-size-field";

export const isEditTargetKey = (key: string | null | undefined): key is string =>
  !!key && Object.prototype.hasOwnProperty.call(EDIT_TARGET_META, key);

export function clampEditTarget(key: string, value: number): number {
  // To samo sprawdzenie własności własnej co `isEditTargetKey`: klucz z
  // prototypu ("constructor", "toString") nie może dać `meta` bez min/max (NaN).
  const meta = isEditTargetKey(key) ? EDIT_TARGET_META[key] : undefined;
  if (!meta) return Math.round(value);
  return Math.max(meta.min, Math.min(meta.max, Math.round(value)));
}

export function escapeAttrSelector(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

/** The rendered canvas element for a widget's edit target (first match).
 *  May be an `<svg>` (icon targets), hence the SVGElement in the union. */
export function findEditTargetElement(
  widgetId: string,
  key: string,
): HTMLElement | SVGElement | null {
  if (typeof document === "undefined") return null;
  const widget = document.querySelector<HTMLElement>(
    `[data-visual-canvas] [data-widget-id="${escapeAttrSelector(widgetId)}"]`,
  );
  return (
    widget?.querySelector<HTMLElement | SVGElement>(
      `[data-edit-target="${escapeAttrSelector(key)}"]`,
    ) ?? null
  );
}

/**
 * Effective (computed) size of an edit target in px. Works whether or not the
 * widget has an explicit override — this is what makes the current size
 * VISIBLE to the user even when the field is set to "auto".
 *
 * Icon targets are `<svg>` nodes: their `font-size` says nothing about how big
 * the icon looks, so we measure the rendered box instead (the toolbar and the
 * panel stepper both edit a width/height in px for them).
 */
export function measureEditTargetPx(widgetId: string, key: string): number | null {
  const el = findEditTargetElement(widgetId, key);
  if (!el || typeof window === "undefined") return null;
  if (el instanceof SVGElement || el.tagName.toLowerCase() === "svg") {
    const box = el.getBoundingClientRect();
    const side = Math.max(box.width, box.height);
    return side > 0 ? Math.round(side) : null;
  }
  const px = parseFloat(window.getComputedStyle(el).fontSize);
  return Number.isFinite(px) ? Math.round(px) : null;
}

/** Typografia, którą widget rysuje teraz na kanwie (piksele). */
export interface MeasuredTypography {
  title?: number;
  description?: number;
  lineHeight?: number;
  letterSpacing?: number;
}

/** Te same elementy, na które działa rozmiar tytułu i opisu (`typographyCss`). */
const TITLE_TEXTS =
  ".cms-post-title, [data-title-root], [data-typography-role='title'], h1, h2, h3, h4, h5, h6";
const DESCRIPTION_TEXTS =
  ".cms-post-excerpt, [data-description-root], [data-typography-role='description'], p, li, dd, blockquote, figcaption, small";
const OTHER_TEXTS = "span, a, button, label";

export function measureTypography(widgetId: string): MeasuredTypography {
  const widget =
    typeof document === "undefined"
      ? null
      : document.querySelector(
          `[data-visual-canvas] [data-widget-id="${escapeAttrSelector(widgetId)}"]`,
        );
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
  const title = styleOf(TITLE_TEXTS) ?? description ?? styleOf(OTHER_TEXTS);
  return {
    title: px(title?.fontSize),
    description: px(description?.fontSize),
    lineHeight: px(title?.lineHeight),
    letterSpacing: title?.letterSpacing === "normal" ? 0 : px(title?.letterSpacing),
  };
}
