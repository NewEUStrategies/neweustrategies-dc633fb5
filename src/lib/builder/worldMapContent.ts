// Treść widgetu „Mapa świata" -> propsy komponentu `WorldMap`.
//
// Warstwa jest CZYSTA (bez Reacta, DOM-u i zapytań), bo czytają ją trzy strony:
// renderer publiczny, kanwa buildera i rejestr prefetchu SSR. Jedno miejsce
// parsowania oznacza, że nie da się rozjechać nazwą klucza między panelem
// a renderem (bramka wierności ustawień porównuje DOKŁADNE klucze magazynowe).
import type { WidgetContent } from "./types";
import { safeWidgetColor } from "./cssColor";
import { asBool, asNum, asStr as strOf } from "@/lib/content-model/contentValue";
import { coerceLat, coerceLng } from "@/lib/maps/geoCoords";
import type { MapArc, MapFit } from "@/lib/maps/worldMapGeo";
import { profileHref } from "@/lib/profile/profileHref";
import { localizedPath } from "@/lib/i18n/localePath";
import { worldMapRows } from "./worldMapPeople";

export type WorldMapLang = "pl" | "en";

/**
 * Pojedyncze połączenie w treści widgetu (para punktów, jak `dots` w pierwowzorze).
 * Brak współrzędnej to `NaN`, nie zero: 0° / 0° jest prawdziwym miejscem na mapie.
 */
export interface WorldMapConnection {
  id: string;
  startLabel_pl: string;
  startLabel_en: string;
  startLat: number;
  startLng: number;
  startUserId: string;
  endLabel_pl: string;
  endLabel_en: string;
  endLat: number;
  endLng: number;
  endUserId: string;
  href: string;
}

/** Publiczny profil rozwiązany z platformy (podzbiór `PublicSpeakerRow`). */
export interface WorldMapProfile {
  userId: string;
  displayName: string;
  slug: string;
  /** Zdjęcie profilowe - etykieta punktu staje się wtedy kartą osoby. */
  avatarUrl: string;
  /** Rola: nagłówek prelegenta albo stanowisko z profilu autorskiego. */
  role: string;
}

