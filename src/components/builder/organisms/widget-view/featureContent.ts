// Odczyt wspólnych pól treści widgetów NES Digital Features.
import type { WidgetNode } from "@/lib/builder/types";
import type { FeatureLang } from "@/lib/features/types";
import { getStr } from "./frame";

/** Rozwiązanie pola i18n: `${base}_${lang}` -> `${base}_pl` -> `${base}_en`. */
export function i18nStr(c: WidgetNode["content"], base: string, lang: FeatureLang): string {
  return getStr(c, `${base}_${lang}`) || getStr(c, `${base}_pl`) || getStr(c, `${base}_en`);
}

export const on = (c: WidgetNode["content"], key: string, dflt = true): boolean => {
  const v = getStr(c, key);
  if (v === "") return dflt;
  return v !== "off" && v !== "0" && v !== "false";
};

export const clampHeight = (v: number, min: number, max: number, dflt: number): number =>
  Number.isFinite(v) && v > 0 ? Math.max(min, Math.min(max, v)) : dflt;

export function featureFrame(c: WidgetNode["content"], lang: FeatureLang) {
  return {
    title: i18nStr(c, "title", lang),
    description: i18nStr(c, "description", lang),
    source: i18nStr(c, "source", lang),
  };
}
