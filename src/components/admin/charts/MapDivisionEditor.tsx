import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminSelect } from "@/components/admin/blocks/AdminSelect";
import { countryLabel } from "@/lib/charts/countryName";
import { countryDetailQueryOptions } from "@/lib/charts/mapFocus";
import { parseDivisionData } from "@/lib/charts/parse";
import { DIVISION_COLORS, type DivisionColor, type DivisionData } from "@/lib/charts/types";
import { useChartEditorT, type EditorLang } from "./chartEditorI18n";
import { formatCellNumber, readCellDraft } from "./gridCellValue";
import "@/lib/i18n-map-editor";

const colorNames: Record<DivisionColor, string> = {
  3: "mapEditor.focus.sage",
  4: "mapEditor.focus.plum",
  8: "mapEditor.focus.olive",
  14: "mapEditor.focus.amethyst",
  20: "mapEditor.focus.fuchsia",
  21: "mapEditor.focus.raspberry",
};
const input =
  "min-w-0 w-full rounded-[var(--chart-radius)] border border-input bg-background px-2 text-xs";

type Props = {
  countries: string[];
  lang: EditorLang;
  raw: unknown;
  onChange: (serialized: string) => void;
};
type Row = DivisionData[string];

function RegionValue({
  name,
  row,
  lang,
  save,
}: {
  name: string;
  row?: Row;
  lang: EditorLang;
  save: (row?: Row) => void;
}) {
  const t = useChartEditorT(lang);
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && !readCellDraft(draft).ok;
  function commit() {
    if (draft === null) return;
    const parsed = readCellDraft(draft);
    if (!parsed.ok) return;
    if (parsed.value !== (row?.value ?? null))
      save(parsed.value === null ? undefined : { ...row, value: parsed.value });
    setDraft(null);
  }
  return (
    <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(4rem,1fr)_minmax(5rem,1.2fr)] items-center gap-2 border-b border-border py-1.5">
      <span className="break-words">{name}</span>
      <input
        className={input + " tabular-nums aria-[invalid=true]:border-destructive"}
        aria-label={name + " · " + t("mapEditor.focus.value")}
        aria-invalid={invalid || undefined}
        inputMode="decimal"
        value={draft ?? formatCellNumber(row?.value ?? null, lang)}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
          if (event.key === "Escape") {
            event.stopPropagation();
            setDraft(null);
          }
        }}
      />
      {row ? (
        <div className="flex min-w-0 items-center gap-1">
          {row.color && (
            <span
              className="size-2.5 shrink-0 rounded-sm"
              aria-hidden
              style={{ background: "var(--chart-" + row.color + ")" }}
            />
          )}
          <AdminSelect
            className="h-9 text-xs"
            aria-label={name + " · " + t("mapEditor.focus.color")}
            value={row.color ?? ""}
            onChange={(event) =>
              save({
                value: row.value,
                color: DIVISION_COLORS.find((n) => String(n) === event.target.value),
              })
            }
          >
            <option value="">{t("mapEditor.focus.auto")}</option>
            {DIVISION_COLORS.map((n) => (
              <option key={n} value={String(n)}>
                {t(colorNames[n])}
              </option>
            ))}
          </AdminSelect>
        </div>
      ) : (
        <span aria-hidden className="text-muted-foreground">
          —
        </span>
      )}
      {invalid && (
        <span role="alert" className="col-span-3 text-destructive">
          {t("mapEditor.focus.invalid")}
        </span>
      )}
    </div>
  );
}

export default function MapDivisionEditor({ countries, lang, raw, onChange }: Props) {
  const t = useChartEditorT(lang);
  const [country, pick] = useState(countries[0]);
  const [search, find] = useState("");
  const { data, isError, refetch } = useQuery(countryDetailQueryOptions(country));
  const values = useMemo(() => parseDivisionData(raw), [raw]);
  const divisions = useMemo(
    () => [...(data?.divisions ?? [])].sort((a, b) => a[lang].localeCompare(b[lang], lang)),
    [data, lang],
  );
  const visible = divisions.filter((d) =>
    [d.pl, d.en, d.id]
      .join(" ")
      .toLocaleLowerCase(lang)
      .includes(search.trim().toLocaleLowerCase(lang)),
  );
  function update(id: string, row?: Row) {
    const next = { ...values };
    if (row) next[id] = row;
    else delete next[id];
    onChange(Object.keys(next).length ? JSON.stringify(next) : "");
  }
  return (
    <div className="mt-2 grid min-w-0 gap-2 rounded-[var(--chart-radius)] border border-border p-2">
      <p className="text-muted-foreground">{t("mapEditor.focus.hint")}</p>
      <div className="flex flex-wrap gap-2">
        {countries.map((code) => (
          <button
            type="button"
            className="min-h-8 rounded-[var(--chart-radius)] border border-border px-2 aria-pressed:bg-muted"
            aria-pressed={country === code}
            key={code}
            onClick={() => {
              pick(code);
              find("");
            }}
          >
            {countryLabel(code, lang)}
          </button>
        ))}
      </div>
      {isError ? (
        <p role="alert">
          {t("mapEditor.focus.error")}{" "}
          <button type="button" className="underline" onClick={() => void refetch()}>
            {t("mapEditor.focus.retry")}
          </button>
        </p>
      ) : !data ? (
        <p role="status">{t("mapEditor.focus.loading")}</p>
      ) : !divisions.length ? (
        <p>{t("mapEditor.focus.none")}</p>
      ) : (
        <>
          <input
            type="search"
            className={input}
            placeholder={t("mapEditor.focus.search")}
            aria-label={t("mapEditor.focus.search")}
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          <div className="max-h-72 overflow-y-auto px-1">
            {!visible.length && <p role="status">{t("mapEditor.focus.empty")}</p>}
            {visible.map((d) => (
              <RegionValue
                key={d.id}
                name={d[lang]}
                row={values[d.id]}
                lang={lang}
                save={(row) => update(d.id, row)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
