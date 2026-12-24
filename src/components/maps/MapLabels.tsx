// Nazwy miejscowości nad mapą świata i mapą połączeń: HTML, więc nie skalują się z rysunkiem,
// mają prawdziwą szerokość i mogą pokazać zdjęcie oraz rolę osoby. Miejsce każdej nazwy wybiera
// `placeLabels`. Czytnik ekranu dostaje nazwy z kropek i z listy, dlatego tu są ukryte.
import { WidgetStyleSheet } from "@/components/builder/organisms/widget-view/widgetStyleSheets";
import { realHref } from "@/lib/content/linkAddress";
import { pointPercent, type ViewBox } from "@/lib/maps/worldMapGeo";
import {
  LABEL_PLACES_CSS,
  LABEL_SIZES,
  type LabelLayout,
  type MapPlace,
} from "@/lib/maps/mapLabels";
import { safeImageUrl } from "@/lib/sanitizePure";
// Arkusz jako zasób React 19, z tego samego powodu co `world-map.css` (patrz `WorldMap.tsx`).
import mapLabelsCssUrl from "./map-labels.css?url";
import type { PlaceEvents } from "./usePointedPlace";

/** Miejsca nazwy i szerokości mapy, od których się mieści; na węższej czeka na wskazanie kropki. */
function spotAttributes(layout: LabelLayout, key: string): Record<string, string | number> {
  const entries = LABEL_SIZES.flatMap((size) => {
    const place = layout[size].get(key);
    return place
      ? [
          [`data-${size}`, place.spot],
          [`data-${size}-from`, place.from ?? "hover"],
        ]
      : [];
  });
  return Object.fromEntries(entries);
}

export function MapLabels({
  places,
  layout,
  view,
  pointed,
  isDim,
  eventsOf,
  chipClassName = "",
}: {
  places: readonly MapPlace[];
  layout: LabelLayout;
  view: ViewBox;
  /** Wskazana miejscowość. */
  pointed: string | null;
  /** Nazwa spoza wskazanego połączenia jest przygaszona. */
  isDim: (key: string) => boolean;
  eventsOf: (key: string) => PlaceEvents;
  chipClassName?: string;
}) {
  return (
    <div className="nes-map-labels" aria-hidden>
      <link rel="stylesheet" href={mapLabelsCssUrl} precedence="default" />
      <WidgetStyleSheet name="nes-map-label-places" css={LABEL_PLACES_CSS} />
      {places.map(({ key, point, xy }) => {
        const { left, top } = pointPercent(view, xy);
        if (!point.label || left < -5 || left > 105 || top < -5 || top > 105) return null;
        const href = realHref(point.href);
        const avatar = safeImageUrl(point.avatar);
        const Box = href ? "a" : "span";
        const { onMouseEnter, onMouseLeave } = eventsOf(key);
        return (
          <Box
            key={key}
            {...(href ? { href, tabIndex: -1 } : {})}
            className="nes-map-label"
            style={{ left: `${left.toFixed(2)}%`, top: `${top.toFixed(2)}%` }}
            {...spotAttributes(layout, key)}
            data-active={pointed === key ? "true" : undefined}
            data-dim={isDim(key) ? "" : undefined}
            data-tip-avoid=""
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
          >
            <span
              data-own-surface=""
              className={["nes-map-chip", chipClassName, avatar && "nes-map-chip--rich"]
                .filter(Boolean)
                .join(" ")}
            >
              {avatar && (
                <img
                  src={avatar}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="nes-map-chip__photo"
                />
              )}
              <span className="nes-map-chip__text">
                <span className="nes-map-chip__name">{point.label}</span>
                {point.role && <span className="nes-map-chip__role">{point.role}</span>}
              </span>
            </span>
          </Box>
        );
      })}
    </div>
  );
}
