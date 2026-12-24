// Arkusz mapy jako zasób React 19, NIE import CSS z boku. Widget mapy jest leniwym chunkiem bez
// tras w manifeście Start, więc arkusz z importu `import "./world-map.css"` dochodził wyłącznie
// pomocnikiem `import()` przy boocie: mapa wyrenderowana na serwerze stała do tego czasu bez
// stylów - etykiety bez pozycji, skok układu. HTML serwera niesie treść arkusza, a po przejściu
// w przeglądarce React wstrzymuje mapę, aż wczyta się plik (`WidgetSheetFile`).
import { createIsomorphicFn } from "@tanstack/react-start";
import worldMapCss from "./world-map.css?inline";
import worldMapCssUrl from "./world-map.css?url";
// Mapa świata z animowanymi łukami połączeń.
//
// Trzy warstwy, jedna nad drugą:
//   * LĄD - statyczny obraz (`MapSheet.land`) użyty jako maska koloru, więc jeden plik obsługuje
//     jasny i ciemny motyw, kolor z panelu i każdy kadr. Domyślnie są to państwa, a w Europie -
//     Europa z otoczeniem; kropki zostają do wyboru w panelu.
//   * PAŃSTWA - te same kształty z widocznymi granicami, do wskazania (`WorldMapCountries`).
//     Zastępują obraz, gdy mapa zbliża się do okna; strona z serwera ich nie niesie.
//   * RYSUNEK - łuki (poświata, linia, biegnąca iskra) i znaczniki punktów. Ma własną warstwę
//     w przeglądarce, więc animacja łuków nie maluje lądu od nowa w każdej klatce.
//
// Nad nimi stoją nazwy punktów (`MapLabels`).
//
// Harmonogram animacji (odstęp startów, pauza, klatki) pochodzi z pierwowzoru opartego na
// framer-motion; tutaj te same ułamki cyklu są procentami `@keyframes` (`lib/maps/worldMapGeo.ts`).
// Znaczniki są bez powtórzeń - układ „centrala i kraje" ma ten sam początek w każdym połączeniu.
//
// Dostępność: SVG to `role="group"` z etykietą (nie `img` - punkty bywają linkami do profili,
// a wnętrze `role="img"` jest dla czytnika prezentacyjne), a KOMPLET połączeń jest dostępny jako
// lista tekstowa (`.sr-only`).
import {
  Suspense,
  lazy,
  useId,
  useMemo,
  useRef,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { useMapVisible } from "@/hooks/useMapVisible";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { schemeOn } from "@/lib/a11y/contrast";
import { useMotionGate } from "@/lib/performance/motionGate";
import { realHref } from "@/lib/content/linkAddress";
import {
  ARC_STAGGER_S,
  arcKeyframes,
  arcTiming,
  isInside,
  mapFrame,
  opticalScale,
  placeKey,
  resolveArcs,
  resolveMarkers,
  sparkKeyframes,
  type MapArc,
  type MapFit,
} from "@/lib/maps/worldMapGeo";
import { arcPoints, labelLayout } from "@/lib/maps/mapLabels";
import { MAP_BORDER } from "@/lib/maps/mapTone";
import { WidgetSheetFile } from "@/components/builder/organisms/widget-view/widgetStyleSheets";
import { MapLabels, MapLabelStyles } from "./MapLabels";
import { usePointedPlace } from "./usePointedPlace";

const serverCss = createIsomorphicFn()
  .server(() => worldMapCss)
  .client(() => null);

// Bez warstwy państw zostaje obraz lądu z trasami i nazwami. Nieobsłużony błąd wczytania zdjąłby
// ze strony całą mapę.
const WorldMapCountries = lazy(() =>
  import("./WorldMapCountries").catch(
    (): Pick<typeof import("./WorldMapCountries"), "default"> => ({ default: () => null }),
  ),
);

export type WorldMapLang = "pl" | "en";

const L = {
  pl: {
    alt: "Mapa świata z zaznaczonymi połączeniami",
    connections: "Połączenia na mapie",
    from: "z",
    to: "do",
    empty: "Brak połączeń do pokazania na mapie.",
  },
  en: {
    alt: "World map with highlighted connections",
    connections: "Map connections",
    from: "from",
    to: "to",
    empty: "No connections to display on the map.",
  },
} as const;

export interface WorldMapProps {
  /** Pary punktów (start -> koniec). Nazwa `dots` zachowana z pierwowzoru. */
  dots?: MapArc[];
  lineColor?: string;
  showLabels?: boolean;
  labelClassName?: string;
  /** Czas rysowania pojedynczego łuku w sekundach. */
  animationDuration?: number;
  loop?: boolean;
  /**
   * Wyłącznik całej animacji - dołożony ponad kontrakt pierwowzoru, bo KAŻDY
   * widget tego buildera ma w panelu przełącznik animacji, a mapa bez niego
   * byłaby jedynym, którego nie da się uspokoić. `false` rysuje komplet łuków
   * od razu (ten sam stan końcowy co po animacji).
   */
  animate?: boolean;
  /** Kadr rysunku: dopasowany do punktów, cały świat albo Europa. */
  fit?: MapFit;
  /** Ląd z kropek zamiast państw. */
  dotted?: boolean;
  /** Kolor lądu; puste = półprzezroczysty kolor tekstu motywu. */
  dotColor?: string;
  /** Kolor znaczników punktów; puste = `lineColor`. */
  pointColor?: string;
  /** Tło płótna mapy; puste = przezroczyste (dziedziczy tło sekcji). */
  bgColor?: string;
  lang?: WorldMapLang;
  className?: string;
}

/** Domyślny akcent = token marki, więc mapa bez ustawień trzyma kolorystykę platformy. */
const DEFAULT_LINE_COLOR = "var(--brand)";
/** Domyślny kolor lądu: tło dla tras, nigdy bohater kadru. Rzadkie kropki muszą być mocniejsze. */
const landColor = (dotted: boolean) =>
  `color-mix(in oklab, var(--foreground) ${dotted ? 22 : 14}%, transparent)`;
/** Granice: tusz motywu, a na własnym kolorze lądu ten, który na nim widać. */
const borderOn = (land: string) =>
  ({
    light: "color-mix(in oklab, black 27%, transparent)",
    dark: "color-mix(in oklab, white 27%, transparent)",
    "": MAP_BORDER,
  })[schemeOn(land)];

export function WorldMap({
  dots = [],
  lineColor = DEFAULT_LINE_COLOR,
  showLabels = true,
  labelClassName = "",
  animationDuration = 2,
  loop = true,
  animate = true,
  fit = "auto",
  dotted = false,
  dotColor = "",
  pointColor = "",
  bgColor = "",
  lang = "pl",
  className,
}: WorldMapProps) {
  const t = L[lang];
  const rawId = useId();
  // useId() zwraca ":r0:" - dwukropki są nielegalne w nazwie @keyframes
  // i w selektorze CSS, więc identyfikator instancji musi je stracić.
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const root = useRef<HTMLDivElement>(null);
  const { pointed, clear, eventsOf } = usePointedPlace(root);
  const reducedMotion = usePrefersReducedMotion();
  const animated = animate && !reducedMotion;
  // BRAMKA RUCHU (P3.5). Pętla łuków, iskier i pulsu znaczników to
  // nieskończone animacje obecne w HTML z SSR, więc te elementy noszą
  // `data-motion-loop` (pauza w pierwszej klatce do pierwszej interakcji albo
  // punktu ciszy strony; hook uzbraja bramkę). Pojedyncze rysowanie bez pętli
  // (`loop={false}`) jest skończone i rusza od razu, jak dotąd - poza pulsem
  // znaczników, który jest nieskończony w obu trybach.
  //
  // PIERWSZA KLATKA PĘTLI = WSZYSTKIE ŁUKI NARYSOWANE. Klatka 0% pętli to łuk
  // PRZED rysowaniem (`stroke-dashoffset: 1`), więc pauza w niej zostawiała
  // mapę bez tras (same kropki i znaczniki) aż do otwarcia bramki - 5-20 s
  // albo do pierwszego dotyku. Dlatego pętla startuje od SSR z ujemnym
  // opóźnieniem `loopPhaseS` (wspólnym dla łuków i iskier, więc harmonogram
  // zostaje zgodny): środek okna między dorysowaniem ostatniego łuku a
  // `resetPct`, w którym każdy łuk stoi pełny, a każda iskra jest wygaszona
  // (`opacity: 0`). Pauza trzyma tę klatkę, a po otwarciu pętla biegnie dalej
  // od niej (wygaszenie i rysowanie od nowa) - bez skoku. Opóźnienie nie
  // zależy od stanu bramki, więc HTML i hydratacja są zgodne.
  useMotionGate(animated);
  const loopAttr = loop ? "" : undefined;

  const { sheet, view } = useMemo(
    () =>
      mapFrame(
        dots.flatMap(({ start, end }) => [start, end]),
        fit,
        dotted,
      ),
    [dots, fit, dotted],
  );
  const arcs = useMemo(() => resolveArcs(dots, sheet, view.w * 0.02), [dots, sheet, view]);
  // Skala optyczna: przy kadrze na Europę jednostka płótna jest ~3x większa na
  // ekranie, więc wszystkie grubości i promienie muszą się o tyle skurczyć.
  const k = opticalScale(view);
  // Znaczniki liczymy z punktów, nie z końców łuków. Punkt poza kadrem zostaje na liście połączeń,
  // ale nie jest przystankiem klawiatury, którego nie widać.
  const markers = useMemo(
    () => resolveMarkers(arcs).filter(({ xy }) => isInside(view, xy)),
    [arcs, view],
  );
  const layout = useMemo(
    () => (showLabels ? labelLayout(markers, arcPoints(arcs), view) : null),
    [showLabels, markers, arcs, view],
  );
  const near = useMapVisible(root, sheet.shapes !== undefined);
  const timing = useMemo(
    () => arcTiming(arcs.length, animationDuration),
    [arcs.length, animationDuration],
  );
  // Ostatni łuk jest gotowy w `drawS - ARC_STAGGER_S`, a `resetPct` wypada w
  // `drawS` - środek tego okna leży daleko od zaokrągleń procentów klatek.
  const loopDelay = `${(-(timing.drawS - ARC_STAGGER_S / 2)).toFixed(3)}s`;

  // Jedna reguła @keyframes na łuk - dokładnie te ułamki cyklu, które
  // pierwowzór podawał framer-motion jako `times`.
  const keyframesCss = useMemo(
    () =>
      animated
        ? arcs
            .map(
              (_, i) =>
                arcKeyframes(`nes-wm-${uid}-${i}`, i, timing, loop) +
                sparkKeyframes(`nes-wms-${uid}-${i}`, i, timing, loop),
            )
            .join("")
        : "",
    [animated, arcs, loop, timing, uid],
  );

  const markerColor = pointColor || lineColor;
  const active = markers.find((marker) => marker.key === pointed);
  /** Końce połączeń wskazanego punktu, razem z nim. */
  const lit = new Set(
    arcs
      .map((arc) => [placeKey(arc.startPoint), placeKey(arc.endPoint)])
      .filter((ends) => active && ends.includes(active.key))
      .flat(),
  );
  // Na dotyku pierwsze stuknięcie kropki z linkiem odsłania jej schowaną nazwę, a drugie otwiera
  // stronę. Decyzja zapada przy dotknięciu, bo zanim przyjdzie `click`, kropka jest już wskazana.
  const held = useRef(false);
  const linkEvents = (key: string) => ({
    onPointerDown: (e: PointerEvent) => {
      const name = root.current?.querySelector(`[data-place="${key}"]`);
      held.current =
        e.pointerType === "touch" && !!name && getComputedStyle(name).visibility === "hidden";
    },
    onClick: (e: MouseEvent) => {
      if (held.current) e.preventDefault();
      held.current = false;
    },
  });
  const viewBox = `${view.x.toFixed(1)} ${view.y.toFixed(1)} ${view.w.toFixed(1)} ${view.h.toFixed(1)}`;
  const gradientId = `nes-wm-grad-${uid}`;
  const maskId = `nes-wm-mask-${uid}`;

  if (arcs.length === 0) {
    return (
      <div
        className={[
          "not-prose flex min-h-[160px] w-full items-center justify-center rounded-[6px]",
          "border border-dashed border-border bg-muted/20 p-6 text-center text-sm text-muted-foreground",
          className ?? "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {t.empty}
      </div>
    );
  }

  const land = dotColor || landColor(dotted);
  return (
    <div
      ref={root}
      className={["nes-world-map relative w-full", className ?? ""].filter(Boolean).join(" ")}
      style={
        {
          aspectRatio: `${view.w.toFixed(1)} / ${view.h.toFixed(1)}`,
          background: bgColor || undefined,
          "--nes-map-accent": lineColor,
          "--nes-country-hi": lineColor,
        } as CSSProperties
      }
      onMouseLeave={clear}
    >
      <WidgetSheetFile name="nes-world-map" url={worldMapCssUrl} css={serverCss()} />
      <MapLabelStyles />
      {keyframesCss && <style>{keyframesCss}</style>}

      {near && sheet.shapes && (
        <Suspense>
          <WorldMapCountries
            shapes={sheet.shapes}
            view={view}
            lang={lang}
            place={active?.xy ?? null}
            land={land}
            border={borderOn(dotColor)}
          />
        </Suspense>
      )}
      <svg
        viewBox={viewBox}
        className="nes-world-map__land absolute inset-0 h-full w-full"
        aria-hidden
      >
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={sheet.w} height={sheet.h}>
          <image href={sheet.land} width={sheet.w} height={sheet.h} preserveAspectRatio="none" />
        </mask>
        <rect width={sheet.w} height={sheet.h} fill={land} mask={`url(#${maskId})`} />
      </svg>

      <svg
        viewBox={viewBox}
        className="nes-world-map__drawing absolute inset-0 h-full w-full select-none"
        style={{ "--nes-wm-k": k.toFixed(4) } as CSSProperties}
        role="group"
        aria-label={t.alt}
        data-pointing={active ? "" : undefined}
      >
        <defs>
          {/* Gradient wygaszający oba końce linii - jak w pierwowzorze. */}
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="white" stopOpacity="0" />
            <stop offset="6%" stopColor={lineColor} stopOpacity="1" />
            <stop offset="94%" stopColor={lineColor} stopOpacity="1" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </linearGradient>
        </defs>

        {arcs.map((arc, i) => {
          const arcAnimation: CSSProperties | undefined = animated
            ? {
                animationName: `nes-wm-${uid}-${i}`,
                animationDuration: `${loop ? timing.cycleS : animationDuration}s`,
                animationDelay: loop ? loopDelay : `${i * ARC_STAGGER_S}s`,
                animationIterationCount: loop ? "infinite" : 1,
                animationTimingFunction: loop ? "linear" : "cubic-bezier(0.22, 0.61, 0.36, 1)",
                animationFillMode: "forwards",
              }
            : undefined;
          return (
            <g
              key={`arc-${arc.key}`}
              className="nes-world-map__route"
              data-active={
                active && [arc.startPoint, arc.endPoint].map(placeKey).includes(active.key)
                  ? "true"
                  : undefined
              }
            >
              {/* Poświata: ta sama ścieżka, szeroka i ledwie widoczna. Bez niej
                  linia jest płaska jak kreska ołówkiem. */}
              <path
                d={arc.path}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth={4 * k}
                strokeLinecap="round"
                pathLength={1}
                className="nes-world-map__arc nes-world-map__arc--glow"
                data-motion-loop={arcAnimation ? loopAttr : undefined}
                style={arcAnimation}
              />
              <path
                d={arc.path}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth={1.3 * k}
                strokeLinecap="round"
                pathLength={1}
                className="nes-world-map__arc"
                data-motion-loop={arcAnimation ? loopAttr : undefined}
                style={arcAnimation}
              />
              {/* Iskra: krótki odcinek biegnący wzdłuż trasy - to ona daje
                  wrażenie ruchu i kierunku połączenia. */}
              {animated && (
                <path
                  d={arc.path}
                  fill="none"
                  stroke={markerColor}
                  strokeWidth={2 * k}
                  strokeLinecap="round"
                  pathLength={1}
                  className="nes-world-map__spark"
                  data-motion-loop={loopAttr}
                  style={{
                    animationName: `nes-wms-${uid}-${i}`,
                    animationDuration: `${loop ? timing.cycleS : animationDuration}s`,
                    animationDelay: loop ? loopDelay : `${i * ARC_STAGGER_S}s`,
                    animationIterationCount: loop ? "infinite" : 1,
                    animationTimingFunction: "linear",
                    animationFillMode: "forwards",
                  }}
                />
              )}
            </g>
          );
        })}

        {markers.map(({ key, point: place, xy }) => {
          const href = realHref(place.href);
          const common = {
            className: "nes-world-map__marker",
            "data-active": pointed === key ? "true" : undefined,
            ...eventsOf(key),
          };
          const marker = (
            <>
              {/* Poświata pod znacznikiem - „światło" punktu, nie obwódka. */}
              <circle
                cx={xy.x}
                cy={xy.y}
                r={8 * k}
                fill={markerColor}
                opacity={0.16}
                className="nes-world-map__halo"
              />
              {animated && (
                <circle
                  cx={xy.x}
                  cy={xy.y}
                  r={4 * k}
                  fill="none"
                  stroke={markerColor}
                  strokeWidth={0.7 * k}
                  className="nes-world-map__pulse"
                  data-motion-loop=""
                />
              )}
              {/* Rdzeń jest PEŁNY, a odcina go od łuku pierścień w kolorze tła
                  karty - wcześniejszy jasny środek robił z kropki obwarzanek,
                  który przy tej wielkości czytał się jako pusty. */}
              <circle
                cx={xy.x}
                cy={xy.y}
                r={3.6 * k}
                fill={markerColor}
                stroke="var(--card)"
                strokeWidth={1.2 * k}
                className="nes-world-map__core"
                data-tip-avoid=""
              />
              {/* Niewidoczne pole trafień: kropka o promieniu 2 jednostek jest
                  celem 3-pikselowym - za małym dla kursora i dla palca. */}
              <circle
                cx={xy.x}
                cy={xy.y}
                r={9 * k}
                fill="transparent"
                className="nes-world-map__hit"
              />
            </>
          );
          // Punkt z odsyłaczem (np. publiczny profil eksperta) jest linkiem,
          // więc trafia do kolejności tabulacji i czytnika ekranu jako link -
          // a nie jako grafika z podpowiedzią, której nie da się otworzyć.
          return href ? (
            <a
              key={key}
              {...common}
              {...linkEvents(key)}
              href={href}
              aria-label={place.label || `${place.lat}, ${place.lng}`}
            >
              {marker}
            </a>
          ) : (
            <g
              key={key}
              {...common}
              {...(place.label ? { tabIndex: 0, role: "img", "aria-label": place.label } : {})}
            >
              {marker}
            </g>
          );
        })}
      </svg>

      {layout && (
        <MapLabels
          places={markers}
          layout={layout}
          view={view}
          pointed={pointed}
          isDim={(key) => active !== undefined && !lit.has(key)}
          eventsOf={eventsOf}
          chipClassName={labelClassName}
        />
      )}

      {/* Kanał dostępności: pełna lista połączeń tekstem. */}
      <ul className="sr-only">
        <li>{t.connections}</li>
        {arcs.map((arc) => (
          <li key={`sr-${arc.key}`}>
            {t.from} {arc.start.label || `${arc.start.lat}, ${arc.start.lng}`} {t.to}{" "}
            {arc.end.label || `${arc.end.lat}, ${arc.end.lng}`}
          </li>
        ))}
      </ul>
    </div>
  );
}
