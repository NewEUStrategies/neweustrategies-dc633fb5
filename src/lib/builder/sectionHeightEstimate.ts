// Szacunek wysokości sekcji buildera - rezerwacja miejsca dla szkieletu
// sekcji strumieniowanej (`SectionStreamSkeleton`).
//
// DLACZEGO ISTNIEJE: szkielet trzymał stałe 280 px wobec realnych sekcji
// 400-900 px, więc każda sekcja spod zgięcia dokładała przesunięcie w momencie
// dostrumieniowania (audyt CWV, F29b). Wysokość liczymy z KONFIGURACJI sekcji,
// bez żadnego pomiaru DOM-u, więc serwer i klient dostają identyczną liczbę.
//
// DLACZEGO OSOBNY MODUŁ: `getWidgetFrameStyle` żyje w
// `components/builder/organisms/widget-view/frame.ts` (czysty moduł bez
// zależności od widoków), a `WidgetView.tsx` ciągnie za sobą całe drzewo
// widgetów - import z niego zamykałby cykl
// `sectionStreaming -> BuilderRenderer -> WidgetView -> sectionStreaming`.
//
// KONTRAKT DOKŁADNOŚCI: to jest SZACUNEK, nie pomiar. Przeszacowanie jest
// tańsze niż niedoszacowanie (pusty pas nic nie przesuwa, za niski pas
// przesuwa całą treść pod sekcją), a wynik jest przycinany do widełek, żeby
// błąd w danych nie zarezerwował ekranu pustki.
import type {
  BuilderDocument,
  ColumnNode,
  Device,
  SectionChild,
  SectionNode,
  WidgetNode,
  WidgetType,
} from "@/lib/builder/types";
import {
  AUTO_SIZE_WIDGETS,
  COMPACT_WIDGET_TYPES,
  getWidgetFrameStyle,
  hiddenOnDevice,
} from "@/components/builder/organisms/widget-view/frame";
import { COLUMN_SAFE_AREA_PX } from "@/lib/builder/sectionStyles";

/** Dolna granica - tyle rezerwował szkielet przed tą zmianą. */
export const SECTION_STREAM_MIN_HEIGHT = 280;
/** Górna granica - powyżej pustka kosztuje więcej niż przesunięcie. */
export const SECTION_STREAM_MAX_HEIGHT = 1200;
/** Nominalny wiewport dla sekcji mierzonych w `vh` (SSR nie zna ekranu). */
export const NOMINAL_VIEWPORT_HEIGHT = 800;
/** Odstęp między widgetami w kolumnie (`columnsRowStyle` używa 16 px). */
export const WIDGET_GAP_PX = 16;
/** Pionowy oddech sekcji (padding kontenera + margines paska zakładek). */
export const SECTION_VERTICAL_PADDING_PX = 48;
/** Pasek zakładek sekcji, gdy sekcja jest kontenerem zakładek. */
export const SECTION_TABS_BAR_PX = 56;
/** Widget bez wpisu w tabeli - akapit tekstu z nagłówkiem. */
export const DEFAULT_WIDGET_HEIGHT_PX = 120;

/**
 * Typowe wysokości widgetów (px, desktop) użyte, gdy autor nie podał własnej.
 * Wpisane są przede wszystkim widgety DANOWE - to one decydują o tym, czy
 * sekcja w ogóle jest strumieniowana (`shouldStreamSection`), więc to ich
 * wysokość rezerwuje szkielet. Wartości są zaokrąglone w górę do typowego
 * renderu na desktopie.
 */
export const WIDGET_HEIGHT_ESTIMATE_PX: Partial<Record<WidgetType, number>> = {
  // Listy i karuzele wpisów: siatka kart z okładką 16:9 + tytuł + meta.
  "post-list": 420,
  carousel: 420,
  "progress-carousel": 420,
  "circular-carousel": 420,
  "rated-list": 420,
  "tailored-must-reads": 420,
  "web-stories-carousel": 300,
  "dark-featured-card": 360,
  // Slider (hero strony głównej) - najwyższy widget w repertuarze.
  slider: 520,
  // Wydarzenia, kluby, ludzie.
  "event-list": 420,
  "event-schedule": 480,
  "event-sponsors": 240,
  "event-countdown": 160,
  "event-countdown-card": 300,
  "meeting-booking": 420,
  "club-card": 300,
  "club-threads": 420,
  "club-hub": 520,
  speakers: 360,
  "team-member": 320,
  "author-profile-card": 280,
  "podcast-latest": 260,
  // Taksonomie i paski - jeden rząd chipów / tekstu.
  categories: 120,
  tags: 120,
  "section-label": 48,
  "hot-topic-bar": 64,
  "news-ticker": 56,
  "trending-now": 56,
  menu: 56,
  // Podstawowe bloki treści.
  heading: 64,
  text: 96,
  "rich-text": 320,
  image: 240,
  gallery: 360,
  video: 360,
  map: 360,
  // Wykres i mapa danych liczą się z TREŚCI (`estimateDataVizHeight`);
  // wpisy tutaj to wartości dla treści, z której nic nie da się odczytać.
  chart: 320 + 190,
  "data-map": 190 + 619,
  "world-map": 480,
  button: 48,
  divider: 24,
  spacer: 24,
  icon: 48,
  counter: 120,
  newsletter: 200,
  contact: 420,
  "contact-form": 420,
  cta: 200,
  accordion: 320,
  tabs: 360,
  timeline: 420,
  "logo-cloud": 200,
  testimonial: 280,
  pricing: 420,
};

