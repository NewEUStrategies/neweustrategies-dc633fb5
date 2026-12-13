// KARTOGRAM DLA CZYTELNIKA - nakładka słownika mapy danych (`chartsMap.*`).
//
// PO CO OSOBNY PLIK, a nie gałąź w `i18n-charts.ts`. Słownik wykresów jedzie
// z ramą karty na każdej publicznej stronie z wykresem, a napisy mapy (legenda
// klas, „brak danych", pozycja i przedział w tooltipie, teksty „Jak czytać")
// potrzebuje wyłącznie strona z kartogramem. Właścicielem renderu mapy jest
// `ChoroplethMap.tsx` i to on (razem z legendą `MapLegend.tsx`) importuje tę
// nakładkę.
//
// NAZWY SCHEMATÓW BARW I METOD PODZIAŁU są KANONICZNE: te same słowa stoją
// w nakładce edytora mapy (`mapEditor.*` w `i18n-map-editor.ts`), żeby autor
// wybierał dokładnie tę nazwę, którą czytelnik zobaczy w legendzie. Bramka
// `chartOverlayParity.test.ts` pilnuje zgodności obu kopii, parytetu PL/EN
// i braku pauzy w miejscu łącznika.
//
// Klucze wołane z kodu wypisuj JAWNIE mapą `Record<Unia, string>` (bramka
// `chartDictionaryKeys.test.ts` zakazuje kluczy sklejanych z wartości unii).
//
// LICZBA KLAS IDZIE WSTAWKĄ `{{n}}`, NIE `{{count}}`. `count` uruchamia
// w i18next formy mnogie, a te mają w polskim inne liście (`_few`, `_many`)
// niż w angielskim - bramka parytetu wymaga tych samych liści w obu
// językach. Zdanie jest więc ułożone tak, żeby liczba nie odmieniała
// rzeczownika („Liczba klas: 5").
import i18n from "@/lib/i18n";

const pl = {
  chartsMap: {
    detail: {
      drag: "Przeciągnij mapę lub użyj strzałek.",
      open: "Wybierz państwo, aby zobaczyć regiony.",
      navigation: "Nawigacja po mapie",
      retry: "Spróbuj ponownie",
      zoomIn: "Przybliż mapę",
      zoomOut: "Oddal mapę",
      reset: "Przywróć widok",
      back: "Wróć do mapy",
      regional: "Dane regionalne",
      regionalHelp:
        "Kolory pokazują wartości regionów. Szare pola oznaczają brak danych regionalnych.",
      highlight: "Wyróżnienie autorskie ({{n}})",
      border: "Granica państwa",
      main: "Główna część kraju",
      full: "Całe terytorium",
      frame: "Zasięg mapy",
      divisions: "Granice administracyjne",
      neighbours: "Sąsiednie państwa",
      national: "Dane krajowe",
      outside: "Pozostałe kraje w tabeli ({{n}})",
      separate: "Oddzielne kadry w różnych skalach geograficznych",
      missing: "Brak podziału w źródle dla {{names}}",
      help: "Kolor przedstawia wartość dla całego kraju. Najedź na region lub dotknij go, aby poznać nazwę.",
      source: "Granice według Natural Earth, wersja 5.1.1",
    },
    schemes: {
      blue: "niebieski",
      slate: "łupkowy",
      accent: "pomarańczowy (akcent)",
      diverging: "rozbieżny (spadek - wzrost)",
    },
    methods: {
      quantile: "kwantyle (równe liczebności)",
      equal: "równe przedziały",
      // `classes: 0` - skala bez klas, kolor liczony z wartości wprost.
      continuous: "skala ciągła",
    },
    table: {
      division: "Region i państwo",
      country: "Kraj",
      value: "Wartość",
    },
    empty: "Brak danych mapy.",
    loadError: "Nie udało się wczytać mapy.",
    // Kraj BEZ wartości - tooltip i legenda.
    noData: "brak danych",
    // Przedział klasy w legendzie i w tooltipie. Słowami, nie łącznikiem:
    // „-5 - 3%" przy wartościach ujemnych czyta się jak odejmowanie.
    range: "od {{from}} do {{to}}",
    tip: {
      value: "Wartość",
      rank: "Pozycja",
      rankValue: "{{rank}}. z {{total}}",
      range: "Przedział",
    },
    legend: {
      filter: "Filtruj",
      minimum: "Wartość od",
      reset: "Pokaż wszystko",
      label: "Legenda mapy",
      method: "Podział: {{method}}",
      midpoint: "Punkt środkowy: {{value}}",
    },
    notes: {
      outside: "Poza mapą tego regionu (tylko w tabeli): {{ids}}",
    },
    // Okno „Jak czytać" ramy (`meta.help`) - zdania mapy zamiast zdań
    // o osiach i seriach, których kartogram nie ma.
    read: {
      elements:
        "Każdy kraj ma kolor według swojej wartości. Szary kolor oznacza brak danych. Pełne liczby, także dla regionów spoza mapy, są w tabeli danych pod mapą.",
      coloursSequential:
        "Schemat: {{scheme}}. Im wyraźniej kolor odcina się od tła, tym wyższa wartość.",
      coloursDiverging:
        "Schemat: {{scheme}}. Kolor neutralny oznacza punkt środkowy ({{midpoint}}) i wartości blisko niego; jeden odcień oznacza wartości poniżej, drugi - powyżej. Im mocniejszy kolor, tym dalej od środka.",
      scaleClassed:
        "Liczba klas: {{n}}, podział: {{method}}. Kraje w jednej klasie mają ten sam kolor, a granice klas podaje legenda.",
      // `{{method}}` to kanoniczna nazwa `methods.continuous` - jedno źródło.
      scaleContinuous:
        "Podział: {{method}}. Kolor zmienia się płynnie wraz z wartością, a legenda podaje wartość najniższą i najwyższą.",
      // Dwa zdania, bo dymek skali ciągłej nie ma przedziału klasy - pomoc
      // nie obiecuje faktu, którego czytelnik nie zobaczy.
      interactionsClassed:
        "Najedź na kraj albo przejdź do niego klawiszem Tab, aby zobaczyć wartość, pozycję i przedział klasy. Na ekranie dotykowym stuknij kraj; stuknięcie obok albo klawisz Escape zamyka dymek.",
      interactionsContinuous:
        "Najedź na kraj albo przejdź do niego klawiszem Tab, aby zobaczyć wartość i pozycję. Na ekranie dotykowym stuknij kraj; stuknięcie obok albo klawisz Escape zamyka dymek.",
    },
  },
};

