// Arkusz mapy jako zasób React 19 (`<link precedence>` w renderze), NIE import CSS z boku.
// Widget mapy jest leniwym chunkiem bez tras w manifeście Start, więc arkusz z importu
// `import "./world-map.css"` dochodził wyłącznie pomocnikiem `import()` przy boocie:
// mapa wyrenderowana na serwerze (granica strumienia odsłaniana przez `$RC`) stała do
// tego czasu bez stylów - etykiety bez pozycji, skok układu. Link w renderze serwer
// hoistuje do `<head>` (powłoka) albo wstrzymuje odsłonięcie granicy do `onload` (`$RR`);
// po stronie klienta React wstrzymuje commit przejścia, aż arkusz się wczyta. `?url`
// zostawia arkusz w potoku CSS Vite (lightningcss: fallbacki `color-mix`, prefiks
// `backdrop-filter` dla `cssTarget`).
import worldMapCssUrl from "./world-map.css?url";
// Mapa świata z animowanymi łukami połączeń.
//
// WIERNE ODWZOROWANIE komponentu źródłowego (`WorldMap` z framer-motion +
// dotted-map + next-themes + next/image) na stos TEGO repozytorium. Zachowane
// 1:1: kontrakt propsów (`dots`, `lineColor`, `showLabels`, `labelClassName`,
// `animationDuration`, `loop`), rzut równoodległościowy `projectPoint`, łuk
// `createCurvedPath` (wierzchołek 50 px nad wyższym końcem), stagger 0,3 s,
// pauza 2 s i klatki `startTime` / `endTime` / `resetTime`, gradient wygaszający
// końce linii, znacznik z pulsem oraz etykiety punktów jako WARSTWA HTML nad
// SVG (pierwowzór też rysuje je HTML-em, nie tekstem SVG).
//
// CZYM SIĘ RÓŻNI WYKONANIE (i dlaczego - to nie jest swoboda artystyczna):
//   * `framer-motion` -> animacje CSS. Biblioteki nie ma w projekcie i nie
//     wchodzi (ta sama decyzja co w `profile-card.tsx` i `circular-carousel.tsx`).
//     `pathLength: 0 -> 1` odtwarza `pathLength="1"` + `stroke-dashoffset`,
//     a `times` z pierwowzoru stają się procentami w `@keyframes`
//     (rachunek w `lib/maps/worldMapGeo.ts` - jedno źródło prawdy, testowalne).
//   * `dotted-map` -> statyczna maska `public/geo/world-dots.v1.svg` liczona
//     przy budowie (scripts/generate-dotted-world.ts). Doktryna repo: geometria
//     nie podróżuje w bundlu JS. Maska siedzi WEWNĄTRZ SVG (`<mask>` +
//     `<image>`), więc kadrowanie przycina ją razem z resztą rysunku, a kolor
//     kropek daje prostokąt pod maską - jeden plik na każdy motyw i kolor.
//   * `next-themes` -> ŻADNEGO odczytu motywu w JS. Pierwowzór przełączał kolory
//     ręcznie (`theme === "dark" ? … : …`), co tutaj byłoby krokiem wstecz:
//     kolory idą z tokenów (`--foreground`, `--brand`, `--card`), które motyw
//     podmienia sam - także w wymuszonym jasnym canvasie buildera.
//   * `next/image` -> `<image>` w masce SVG: zero CLS, zero warstw pozycjonowanych
//     „na oko" nad obrazkiem.
//
// CO DOŁOŻONE PONAD PIERWOWZÓR (i dlaczego mapa bez tego nie wygląda dobrze):
//   * KADR (`fit`). Świat z czterema stolicami Europy to w 85% pusty ocean,
//     a treść siedzi w rogu. Kadr dopasowany do punktów robi z tego kompozycję.
//   * SKALA OPTYCZNA. Kadrowanie powiększa wszystko, więc grubości linii,
//     promienie znaczników i długości „iskry" są mnożone przez `opticalScale`,
//     żeby na ekranie wyglądały tak samo w każdym zbliżeniu.
//   * WARSTWY ŁUKU: szeroka poświata + cienki rdzeń + biegnąca iskra. Pojedyncza
//     kreska 1 px czyta się jak szkic, nie jak trasa.
//   * DEDUPLIKACJA znaczników i rozstawianie nazw wokół kropek (`placeLabels`) -
//     układ „centrala -> świat" powtarza ten sam początek w każdym połączeniu, więc
//     pierwowzór rysowałby N kropek i N napisów jeden na drugim.
//
// Dostępność: SVG to `role="group"` z etykietą (nie `img` - punkty bywają
// linkami do profili, a wnętrze `role="img"` jest dla czytnika prezentacyjne),
// a KOMPLET połączeń jest dostępny jako lista tekstowa (`.sr-only`) - czytnik
// ekranu i wyszukiwarka dostają treść, nie tylko grafikę.
import { useId, useMemo, useState, type CSSProperties } from "react";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useMotionGate } from "@/lib/performance/motionGate";
import { realHref } from "@/lib/content/linkAddress";
import { safeImageUrl } from "@/lib/sanitizePure";
import {
  ARC_STAGGER_S,
  MAP_VIEW_H,
  MAP_VIEW_W,
  WORLD_DOTS_URL,
  arcKeyframes,
  arcTiming,
  fitViewBox,
  opticalScale,
  pointPercent,
  resolveArcs,
  resolveMarkers,
  sparkKeyframes,
  type MapArc,
  type MapFit,
} from "@/lib/maps/worldMapGeo";
import { placeLabels } from "@/lib/maps/mapLabels";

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
  /** Kolor kropek lądu; puste = półprzezroczysty kolor tekstu motywu. */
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
/** Domyślny kolor kropek lądu - ledwie widoczny raster, nigdy bohater kadru. */
const DEFAULT_DOT_COLOR = "color-mix(in oklab, var(--foreground) 22%, transparent)";