function pxOf(value: string | number | undefined): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : undefined;
  if (typeof value !== "string") return undefined;
  const match = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  if (!match) return undefined;
  const px = Number(match[1]);
  return Number.isFinite(px) && px > 0 ? px : undefined;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

/**
 * Rama panelu wykresu i mapy (px): tytuł, podtytuł ze źródłem, przyciski,
 * legenda, podpis i dopełnienie karty - wszystko poza samym rysunkiem.
 *
 * KALIBRACJA (PR2): znacznik SSR widoku widgetu (`ChartWidgetView`,
 * `DataMapWidgetView`) z arkuszem produkcyjnym (`bun run build`,
 * `styles-*.css`) w Chromium przy szerokościach 360, 560, 760 i 1110 px, oba
 * motywy (wynik identyczny - geometria nie zależy od motywu): wykres domyślny
 * 507 px = 320 rysunku + 187 ramy, mapa Europy 803-844 px, świata 504-545 px
 * = 720 x aspekt + 183-224 ramy (węższa kolumna łamie tytuł i legendę).
 * Wpisane liczby są zaokrąglone w górę.
 */
export const DATAVIZ_FRAME_PX = 190;
/** Trzy zdania pod wykresem - każde wypełnione to linia (albo dwie w wąskiej kolumnie). */
export const DATAVIZ_NOTE_PX = 60;

// KOPIE LICZB SILNIKA WYKRESÓW, NIE IMPORTY. Ten moduł leży na ścieżce
// startowej (`HeaderSkeleton`, `sectionStreaming`), a bundler dzieli kod po
// MODUŁACH: import jednej stałej z `parse.ts` albo `geoAspect.ts` wciągnąłby
// cały moduł (używany przez chunk wykresu) do chunka ładowanego przy starcie.
// Zgodność z oryginałami pilnuje `sectionHeightEstimate.test.ts`.
/** = `CHART_HEIGHT_DEFAULT` (`src/lib/charts/parse.ts`). */
export const DATAVIZ_CHART_HEIGHT_DEFAULT = 320;
/** Ranking poziomy (`CartesianChart`): marginesy rysunku i najmniejsza wysokość wiersza. */
export const DATAVIZ_RANKING_PAD_PX = 54;
export const DATAVIZ_RANKING_ROW_PX = 16;
/** Szerokość kolumny, dla której liczy się rezerwa mapy (rysunek trzyma tylko aspekt). */
export const DATAVIZ_SSR_WIDTH_PX = 720;
/** = `REGION_ASPECT_FALLBACK` (`src/lib/charts/geoAspect.ts`); klucz spoza listy = Europa. */
export const DATAVIZ_REGION_ASPECT: Readonly<Record<string, number>> = {
  europe: 825 / 960,
  world: 433 / 960,
  africa: 876 / 960,
  asia: 925 / 960,
  "north-america": 814 / 960,
  "south-america": 1143 / 960,
  oceania: 609 / 960,
};

function filledNotes(content: Record<string, unknown>): number {
  return ["notesShows", "notesSurprising", "notesHidden"].filter((base) =>
    ["pl", "en"].some((lang) => {
      const v = content[`${base}_${lang}`];
      return typeof v === "string" && v.trim() !== "";
    }),
  ).length;
}

/**
 * Wykres: rysunek ma wysokość z ustawienia `height` (ta sama klamra co
 * parser, 160-640 px). Mapa: wysokość z aspektu regionu przy szerokości
 * `DATAVIZ_SSR_WIDTH_PX` - Ameryka Południowa jest portretowa i jej mapa jest
 * ponad dwa razy wyższa niż mapa świata.
 */
