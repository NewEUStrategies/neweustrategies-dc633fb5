// Explorer stanowisk państw członkowskich UE dla dossier trackera.
//
// Wzorzec "EU Coalition Explorer" (ECFR): mapa choropletowa Europy koduje
// stanowisko każdego państwa (za / przeciw / podzielone / brak stanowiska)
// kolorem kategorycznym z palety wykresów. Geometria NIE podróżuje w bundlu -
// współdzielimy pre-projektowany zasób public/geo/europe-50m.v3.json
// z ChoroplethMap (fetch + cache React Query, ISO2 = klucz kraju).
//
// Granice, obrys i wskazywanie (mysz, dotyk, klawiatura) są te same co na mapie danych.
// Kraje ze stanowiskiem są fokusowalne, a pełne wartości niesie przełączana tabela
// ChartFrame - tooltip nigdy nie jest jedyną drogą do danych. SSR renderuje ramę + tabelę,
// SVG dogrywa się po hydracji w miejsce shimmera o stałym aspekcie.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { mapAspect, mapBox } from "@/lib/charts/geoAspect";
import { geoAssetQueryOptions } from "@/lib/charts/geoQuery";
import { ChartFrame, CHART_TABLE_CLS } from "@/components/charts/ChartFrame";
import { MapBorderStyles, MapOutline } from "@/components/charts/MapOutline";
import { MAP_NODATA_SWATCH } from "@/components/charts/mapPaint";
import { MovingMapTooltip } from "@/components/charts/MovingMapTooltip";
import { useMapInteraction } from "@/components/charts/useMapInteraction";
import { useContainerWidth } from "@/hooks/useContainerWidth";
import {
  euCountryName,
  stanceLabel,
  stanceMeta,
  STANCE_META,
  type PositionStance,
} from "@/lib/tracker/euCountries";
import type { PolicyPosition } from "@/lib/tracker/queries";

const L = {
  pl: {
    stance: "Stanowisko",
    country: "Państwo",
    note: "Nota",
    loadError: "Nie udało się wczytać mapy.",
    help: {
      elements:
        "Każde państwo z zestawienia ma kolor swojego stanowiska z legendy. Państwa spoza zestawienia są jaśniejszym tłem i pokazują tylko nazwę.",
      colours:
        "Znaczenie kolorów i liczbę państw podaje legenda nad mapą. Kolor oznacza stanowisko, a nie jego siłę.",
      interactions:
        "Najedź na państwo albo stuknij je, aby zobaczyć stanowisko i notę. Stuknięcie poza mapą albo Escape zamyka tooltip. Pełny wykaz jest w tabeli danych.",
    },
  },
  en: {
    stance: "Position",
    country: "Country",
    note: "Note",
    loadError: "Map failed to load.",
    help: {
      elements:
        "Each country in this overview has the colour of its position in the legend. Countries outside it are a paler background and show only their name.",
      colours:
        "The legend above the map explains the colours and counts the countries. A colour stands for the position, not for its strength.",
      interactions:
        "Hover over or tap a country to see its position and note. A tap outside the map or Escape closes the tooltip. The data table holds the full list.",
    },
  },
} as const;

interface PolicyPositionsMapProps {
  positions: PolicyPosition[];
  lang: "pl" | "en";
  title: string;
  description?: string;
  className?: string;
}

/** Porządek sortowania tabeli: za -> przeciw -> podzielone -> brak. */
const STANCE_ORDER: Record<PositionStance, number> = {
  support: 0,
  oppose: 1,
  mixed: 2,
  undecided: 3,
};

/**
 * Znak zastępczy w kolumnie noty stanowiska. DYWIZ, nie pauza (U+2014) -
 * house style repozytorium dopuszcza tu wyłącznie dywiz, a to jest TREŚĆ
 * WIDOCZNA w tabeli alternatywnej dla mapy (czyta ją czytnik ekranu).
 * Nie idzie do słownika: znak zastępczy jest identyczny w PL i EN, a klucz
 * i18n dawałby tylko dwa miejsca do rozjechania.
 */
const NO_NOTE_DASH = "-";

