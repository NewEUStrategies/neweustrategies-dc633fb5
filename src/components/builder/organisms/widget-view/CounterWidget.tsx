// Animowany licznik (Elementor "counter"). HTML z serwera niesie wartość
// DOCELOWĄ - widzą ją roboty i czytelnicy bez JavaScriptu - a przewijanie od
// wartości początkowej dokłada dopiero przeglądarka, przy pierwszym wejściu
// w viewport i o ile czytelnik nie ogranicza ruchu.
import { useRef, useState, type CSSProperties, type ReactElement } from "react";
import { useIsomorphicLayoutEffect } from "@/lib/react/useIsomorphicLayoutEffect";
import type { WidgetContent } from "@/lib/builder/types";
import { getStr, getNum, type Lang } from "./frame";

interface CounterWidgetProps {
  content: WidgetContent;
  lang: Lang;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** Liczba miejsc po przecinku wpisana przez redaktora („4.5" to nie „5"). */
function decimalsOf(value: number): number {
  return (String(value).split(".")[1] ?? "").length;
}

function formatNumber(value: number, decimals: number, delimiter: string, lang: Lang): string {
  const [whole = "", fraction] = value.toFixed(decimals).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, delimiter);
  if (!fraction) return grouped;
  // Przecinek bywa też separatorem tysięcy - wtedy ułamek oddziela kropka.
  return `${grouped}${lang === "pl" && delimiter !== "," ? "," : "."}${fraction}`;
}

export function CounterWidget({ content, lang }: CounterWidgetProps): ReactElement {
  const target = Math.max(0, getNum(content, "value", 0));
  const from = Math.max(0, getNum(content, "from", 0));
  const duration = Math.max(200, getNum(content, "durationMs", 2000));
  const prefix = getStr(content, "prefix");
  const suffix = getStr(content, "suffix");
  const delimiter = getStr(content, "delimiter") || ",";
  const label =
    getStr(content, lang === "pl" ? "label_pl" : "label_en") ||
    getStr(content, "label_pl") ||
    getStr(content, "label_en");
  const alignRaw = getStr(content, "align") || "center";
  const align: "left" | "center" | "right" =
    alignRaw === "left" ? "left" : alignRaw === "right" ? "right" : "center";
  const accent = getStr(content, "accentColor");
  const numberSize = Math.max(20, getNum(content, "numberSize", 72));
  const labelSize = Math.max(10, getNum(content, "labelSize", 14));

  // `null` = animacja nie trwa, widać bieżącą wartość docelową (także po jej
  // zmianie w edytorze).
  const [progress, setProgress] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  const startedRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el || startedRef.current || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    setProgress(0);
    const observer = new IntersectionObserver(
      (entries) => {
        if (startedRef.current || !entries.some((entry) => entry.isIntersecting)) return;
        startedRef.current = true;
        observer.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          setProgress(t < 1 ? t : null);
          if (t < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.35 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
      setProgress(null);
    };
  }, [duration]);

  const shown = progress === null ? target : from + (target - from) * easeOutCubic(progress);

  const style: CSSProperties = {
    textAlign: align,
    color: accent || undefined,
  };

  return (
    <div ref={ref} className="w-full py-4" style={style}>
      <div
        className="font-bold leading-none tabular-nums"
        style={{ fontSize: `${numberSize}px`, color: accent || undefined, fontFamily: "inherit" }}
        aria-label={`${prefix}${target}${suffix}${label ? ` ${label}` : ""}`}
      >
        {prefix}
        {formatNumber(shown, decimalsOf(target), delimiter, lang)}
        {suffix}
      </div>
      {label ? (
        <div
          className="mt-2 uppercase tracking-wider text-muted-foreground"
          style={{ fontSize: `${labelSize}px`, fontFamily: "inherit" }}
        >
          {label}
        </div>
      ) : null}
    </div>
  );
}
