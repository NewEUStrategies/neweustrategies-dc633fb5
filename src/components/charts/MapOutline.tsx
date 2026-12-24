// Granice i obrys państw na mapie danych i mapie stanowisk. Reguły jadą z płótnem mapy, więc
// strona bez mapy ich nie pobiera; reszta wyglądu mapy leży w map.css.
import { WidgetStyleSheet } from "@/components/builder/organisms/widget-view/widgetStyleSheets";
import { MAP_BORDER } from "@/lib/maps/mapTone";

// Na bladym wypełnieniu linia w kolorze karty ginie, więc granica jest tam z tuszu (`paleIn`).
// Przeglądarka bez `light-dark()` zostaje przy linii w kolorze karty.
const CSS = `
.neh-map-canvas .neh-country[data-pale=both]{stroke:${MAP_BORDER}}
@supports (color:light-dark(red,red)){
.neh-map-canvas .neh-country[data-pale=light]{stroke:light-dark(${MAP_BORDER},var(--card))}
.neh-map-canvas .neh-country[data-pale=dark]{stroke:light-dark(var(--card),${MAP_BORDER})}
}
@media (prefers-reduced-motion:no-preference){.neh-map-outline path{animation:neh-map-outline .2s ease-out}}
@keyframes neh-map-outline{from{opacity:0}}
`;

/** Stoi poza `<svg>`, bo React nie przenosi stamtąd arkusza do `<head>`. */
export function MapBorderStyles() {
  return <WidgetStyleSheet name="neh-map-borders" css={CSS} />;
}

export interface OutlinedShape {
  id: string;
  d: string;
}

/** Kopia wskazanych kształtów na końcu rysunku: halo w kolorze karty pod tuszem. */
export function MapOutline({ shapes }: { shapes: readonly OutlinedShape[] }) {
  if (shapes.length === 0) return null;
  return (
    <g
      className="neh-map-outline"
      data-outline={shapes.map(({ id }) => id).join(" ")}
      aria-hidden="true"
    >
      {/* Najpierw WSZYSTKIE halo, potem wszystkie tusze: przy dwóch sąsiadach (fokus
          i wskazanie) halo drugiego nie zamaluje tuszu pierwszego na wspólnej granicy. */}
      {(["halo", "ink"] as const).map((tone) =>
        shapes.map(({ id, d }) => (
          <path
            key={`${tone}-${id}`}
            d={d}
            fillRule="evenodd"
            className={`neh-map-outline-${tone}`}
            vectorEffect="non-scaling-stroke"
          />
        )),
      )}
    </g>
  );
}
