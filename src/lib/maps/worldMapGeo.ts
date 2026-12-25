// Czysta geometria i harmonogram animacji widgetu „Mapa świata".
//
// Moduł jest bezstanowy i wolny od Reacta / DOM-u, więc obie strony (renderer
// publiczny i panel buildera) liczą DOKŁADNIE to samo, a testy jednostkowe
// sprawdzają rzutowanie i klatki kluczowe bez montowania komponentu.
//
// Wierność pierwowzorowi: `projectPoint`, `createCurvedPath` i cały rachunek
// czasu (stagger 0.3 s, pauza 2 s, `startTime` / `endTime` / `resetTime`
// dzielone przez pełny cykl) są przeniesione 1:1 z komponentu źródłowego.
// Zmieniło się tylko wykonanie: framer-motion nie istnieje w tym repozytorium,
// więc te same ułamki cyklu stają się PROCENTAMI klatek kluczowych CSS.
import type { GeoProjectionMeta } from "@/lib/charts/types";
import { makeGeoProjector } from "@/lib/features/geoProject";

/** Płótno rzutowania - ten sam układ, w którym wygenerowana jest warstwa kropek. */
export const MAP_VIEW_W = 800;
export const MAP_VIEW_H = 400;

/** Wersjonowana maska kropek lądu (scripts/generate-dotted-world.ts). */
export const WORLD_DOTS_URL = "/geo/world-dots.v1.svg";

/** Odstęp startów kolejnych łuków (sekundy) - jak `staggerDelay` w pierwowzorze. */
export const ARC_STAGGER_S = 0.3;
/** Pauza po dorysowaniu wszystkich łuków, zanim pętla wystartuje od nowa. */
export const ARC_PAUSE_S = 2;

export interface MapPoint {
  lat: number;
  lng: number;
  label?: string;
  /** Odsyłacz punktu (np. publiczny profil eksperta) - rozszerzenie platformowe. */
  href?: string;
  /** Zdjęcie profilowe eksperta - etykieta staje się wtedy kartą osoby. */
  avatar?: string;
  /** Rola / stanowisko pod nazwiskiem (drugi wiersz etykiety). */
  role?: string;
}

export interface MapArc {
  start: MapPoint;
  end: MapPoint;
}

export interface Point2D {
  x: number;
  y: number;
}

/** Rzut równoodległościowy lon/lat -> px płótna 800x400 (1:1 z pierwowzorem). */
export function projectPoint(lat: number, lng: number): Point2D {
  return {
    x: ((lng + 180) * MAP_VIEW_W) / 360,
    y: ((90 - lat) * MAP_VIEW_H) / 180,
  };
}

/** Wzniesienie łuku pierwowzoru - stała, do której sprowadza się `arcLift`. */
export const ARC_LIFT_MAX = 50;
const ARC_LIFT_RATIO = 0.3;

/**
 * Wzniesienie wierzchołka łuku ponad wyższy koniec.
 *
 * Pierwowzór ma tu STAŁE 50 px, bo jego demo łączy kontynenty - przy cięciwie
 * ~400 px daje to zgrabny łuk. Ta sama stała na trasie Bruksela - Berlin
 * (cięciwa ~20 px) robi z połączenia pionową pętlę wyższą niż odległość między
 * miastami: rysunek przestaje czytać się jako trasa. Wzniesienie proporcjonalne
 * do cięciwy, z sufitem dokładnie na wartości pierwowzoru, zachowuje jego
 * wygląd tam, gdzie pierwowzór był projektowany, i naprawia bliskie pary.
 */
export function arcLift(start: Point2D, end: Point2D, [min, max] = DOTS.lift): number {
  const chord = Math.hypot(end.x - start.x, end.y - start.y);
  return Math.min(max, Math.max(min, chord * ARC_LIFT_RATIO));
}

