// Granice i obrys państw na mapie danych i mapie stanowisk. Reguły jadą z płótnem mapy, więc
// strona bez mapy ich nie pobiera; reszta wyglądu mapy leży w map.css.
import { WidgetStyleSheet } from "@/components/builder/organisms/widget-view/widgetStyleSheets";
import { MAP_BORDER } from "@/lib/maps/mapTone";

// Na bladym wypełnieniu linia w kolorze karty ginie, więc granica jest tam z tuszu (`paleIn`).
// Zmienne stoją na zakresach motywu jak pozostałe kolory, więc jasna sekcja na ciemnej
// stronie (i odwrotnie) dostaje właściwą linię.
const CSS = `
:root,.light{--neh-pale-light:${MAP_BORDER};--neh-pale-dark:var(--card)}
.dark{--neh-pale-light:var(--card);--neh-pale-dark:${MAP_BORDER}}
@media print{.dark .neh-map-canvas{--neh-pale-light:${MAP_BORDER};--neh-pale-dark:var(--card)}}
.neh-map-canvas .neh-country[data-pale=both]{stroke:${MAP_BORDER}}
.neh-map-canvas .neh-country[data-pale=light]{stroke:var(--neh-pale-light)}
.neh-map-canvas .neh-country[data-pale=dark]{stroke:var(--neh-pale-dark)}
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
