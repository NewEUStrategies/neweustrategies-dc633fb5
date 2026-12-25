// Atom: 3x3 anchor picker for "self position" inside a column cell.
// Combines selfJustify (X) and selfAlign (Y). Includes a separate stretch toggle.
import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { PropField } from "./PropField";
import type { CommonStyle } from "@/lib/builder/types";
import "@/lib/i18n-builder";

type J = NonNullable<CommonStyle["selfJustify"]>;
type A = NonNullable<CommonStyle["selfAlign"]>;

const COLS = [
  { v: "start", label: "builder.common.left" },
  { v: "center", label: "builder.common.center" },
  { v: "end", label: "builder.common.right" },
] as const satisfies ReadonlyArray<{ v: J; label: string }>;
const ROWS = [
  { v: "start", label: "builder.common.top" },
  { v: "center", label: "builder.common.center" },
  { v: "end", label: "builder.common.bottom" },
] as const satisfies ReadonlyArray<{ v: A; label: string }>;

interface Props {
  justify: J | undefined;
  align: A | undefined;
  onChange: (next: { justify?: J; align?: A }) => void;
  /** Widget na całą szerokość kolumny nie ma dokąd się przesunąć w poziomie. */
  horizontal?: boolean;
}

export function PositionAnchor({ justify, align, onChange, horizontal = true }: Props) {
  const { t } = useTranslation();
  const j = justify ?? "auto";
  const a = align ?? "auto";
  const stretched = a === "stretch";

  return (
    <div className="space-y-2">
      <div className="flex items-end gap-2">
        <div
          className={`inline-grid ${horizontal ? "grid-cols-3" : "grid-cols-1"} gap-1 p-1 rounded-[6px] border border-border bg-muted/30`}
        >
          {ROWS.map((row) =>
            (horizontal ? COLS : COLS.slice(0, 1)).map((col) => {
              const active = (!horizontal || j === col.v) && a === row.v;
              const name = horizontal ? `${t(row.label)} • ${t(col.label)}` : t(row.label);
              return (
                <button
                  key={`${row.v}-${col.v}`}
                  type="button"
                  aria-pressed={active}
                  aria-label={name}
                  onClick={() => onChange({ justify: horizontal ? col.v : justify, align: row.v })}
                  className={`w-7 h-7 rounded flex items-center justify-center transition ${
                    active
                      ? "bg-brand text-brand-foreground"
                      : "bg-background text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                  title={name}
                >
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
                </button>
              );
            }),
          )}
        </div>
        <button
          type="button"
          disabled={justify === undefined && align === undefined}
          onClick={() => onChange({ justify: undefined, align: undefined })}
          aria-label={t("builder.position.default")}
          title={t("builder.position.default")}
          className="editor-panel-icon-button border border-border disabled:cursor-not-allowed disabled:opacity-30"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
      <PropField label={t("builder.position.stretchV")} inline>
        <Switch
          checked={stretched}
          onCheckedChange={(on) => onChange({ justify, align: on ? "stretch" : "auto" })}
        />
      </PropField>
      {horizontal ? null : (
        <p className="text-[11px] text-muted-foreground">{t("builder.position.fullWidthHint")}</p>
      )}
    </div>
  );
}