/**
 * Łuk między dwoma punktami: kwadratowa krzywa Béziera z wierzchołkiem
 * uniesionym ponad wyższy z końców - `createCurvedPath` z pierwowzoru,
 * z wzniesieniem wyliczanym przez `arcLift` (domyślnie stała pierwowzoru).
 * Współrzędne przycinamy do jednego miejsca po przecinku, żeby SSR i klient
 * wygenerowały identyczny atrybut `d` (inaczej React odrzuca uwodnione drzewo
 * przy różnicach zaokrąglenia zmiennoprzecinkowego).
 */
export function createCurvedPath(start: Point2D, end: Point2D, lift = ARC_LIFT_MAX): string {
  const midX = (start.x + end.x) / 2;
  const midY = Math.min(start.y, end.y) - lift;
  const n = (v: number) => v.toFixed(1);
  return `M ${n(start.x)} ${n(start.y)} Q ${n(midX)} ${n(midY)} ${n(end.x)} ${n(end.y)}`;
}

export interface ArcTiming {
  /** Pełny cykl pętli w sekundach (rysowanie wszystkich łuków + pauza). */
  cycleS: number;
  /** Czas, po którym ostatni łuk jest dorysowany (bez pauzy). */
  drawS: number;
  /** Procent cyklu, w którym łuk `i` zaczyna się rysować. */
  startPct: (i: number) => number;
  /** Procent cyklu, w którym łuk `i` jest gotowy. */
  endPct: (i: number) => number;
  /** Procent cyklu, w którym wszystkie łuki znikają przed kolejnym obrotem. */
  resetPct: number;
}

/**
 * Harmonogram rysowania łuków.
 *
 * Pierwowzór liczy dla każdej ścieżki `startTime`, `endTime` i wspólny
 * `resetTime` jako UŁAMKI pełnego cyklu i podaje je framer-motion jako `times`.
 * Tu te same ułamki wyrażamy w procentach - jedna reguła `@keyframes` na łuk,
 * zero JS w pętli animacji.
 */
export function arcTiming(count: number, durationS: number): ArcTiming {
  const duration = Math.max(0.1, durationS);
  const drawS = count * ARC_STAGGER_S + duration;
  const cycleS = drawS + ARC_PAUSE_S;
  const pct = (seconds: number) => Math.min(100, Math.max(0, (seconds / cycleS) * 100));
  return {
    cycleS,
    drawS,
    startPct: (i) => pct(i * ARC_STAGGER_S),
    endPct: (i) => pct(i * ARC_STAGGER_S + duration),
    resetPct: pct(drawS),
  };
}

/**
 * Reguła `@keyframes` rysująca jeden łuk w pętli.
 *
 * `pathLength="1"` na elemencie `<path>` normalizuje długość ścieżki, więc
 * `stroke-dasharray: 1` + `stroke-dashoffset` od 1 do 0 daje ten sam efekt, co
 * `pathLength: 0 -> 1` w framer-motion, bez mierzenia ścieżki w JS.
 */
export function arcKeyframes(name: string, i: number, timing: ArcTiming, loop: boolean): string {
  const start = timing.startPct(i).toFixed(3);
  const end = timing.endPct(i).toFixed(3);
  if (!loop) {
    return `@keyframes ${name}{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}`;
  }
  const reset = timing.resetPct.toFixed(3);
  // Łuk czeka (offset 1), rysuje się między `start` a `end`, stoi gotowy przez
  // pauzę, a na `reset` wraca do stanu początkowego - tak samo jak keyframe
  // `resetTime` w pierwowzorze.
  //
  // `animation-timing-function` w klatce `start` dotyczy ODCINKA start->end,
  // więc samo rysowanie jest wyprowadzone krzywą (zwalnia przy dobiciu do celu),
  // a nie liniowe. Cała animacja musi zostać `linear`, bo jej klatki to
  // harmonogram - to jedyne miejsce, w którym wolno wpuścić „miękkość".
  // Znikanie na `reset` dostaje wygaszenie, żeby łuk nie ucinał się skokiem.
  return (
    `@keyframes ${name}{` +
    `0%{stroke-dashoffset:1;opacity:1}` +
    `${start}%{stroke-dashoffset:1;opacity:1;animation-timing-function:cubic-bezier(0.33,0.9,0.35,1)}` +
    `${end}%{stroke-dashoffset:0;opacity:1}` +
    `${reset}%{stroke-dashoffset:0;opacity:1}` +
    `100%{stroke-dashoffset:0;opacity:0}}`
  );
}

