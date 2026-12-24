// Rachunek geometrii i harmonogramu widgetu „Mapa świata".
//
// To jest miejsce, w którym pilnujemy WIERNOŚCI pierwowzorowi: rzut punktu, łuk
// i podział cyklu na klatki są przepisane 1:1 z komponentu źródłowego, a
// framer-motion zastąpiły klatki CSS. Test porównuje wynik z liczbami
// wyprowadzonymi wprost ze wzorów pierwowzoru, więc podmiana wykonania nie może
// po cichu zmienić zachowania.
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GEO_ASSET_URL, type GeoAsset } from "@/lib/charts/types";
import { makeGeoProjector } from "@/lib/features/geoProject";
import { arcPoints } from "../mapLabels";
import {
  ARC_LIFT_MAX,
  ARC_PAUSE_S,
  ARC_STAGGER_S,
  DOTS,
  EUROPE,
  WORLD,
  arcLift,
  closeUp,
  MAP_VIEW_H,
  MAP_VIEW_W,
  arcKeyframes,
  arcTiming,
  coerceLat,
  coerceLng,
  createCurvedPath,
  projectPoint,
  resolveArcs,
  resolveMarkers,
  mapFrame,
  opticalScale,
  pointPercent,
  sparkKeyframes,
  type MapPoint,
  type Point2D,
  type ViewBox,
} from "../worldMapGeo";

describe("projectPoint", () => {
  it("rzutuje (0,0) na środek płótna", () => {
    expect(projectPoint(0, 0)).toEqual({ x: MAP_VIEW_W / 2, y: MAP_VIEW_H / 2 });
  });

  it("rzutuje narożniki zakresu na krawędzie płótna", () => {
    expect(projectPoint(90, -180)).toEqual({ x: 0, y: 0 });
    expect(projectPoint(-90, 180)).toEqual({ x: MAP_VIEW_W, y: MAP_VIEW_H });
  });

  it("odwzorowuje wzór pierwowzoru dla punktu pośredniego (Bruksela)", () => {
    const lat = 50.85;
    const lng = 4.35;
    expect(projectPoint(lat, lng)).toEqual({
      x: (lng + 180) * (800 / 360),
      y: (90 - lat) * (400 / 180),
    });
  });
});

describe("createCurvedPath", () => {
  it("unosi wierzchołek 50 px ponad wyższy z końców", () => {
    const d = createCurvedPath({ x: 100, y: 200 }, { x: 300, y: 240 });
    // midX = 200, midY = min(200, 240) - 50 = 150
    expect(d).toBe("M 100.0 200.0 Q 200.0 150.0 300.0 240.0");
  });

  it("daje identyczny napis przy tych samych wejściach (SSR == klient)", () => {
    const a = createCurvedPath({ x: 1 / 3, y: 2 / 3 }, { x: 10 / 3, y: 20 / 3 });
    const b = createCurvedPath({ x: 1 / 3, y: 2 / 3 }, { x: 10 / 3, y: 20 / 3 });
    expect(a).toBe(b);
    expect(a).not.toMatch(/\d{3,}\.\d{3,}/);
  });
});

describe("arcTiming", () => {
  it("liczy cykl jak pierwowzór: stagger * liczba + czas + pauza", () => {
    const timing = arcTiming(4, 2);
    expect(timing.drawS).toBeCloseTo(4 * ARC_STAGGER_S + 2, 6);
    expect(timing.cycleS).toBeCloseTo(timing.drawS + ARC_PAUSE_S, 6);
  });

  it("zamienia `times` pierwowzoru na procenty tego samego cyklu", () => {
    const count = 3;
    const duration = 2;
    const timing = arcTiming(count, duration);
    const total = count * 0.3 + duration;
    const full = total + 2;
    for (let i = 0; i < count; i++) {
      expect(timing.startPct(i)).toBeCloseTo(((i * 0.3) / full) * 100, 6);
      expect(timing.endPct(i)).toBeCloseTo(((i * 0.3 + duration) / full) * 100, 6);
    }
    expect(timing.resetPct).toBeCloseTo((total / full) * 100, 6);
  });

  it("nie wypuszcza procentów poza 0..100 przy skrajnym czasie", () => {
    const timing = arcTiming(8, 10);
    expect(timing.startPct(7)).toBeGreaterThanOrEqual(0);
    expect(timing.endPct(7)).toBeLessThanOrEqual(100);
  });
});

