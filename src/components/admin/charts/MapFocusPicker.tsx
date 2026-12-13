import { lazy, Suspense, useMemo, useState } from "react";
import { MAP_DETAIL_CODES, parseMapFocus } from "@/lib/charts/mapFocus";
import { AdminSelect } from "@/components/admin/blocks/AdminSelect";
import { useChartEditorT, type EditorLang } from "./chartEditorI18n";
import "@/lib/i18n-map-editor";

const MapDivisionEditor = lazy(() => import("./MapDivisionEditor"));

interface Props {
  divisionData?: unknown;
  onDivisionDataChange?: (data: string) => void;
  lang: EditorLang;
  value: unknown;
  showDivisions: boolean;
  onFocusChange: (countries: string) => void;
  onDivisionsChange: (show: boolean) => void;
}

export function MapFocusPicker({
  lang,
  value,
  showDivisions,
  onFocusChange,
  onDivisionsChange,
  divisionData,
  onDivisionDataChange,
}: Props) {
  const t = useChartEditorT(lang);
  const [editing, setEditing] = useState(false);
  const [first = "", second = ""] = parseMapFocus(value);
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([lang], { type: "region" });
    const sort = new Intl.Collator(lang);
    return MAP_DETAIL_CODES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) =>
      sort.compare(a.name, b.name),
    );
  }, [lang]);
  const options = (exclude: string) =>
    countries
      .filter(({ code }) => code !== exclude)
      .map(({ code, name }) => (
        <option key={code} value={code}>
          {name}
        </option>
      ));

  return (
    <div className="flex flex-wrap items-end gap-3 text-xs">
      <label className="grid min-w-0 flex-1 basis-44 gap-1">
        {t("mapEditor.focus.country")}
        <AdminSelect
          className="h-9 text-xs"
          value={first}
          onChange={(event) => {
            const code = event.target.value;
            onFocusChange(code && second && code !== second ? code + "," + second : code);
          }}
        >
          <option value="">{t("mapEditor.focus.overview")}</option>
          {options("")}
        </AdminSelect>
      </label>
      {first && (
        <>
          <label className="grid min-w-0 flex-1 basis-44 gap-1">
            {t("mapEditor.focus.compare")}
            <AdminSelect
              className="h-9 text-xs"
              value={second}
              onChange={(event) =>
                onFocusChange([first, event.target.value].filter(Boolean).join(","))
              }
            >
              <option value="">{t("mapEditor.focus.single")}</option>
              {options(first)}
            </AdminSelect>
          </label>
          <label className="flex min-h-9 items-center gap-2">
            <input
              type="checkbox"
              checked={showDivisions}
              onChange={(event) => onDivisionsChange(event.target.checked)}
            />
            {t("mapEditor.focus.divisions")}
          </label>
          {showDivisions && onDivisionDataChange && (
            <div className="w-full min-w-0">
              <button
                type="button"
                className="min-h-9 rounded-[var(--chart-radius)] border border-border px-3 font-medium hover:bg-muted"
                aria-expanded={editing}
                onClick={() => setEditing((v) => !v)}
              >
                {t("mapEditor.focus.edit")}
              </button>
              {editing && (
                <Suspense fallback={<p role="status">{t("mapEditor.focus.loading")}</p>}>
                  <MapDivisionEditor
                    key={first + "," + second}
                    countries={[first, second].filter(Boolean)}
                    lang={lang}
                    raw={divisionData}
                    onChange={onDivisionDataChange}
                  />
                </Suspense>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