export function estimateDataVizHeight(node: WidgetNode): number | undefined {
  const content = (node.content ?? {}) as Record<string, unknown>;
  const notes = filledNotes(content) * DATAVIZ_NOTE_PX;
  if (node.type === "chart") {
    const raw = content.height;
    const canvas =
      typeof raw === "number" && Number.isFinite(raw)
        ? clamp(Math.round(raw), 160, 640)
        : DATAVIZ_CHART_HEIGHT_DEFAULT;
    // Ranking poziomy rośnie z liczbą wierszy; pierwszy wiersz arkusza to nagłówek.
    const rows =
      content.kind === "bar-horizontal" && typeof content.data === "string"
        ? content.data.split("\n").filter((line) => line.trim()).length - 1
        : 0;
    return (
      Math.max(canvas, DATAVIZ_RANKING_PAD_PX + rows * DATAVIZ_RANKING_ROW_PX) +
      DATAVIZ_FRAME_PX +
      notes
    );
  }
  if (node.type === "data-map") {
    const region = typeof content.region === "string" ? content.region : "";
    const aspect = Object.hasOwn(DATAVIZ_REGION_ASPECT, region)
      ? DATAVIZ_REGION_ASPECT[region]
      : DATAVIZ_REGION_ASPECT.europe;
    const canvas = Math.round(DATAVIZ_SSR_WIDTH_PX * aspect);
    return canvas + DATAVIZ_FRAME_PX + notes;
  }
  return undefined;
}

/**
 * Wysokość jednego widgetu. Wysokość podana przez autora (ramka widgetu z
 * `getWidgetFrameStyle`) zawsze bije tabelę - to jedyne miejsce, w którym
 * znamy prawdę zamiast ją zgadywać.
 */
export function estimateWidgetHeight(node: WidgetNode, device: Device = "desktop"): number {
  if (hiddenOnDevice(node.advanced, device)) return 0;
  const frame = getWidgetFrameStyle(node, device);
  const authored = pxOf(frame.height) ?? pxOf(frame.minHeight);
  if (authored !== undefined) return authored;
  return (
    estimateDataVizHeight(node) ?? WIDGET_HEIGHT_ESTIMATE_PX[node.type] ?? DEFAULT_WIDGET_HEIGHT_PX
  );
}

/** Kolumna układa widgety pionowo, więc wysokości się SUMUJĄ (plus odstępy). */
export function estimateColumnHeight(column: ColumnNode, device: Device = "desktop"): number {
  // Pusty węzeł z kolumny jsonb (jak w rendererze: `!!c`) - nic nie zajmuje.
  if (!column || hiddenOnDevice(column.advanced, device)) return 0;
  const children = Array.isArray(column.children) ? column.children : [];
  const heights = children
    .filter((child): child is WidgetNode => !!child && child.kind === "widget")
    .map((child) => estimateWidgetHeight(child, device))
    .filter((height) => height > 0);
  if (heights.length === 0) return 0;
  const sum = heights.reduce((total, height) => total + height, 0);
  return sum + (heights.length - 1) * WIDGET_GAP_PX;
}

function estimateChildHeight(child: SectionChild, device: Device): number {
  if (!child) return 0;
  if (child.kind === "inner-section") {
    if (hiddenOnDevice(child.advanced, device)) return 0;
    const columns = Array.isArray(child.columns) ? child.columns : [];
    // Kolumny stoją OBOK siebie - decyduje najwyższa, nie suma.
    return columns.reduce((tallest, column) => {
      return Math.max(tallest, estimateColumnHeight(column, device));
    }, 0);
  }
  return estimateColumnHeight(child, device);
}

/** Wysokość narzucona przez autora w ustawieniach układu sekcji, jeśli jest. */
function authoredSectionHeight(section: SectionNode): number | undefined {
  const layout = section.layout;
  if (!layout) return undefined;
  if (layout.height === "fixed" || layout.height === "min-height") {
    const px = layout.heightValue;
    return typeof px === "number" && px > 0 ? px : undefined;
  }
  if (layout.height === "fit-screen") {
    const vh = typeof layout.heightValue === "number" ? layout.heightValue : 100;
    return (NOMINAL_VIEWPORT_HEIGHT * vh) / 100;
  }
  return undefined;
}

/**
 * Wysokość sekcji do rezerwacji w szkielecie. Kolumny najwyższego poziomu
 * stoją obok siebie (siatka 12 kolumn), więc bierzemy najwyższą z nich.
 */