describe("arcKeyframes", () => {
  it("w pętli czeka, rysuje, stoi i wraca do stanu początkowego", () => {
    const timing = arcTiming(2, 1);
    const css = arcKeyframes("kf", 1, timing, true);
    expect(css).toContain("@keyframes kf{");
    expect(css).toContain("0%{stroke-dashoffset:1;opacity:1}");
    expect(css).toContain(`${timing.startPct(1).toFixed(3)}%{stroke-dashoffset:1;opacity:1`);
    expect(css).toContain(`${timing.endPct(1).toFixed(3)}%{stroke-dashoffset:0;opacity:1}`);
    expect(css).toContain(`${timing.resetPct.toFixed(3)}%{stroke-dashoffset:0;opacity:1}`);
    // Łuk gaśnie na końcu cyklu zamiast znikać skokiem.
    expect(css).toContain("100%{stroke-dashoffset:0;opacity:0}");
  });

  it("samo rysowanie jest wyprowadzone krzywą, a harmonogram zostaje liniowy", () => {
    const timing = arcTiming(2, 1);
    const css = arcKeyframes("kf", 0, timing, true);
    // Krzywa siedzi w klatce STARTU (dotyczy odcinka start -> end), nie w 0%.
    const startFrame = css.slice(css.indexOf(`${timing.startPct(0).toFixed(3)}%`));
    expect(startFrame.startsWith(`${timing.startPct(0).toFixed(3)}%{`)).toBe(true);
    expect(startFrame).toContain("animation-timing-function:cubic-bezier");
  });

  it("bez pętli rysuje raz i zostaje narysowany", () => {
    const css = arcKeyframes("kf", 0, arcTiming(1, 1), false);
    expect(css).toBe("@keyframes kf{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}");
  });
});

describe("resolveArcs", () => {
  it("zwraca stabilne klucze i gotowe ścieżki", () => {
    const arcs = resolveArcs([
      { start: { lat: 50.85, lng: 4.35, label: "Bruksela" }, end: { lat: 52.23, lng: 21.01 } },
    ]);
    expect(arcs).toHaveLength(1);
    expect(arcs[0].path.startsWith("M ")).toBe(true);
    expect(arcs[0].key).toContain("50.85,4.35");
    expect(arcs[0].startPoint).toEqual(projectPoint(50.85, 4.35));
  });
});

describe("resolveMarkers", () => {
  const arcsFromHub = (ends: Array<[number, number, string]>) =>
    resolveArcs(
      ends.map(([lat, lng, label]) => ({
        start: { lat: 50.85, lng: 4.35, label: "Bruksela" },
        end: { lat, lng, label },
      })),
    );

  it("scala powtórzony punkt startowy w jeden znacznik", () => {
    const markers = resolveMarkers(
      arcsFromHub([
        [52.23, 21.01, "Warszawa"],
        [52.52, 13.4, "Berlin"],
        [50.45, 30.52, "Kijów"],
      ]),
    );
    // 1 centrala + 3 cele, a nie 6 końców łuków.
    expect(markers).toHaveLength(4);
    expect(markers.filter((m) => m.point.label === "Bruksela")).toHaveLength(1);
  });

  it("nie gubi etykiety ani linku dopisanych przy późniejszym łuku", () => {
    const markers = resolveMarkers(
      resolveArcs([
        { start: { lat: 50.85, lng: 4.35 }, end: { lat: 52.23, lng: 21.01, label: "Warszawa" } },
        {
          start: { lat: 50.85, lng: 4.35, label: "Bruksela", href: "/o-nas" },
          end: { lat: 50.45, lng: 30.52, label: "Kijów" },
        },
      ]),
    );
    const hub = markers.find((m) => Math.abs(m.point.lng - 4.35) < 0.01);
    expect(hub?.point.label).toBe("Bruksela");
    expect(hub?.point.href).toBe("/o-nas");
  });

  it("dwie osoby z jednego kraju stoją obok siebie, a ta sama osoba ma jeden punkt", () => {
    const hub = { lat: 50.85, lng: 4.35, label: "Bruksela" };
    const poland = (label: string) => ({ start: hub, end: { lat: 52.1, lng: 19.3, label } });
    const arcs = [poland("Anna Kowalczyk"), poland("Piotr Zawadzki"), poland("Anna Kowalczyk")];
    const markers = resolveMarkers(resolveArcs(arcs, EUROPE, 12));
    expect(markers.map((m) => m.point.label)).toEqual([
      "Bruksela",
      "Anna Kowalczyk",
      "Piotr Zawadzki",
    ]);
    expect(markers[2].xy.x - markers[1].xy.x).toBeCloseTo(12, 6);
    expect(markers[0].xy).toEqual(EUROPE.at(hub.lat, hub.lng));
  });
});

