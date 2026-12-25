// „Kolor akcentu” widgetów z wydarzeniami i prelegentami.
//
// `--speakers-accent` barwi tła, ramki i obwódki. Napisy i ikony na jasnym tle
// biorą jednak `--brand-ink`, a tekst na pełnym akcencie `--brand-foreground`.
// Bez podmiany obu zostawały w kolorze marki, a na ciemnym akcencie nikły.
import type { CSSProperties } from "react";
import { readableForeground } from "@/lib/a11y/contrast";
import { autoInvertColor } from "./autoInvertColor";
import { safeWidgetColor } from "./cssColor";
import type { Mode } from "./types";

export function eventAccentStyle(value: unknown, mode: Mode): CSSProperties | undefined {
  const accent = safeWidgetColor(value);
  if (!accent) return undefined;
  // Ciemny akcent zostaje sobą, tylko jaśnieje: odwrócony granat byłby żółty.
  const tooDark = mode === "dark" && autoInvertColor(accent, "dark") !== accent;
  const onAccent = readableForeground(accent, "");
  return {
    "--speakers-accent": accent,
    "--brand-ink": tooDark ? `color-mix(in oklab, ${accent} 45%, white)` : accent,
    ...(onAccent ? { "--brand-foreground": onAccent } : {}),
  } as CSSProperties;
}