export function WorldMap({
  dots = [],
  lineColor = DEFAULT_LINE_COLOR,
  showLabels = true,
  labelClassName = "",
  animationDuration = 2,
  loop = true,
  animate = true,
  fit = "auto",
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
  const [hovered, setHovered] = useState<string | null>(null);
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

  const arcs = useMemo(() => resolveArcs(dots), [dots]);
  const view = useMemo(
    () =>
      fitViewBox(
        arcs.flatMap((a) => [a.startPoint, a.endPoint]),
        fit,
      ),
    [arcs, fit],
  );
  // Skala optyczna: przy kadrze na Europę jednostka płótna jest ~3x większa na
  // ekranie, więc wszystkie grubości i promienie muszą się o tyle skurczyć.
  const k = opticalScale(view);
  // Znaczniki liczymy z punktów, nie z końców łuków.
  const markers = useMemo(() => resolveMarkers(arcs), [arcs]);
  const places = useMemo(
    () => (showLabels ? placeLabels(markers, arcs, view) : null),
    [showLabels, markers, arcs, view],
  );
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

  return (
    <div
      className={["nes-world-map relative w-full", className ?? ""].filter(Boolean).join(" ")}
      style={
        {
          aspectRatio: `${MAP_VIEW_W} / ${MAP_VIEW_H}`,
          background: bgColor || undefined,
          "--nes-wm-accent": lineColor,
        } as CSSProperties
      }
      onMouseLeave={() => setHovered(null)}
    >
      <link rel="stylesheet" href={worldMapCssUrl} precedence="default" />
      {keyframesCss && <style>{keyframesCss}</style>}

      <svg
        viewBox={`${view.x.toFixed(1)} ${view.y.toFixed(1)} ${view.w.toFixed(1)} ${view.h.toFixed(1)}`}
        className="nes-world-map__drawing absolute inset-0 h-full w-full select-none"
        style={{ "--nes-wm-k": k.toFixed(4) } as CSSProperties}
        role="group"
        aria-label={t.alt}
      >
        <defs>
          {/* Gradient wygaszający oba końce linii - jak w pierwowzorze. */}
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="white" stopOpacity="0" />
            <stop offset="6%" stopColor={lineColor} stopOpacity="1" />
            <stop offset="94%" stopColor={lineColor} stopOpacity="1" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </linearGradient>
          {/* Maska luminancji: białe kropki zasobu odsłaniają kolor prostokąta. */}
          <mask
            id={maskId}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width={MAP_VIEW_W}
            height={MAP_VIEW_H}
          >
            <image
              href={WORLD_DOTS_URL}
              x="0"
              y="0"
              width={MAP_VIEW_W}
              height={MAP_VIEW_H}
              preserveAspectRatio="none"
            />
          </mask>
        </defs>

        {/* Warstwa kropek lądu. */}
        <rect
          x="0"
          y="0"
          width={MAP_VIEW_W}
          height={MAP_VIEW_H}
          fill={dotColor || DEFAULT_DOT_COLOR}
          mask={`url(#${maskId})`}
        />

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
            <g key={`arc-${arc.key}`} data-active={hovered === arc.key ? "true" : undefined}>
              {/* Poświata: ta sama ścieżka, szeroka i ledwie widoczna. Bez niej
                  linia jest płaska jak kreska ołówkiem. */}
              <path
                d={arc.path}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth={3.2 * k}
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
                strokeWidth={0.9 * k}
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
                  strokeWidth={1.6 * k}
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

        {markers.map(({ key, point, xy }) => {
          const href = realHref(point.href);
          const active = hovered === key;
          const marker = (
            <g
              className="nes-world-map__marker"
              data-active={active ? "true" : undefined}
              onMouseEnter={() => setHovered(key)}
              onFocus={() => setHovered(key)}
              onBlur={() => setHovered(null)}
              tabIndex={!href && point.label ? 0 : undefined}
              role={!href && point.label ? "img" : undefined}
              aria-label={!href && point.label ? point.label : undefined}
            >
              {/* Poświata pod znacznikiem - „światło" punktu, nie obwódka. */}
              <circle
                cx={xy.x}
                cy={xy.y}
                r={7.5 * k}
                fill={markerColor}
                opacity={0.16}
                className="nes-world-map__halo"
              />
              {animated && (
                <circle
                  cx={xy.x}
                  cy={xy.y}
                  r={3.4 * k}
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
                r={3 * k}
                fill={markerColor}
                stroke="var(--card)"
                strokeWidth={0.8 * k}
                className="nes-world-map__core"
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
            </g>
          );
          // Punkt z odsyłaczem (np. publiczny profil eksperta) jest linkiem,
          // więc trafia do kolejności tabulacji i czytnika ekranu jako link -
          // a nie jako grafika z podpowiedzią, której nie da się otworzyć.
          return href ? (
            <a key={key} href={href} aria-label={point.label || undefined}>
              {marker}
            </a>
          ) : (
            <g key={key}>{marker}</g>
          );
        })}
      </svg>

      {/* Etykiety jako HTML nad SVG: nie skalują się z kadrem, mają prawdziwą
          szerokość (żadnego zgadywania metryk czcionki), platformowe 6px i mogą
          pokazać zdjęcie oraz rolę eksperta pobrane z profilu. */}
      {places && (
        <div className="pointer-events-none absolute inset-0">
          {markers.map(({ key, point, xy }) => {
            const place = places.get(key);
            if (!place) return null;
            const pos = pointPercent(view, xy);
            if (pos.left < -5 || pos.left > 105 || pos.top < -5 || pos.top > 105) return null;
            const href = realHref(point.href);
            const avatar = safeImageUrl(point.avatar);
            const active = hovered === key;
            const chip = (
              <span
                data-own-surface=""
                className={[
                  "nes-world-map__chip",
                  labelClassName,
                  avatar ? "nes-world-map__chip--rich" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {avatar && (
                  <img
                    src={avatar}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="nes-world-map__photo"
                  />
                )}
                <span className="nes-world-map__chip-text">
                  <span className="nes-world-map__chip-name">{point.label}</span>
                  {point.role && <span className="nes-world-map__chip-role">{point.role}</span>}
                </span>
              </span>
            );
            const box = {
              className: "nes-world-map__label",
              style: { left: `${pos.left.toFixed(2)}%`, top: `${pos.top.toFixed(2)}%` },
              "data-spot": place.spot,
              // Szerokość mapy, od której nazwa się mieści; na węższej czeka na wskazanie kropki.
              "data-from": place.from === null ? "hover" : place.from || undefined,
              "data-active": active ? "true" : undefined,
              "aria-hidden": true,
            } as const;
            return href ? (
              <a
                key={`label-${key}`}
                href={href}
                {...box}
                onMouseEnter={() => setHovered(key)}
                onFocus={() => setHovered(key)}
                onBlur={() => setHovered(null)}
                tabIndex={-1}
              >
                {chip}
              </a>
            ) : (
              <span key={`label-${key}`} {...box}>
                {chip}
              </span>
            );
          })}
        </div>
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