const city = (lat: number, lng: number): MapPoint => ({ lat, lng });
const BRUSSELS = city(50.85, 4.35);
const WARSAW = city(52.23, 21.01);
const WASHINGTON = city(38.9, -77.04);

const inside = (view: ViewBox, { x, y }: Point2D) =>
  x > view.x && x < view.x + view.w && y > view.y && y < view.y + view.h;

describe("mapFrame", () => {
  const whole = { x: 0, y: 0, w: WORLD.w, h: WORLD.h };

  it("cały świat: na życzenie i wtedy, gdy nie ma punktów", () => {
    expect(mapFrame([BRUSSELS, WARSAW], "world")).toEqual({ sheet: WORLD, view: whole });
    expect(mapFrame([], "auto").view).toEqual(whole);
  });

  it("punkt na Antarktydzie wydłuża cały świat w dół, zamiast z niego wypaść", () => {
    const station = city(-77.85, 166.67);
    const { sheet, view } = mapFrame([WARSAW, station], "world");
    expect(view.h).toBeGreaterThan(sheet.h);
    expect(inside(view, sheet.at(station.lat, station.lng))).toBe(true);
  });

  it("punkty w samej Europie dają całą Europę z otoczeniem, a nie wycinek wokół nich", () => {
    const { sheet, view } = mapFrame([BRUSSELS, WARSAW], "auto");
    expect(sheet).toBe(EUROPE);
    // Nordkapp, Lizbona, Kreta i Ankara; Waszyngton już nie.
    for (const edge of [city(71.17, 25.78), city(38.72, -9.14), city(35.2, 25), city(39.9, 32.9)]) {
      expect(inside(view, sheet.at(edge.lat, edge.lng))).toBe(true);
    }
    expect(inside(view, sheet.at(WASHINGTON.lat, WASHINGTON.lng))).toBe(false);
  });

  it("przy punkcie za oceanem kadr obejmuje punkty, łuki i całą Europę, w proporcji 2:1", () => {
    const { sheet, view } = mapFrame([BRUSSELS, WARSAW, WASHINGTON], "auto");
    expect(sheet).toBe(WORLD);
    expect(view.w).toBeLessThan(sheet.w);
    expect(view.w / view.h).toBeCloseTo(2, 6);
    const arcs = resolveArcs([{ start: BRUSSELS, end: WASHINGTON }], sheet);
    for (const p of [...arcPoints(arcs), sheet.at(71.17, 25.78), sheet.at(35.2, 25)]) {
      expect(inside(view, p)).toBe(true);
    }
  });

  it("punkty spoza Europy mają własny kadr, a jeden punkt nie staje się plamą", () => {
    const { sheet, view } = mapFrame([city(35.68, 139.69), city(1.35, 103.82)], "auto");
    expect(inside(view, sheet.at(BRUSSELS.lat, BRUSSELS.lng))).toBe(false);
    expect(mapFrame([city(35.68, 139.69)], "auto").view.w).toBeGreaterThanOrEqual(WORLD.minWidth);
  });

  it("wariant z kropkami kadruje tak samo, na swoim arkuszu", () => {
    const { sheet, view } = mapFrame([BRUSSELS, WARSAW], "auto", true);
    expect(sheet).toBe(DOTS);
    expect(inside(view, sheet.at(71.17, 25.78))).toBe(true);
    expect(view.w).toBeLessThan(sheet.w / 2);
  });

  it("skala optyczna i pozycja procentowa są liczone względem kadru", () => {
    expect(opticalScale({ x: 0, y: 0, w: 800, h: 400 })).toBe(1);
    expect(opticalScale(mapFrame([BRUSSELS], "europe", true).view)).toBeLessThan(1);
    expect(pointPercent({ x: 100, y: 50, w: 200, h: 100 }, { x: 200, y: 75 })).toEqual({
      left: 50,
      top: 25,
    });
  });
});

