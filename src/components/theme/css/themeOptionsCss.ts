// Generator CSS bloku `<style data-theme-options>` (`<ThemeOptionsStyle/>`):
// zmienne przycisków, pól tekstowych i przełączników z `site_settings.theme_options`.
//
// Wydzielony z komponentu, żeby przeglądarka nie wykonywała go przy hydratacji
// (serwer już wysłał gotowy CSS) i dociągała przez `import()` tylko przy
// zmianie ustawień - patrz `useDeferredStyleCss`. Reguły przeniesione 1:1 z
// dawnego `themeOptionsCss` w komponencie, z jednym wyjątkiem opisanym przy
// przełącznikach niżej (`label:has(+ …)`).
import { hardenStyleCss } from "@/lib/sanitizePure";
import { pageMaxWidthRootCss, type PageLayoutCfg } from "@/lib/layout/pageWidth";

export type ButtonsCfg = {
  default_variant?: "solid" | "outline" | "ghost" | "pill";
  radius?: number;
  padding_x?: number;
  padding_y?: number;
  font_weight?: number;
  uppercase?: boolean;
  letter_spacing?: number;
};

export type InputsCfg = {
  style?: "filled" | "outline" | "underline";
  radius?: number;
  height?: number;
  border_width?: number;
  focus_ring?: "none" | "brand" | "border";
  focus_ring_width?: number;
};

export type TogglesCfg = {
  width?: number;
  height?: number;
  radius?: number;
  on_color?: string;
  off_color?: string;
  thumb_color?: string;
  label_size?: number;
  label_weight?: number;
};

export type ThemeOptionsCfg = {
  buttons?: ButtonsCfg;
  text_fields?: InputsCfg;
  toggles?: TogglesCfg;
  /** Rama strony na desktopie - `@/lib/layout/pageWidth`. */
  page_layout?: PageLayoutCfg;
};

function themeOptionsCss(cfg: ThemeOptionsCfg): string {
  const b = cfg.buttons ?? {};
  const i = cfg.text_fields ?? {};
  const tg = cfg.toggles ?? {};

  const btnRadius = b.default_variant === "pill" ? 999 : (b.radius ?? 6);
  const buttonsCss = `
    :root {
      --to-btn-radius: ${btnRadius}px;
      --to-btn-px: ${b.padding_x ?? 16}px;
      --to-btn-py: ${b.padding_y ?? 10}px;
      --to-btn-weight: ${b.font_weight ?? 600};
      --to-btn-tt: ${b.uppercase ? "uppercase" : "none"};
      --to-btn-ls: ${b.letter_spacing ?? 0}px;
    }
    :where(.btn, button.btn-primary, .btn-primary, button[data-themed-btn]) {
      border-radius: var(--to-btn-radius);
      padding: var(--to-btn-py) var(--to-btn-px);
      font-weight: var(--to-btn-weight);
      text-transform: var(--to-btn-tt);
      letter-spacing: var(--to-btn-ls);
    }
  `;

  const isUnderline = i.style === "underline";
  const isFilled = i.style === "filled";
  const radius = isUnderline ? 0 : (i.radius ?? 6);
  const bw = i.border_width ?? 1;
  const ringWidth = i.focus_ring_width ?? 2;
  const ringColor =
    i.focus_ring === "none"
      ? "transparent"
      : i.focus_ring === "border"
        ? "var(--gc-input-border, currentColor)"
        : "var(--gc-input-focus-border, var(--gc-highlight, currentColor))";

  const inputsCss = `
    :root {
      --to-input-radius: ${radius}px;
      --to-input-height: ${i.height ?? 40}px;
      --to-input-bw: ${bw}px;
      --to-input-ring-w: ${ringWidth}px;
    }
    :where(input:not([type="color"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="submit"]):not([type="button"]):not([type="reset"]), textarea, select) {
      border-radius: var(--to-input-radius);
      ${
        isUnderline
          ? `border-width: 0; border-bottom-width: max(1px, var(--to-input-bw));`
          : `border-width: var(--to-input-bw);`
      }
      border-style: solid;
      ${isFilled ? "" : ""}
    }
    :where(input:not([type="color"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="submit"]):not([type="button"]):not([type="reset"]), select) {
      height: var(--to-input-height);
    }
    :where(input:not([type="color"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="submit"]):not([type="button"]):not([type="reset"]):focus, input:not([type="color"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="submit"]):not([type="button"]):not([type="reset"]):focus-visible, textarea:focus, textarea:focus-visible, select:focus, select:focus-visible) {
      outline: var(--to-input-ring-w) solid ${ringColor};
      outline-offset: 0;
    }
  `;

  const tgW = tg.width ?? 44;
  const tgH = tg.height ?? 24;
  const tgR = tg.radius ?? 999;
  // Bez `label:has(+ …)`: sama obecność `:has()` w dokumencie przełącza
  // unieważnianie stylu w Blink na tryb wielokrotnie droższy (pomiar PSI
  // 2026-10-02); etykietę PRZED przełącznikiem oznacza `[data-toggle-label]`.
  const togglesCss = `
    :root {
      --to-toggle-w: ${tgW}px;
      --to-toggle-h: ${tgH}px;
      --to-toggle-radius: ${tgR}px;
      --to-toggle-on: ${tg.on_color ?? "var(--primary)"};
      --to-toggle-off: ${tg.off_color ?? "var(--input)"};
      --to-toggle-thumb: ${tg.thumb_color ?? "var(--background)"};
      --to-toggle-label-size: ${tg.label_size ?? 14}px;
      --to-toggle-label-weight: ${tg.label_weight ?? 500};
    }
    button[role="switch"] {
      width: var(--to-toggle-w);
      height: var(--to-toggle-h);
      border-radius: var(--to-toggle-radius);
      display: inline-flex;
      align-items: center;
      position: relative;
      overflow: hidden;
      padding: 0;
      border-width: 0;
    }
    button[role="switch"][data-state="unchecked"] {
      background: var(--to-toggle-off);
    }
    button[role="switch"][data-state="checked"] {
      background: var(--to-toggle-on);
    }
    button[role="switch"] + label,
    [data-toggle-label] {
      font-size: var(--to-toggle-label-size);
      font-weight: var(--to-toggle-label-weight);
    }
  `;

  // Rama strony (desktop): zmienna `--nes-page-max-width`, którą czytają sekcje
  // buildera i ramy stron bez buildera. Pusty napis, gdy limit wyłączony.
  const pageLayoutCss = pageMaxWidthRootCss(cfg.page_layout);

  return (buttonsCss + inputsCss + togglesCss + pageLayoutCss).replace(/\s+/g, " ").trim();
}

/** CSS opcji motywu, utwardzony (wartości kolorów pochodzą z bazy). */
export function themeOptionsStyleCss(cfg: ThemeOptionsCfg): string {
  return hardenStyleCss(themeOptionsCss(cfg));
}