/** Długość biegnącej iskry jako ułamek trasy (`pathLength="1"`). */
const SPARK_LEN = 0.06;

/**
 * Reguła `@keyframes` dla „iskry" biegnącej wzdłuż trasy.
 *
 * Sam narysowany łuk jest statyczny - to linia, a nie połączenie. Krótki
 * jaskrawy odcinek przebiegający od startu do końca w tym samym oknie czasu, co
 * rysowanie, nadaje trasie KIERUNEK i jest tym, co czyta się jako „ruch".
 * Technicznie to ta sama sztuczka co rysowanie: `stroke-dasharray` z krótką
 * kreską i długą przerwą, przesuwana przez `stroke-dashoffset`.
 *
 * Poza swoim oknem iskra jest wygaszona (`opacity: 0`), więc nie zostawia
 * kropki wiszącej na końcu trasy podczas pauzy.
 */
export function sparkKeyframes(name: string, i: number, timing: ArcTiming, loop: boolean): string {
  const dash = SPARK_LEN.toFixed(3);
  const run = `stroke-dasharray:${dash} ${(1 - SPARK_LEN).toFixed(3)}`;
  if (!loop) {
    return (
      `@keyframes ${name}{` +
      `0%{${run};stroke-dashoffset:${dash};opacity:0}` +
      `8%{opacity:1}` +
      `92%{opacity:1}` +
      `100%{${run};stroke-dashoffset:-1;opacity:0}}`
    );
  }
  const start = timing.startPct(i);
  const end = timing.endPct(i);
  const fadeIn = Math.min(end, start + (end - start) * 0.12).toFixed(3);
  const fadeOut = Math.max(start, end - (end - start) * 0.12).toFixed(3);
  return (
    `@keyframes ${name}{` +
    `0%{${run};stroke-dashoffset:${dash};opacity:0}` +
    `${start.toFixed(3)}%{${run};stroke-dashoffset:${dash};opacity:0}` +
    `${fadeIn}%{opacity:1}` +
    `${fadeOut}%{opacity:1}` +
    `${end.toFixed(3)}%{${run};stroke-dashoffset:-1;opacity:0}` +
    `100%{${run};stroke-dashoffset:-1;opacity:0}}`
  );
}

/** Znormalizowany, gotowy do rysowania łuk (punkty już zrzutowane). */
export interface ResolvedArc {
  key: string;
  start: MapPoint;
  end: MapPoint;
  startPoint: Point2D;
  endPoint: Point2D;
  lift: number;
  path: string;
}

/**
 * Łuki na arkuszu. Punkty o różnych nazwach w tym samym miejscu (np. dwie osoby z jednego kraju,
 * który ma jedne współrzędne) stają obok siebie co `step`, bo jedna kropka zgubiłaby drugą nazwę.
 */
export function resolveArcs(
  arcs: ReadonlyArray<MapArc>,
  sheet: MapSheet = DOTS,
  step = 0,
): ResolvedArc[] {
  const names = new Map<string, string[]>();
  const namesAt = (xy: Point2D) => names.get(placeKey(xy)) ?? [];
  for (const { lat, lng, label } of arcs.flatMap(({ start, end }) => [start, end])) {
    const xy = sheet.at(lat, lng);
    if (label && !namesAt(xy).includes(label)) names.set(placeKey(xy), [...namesAt(xy), label]);
  }
  const place = ({ lat, lng, label = "" }: MapPoint): Point2D => {
    const xy = sheet.at(lat, lng);
    const here = namesAt(xy);
    const index = Math.max(0, here.indexOf(label));
    return { x: xy.x + (index - Math.max(0, here.length - 1) / 2) * step, y: xy.y };
  };
  return arcs.map((arc, i) => {
    const startPoint = place(arc.start);
    const endPoint = place(arc.end);
    const lift = arcLift(startPoint, endPoint, sheet.lift);
    return {
      key: `${i}-${arc.start.lat},${arc.start.lng}-${arc.end.lat},${arc.end.lng}`,
      start: arc.start,
      end: arc.end,
      startPoint,
      endPoint,
      lift,
      path: createCurvedPath(startPoint, endPoint, lift),
    };
  });
}

