// Build a scoped :hover CSS block for a widget from its HoverStyle.
import { valueOnDevice } from "./deviceValue";
import type { CommonStyle, Device, HoverStyle, Mode } from "./types";
import { isThemedValue, pickMode, pickShared } from "./themed";

const escape = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "");

/**
 * Cała treść ramki bierze jej kolor tekstu, także napisy z własnym kolorem.
 * Dziedziczenie zamiast powtórzonej wartości: przejście koloru ramki obejmuje
 * napisy, a okrąg czy linia w ikonie idą za kolorem swojej ikony.
 */
export const inheritTextColorCss = (frame: string): string =>
  `${frame} *:not(svg):not(path):not([data-keep-color]){color:inherit !important}` +
  `${frame} svg:not([data-keep-color]){color:inherit}`;

/** Bez kursora `:hover` zostaje po dotknięciu, więc element nie wracał do zwykłego wyglądu. */
export const CURSOR_ONLY = "@media (hover: hover)";

export function hoverCss(
  widgetId: string,
  style: CommonStyle | undefined,
  device: Device,
  mode: Mode = "light",
): string {
  const stored = style?.hover;
  const shared = pickShared<HoverStyle>(stored);
  const active = pickMode<HoverStyle>(stored, mode);
  if (!shared && !active) return "";
  const flat = !isThemedValue<HoverStyle>(stored) ? stored : undefined;
  const h: HoverStyle = {
    ...shared,
    bgColor: pickMode<string>(flat?.bgColor, mode) ?? active?.bgColor,
    textColor: pickMode<string>(flat?.textColor, mode) ?? active?.textColor,
  };
  const id = escape(widgetId);
  if (!id) return "";

  // Zwykły wygląd ramki jest stylem inline albo ma `!important`, więc bez
  // `!important` tutaj najechanie zmieniałoby tylko to, czego widget nie ustawił.
  const rules: string[] = [];
  if (h.bgColor) rules.push(`background: ${h.bgColor} !important`);
  if (h.textColor) rules.push(`color: ${h.textColor} !important`);
  if (h.borderRadius) rules.push(`border-radius: ${h.borderRadius} !important`);
  if (h.shadow) rules.push(`box-shadow: ${h.shadow} !important`);
  const transforms: string[] = [];
  if (h.translateY) transforms.push(`translateY(${h.translateY})`);
  if (typeof h.scale === "number" && h.scale !== 1) transforms.push(`scale(${h.scale})`);
  if (transforms.length) rules.push(`transform: ${transforms.join(" ")} !important`);

  const t = h.typography;
  if (t) {
    if (t.fontFamily) rules.push(`font-family: ${t.fontFamily}`);
    const size = valueOnDevice(t.fontSize, device);
    if (size) rules.push(`font-size: ${size}`);
    if (t.fontWeight) rules.push(`font-weight: ${t.fontWeight}`);
    if (t.fontStyle) rules.push(`font-style: ${t.fontStyle}`);
    if (t.lineHeight) rules.push(`line-height: ${t.lineHeight}`);
    if (t.letterSpacing) rules.push(`letter-spacing: ${t.letterSpacing}`);
    if (t.textTransform) rules.push(`text-transform: ${t.textTransform}`);
    if (t.textDecoration) rules.push(`text-decoration: ${t.textDecoration}`);
  }

  if (!rules.length) return "";

  const transition = `transition: all ${h.transitionMs ?? 200}ms ease-out`;
  // Animacja wejścia ma własne `transition` w stylu inline.
  rules.push(`${transition} !important`);
  const sel = `[data-w-id="${id}"]`;
  const text = h.textColor ? inheritTextColorCss(`${sel}:hover`) : "";
  return `${sel}{${transition}}${CURSOR_ONLY}{${sel}:hover{${rules.join("; ")}}${text}}`;
}
