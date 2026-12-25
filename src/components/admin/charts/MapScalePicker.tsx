// WYBÓR SCHEMATU BARW KARTOGRAMU - wspólny dla CMS Elementor i CMS Gutenberg.
//
// PRÓBKI SĄ PRAWDZIWE. Każda opcja pokazuje pięć klas policzonych tym samym
// modelem skali, który maluje mapę (`mapScale`), więc próbka to wyrażenia CSS
// na tokenach `--chart-map-*` i przełącza się razem z motywem. Obok stoi nazwa
// schematu, bo kolor nie może być jedynym nośnikiem wyboru.
//
// Pod wyborem jest legenda czytelnika policzona z BIEŻĄCYCH danych: redaktor
// widzi granice klas, zanim opublikuje mapę. Liczbę klas, metodę podziału
// i środek skali ustawiają zwykłe pola opcji obok.
import { useId, useMemo, type CSSProperties } from "react";
import { Check } from "lucide-react";
import "@/lib/i18n-map-editor";
import { MapLegend } from "@/components/charts/MapLegend";
import { mapPaintOf } from "@/components/charts/mapPaint";
import { useFieldLabel } from "@/components/ui/fieldLabel";
import { mapScale } from "@/lib/charts/kinds/mapScale";
import { MAP_SCHEMES, type DataMapConfig, type MapScheme } from "@/lib/charts/types";
import { cn } from "@/lib/utils";
import { useChartEditorT } from "./chartEditorI18n";
import { drawnMapValues, hasCountryWithoutValue } from "./mapGridState";
import { useMapCountries } from "./useMapCountries";

const SCHEME_KEYS: Record<MapScheme, string> = {
  blue: "mapEditor.schemes.blue",
  slate: "mapEditor.schemes.slate",
  accent: "mapEditor.schemes.accent",
  diverging: "mapEditor.schemes.diverging",
};

/**
 * Pięć klas schematu na wartościach wzorcowych. Rozbieżny dostaje dziedzinę
 * symetryczną wokół zera, więc środkowa próbka to jego neutralny środek.
 */
function rampSwatches(scheme: MapScheme): string[] {
  const diverging = scheme === "diverging";
  const values = diverging ? [-2, -1, 0, 1, 2] : [0, 1, 2, 3, 4];
  return mapScale(values, scheme, 5, "equal", diverging ? 0 : null).classes.map((c) => c.color);
}

const SWATCHES: Record<MapScheme, string[]> = {
  blue: rampSwatches("blue"),
  slate: rampSwatches("slate"),
  accent: rampSwatches("accent"),
  diverging: rampSwatches("diverging"),
};

/** Farba próbki przez własność niestandardową (`.neh-map-swatch` w `map.css`), jak w legendzie. */
function swatchStyle(color: string): CSSProperties {
  return { ["--neh-map-swatch" as string]: color } as CSSProperties;
}

interface Props {
  /** Mapa, którą narysuje strona. */
  config: DataMapConfig;
  onChange: (scheme: MapScheme) => void;
  /** Język treści: liczby i napisy legendy czytelnika. */
  docLang: "pl" | "en";
}

export function MapScalePicker({ config, onChange, docLang }: Props) {
  const t = useChartEditorT();
  const group = useId();
  const labelId = useFieldLabel();
  const { scheme, classes, method, midpoint, unit } = config;
  const { ids } = useMapCountries(config.region, config.focusCountries).lookup;
  const scale = useMemo(
    () => mapScale(drawnMapValues(config.values, ids), scheme, classes, method, midpoint),
    [config.values, ids, scheme, classes, method, midpoint],
  );
  const showNoData = hasCountryWithoutValue(config.values, ids);

  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-labelledby={labelId} className="space-y-1.5">
        {MAP_SCHEMES.map((option) => (
          <label
            key={option}
            data-map-scheme={option}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-[6px] border px-2 py-1.5 text-xs",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
              option === scheme ? "border-foreground" : "border-border hover:border-foreground/50",
            )}
          >
            <input
              type="radio"
              name={group}
              value={option}
              checked={option === scheme}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            <span aria-hidden className="flex shrink-0 gap-px">
              {SWATCHES[option].map((color, i) => (
                <span key={i} className="neh-map-swatch" style={swatchStyle(color)} />
              ))}
            </span>
            <span className="min-w-0 flex-1 first-letter:uppercase">{t(SCHEME_KEYS[option])}</span>
            {option === scheme ? <Check aria-hidden className="h-3.5 w-3.5 shrink-0" /> : null}
          </label>
        ))}
      </div>
      <div className="space-y-1 rounded-md border border-border/60 p-2" data-map-legend-preview>
        <p className="text-[11px] font-medium text-muted-foreground">
          {t("mapEditor.scale.legend")}
        </p>
        {scale.classes.length === 0 && !showNoData ? (
          <p className="text-[11px] text-muted-foreground">{t("mapEditor.scale.legendEmpty")}</p>
        ) : (
          <MapLegend
            scale={scale}
            // Ta sama farba, którą maluje mapa.
            colorOf={(value) => mapPaintOf(scale, scheme, value, "light").style}
            method={method}
            lang={docLang}
            unit={unit}
            showNoData={showNoData}
          />
        )}
      </div>
    </div>
  );
}
