// Nazwy miejscowości nad mapą świata i mapą połączeń: HTML, więc nie skalują się z rysunkiem,
// mają prawdziwą szerokość i mogą pokazać zdjęcie oraz rolę osoby. Miejsce każdej nazwy wybiera
// `placeLabels`. Czytnik ekranu dostaje nazwy z kropek i z listy, dlatego tu są ukryte.
import type { CSSProperties } from "react";
import { createIsomorphicFn } from "@tanstack/react-start";
import {
  WidgetSheetFile,
  WidgetStyleSheet,
} from "@/components/builder/organisms/widget-view/widgetStyleSheets";
import { realHref } from "@/lib/content/linkAddress";
import { isInside, pointPercent, type ViewBox } from "@/lib/maps/worldMapGeo";
import {
  LABEL_PLACES_CSS,
  LABEL_SIZES,
  type LabelLayout,
  type MapPlace,
} from "@/lib/maps/mapLabels";
import { safeImageUrl } from "@/lib/sanitizePure";
import mapLabelsCss from "./map-labels.css?inline";
import mapLabelsCssUrl from "./map-labels.css?url";
import type { PlaceEvents } from "./usePointedPlace";

const serverCss = createIsomorphicFn()
  .server(() => mapLabelsCss)
  .client(() => null);

/**
 * Arkusz nazw. Mapa wypisuje go od pierwszego renderu, także na serwerze: arkusz dochodzący dopiero
 * z rysunkiem wstrzymuje React, a ten na ten czas chowa cały widget.
 */
export const MapLabelStyles = () => (
  <WidgetSheetFile name="nes-map-labels" url={mapLabelsCssUrl} css={serverCss()} />
);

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
    // „Rozmiar tekstu” z panelu nie dotyczy nazw: ich miejsca są policzone dla stałego rozmiaru.
    <div className="nes-map-labels" aria-hidden data-typography-exempt="">
      <WidgetStyleSheet name="nes-map-label-places" css={LABEL_PLACES_CSS} />
      {places.map(({ key, point, xy }) => {
        if (!point.label || !isInside(view, xy)) return null;
        const { left, top } = pointPercent(view, xy);
        const href = realHref(point.href);
        const avatar = safeImageUrl(point.avatar);
        const Box = href ? "a" : "span";
        const { onMouseEnter, onMouseLeave } = eventsOf(key);
        return (
          <Box
            key={key}
            {...(href ? { href, tabIndex: -1 } : {})}
            className="nes-map-label"
            style={
              {
                "--nes-map-left": left.toFixed(2),
                "--nes-map-top": top.toFixed(2),
              } as CSSProperties
            }
            data-place={key}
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
                  className="nes-map-chip__photo object-cover"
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