export function PolicyPositionsMap({
  positions,
  lang,
  title,
  description,
  className,
}: PolicyPositionsMapProps) {
  const t = L[lang];
  const { ref: widthRef, width } = useContainerWidth<HTMLDivElement>(720);

  const geo = useQuery({
    ...geoAssetQueryOptions("europe"),
    enabled: typeof window !== "undefined",
  });

  const byCountry = useMemo(() => {
    const m = new Map<string, PolicyPosition>();
    for (const p of positions) m.set(p.country_code, p);
    return m;
  }, [positions]);

  const { svgRef, tooltip, shown, outlined, handlers, onFocus, setFocused } = useMapInteraction({
    geo: geo.data,
    regional: false,
    detailed: false,
    valueById: byCountry,
    drawWidth: width,
  });

  const counts = useMemo(() => {
    const c: Record<PositionStance, number> = { support: 0, oppose: 0, mixed: 0, undecided: 0 };
    for (const p of positions) {
      const key = stanceMeta(p.stance).key;
      c[key] += 1;
    }
    return c;
  }, [positions]);

  if (positions.length === 0) return null;

  const aspect = mapAspect("europe", geo.data);
  const mapHeight = Math.round(width * aspect);

  const noteOf = (p: PolicyPosition): string | null => {
    const note = lang === "en" ? p.note_en || p.note_pl : p.note_pl || p.note_en;
    return note?.trim() ? note.trim() : null;
  };

  const sorted = [...positions].sort((a, b) => {
    const byStance =
      STANCE_ORDER[stanceMeta(a.stance).key] - STANCE_ORDER[stanceMeta(b.stance).key];
    if (byStance !== 0) return byStance;
    return euCountryName(a.country_code, lang).localeCompare(
      euCountryName(b.country_code, lang),
      lang,
    );
  });

  const table = (
    <table className={CHART_TABLE_CLS.table}>
      <thead>
        <tr>
          <th scope="col" className={CHART_TABLE_CLS.th}>
            {t.country}
          </th>
          <th scope="col" className={CHART_TABLE_CLS.th}>
            {t.stance}
          </th>
          <th scope="col" className={CHART_TABLE_CLS.th}>
            {t.note}
          </th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((p) => (
          <tr key={p.country_code}>
            <th scope="row" className={`${CHART_TABLE_CLS.td} font-medium`}>
              {euCountryName(p.country_code, lang)}
            </th>
            <td className={CHART_TABLE_CLS.td}>{stanceLabel(p.stance, lang)}</td>
            <td className={CHART_TABLE_CLS.td}>{noteOf(p) ?? NO_NOTE_DASH}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  const legend = STANCE_META.map((s) => ({
    color: s.cssVar,
    label: `${lang === "en" ? s.en : s.pl} (${counts[s.key]})`,
  }));

  const shownPosition = shown ? byCountry.get(shown.id) : undefined;
  const shownNote = shownPosition ? noteOf(shownPosition) : null;
  const shownName = shownPosition
    ? euCountryName(shownPosition.country_code, lang)
    : geo.data?.countries.find((c) => c.id === shown?.id)?.[lang];

  return (
    <ChartFrame
      title={title}
      description={description ?? ""}
      lang={lang}
      metric={null}
      legend={[]}
      showLegend={false}
      caption={{
        source: "",
        sourceDate: "",
        unit: "",
        sampleSize: null,
        zeroBaselineBroken: false,
        shareSumMismatch: null,
        notesShows: "",
        notesSurprising: "",
        notesHidden: "",
      }}
      table={table}
      className={className}
      meta={{
        family: "map",
        help: t.help,
        // Legenda stoi nad rysunkiem, więc plik PNG i SVG dostaje ją osobno.
        exportKey: () => legend,
        demo: false,
        provenance: null,
        sources: [],
        hasBand: false,
        hasTarget: false,
        zoomable: false,
      }}
    >
      {/* Legenda kategoryczna z licznikami - zawsze widoczna (4 kategorie). */}
      <ul className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5" role="list">
        {STANCE_META.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              aria-hidden
              className="h-2.5 w-2.5 rounded-[3px]"
              style={{ backgroundColor: s.hex, background: s.cssVar }}
            />
            {lang === "en" ? s.en : s.pl}
            <span className="tabular-nums">({counts[s.key]})</span>
          </li>
        ))}
      </ul>

      <div
        ref={widthRef}
        data-chart-canvas
        className="neh-map-canvas relative w-full"
        style={mapBox(aspect)}
      >
        <MapBorderStyles />
        {geo.isError ? (
          <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">
            {t.loadError}
          </div>
        ) : geo.data ? (
          <svg
            ref={svgRef}
            width={width}
            height={mapHeight}
            viewBox={geo.data.viewBox}
            preserveAspectRatio="xMidYMid meet"
            role="group"
            aria-label={title || undefined}
            className="block"
          >
            <g className="neh-map-countries">
              {/* Tło: kraje bez stanowiska (w tym spoza UE). */}
              {geo.data.countries
                .filter((c) => !byCountry.has(c.id))
                .map((c) => (
                  <path
                    key={c.id}
                    d={c.d}
                    className="neh-country"
                    data-pale="both"
                    fillOpacity={0.5}
                    style={{ fill: MAP_NODATA_SWATCH }}
                    fillRule="evenodd"
                    vectorEffect="non-scaling-stroke"
                    {...handlers(c.id, false)}
                  />
                ))}
              {geo.data.countries
                .filter((c) => byCountry.has(c.id))
                .map((c) => {
                  const position = byCountry.get(c.id)!;
                  const meta = stanceMeta(position.stance);
                  return (
                    <path
                      key={c.id}
                      d={c.d}
                      className="neh-country"
                      data-pale={meta.key === "undecided" ? "both" : undefined}
                      fill={meta.hex}
                      style={{ fill: meta.cssVar }}
                      fillRule="evenodd"
                      vectorEffect="non-scaling-stroke"
                      tabIndex={0}
                      role="img"
                      aria-label={`${euCountryName(c.id, lang)}: ${stanceLabel(position.stance, lang)}`}
                      {...handlers(c.id, true)}
                      onFocus={(e) => onFocus(e, c.id)}
                      onBlur={() => setFocused(null)}
                    />
                  );
                })}
            </g>
            <MapOutline shapes={outlined} />
          </svg>
        ) : (
          <div
            aria-hidden
            className="skeleton-shimmer absolute inset-0 rounded-lg"
            style={{ opacity: 0.6 }}
          />
        )}

        <MovingMapTooltip
          key={`${shown?.source}/${shown?.id}`}
          handle={tooltip}
          visible={shown !== null}
          x={shown?.x ?? 0}
          y={shown?.y ?? 0}
          containerWidth={width}
          avoidAnchor
          nameOnly={shownPosition === undefined}
          title={shownName ?? ""}
          rows={
            shownPosition
              ? [
                  {
                    name: t.stance,
                    colorSlot: null,
                    color: stanceMeta(shownPosition.stance).cssVar,
                    value: stanceLabel(shownPosition.stance, lang),
                  },
                ]
              : []
          }
          facts={
            shownNote
              ? [
                  {
                    label: t.note,
                    value: shownNote.length > 140 ? `${shownNote.slice(0, 137)}…` : shownNote,
                    wide: true,
                  },
                ]
              : []
          }
        />
      </div>
    </ChartFrame>
  );
}