/** Znacznik do narysowania: jedno miejsce na mapie, nie jeden koniec łuku. */
export interface ResolvedMarker {
  key: string;
  point: MapPoint;
  xy: Point2D;
  /** Ile łuków zaczyna się w tym miejscu. */
  weight: number;
}

/** Klucz miejsca na mapie. */
export const placeKey = ({ x, y }: Point2D) => `${x.toFixed(1)},${y.toFixed(1)}`;

/**
 * Unikalne punkty ze wszystkich łuków.
 *
 * Układ „centrala -> świat" powtarza ten sam początek w każdym połączeniu, więc
 * rysowanie znacznika per koniec łuku układało N identycznych kropek i N
 * identycznych etykiet jedna na drugiej (widoczne jako pogrubiony, nieczytelny
 * napis). Klucz to zaokrąglona pozycja NA PŁÓTNIE, a nie surowe lat/lng: dwa
 * punkty odległe o setne stopnia i tak trafiają w ten sam piksel.
 *
 * Pierwszy punkt w danym miejscu wygrywa etykietą, ale jeśli jest bez etykiety,
 * a późniejszy ją ma - bierzemy tę drugą (nie gubimy nazwy przez kolejność).
 */
export function resolveMarkers(arcs: ReadonlyArray<ResolvedArc>): ResolvedMarker[] {
  const byPlace = new Map<string, ResolvedMarker>();
  const push = (point: MapPoint, xy: Point2D, weight: number) => {
    const key = placeKey(xy);
    const existing = byPlace.get(key);
    if (!existing) {
      byPlace.set(key, { key, point, xy, weight });
      return;
    }
    // Scalamy POLE PO POLU: pierwsze wystąpienie ustala pozycję, ale etykieta,
    // odsyłacz czy dane profilu dopisane przy późniejszym łuku nie mogą
    // przepaść tylko dlatego, że wcześniejszy koniec miał je puste.
    byPlace.set(key, {
      ...existing,
      weight: existing.weight + weight,
      point: {
        ...existing.point,
        label: existing.point.label || point.label,
        href: existing.point.href || point.href,
        avatar: existing.point.avatar || point.avatar,
        role: existing.point.role || point.role,
      },
    });
  };
  for (const arc of arcs) {
    push(arc.start, arc.startPoint, 1);
    push(arc.end, arc.endPoint, 0);
  }
  return Array.from(byPlace.values());
}

/** Kadr rysunku w układzie arkusza (atrybut `viewBox`). */
export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Tryby kadrowania oferowane w panelu. */
export type MapFit = "auto" | "world" | "europe";

/** Arkusz mapy: obraz lądu i rzut, w którym powstał. */
export interface MapSheet {
  w: number;
  h: number;
  /** Obraz lądu: biel zostaje lądem, reszta (morze, granice) jest przezroczysta. */
  land: string;
  /** Kształty państw w tym samym rzucie, do podświetlenia po wskazaniu. */
  shapes?: "world" | "europe";
  at: (lat: number, lng: number) => Point2D;
  /** Najmniejsze i największe wzniesienie łuku. */
  lift: readonly [min: number, max: number];
  /** Najciaśniejszy kadr: w ciaśniejszym kropki robią się kulami, a granice łamane. */
  minWidth: number;
  /** Kadr całej Europy. */
  europe: ViewBox;
}