export function estimateSectionHeight(section: SectionNode, device: Device = "desktop"): number {
  const children = Array.isArray(section.children) ? section.children : [];
  const content = children.reduce((tallest, child) => {
    return Math.max(tallest, estimateChildHeight(child, device));
  }, 0);
  const authored = authoredSectionHeight(section);
  const base = authored !== undefined ? Math.max(authored, content) : content;
  const tabsBar = section.tabs?.enabled ? SECTION_TABS_BAR_PX : 0;
  return clamp(
    Math.round(base + tabsBar + SECTION_VERTICAL_PADDING_PX),
    SECTION_STREAM_MIN_HEIGHT,
    SECTION_STREAM_MAX_HEIGHT,
  );
}

// ---------------------------------------------------------------------------
// PASEK CHROME (nagłówek / stopka) - rezerwa dla `HeaderSkeleton`
// ---------------------------------------------------------------------------
//
// DLACZEGO OSOBNA ŚCIEŻKA, A NIE `estimateSectionHeight`. Tamta liczy sekcję
// TREŚCI: dokłada 48 px oddechu, dolne 280 px i celowo PRZESZACOWUJE, bo pusty
// pas pod zgięciem nic nie kosztuje. Rezerwa nagłówka ma odwrotny kontrakt -
// szkielet jest MALOWANY, a potem podmieniany na realny nagłówek, więc każdy
// piksel różnicy (w GÓRĘ tak samo jak w dół) przesuwa całą stronę i ląduje
// w CLS. Stąd druga, ciasna ścieżka bez dna, bez oddechu i z regułami układu
// przepisanymi 1:1 z `RenderColumn`.
//
// KALIBRACJA. Liczby zmierzone na artefakcie produkcyjnym (`bun run
// build:smoke` + fixture `e2e/fixtures/first-visit.json`, Chromium 1280x720):
// social-icons 22, theme-toggle 30, account-link 26, lang-switcher 29,
// menu 18, search-button 32, obrazek 64 (wysokość autorska). Wpisane wartości
// są zaokrąglone w górę do najbliższego typowego rozmiaru kontrolki.
//
// OGRANICZENIE. To wciąż SZACUNEK z konfiguracji, nie pomiar: nie przewidzi
// zawijania paska narzędzi do drugiej linii ani zmian wysokości wynikających
// z płynnego `root font-size` (repo skaluje go między 1280 a 1920 px).

/** Odstęp między widgetami w kolumnie paska: `gap-2` z `RenderColumn`. */
export const CHROME_ROW_WIDGET_GAP_PX = 8;
/** Widget paska bez wpisu w tabeli - jedna kontrolka wysokości przycisku. */
export const CHROME_ROW_DEFAULT_WIDGET_HEIGHT_PX = 40;

/**
 * Wysokości widgetów W PASKU CHROME. Te same typy co w
 * `WIDGET_HEIGHT_ESTIMATE_PX`, ale w pasku renderują się jako JEDNA LINIA
 * (przycisk, ikona, rząd linków), a nie jako blok treści - `menu` w sekcji to
 * lista 56 px, w nagłówku rząd linków ~18 px. Jedna wartość naciągana na oba
 * konteksty musiałaby być błędna w którymś z nich.
 */
export const CHROME_ROW_WIDGET_HEIGHT_PX: Partial<Record<WidgetType, number>> = {
  "social-icons": 24,
  "theme-toggle": 32,
  "account-link": 32,
  "lang-switcher": 32,
  "search-button": 40,
  "nav-link": 24,
  "mega-menu": 24,
  menu: 24,
  copyright: 20,
  heading: 32,
  text: 24,
  button: 40,
  icon: 40,
  divider: 1,
};

/**
 * Wysokość autorska zapisana w TREŚCI widgetu, a nie w jego ramce. Logo
 * nagłówka (`image` -> `content.heightPx`, `mediaWidgets.tsx`) i szukajka
 * (`search-button` -> `content.height`) tak właśnie trzymają swoją wysokość -
 * `getWidgetFrameStyle` czyta wyłącznie `advanced.height`, więc bez tego
 * odczytu 64-pikselowe logo rezerwowałoby wartość z tabeli.
 */
function authoredContentHeight(node: WidgetNode): number | undefined {
  const content = node.content as Record<string, unknown> | undefined;
  if (!content) return undefined;
  return (
    pxOf(content.heightPx as string | number | undefined) ??
    pxOf(content.height as string | number | undefined)
  );
}

