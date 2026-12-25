// Jedno albo dwa państwa zamiast całego regionu, z granicami administracyjnymi
// i wartościami regionów. Wspólny dla map w obu edytorach i na pulpicie.
import { lazy, Suspense, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-map-editor";
import { ChoiceSelect } from "@/components/admin/editor-panel/fields/ChoiceSelect";
import { PanelField } from "@/components/admin/editor-panel/PanelField";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { chartLangFrom } from "@/lib/charts/format";
import { countryLabel } from "@/lib/charts/countryName";
import { MAP_DETAIL_CODES, parseMapFocus } from "@/lib/charts/mapFocus";
import { useChartEditorT } from "./chartEditorI18n";

const MapDivisionEditor = lazy(() => import("./MapDivisionEditor"));

interface Props {
  /** Kody ISO-2 po przecinku. */
  value: unknown;
  onFocusChange: (countries: string) => void;
  showDivisions: boolean;
  onDivisionsChange: (show: boolean) => void;
  divisionData?: unknown;
  /** Bez zapisu wartości regionów (pulpit) nie ma ich edytora. */
  onDivisionDataChange?: (data: string) => void;
}

export function MapFocusPicker({
  value,
  onFocusChange,
  showDivisions,
  onDivisionsChange,
  divisionData,
  onDivisionDataChange,
}: Props) {
  const t = useChartEditorT();
  const lang = chartLangFrom(useTranslation().i18n.language);
  const [editing, setEditing] = useState(false);
  const [first = "", second = ""] = parseMapFocus(value);
  const countries = useMemo(
    () =>
      MAP_DETAIL_CODES.map((code) => ({ value: code, label: countryLabel(code, lang) })).sort(
        (a, b) => a.label.localeCompare(b.label, lang),
      ),
    [lang],
  );
  const pick = (...codes: string[]) => onFocusChange([...new Set(codes)].filter(Boolean).join(","));

  return (
    <div className="flex flex-wrap items-end gap-3 text-xs">
      <div className="min-w-0 flex-1 basis-44">
        <PanelField label={t("mapEditor.focus.country")}>
          <ChoiceSelect
            value={first}
            options={[{ value: "", label: t("mapEditor.focus.overview") }, ...countries]}
            onChange={(code) => pick(code, code && second)}
          />
        </PanelField>
      </div>
      {first ? (
        <>
          <div className="min-w-0 flex-1 basis-44">
            <PanelField label={t("mapEditor.focus.compare")}>
              <ChoiceSelect
                value={second}
                options={[
                  { value: "", label: t("mapEditor.focus.single") },
                  ...countries.filter((country) => country.value !== first),
                ]}
                onChange={(code) => pick(first, code)}
              />
            </PanelField>
          </div>
          <div className="min-w-0 flex-1 basis-44">
            <PanelField label={t("mapEditor.focus.divisions")} inline>
              <Switch checked={showDivisions} onCheckedChange={onDivisionsChange} />
            </PanelField>
          </div>
          {showDivisions && onDivisionDataChange ? (
            <div className="w-full min-w-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                aria-expanded={editing}
                onClick={() => setEditing((open) => !open)}
              >
                {t("mapEditor.focus.edit")}
              </Button>
              {editing ? (
                <Suspense fallback={<p role="status">{t("mapEditor.focus.loading")}</p>}>
                  <MapDivisionEditor
                    key={`${first},${second}`}
                    countries={[first, second].filter(Boolean)}
                    lang={lang}
                    raw={divisionData}
                    onChange={onDivisionDataChange}
                  />
                </Suspense>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