/** Rzut pliku geometrii; dziesiąte części dają ten sam rysunek z serwera i w przeglądarce. */
function projection(meta: GeoProjectionMeta): MapSheet["at"] {
  const project = makeGeoProjector(meta);
  const tenth = (v: number) => Math.round(v * 10) / 10;
  return (lat, lng) => {
    const { x, y } = project?.(lng, lat) ?? { x: 0, y: 0 };
    return { x: tenth(x), y: tenth(y) };
  };
}

/** Ramka Europy (lon -26..46, lat 33..72) na arkuszu. */
function europeBox(at: MapSheet["at"]): ViewBox {
  const corners = [at(72, -26), at(72, 46), at(33, -26), at(33, 46)];
  const x = Math.min(...corners.map((p) => p.x));
  const y = corners[0].y;
  return { x, y, w: Math.max(...corners.map((p) => p.x)) - x, h: corners[2].y - y };
}

/** Proporcje kadru dobieranego do punktów. */
const ASPECT = 2;

/** Ramka rozciągnięta do proporcji kadru i dosunięta do wnętrza całej mapy. */
function frame(box: ViewBox, full: ViewBox, aspect: number): ViewBox {
  const w = Math.max(box.w, box.h * aspect);
  const h = w / aspect;
  if (w > full.w || h > full.h) return full;
  const inside = (at: number, from: number, room: number) =>
    Math.min(Math.max(at, from), from + room);
  return {
    x: inside(box.x + (box.w - w) / 2, full.x, full.w - w),
    y: inside(box.y + (box.h - h) / 2, full.y, full.h - h),
    w,
    h,
  };
}