/** Wysokość jednego widgetu paska. Wysokość autorska zawsze bije tabelę. */
export function estimateChromeWidgetHeight(node: WidgetNode, device: Device = "desktop"): number {
  if (hiddenOnDevice(node.advanced, device)) return 0;
  const frame = getWidgetFrameStyle(node, device);
  const authored = pxOf(frame.height) ?? pxOf(frame.minHeight) ?? authoredContentHeight(node);
  if (authored !== undefined) return authored;
  return CHROME_ROW_WIDGET_HEIGHT_PX[node.type] ?? CHROME_ROW_DEFAULT_WIDGET_HEIGHT_PX;
}

/**
 * Wysokość kolumny paska RAZEM z jej bezpiecznym marginesem
 * (`COLUMN_SAFE_AREA_PX` po obu stronach - dokładnie to, co `RenderColumn`
 * wstawia jako `padding`).
 *
 * Kolumna samych widgetów „compact"/„auto-size" jest w `RenderColumn` JEDNYM
 * RZĘDEM (`isToolbar` -> `flex-row` + `flex-nowrap`), więc decyduje najwyższy
 * widget, a nie suma - inaczej trójka przycisków rezerwowałaby trzy piętra
 * nagłówka. `flex-nowrap` po stronie renderera nie jest kosmetyką, tylko
 * WARUNKIEM prawdziwości tego szacunku: przy zawijaniu wysokość rzędu zależy
 * od szerokości tekstu, czyli od kroju dostępnego w danym środowisku.
 */
export function estimateChromeColumnHeight(column: ColumnNode, device: Device = "desktop"): number {
  if (!column || hiddenOnDevice(column.advanced, device)) return 0;
  const widgets = (Array.isArray(column.children) ? column.children : []).filter(
    (child): child is WidgetNode =>
      !!child && child.kind === "widget" && !hiddenOnDevice(child.advanced, device),
  );
  const heights = widgets
    .map((widget) => estimateChromeWidgetHeight(widget, device))
    .filter((height) => height > 0);
  if (heights.length === 0) return 2 * COLUMN_SAFE_AREA_PX;
  const isToolbar =
    widgets.length > 1 &&
    widgets.every(
      (widget) => COMPACT_WIDGET_TYPES.has(widget.type) || AUTO_SIZE_WIDGETS.has(widget.type),
    );
  const content = isToolbar
    ? Math.max(...heights)
    : heights.reduce((total, height) => total + height, 0) +
      (heights.length - 1) * CHROME_ROW_WIDGET_GAP_PX;
  return content + 2 * COLUMN_SAFE_AREA_PX;
}

/**
 * Wysokość JEDNEGO rzędu paska chrome (sekcja buildera nagłówka/stopki):
 * najwyższa kolumna plus marginesy sekcji. Bez dna i bez sufitu - rezerwa ma
 * trafić w realną wysokość, a nie być bezpiecznie za duża.
 */
export function estimateChromeRowHeight(section: SectionNode, device: Device = "desktop"): number {
  if (hiddenOnDevice(section.advanced, device)) return 0;
  const children = Array.isArray(section.children) ? section.children : [];
  const content = children.reduce((tallest, child) => {
    if (!child) return tallest;
    if (child.kind === "inner-section") {
      if (hiddenOnDevice(child.advanced, device)) return tallest;
      const columns = Array.isArray(child.columns) ? child.columns : [];
      return Math.max(
        tallest,
        columns.reduce(
          (widest, column) => Math.max(widest, estimateChromeColumnHeight(column, device)),
          0,
        ),
      );
    }
    return Math.max(tallest, estimateChromeColumnHeight(child, device));
  }, 0);
  const authored = authoredSectionHeight(section);
  const base = authored !== undefined ? Math.max(authored, content) : content;
  const layout = section.layout;
  const margins =
    (typeof layout?.marginTop === "number" ? layout.marginTop : 0) +
    (typeof layout?.marginBottom === "number" ? layout.marginBottom : 0);
  return Math.max(0, Math.round(base + margins));
}

/**
 * Wysokości kolejnych rzędów dokumentu paska chrome - jedna liczba na sekcję,
 * w kolejności renderu. Pusty/nieznany dokument nie daje żadnego rzędu, więc
 * wołający sam decyduje, co zarezerwować, gdy o nagłówku nie wiadomo nic.
 */
export function estimateChromeRowHeights(
  doc: BuilderDocument | null | undefined,
  device: Device = "desktop",
): number[] {
  const sections = Array.isArray(doc?.sections) ? doc.sections : [];
  return sections.map((section) => estimateChromeRowHeight(section, device)).filter((h) => h > 0);
}