describe("closeUp - kadr małej mapy regionu", () => {
  const region = { x: 0, y: 0, w: 960, h: 825 };

  it("obejmuje punkty z sąsiedztwem w proporcjach regionu", () => {
    const points = [
      { x: 400, y: 500 },
      { x: 700, y: 620 },
    ];
    const view = closeUp(points, region);
    expect(view.w / view.h).toBeCloseTo(region.w / region.h, 6);
    expect(view.w).toBeLessThan(region.w);
    for (const p of points) expect(inside(view, p)).toBe(true);
  });

  it("jeden punkt nie przybliża mapy bez końca, a brak punktów zostawia cały region", () => {
    expect(closeUp([{ x: 400, y: 500 }], region).w).toBeCloseTo(region.w * 0.35, 6);
    expect(closeUp([], region)).toEqual(region);
  });
});

describe("sparkKeyframes", () => {
  it("iskra biegnie w oknie rysowania łuku i poza nim jest wygaszona", () => {
    const timing = arcTiming(2, 1);
    const css = sparkKeyframes("sp", 1, timing, true);
    expect(css).toContain("@keyframes sp{");
    expect(css).toContain("0%{stroke-dasharray:0.060 0.940;stroke-dashoffset:0.060;opacity:0}");
    expect(css).toContain(`${timing.endPct(1).toFixed(3)}%`);
    expect(css.trimEnd().endsWith("opacity:0}}")).toBe(true);
  });

  it("bez pętli przebiega raz od startu do końca trasy", () => {
    const css = sparkKeyframes("sp", 0, arcTiming(1, 1), false);
    expect(css).toContain("stroke-dashoffset:-1");
  });
});