/** Najmniejszy prostokąt z wszystkimi punktami. */
function around(points: ReadonlyArray<Point2D>): ViewBox {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/**
 * Kadr małej mapy regionu: punkty z sąsiednimi państwami, bo na całym regionie leżałyby co kilka
 * pikseli. Proporcje regionu zostają, więc mapa zajmuje tyle samo miejsca.
 */
export function closeUp(points: ReadonlyArray<Point2D>, full: ViewBox): ViewBox {
  if (points.length === 0) return full;
  const box = around(points);
  const w = Math.max(box.w * 1.45, full.w * 0.35);
  const h = box.h * 1.45;
  return frame(
    { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h },
    full,
    full.w / full.h,
  );
}

export const DOTS: MapSheet = {
  w: MAP_VIEW_W,
  h: MAP_VIEW_H,
  land: WORLD_DOTS_URL,
  at: projectPoint,
  lift: [16, ARC_LIFT_MAX],
  minWidth: 150,
  europe: frame(europeBox(projectPoint), { x: 0, y: 0, w: MAP_VIEW_W, h: MAP_VIEW_H }, ASPECT),
};

const worldAt = projection({
  type: "naturalEarth1",
  minX: -2.7021569593607544,
  minY: -1.3782689147953668,
  scale: 174.0111238785286,
  padding: 8,
});

export const WORLD: MapSheet = {
  w: 960,
  h: 433,
  land: "/geo/world-countries.v1.svg",
  shapes: "world",
  at: worldAt,
  lift: [19, 60],
  minWidth: 260,
  europe: europeBox(worldAt),
};

/** Europa z otoczeniem: ląd dochodzi do każdej krawędzi, a Nordkapp i Kreta się mieszczą. */
export const EUROPE: MapSheet = {
  w: 960,
  h: 825,
  land: "/geo/europe-countries.v1.svg",
  shapes: "europe",
  at: projection({
    type: "laea",
    lat0: 52,
    lon0: 10,
    minX: -0.304,
    minY: -0.384,
    scale: 1050,
    padding: 0,
  }),
  lift: [30, 130],
  minWidth: 960,
  europe: { x: 0, y: 12, w: 960, h: 720 },
};

/** Odstęp punktu od krawędzi kadru: miejsce na kropkę i nazwę. */
const EDGE = 24;

/**
 * Arkusz i kadr mapy.
 *
 * `auto` pokazuje całą Europę z otoczeniem, gdy wszystkie punkty w niej leżą. Gdy część leży
 * dalej, kadr obejmuje punkty z marginesem na nazwy i łuki oraz całą Europę - bez ucinania
 * jej w połowie. Świat z czterema stolicami w rogu byłby w większości pustym oceanem.
 *
 * Wynik zależy tylko od danych, więc serwer i przeglądarka rysują ten sam kadr.
 */
export function mapFrame(
  points: ReadonlyArray<MapPoint>,
  fit: MapFit,
  dots = false,
): { sheet: MapSheet; view: ViewBox } {
  const { x, y, w, h } = EUROPE.europe;
  const inEurope = points.map(({ lat, lng }) => {
    const p = EUROPE.at(lat, lng);
    return p.x > x + EDGE && p.x < x + w - EDGE && p.y > y + EDGE && p.y < y + h - EDGE;
  });
  const europe =
    fit === "europe" || (fit === "auto" && points.length > 0 && !inEurope.includes(false));
  const sheet = dots ? DOTS : europe ? EUROPE : WORLD;
  if (europe) return { sheet, view: sheet.europe };
  // Arkusz państw kończy się nad Antarktydą, więc punkt położony dalej wydłuża kadr.
  const lowest = Math.max(...points.map(({ lat, lng }) => sheet.at(lat, lng).y + EDGE));
  const full = { x: 0, y: 0, w: sheet.w, h: Math.max(sheet.h, lowest) };
  if (fit === "world" || points.length === 0) return { sheet, view: full };
  const box = around(points.map(({ lat, lng }) => sheet.at(lat, lng)));
  let [left, right] = [box.x, box.x + box.w];
  let [top, bottom] = [box.y, box.y + box.h];
  // Krzywa wznosi się ponad wyższy koniec o połowę wzniesienia.
  top -= sheet.lift[1] / 2;
  const pad = Math.max(sheet.w * 0.05, Math.max(right - left, bottom - top) * 0.22);
  const more = Math.max(0, sheet.minWidth - (right - left) - 2 * pad) / 2;
  left -= pad + more;
  right += pad + more;
  top -= pad;
  bottom += pad;
  if (inEurope.includes(true)) {
    const e = sheet.europe;
    left = Math.min(left, e.x);
    right = Math.max(right, e.x + e.w);
    top = Math.min(top, e.y);
    bottom = Math.max(bottom, e.y + e.h);
  }
  const wanted = { x: left, y: top, w: right - left, h: bottom - top };
  return { sheet, view: frame(wanted, full, ASPECT) };
}

/**
 * Skala optyczna kadru: ile jednostek arkusza przypada na „jednostkę projektu".
 *
 * Kadrowanie powiększa WSZYSTKO, więc bez tego współczynnika linia grubości 1
 * przy zbliżeniu na Europę robi się wstęgą, a kropka znacznika - plamą.
 * Mnożąc przez `k` promienie i grubości, trzymamy stałą wielkość NA EKRANIE
 * niezależnie od kadru.
 */
export function opticalScale(view: ViewBox): number {
  return view.w / MAP_VIEW_W;
}

/** Pozycja punktu w kadrze wyrażona w procentach - do warstwy HTML nad SVG. */
/** Punkt poza kadrem nie ma na mapie ani kropki, ani nazwy. */
export const isInside = (view: ViewBox, { x, y }: Point2D): boolean =>
  x >= view.x && x <= view.x + view.w && y >= view.y && y <= view.y + view.h;

export function pointPercent(view: ViewBox, p: Point2D): { left: number; top: number } {
  return {
    left: ((p.x - view.x) / view.w) * 100,
    top: ((p.y - view.y) / view.h) * 100,
  };
}

// Walidacja współrzędnych mieszka osobno, żeby parsowanie treści widgetu
// (ścieżka bootu przez rejestr prefetchu) nie ciągnęło tej geometrii.
export { coerceLat, coerceLng } from "./geoCoords";
