// Visual structure picker - shows Elementor-like column-layout thumbnails.
// Each variant renders a small preview of the column proportions, click to
// insert or drag onto the canvas between existing sections to place it at a
// specific position.
import { Plus } from "@/lib/lucide-shim";
import { SECTION_STRUCTURE_MIME } from "@/lib/builder/dndMime";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

type Structure = { spans: number[]; label: string };

const STRUCTURES: Structure[] = [
  { spans: [12], label: "1 kolumna" },
  { spans: [6, 6], label: "1/2 · 1/2" },
  { spans: [4, 8], label: "1/3 · 2/3" },
  { spans: [8, 4], label: "2/3 · 1/3" },
  { spans: [3, 9], label: "1/4 · 3/4" },
  { spans: [9, 3], label: "3/4 · 1/4" },
  { spans: [4, 4, 4], label: "1/3 × 3" },
  { spans: [3, 6, 3], label: "1/4 · 1/2 · 1/4" },
  { spans: [6, 3, 3], label: "1/2 · 1/4 · 1/4" },
  { spans: [3, 3, 6], label: "1/4 · 1/4 · 1/2" },
  { spans: [3, 3, 3, 3], label: "1/4 × 4" },
  { spans: [6, 2, 2, 2], label: "1/2 + 1/6 × 3" },
  { spans: [2, 2, 2, 6], label: "1/6 × 3 + 1/2" },
  { spans: [1, 1, 1, 1, 1], label: "1/5 × 5" },
];

interface Props {
  onPick: (spans: number[]) => void;
  /** Compact size for inline drop zones. Default false = full size. */
  compact?: boolean;
}

export function StructurePicker({ onPick, compact = false }: Props) {
  const { t } = useTranslation();
  const labelOf = (s: Structure) =>
    s.spans.length === 1 ? t("builder.chrome.oneColumn") : s.label;
  const h = compact ? "h-12" : "h-16";
  const gap = compact ? "gap-[2px]" : "gap-1";
  return (
    // Liczba kolumn wynika z miejsca: ten sam wybór stoi w wąskim panelu, na
    // pustej stronie i w pustym kontenerze o dowolnej szerokości.
    <div
      className={
        compact
          ? "grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2"
          : "grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-2"
      }
    >
      {STRUCTURES.map((s, i) => {
        const total = s.spans.reduce((a, b) => a + b, 0);
        return (
          <button
            key={i}
            type="button"
            draggable
            onDragStart={(e) => {
              // Custom MIME picked up by VisualCanvas' native DnD handlers;
              // no side-effects on the doc happen until drop resolves.
              e.dataTransfer.effectAllowed = "copy";
              e.dataTransfer.setData(SECTION_STRUCTURE_MIME, JSON.stringify(s.spans));
              e.dataTransfer.setData("text/plain", labelOf(s));
            }}
            onClick={() => onPick(s.spans)}
            title={t("builder.chrome.insertSection", { label: labelOf(s) })}
            aria-label={t("builder.chrome.insertSection", { label: labelOf(s) })}
            className={`relative ${h} bg-muted/30 hover:bg-muted hover:border-brand border border-border rounded-[6px] flex flex-col items-stretch justify-stretch p-1.5 transition group cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
          >
            <div className={`flex-1 flex ${gap} items-stretch`}>
              {s.spans.map((sp, j) => (
                <div
                  key={j}
                  style={{ flexBasis: `${(sp / total) * 100}%` }}
                  className="bg-muted-foreground/25 group-hover:bg-brand/60 rounded-[2px] transition pointer-events-none"
                />
              ))}
            </div>
            <div className="mt-1 text-[11px] leading-tight text-muted-foreground group-hover:text-brand truncate pointer-events-none">
              {labelOf(s)}
            </div>
            <Plus className="absolute top-0.5 right-0.5 w-2.5 h-2.5 opacity-0 group-hover:opacity-100 text-brand pointer-events-none" />
          </button>
        );
      })}
    </div>
  );
}