const numOf = (v: unknown, fallback: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** Znormalizowana lista połączeń - jedyne źródło współrzędnych widgetu. */
export function worldMapConnections(c: WidgetContent): WorldMapConnection[] {
  return worldMapRows(c).map((row, i) => ({
    id: strOf(row.id) || `wm-${i}`,
    startLabel_pl: strOf(row.startLabel_pl),
    startLabel_en: strOf(row.startLabel_en),
    startLat: asNum(row.startLat, NaN),
    startLng: asNum(row.startLng, NaN),
    startUserId: strOf(row.startUserId),
    endLabel_pl: strOf(row.endLabel_pl),
    endLabel_en: strOf(row.endLabel_en),
    endLat: asNum(row.endLat, NaN),
    endLng: asNum(row.endLng, NaN),
    endUserId: strOf(row.endUserId),
    href: strOf(row.href),
  }));
}

type PointLabel = Record<WorldMapLang, string>;

/**
 * Odsyłacz punktu: publiczny hub eksperta, a w jego braku link własny łuku.
 * Hub budują wspólne pomocniki (zakodowany slug, prefiks języka strony), link
 * własny wpisał redaktor - zostaje dokładnie taki, jak go podał.
 */
function pointHref(
  fallbackHref: string,
  profile: WorldMapProfile | undefined,
  lang: WorldMapLang,
): string {
  if (profile?.slug)
    return localizedPath(profileHref({ slug: profile.slug, isAuthor: true }), lang);
  return fallbackHref;
}

/**
 * Łuki gotowe do narysowania. Połączenie bez POPRAWNYCH współrzędnych obu
 * końców jest pomijane - lepiej narysować mniej łuków niż jeden wskazujący
 * w środek oceanu przez literówkę w polu szerokości geograficznej.
 */
export function worldMapArcs(
  c: WidgetContent,
  lang: WorldMapLang,
  profiles: ReadonlyArray<WorldMapProfile> = [],
): MapArc[] {
  const byId = new Map(profiles.map((p) => [p.userId, p]));
  const connections = worldMapConnections(c);
  const labels = connections.flatMap((conn): PointLabel[] => [
    { pl: conn.startLabel_pl, en: conn.startLabel_en },
    { pl: conn.endLabel_pl, en: conn.endLabel_en },
  ]);
  const other = lang === "pl" ? "en" : "pl";
  // Żywy profil (tryb ekspercki) wygrywa z nazwą wpisaną ręcznie. Tłumaczenie podane przy jednym
  // połączeniu służy pozostałym: różne nazwy tego samego punktu dałyby dwie kropki obok siebie.
  const nameOf = (label: PointLabel, profile: WorldMapProfile | undefined): string => {
    if (profile?.displayName) return profile.displayName;
    if (label[lang] || !label[other]) return label[lang];
    return labels.find((l) => l[other] === label[other] && l[lang])?.[lang] ?? label[other];
  };
  const out: MapArc[] = [];
  for (const conn of connections) {
    const startLat = coerceLat(conn.startLat);
    const startLng = coerceLng(conn.startLng);
    const endLat = coerceLat(conn.endLat);
    const endLng = coerceLng(conn.endLng);
    if (startLat === null || startLng === null || endLat === null || endLng === null) continue;
    const startProfile = byId.get(conn.startUserId);
    const endProfile = byId.get(conn.endUserId);
    out.push({
      start: {
        lat: startLat,
        lng: startLng,
        label: nameOf({ pl: conn.startLabel_pl, en: conn.startLabel_en }, startProfile),
        href: pointHref(conn.href, startProfile, lang),
        avatar: startProfile?.avatarUrl || undefined,
        role: startProfile?.role || undefined,
      },
      end: {
        lat: endLat,
        lng: endLng,
        label: nameOf({ pl: conn.endLabel_pl, en: conn.endLabel_en }, endProfile),
        href: pointHref(conn.href, endProfile, lang),
        avatar: endProfile?.avatarUrl || undefined,
        role: endProfile?.role || undefined,
      },
    });
  }
  return out;
}

/** Ustawienia wyglądu i animacji odczytane z treści (z domyślnymi). */
export interface WorldMapView {
  title: string;
  subtitle: string;
  fit: MapFit;
  /** Ląd z kropek; treść bez pola = państwa. */
  dotted: boolean;
  lineColor: string;
  dotColor: string;
  pointColor: string;
  bgColor: string;
  showLabels: boolean;
  animate: boolean;
  animationDuration: number;
  loop: boolean;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Wartość i18n treści z fallbackiem na drugi język (jak w pozostałych widgetach). */
function i18nStr(c: WidgetContent, base: string, lang: WorldMapLang): string {
  return strOf(c[`${base}_${lang}`]) || strOf(c[`${base}_pl`]) || strOf(c[`${base}_en`]);
}

/** Kadr rysunku; treść bez pola = dopasowanie do punktów. */
export function worldMapFit(c: WidgetContent): MapFit {
  const raw = strOf(c.fit);
  return raw === "world" || raw === "europe" ? raw : "auto";
}

export function worldMapView(c: WidgetContent, lang: WorldMapLang): WorldMapView {
  return {
    title: i18nStr(c, "title", lang),
    subtitle: i18nStr(c, "subtitle", lang),
    fit: worldMapFit(c),
    dotted: strOf(c.land) === "dots",
    // Puste = kolor marki / motywu; `safeWidgetColor` odrzuca zapisy, których
    // nie wolno wstawić do atrybutu `style`.
    lineColor: safeWidgetColor(c.lineColor),
    dotColor: safeWidgetColor(c.dotColor),
    pointColor: safeWidgetColor(c.pointColor),
    bgColor: safeWidgetColor(c.bgColor),
    showLabels: asBool(c.showLabels, true),
    animate: asBool(c.animate, true),
    animationDuration: clamp(numOf(c.animationDuration, 2), 0.4, 10),
    loop: asBool(c.loop, true),
  };
}