describe("walidacja współrzędnych", () => {
  it("przyjmuje zakres i odrzuca resztę", () => {
    expect(coerceLat(0)).toBe(0);
    expect(coerceLat(-90)).toBe(-90);
    expect(coerceLat(90.1)).toBeNull();
    expect(coerceLng(180)).toBe(180);
    expect(coerceLng(-180.5)).toBeNull();
    expect(coerceLat("52.23")).toBe(52.23);
    expect(coerceLat("brak")).toBeNull();
    expect(coerceLng(undefined)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// DOMKNIĘCIE BRZEGÓW (dopisane 2026-09-02).
//
// Powyżej stoi dowód WIERNOŚCI pierwowzorowi. Poniżej - brzegi, których pierwowzór nie miał:
// klamry procentów i dociśnięcia wzniesienia łuku.
// ---------------------------------------------------------------------------

describe("arcLift - trzy reżimy wzniesienia łuku", () => {
  it.each([
    // [cięciwa, oczekiwane wzniesienie, dlaczego]
    [0, 16, "punkty tożsame - podłoga, nie zero (płaska kreska zamiast łuku)"],
    [10, 16, "para bliskich miast - podłoga, inaczej łuk byłby niewidoczny"],
    [60, 18, "reżim proporcjonalny - 0,3 cięciwy"],
    [100, 30, "reżim proporcjonalny - 0,3 cięciwy"],
    [200, 50, "sufit pierwowzoru - łuk nie robi się pionową pętlą"],
  ])("cięciwa %i px -> wzniesienie %i (%s)", (chord, expected) => {
    // KONSEKWENCJA podłogi: Bruksela - Berlin (cięciwa ~20 px) przy wzniesieniu
    // proporcjonalnym dałaby 6 px, czyli linię prostą - rysunek przestaje
    // czytać się jako trasa. KONSEKWENCJA sufitu: para Bruksela - Sydney przy
    // wzniesieniu proporcjonalnym wyskakuje łukiem ponad kadr.
    expect(arcLift({ x: 0, y: 0 }, { x: chord, y: 0 })).toBeCloseTo(expected, 6);
  });

  it("wzniesienie liczy CIĘCIWĘ, a nie różnicę na jednej osi", () => {
    // Trójkąt 30-40-50: wzniesienie musi wyjść z przeciwprostokątnej (50*0,3=15
    // -> podłoga 16), a nie z boku 40 (40*0,3=12) ani 30.
    expect(arcLift({ x: 0, y: 0 }, { x: 30, y: 40 })).toBe(16);
    expect(arcLift({ x: 0, y: 0 }, { x: 120, y: 160 })).toBe(50); // hipot 200
  });

  it("`createCurvedPath` respektuje podane wzniesienie, nie tylko stałą domyślną", () => {
    const start = { x: 100, y: 200 };
    const end = { x: 140, y: 200 };
    // KONSEKWENCJA: gdyby `resolveArcs` gubiło trzeci argument, wszystkie łuki
    // wróciłyby do stałej 50 px z pierwowzoru i bliskie pary znów byłyby pętlami.
    expect(createCurvedPath(start, end, arcLift(start, end))).toBe(
      "M 100.0 200.0 Q 120.0 184.0 140.0 200.0",
    );
    expect(createCurvedPath(start, end)).toBe("M 100.0 200.0 Q 120.0 150.0 140.0 200.0");
  });
});

describe("arcTiming - brzegi czasu", () => {
  it.each([
    [0, "zero"],
    [-5, "wartość ujemna"],
  ])("czas rysowania %i (%s) schodzi na 0,1 s, a nie na cykl zerowej długości", (duration) => {
    const timing = arcTiming(1, duration);
    // KONSEKWENCJA: `cycleS === 0` daje `animation-duration:0s` i dzielenie
    // przez zero w `pct` (NaN w procentach klatki), czyli reguła @keyframes
    // odrzucona przez przeglądarkę - łuki nie rysują się WCALE.
    expect(timing.drawS).toBeCloseTo(ARC_STAGGER_S + 0.1, 6);
    expect(timing.cycleS).toBeCloseTo(ARC_STAGGER_S + 0.1 + ARC_PAUSE_S, 6);
    expect(timing.endPct(0)).toBeCloseTo((0.1 / timing.cycleS) * 100, 6);
    expect(Number.isNaN(timing.endPct(0))).toBe(false);
  });

  it("klamry `pct` dociskają indeks spoza harmonogramu do 0 i do 100", () => {
    const timing = arcTiming(1, 1);
    // Indeks ujemny i absurdalnie wysoki nie są osiągalne z pętli renderującej,
    // ale `startPct`/`endPct` są PUBLICZNE - `arcKeyframes` i `sparkKeyframes`
    // wołają je z zewnątrz. KONSEKWENCJA braku klamry: procent poza 0..100
    // unieważnia CAŁĄ regułę @keyframes, więc animacja znika, a nie „psuje się
    // trochę".
    expect(timing.startPct(-1)).toBe(0);
    expect(timing.endPct(1000)).toBe(100);
  });
});

describe("sparkKeyframes - harmonogram zdegenerowany", () => {
  it("okno odwrócone (koniec przed startem) nadal daje procenty w 0..100", () => {
    // Taki harmonogram nie powstaje w produkcji (duration >= 0,1 gwarantuje
    // end > start), ale `ArcTiming` jest typem publicznym i nic nie broni
    // wołającemu podać własnego. KONSEKWENCJA braku klamer `Math.min`/`Math.max`
    // na wygaszaniu: klatka na -7% albo 112% unieważnia regułę i iskra ginie.
    const degenerate = {
      cycleS: 1,
      drawS: 1,
      startPct: () => 60,
      endPct: () => 20,
      resetPct: 100,
    };
    const css = sparkKeyframes("sp", 0, degenerate, true);
    const percents = [...css.matchAll(/(\d+(?:\.\d+)?)%\{/g)].map((m) => Number(m[1]));
    expect(percents.length).toBeGreaterThan(0);
    for (const p of percents) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(100);
    }
    // Wygaszanie zostaje DOMKNIĘTE w oknie [koniec, start], nie wychodzi za nie.
    expect(css).toContain("20.000%");
    expect(css).toContain("60.000%");
  });
});

describe("resolveMarkers - scalanie i zaokrąglenie miejsca", () => {
  it("dokłada `avatar` i `role` z późniejszego łuku, nie tylko nazwę i odsyłacz", () => {
    const markers = resolveMarkers(
      resolveArcs([
        { start: { lat: 50.85, lng: 4.35, label: "Bruksela" }, end: { lat: 52.23, lng: 21.01 } },
        {
          start: {
            lat: 50.85,
            lng: 4.35,
            avatar: "https://cdn.example.com/zofia.webp",
            role: "Dyrektorka programowa",
          },
          end: { lat: 50.45, lng: 30.52 },
        },
      ]),
    );
    const hub = markers.find((m) => m.point.label === "Bruksela");
    // KONSEKWENCJA: bez scalania pole po polu etykieta „karta osoby" (zdjęcie +
    // rola) gubi się przez samą KOLEJNOŚĆ połączeń w panelu - redakcja widzi,
    // że dane są wpisane, a mapa ich nie pokazuje.
    expect(hub?.point.avatar).toBe("https://cdn.example.com/zofia.webp");
    expect(hub?.point.role).toBe("Dyrektorka programowa");
  });

  it("pierwsze wystąpienie NIE jest nadpisywane przez późniejsze niepuste", () => {
    const markers = resolveMarkers(
      resolveArcs([
        {
          start: { lat: 50.85, lng: 4.35, label: "Bruksela", href: "/o-nas" },
          end: { lat: 52.23, lng: 21.01 },
        },
        {
          start: { lat: 50.85, lng: 4.35, label: "Brussels", href: "/about" },
          end: { lat: 50.45, lng: 30.52 },
        },
      ]),
    );
    const hub = markers.find((m) => Math.abs(m.point.lng - 4.35) < 0.01);
    // KONSEKWENCJA odwrotnej kolejności: nazwa punktu zmieniałaby się przy
    // dopisaniu połączenia na końcu listy w panelu.
    expect(hub?.point.label).toBe("Bruksela");
    expect(hub?.point.href).toBe("/o-nas");
  });

  it("dwa punkty odległe o setne stopnia to JEDEN znacznik (klucz po pikselu)", () => {
    const markers = resolveMarkers(
      resolveArcs([
        {
          start: { lat: 50.85, lng: 4.35, label: "Bruksela" },
          end: { lat: 52.23, lng: 21.01, label: "Warszawa" },
        },
        {
          start: { lat: 50.86, lng: 4.36 },
          end: { lat: 52.24, lng: 21.02, label: "Warszawa - centrum" },
        },
      ]),
    );
    // KONSEKWENCJA: dwa wpisy tej samej stolicy różniące się zaokrągleniem
    // współrzędnych rysowałyby dwie kropki i dwa napisy jeden na drugim -
    // widoczne jako pogrubiony, nieczytelny tekst.
    expect(markers).toHaveLength(2);
    expect(markers.map((m) => m.point.label)).toEqual(["Bruksela", "Warszawa"]);
  });
});

describe("arkusze map i pliki w `public/`", () => {
  it("obrazy lądu są wersjonowane i leżą na dysku", () => {
    // Odsyłacz do nieistniejącego pliku daje łuki na pustym tle.
    for (const { land } of [DOTS, WORLD, EUROPE]) {
      expect(land).toMatch(/^\/geo\/[a-z-]+\.v\d+\.svg$/);
      expect(existsSync(join(process.cwd(), "public", land))).toBe(true);
    }
  });

  it.each([
    ["world", WORLD],
    ["europe", EUROPE],
  ] as const)("%s: punkty leżą w tym samym rzucie co kształty państw", (region, sheet) => {
    const file = join(process.cwd(), "public", GEO_ASSET_URL[region]);
    const { proj, viewBox }: GeoAsset = JSON.parse(readFileSync(file, "utf8"));
    expect(viewBox).toBe(`0 0 ${sheet.w} ${sheet.h}`);
    const expected = makeGeoProjector(proj)?.(WARSAW.lng, WARSAW.lat);
    const { x, y } = sheet.at(WARSAW.lat, WARSAW.lng);
    expect(x).toBeCloseTo(expected?.x ?? NaN, 0);
    expect(y).toBeCloseTo(expected?.y ?? NaN, 0);
  });
});
