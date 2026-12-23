// Atom: 3x3 anchor picker for "self position" inside a column cell.
// Combines selfJustify (X) and selfAlign (Y). Includes a separate stretch toggle.
import { useTranslation } from "react-i18next";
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
}

export function PositionAnchor({ justify, align, onChange }: Props) {
  const { t } = useTranslation();
  const j = justify ?? "auto";
  const a = align ?? "auto";
  const stretched = a === "stretch";

  return (
    <div className="space-y-2">
      <div className="inline-grid grid-cols-3 gap-1 p-1 rounded border border-border bg-muted/30">
        {ROWS.map((row) =>
          COLS.map((col) => {
            const active = j === col.v && a === row.v;
            const name = `${t(row.label)} • ${t(col.label)}`;
            return (
              <button
                key={`${row.v}-${col.v}`}
                type="button"
                aria-pressed={active}
                aria-label={name}
                onClick={() => onChange({ justify: col.v, align: row.v })}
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
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange({ justify: undefined, align: undefined })}
          className="text-[11px] underline text-muted-foreground hover:text-foreground"
        >
          {t("builder.position.default")}
        </button>
        <label className="flex items-center gap-1 text-[11px]">
          <input
            type="checkbox"
            checked={stretched}
            onChange={(e) => onChange({ justify, align: e.target.checked ? "stretch" : "auto" })}
          />
          {t("builder.position.stretchV")}
        </label>
      </div>
    </div>
  );
}