const en: typeof pl = {
  chartsMap: {
    detail: {
      drag: "Drag the map or use the arrow keys.",
      open: "Select a country to see its regions.",
      navigation: "Map navigation",
      retry: "Try again",
      zoomIn: "Zoom in",
      zoomOut: "Zoom out",
      reset: "Reset map",
      back: "Back to map",
      regional: "Regional data",
      regionalHelp: "Colours represent regional values. Grey indicates missing regional data.",
      highlight: "Author highlight ({{n}})",
      border: "National border",
      main: "Main area",
      full: "Entire territory",
      frame: "Map extent",
      divisions: "Administrative boundaries",
      neighbours: "Neighbouring countries",
      national: "National data",
      outside: "Other countries in the table ({{n}})",
      separate: "Separate views at different geographic scales",
      missing: "No subdivision data for {{names}}",
      help: "Colours show country-level values. Hover over or tap a region to see its name.",
      source: "Boundaries from Natural Earth, version 5.1.1",
    },
    schemes: {
      blue: "Blue",
      slate: "Slate",
      accent: "Orange (accent)",
      diverging: "Diverging (decrease - increase)",
    },
    methods: {
      quantile: "Quantiles (equal counts)",
      equal: "Equal intervals",
      continuous: "Continuous scale",
    },
    table: {
      division: "Region and country",
      country: "Country",
      value: "Value",
    },
    empty: "No map data.",
    loadError: "Map failed to load.",
    noData: "no data",
    range: "{{from}} to {{to}}",
    tip: {
      value: "Value",
      rank: "Rank",
      rankValue: "{{rank}} of {{total}}",
      range: "Class range",
    },
    legend: {
      filter: "Filter",
      minimum: "Minimum value",
      reset: "Show all",
      label: "Map legend",
      method: "Classes: {{method}}",
      midpoint: "Midpoint: {{value}}",
    },
    notes: {
      outside: "Outside this region's map (table only): {{ids}}",
    },
    read: {
      elements:
        "Each country is coloured by its value. Grey indicates no data. The full figures, including regions outside the map, are in the data table below the map.",
      coloursSequential:
        "Scheme: {{scheme}}. The more a colour stands out from the background, the higher the value.",
      coloursDiverging:
        "Scheme: {{scheme}}. The neutral colour marks the midpoint ({{midpoint}}) and values close to it; one hue marks values below it, the other values above it. The stronger the colour, the further from the midpoint.",
      scaleClassed:
        "Number of classes: {{n}}, method: {{method}}. Countries in one class share one colour, and the legend gives the class boundaries.",
      scaleContinuous:
        "Method: {{method}}. The colour changes smoothly with the value, and the legend gives the lowest and the highest value.",
      interactionsClassed:
        "Hover over a country or reach it with the Tab key to see its value, rank and class range. On a touch screen, tap a country; tapping elsewhere or pressing Escape closes the tooltip.",
      interactionsContinuous:
        "Hover over a country or reach it with the Tab key to see its value and rank. On a touch screen, tap a country; tapping elsewhere or pressing Escape closes the tooltip.",
    },
  },
};

let registered = false;
/** Idempotentne: rejestracja odbywa się raz, przy imporcie modułu. */
export function ensureChartsMapI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
ensureChartsMapI18n();
