// WIDOCZNOSC WARUNKOWA POL SCHEMATU - DOWOD W OBIE STRONY.
//
// DLACZEGO TEN PLIK ISTNIEJE
// `WIDGET_SCHEMAS` niesie dziesiatki predykatow `visibleWhen`. Bramki panelu
// wolaja je wszystkie, ale wylacznie w JEDNA strone: bramka osiagalnosci
// (`settingsFidelity.gate.test.tsx`, opis "osiagalnosc pol schematu") szuka
// dla kazdego pola JAKIEJKOLWIEK kombinacji ustawien, ktora warunek SPELNIA,
// i konczy prace przy pierwszym trafieniu. Stad w audycie 100% funkcji przy
// 85,41% galezi: kazda lambda ma wywolanie, ale galaz ODMOWY ("kiedy pole ma
// zniknac") oraz wartosci domyslne ukryte w srodku predykatu
// (`c.widthPct ?? 100`, `typeof c.variant === "string" ? c.variant : "icon"`,
// drugi argument `asBool`) nie maja zadnego dowodu.
//
// CO TU JEST NAPRAWDE DO OBRONY - trzy klasy bledu, kazda widoczna dopiero
// przy asercji na FALSZ:
//
//  1. POLE, KTORE NIE ZNIKA. Predykat odwrocony w refaktorze (`===` zamiast
//     `!==`) przechodzi bramke osiagalnosci bez mrugniecia okiem - ona pyta
//     tylko "czy da sie pokazac". Redakcja dostaje wtedy panel z kontrolkami,
//     ktore w wybranym wariancie nic nie robia (kolor gradientu przy wariancie
//     "linia", CTA platform w ukladzie "rzad"). To dokladnie ta klasa martwych
//     ustawien, ktora reszta bramek modulu 3 wyplenia po stronie renderera.
//
//  2. PUSTA TRESC. Swiezo wstawiony widget ma `content` PRAWIE pusty - panel
//     rysuje sie ZANIM redaktor cokolwiek wybierze. To wtedy dzialaja domyslne
//     w srodku predykatu i to wtedy najlatwiej o regresje, bo zaden test
//     renderera tu nie siega. Kazdy przypadek nizej ma wiec wariant `{}`.
//
//  3. KONTRAKT Z DOMYSLNA WARTOSCIA POLA. Domyslna wartosc deklarowana w
//     schemacie (`default: 100` dla `widthPct`, `default: false` dla
//     `showCaption`) musi zgadzac sie z domyslna zaszyta w predykacie. Rozjazd
//     znaczy, ze pole pokazuje sie (albo znika) inaczej niz mowi jego wlasna
//     deklaracja - i nikt tego nie zobaczy, dopoki nie kliknie.
//
// GRANICA DOWODU: plik NIE renderuje panelu. Predykat jest czysta funkcja
// `(content) => boolean` i tak wlasnie jest tu wolany - to jednostka, nie
// integracja. Wzorzec asercji w obie strony pochodzi z
// `socialIconsSettings.test.tsx` ("keeps the CTA fields editable only for the
// list layout"); tutaj jest rozciagniety na CALY rejestr schematow, razem z
// bramka kompletnosci, ktora nie pozwala dolozyc nowego `visibleWhen` bez
// dowodu.
import { describe, expect, it } from "vitest";
import { WIDGET_SCHEMAS } from "../schemas";
import type { WidgetType } from "../types";

/** Worek tresci widgetu w takiej postaci, w jakiej widzi go predykat. */
type Content = Record<string, unknown>;

function predicateOf(type: WidgetType, key: string): (content: Content) => boolean {
  const field = (WIDGET_SCHEMAS[type] ?? []).find((f) => f.key === key);
  if (!field) throw new Error(`brak pola "${key}" w schemacie widgetu "${type}"`);
  if (!field.visibleWhen) throw new Error(`pole "${type}.${key}" stracilo warunek visibleWhen`);
  return field.visibleWhen;
}

function defaultOf(type: WidgetType, key: string): number | string | boolean | undefined {
  return (WIDGET_SCHEMAS[type] ?? []).find((f) => f.key === key)?.default;
}

interface VisibilityCase {
  /** Widget, ktorego schemat obejmuje ten przypadek. */
  readonly widget: WidgetType;
  /** Pola dzielace DOKLADNIE ten sam warunek widocznosci. */
  readonly keys: ReadonlyArray<string>;
  /** Co warunek ma znaczyc - trafia do nazwy testu. */
  readonly why: string;
  /** Tresci, przy ktorych pole MUSI byc widoczne. */
  readonly visible: ReadonlyArray<Content>;
  /** Tresci, przy ktorych pole MUSI byc ukryte. */
  readonly hidden: ReadonlyArray<Content>;
}

const CASES: ReadonlyArray<VisibilityCase> = [
  // ---- podcasty i wizytowka autora ----
  {
    widget: "podcast-latest",
    keys: ["columns"],
    why: "liczba kolumn tylko w siatce (uklad domyslny)",
    visible: [{}, { variant: "" }, { variant: "grid" }],
    hidden: [{ variant: "list" }, { variant: "featured" }],
  },
  {
    widget: "podcast-latest",
    keys: ["showPlayer"],
    why: "odtwarzacz rysuja wszystkie uklady poza lista",
    visible: [{}, { variant: "grid" }, { variant: "featured" }],
    hidden: [{ variant: "list" }],
  },
  {
    widget: "gallery",
    keys: ["columns"],
    why: "karuzela ma stala szerokosc kadru, wiec liczba kolumn jej nie zmienia",
    visible: [{}, { variant: "grid" }, { variant: "masonry" }, { variant: "polaroid" }],
    hidden: [{ variant: "carousel" }],
  },
  {
    widget: "post-author-card",
    keys: ["showSocial"],
    why: "uklad w jednej linii nie ma miejsca na linki spolecznosciowe",
    visible: [{}, { variant: "card" }],
    hidden: [{ variant: "inline" }],
  },
  // ---- pasek wiadomosci ----
  {
    widget: "news-ticker",
    keys: ["separator"],
    why: "uklad pionowy (domyslny) pokazuje jeden wpis naraz - nie ma czego rozdzielac",
    visible: [{ direction: "horizontal" }],
    hidden: [{}, { direction: "" }, { direction: "vertical" }],
  },
  // ---- naglowek ----
  {
    widget: "heading",
    keys: ["gradientFrom", "gradientTo", "gradientAngle"],
    why: "kolory i kat gradientu tylko w wariancie gradientowym",
    visible: [{ variant: "gradient" }],
    // "Gradient" z wielkiej litery to NIE jest wariant ze schematu - porownanie
    // jest scisle i ma takie zostac, bo select commituje dokladne wartosci.
    hidden: [{}, { variant: "default" }, { variant: "outlined" }, { variant: "Gradient" }],
  },
  {
    widget: "heading",
    keys: ["highlightColor"],
    why: "kolor podkreslenia tylko w wariancie z podkresleniem",
    visible: [{ variant: "highlight" }],
    hidden: [{}, { variant: "default" }, { variant: "gradient" }],
  },
  {
    widget: "heading",
    keys: ["outlineColor"],
    // Naglowek nazywa ten wariant "outlined", przycisk - "outline". Rozjazd
    // nazw jest w schemacie realny, wiec obie wartosci sa tu sprawdzone.
    why: "kolor obrysu tylko w wariancie obrysowanym (outlined, nie outline)",
    visible: [{ variant: "outlined" }],
    hidden: [{}, { variant: "outline" }, { variant: "default" }],
  },
  {
    widget: "heading",
    keys: ["target"],
    why: "wybor okna dopiero wtedy, gdy naglowek MA link",
    visible: [{ href: "/o-nas" }, { href: "https://example.com/kontakt" }],
    hidden: [{}, { href: "" }, { href: 12 }, { href: null }],
  },
  {
    widget: "heading",
    keys: ["iconPosition"],
    why: "pozycja ikony dopiero wtedy, gdy ikona jest wybrana",
    visible: [{ iconName: "Star" }],
    hidden: [{}, { iconName: "" }, { iconName: 3 }],
  },

  // ---- przycisk ----
  {
    widget: "button",
    keys: ["gradientFrom", "gradientTo", "gradientAngle"],
    why: "kolory i kat gradientu tylko w wariancie gradientowym",
    visible: [{ variant: "gradient" }],
    hidden: [{}, { variant: "primary" }, { variant: "outline" }],
  },
  {
    widget: "button",
    keys: ["btnBgColor"],
    why: "kolor tla w kazdym z trzech wariantow, ktore realnie maja tlo",
    visible: [{ variant: "primary" }, { variant: "soft" }, { variant: "outline" }],
    hidden: [{}, { variant: "gradient" }, { variant: "ghost" }, { variant: "link" }],
  },
  {
    widget: "button",
    keys: ["btnBorderColor"],
    why: "kolor obramowania tylko w wariancie outline",
    visible: [{ variant: "outline" }],
    hidden: [{}, { variant: "primary" }, { variant: "gradient" }],
  },
  {
    widget: "button",
    keys: ["iconPosition"],
    why: "pozycja ikony dopiero wtedy, gdy ikona jest wybrana",
    visible: [{ iconName: "ArrowRight" }],
    hidden: [{}, { iconName: "" }],
  },

  // ---- separator ----
  {
    widget: "divider",
    keys: ["iconName", "iconColor"],
    why: "ikona i jej kolor tylko w wariancie z ikona na srodku",
    visible: [{ variant: "icon" }],
    hidden: [{}, { variant: "line" }, { variant: "space" }],
  },
  {
    widget: "divider",
    keys: ["thickness"],
    why: "grubosc fali wynika z proporcji rysunku, w pozostalych wariantach z pola",
    visible: [{}, { variant: "line" }, { variant: "gradient" }, { variant: "space" }],
    hidden: [{ variant: "wave" }],
  },
  {
    widget: "divider",
    keys: ["widthPct"],
    why: "szerokosc linii wszedzie POZA wariantem samego odstepu",
    visible: [{}, { variant: "line" }, { variant: "gradient" }],
    hidden: [{ variant: "space" }],
  },
  {
    widget: "divider",
    keys: ["align"],
    // Wyrownanie ma sens dopiero wtedy, gdy linia jest WEZSZA niz kontener -
    // przy 100% nie ma czego wyrownywac. Domyslna 100 siedzi w srodku
    // predykatu (`c.widthPct ?? 100`), wiec pusta tresc MUSI dawac ukrycie.
    why: "wyrownanie tylko dla linii wezszej niz kontener (domyslna szerokosc 100 ukrywa pole)",
    visible: [
      { variant: "line", widthPct: 50 },
      // Panel commituje liczby jako stringi - koercja `Number(...)` ma to
      // wytrzymac, inaczej kontrolka znikalaby po pierwszej edycji.
      { variant: "line", widthPct: "50" },
      { variant: "icon", widthPct: 10 },
    ],
    hidden: [
      {},
      { variant: "line" },
      { variant: "line", widthPct: 100 },
      { variant: "line", widthPct: null },
      { variant: "space", widthPct: 50 },
    ],
  },
  {
    widget: "divider",
    keys: ["color"],
    why: "kolor linii wszedzie POZA odstepem i gradientem (te dwa nie maja czego kolorowac)",
    visible: [{}, { variant: "line" }, { variant: "icon" }],
    hidden: [{ variant: "space" }, { variant: "gradient" }],
  },
  {
    widget: "divider",
    keys: ["gradientFrom", "gradientTo"],
    why: "kolory gradientu tylko w wariancie gradientowym",
    visible: [{ variant: "gradient" }],
    hidden: [{}, { variant: "line" }, { variant: "space" }],
  },

  // ---- wykres ----
  {
    widget: "chart",
    keys: ["stacked"],
    // Brak `kind` znaczy "slupkowy" (domyslny rodzaj wykresu), wiec pusta tresc
    // MUSI pokazywac przelacznik skumulowania.
    why: "skumulowanie tylko dla slupkow - w tym dla domyslnego, jeszcze niewybranego rodzaju",
    visible: [{}, { kind: "bar" }, { kind: "bar-horizontal" }, { kind: "" }],
    hidden: [{ kind: "pie" }, { kind: "donut" }, { kind: "line" }],
  },
  {
    widget: "chart",
    keys: ["smoothing"],
    why: "wygladzenie tylko przy wykresach z linia (KIND_CAPS.smoothing)",
    visible: [{ kind: "line" }, { kind: "area" }],
    hidden: [{}, { kind: "bar" }, { kind: "index-base" }, { kind: "scatter" }],
  },
  {
    widget: "chart",
    keys: ["showLegend"],
    why: "legenda tylko tam, gdzie rama ja rysuje (KIND_CAPS.legend)",
    visible: [{}, { kind: "line" }, { kind: "scatter" }, { kind: "waterfall" }],
    hidden: [{ kind: "pie" }, { kind: "histogram" }, { kind: "heatmap" }, { kind: "fan" }],
  },
  {
    widget: "chart",
    keys: ["showValues"],
    why: "etykiety wartosci tylko przy rodzaju, ktory je rysuje (KIND_CAPS.valueLabels)",
    visible: [{}, { kind: "pie" }, { kind: "boxplot" }, { kind: "percent-stacked" }],
    hidden: [{ kind: "waterfall" }, { kind: "histogram" }, { kind: "heatmap" }],
  },
  {
    widget: "chart",
    keys: ["direction"],
    why: "kierunek wskaznika czyta tylko dymek i okno punktu linii, pola i slupkow",
    visible: [{}, { kind: "line" }, { kind: "bar-horizontal" }],
    hidden: [{ kind: "waterfall" }, { kind: "pie" }, { kind: "small-multiples" }],
  },
  {
    widget: "chart",
    keys: ["showGrid"],
    why: "siatka wszedzie POZA wykresami bez osi (tarcza, mapa ciepla)",
    visible: [{}, { kind: "bar" }, { kind: "line" }],
    hidden: [{ kind: "pie" }, { kind: "donut" }, { kind: "heatmap" }],
  },
  {
    widget: "chart",
    keys: [
      "bandSourceAuthor",
      "bandSourceTitle",
      "bandSourceContainer",
      "bandSourcePublisher",
      "bandSourcePublished",
      "bandSourceAccessed",
      "bandSourceUrl",
      "bandSourceReliability",
    ],
    // Renderer (`parseChartBand`) tworzy pasmo dopiero z OBU krawedzi, wiec
    // przypis pasma bez jednej z nich bylby ustawieniem bez skutku. Starsze
    // widgety trzymaja krawedzie jako napisy, nowe jako liczby. Zero jest
    // krawedzia, nie brakiem.
    // Pasmo rysuje tylko rodzaj z `KIND_CAPS.band` - przy tarczy czy indeksie
    // przypis pasma bylby opisem rysunku, ktorego nie ma.
    why: "przypis pasma optimum tylko przy obu krawedziach pasma i rodzaju, ktory pasmo rysuje",
    visible: [
      { bandMin: 2, bandMax: 4 },
      { bandMin: "2", bandMax: "4" },
      { bandMin: 0, bandMax: 0 },
      { bandMin: "2,5", bandMax: "4,5", kind: "line" },
      { bandMin: "2", bandMax: "4", kind: "waterfall" },
    ],
    hidden: [
      {},
      { bandMin: "2" },
      { bandMax: "4" },
      { bandMin: " ", bandMax: "4" },
      { bandMin: "2", bandMax: "" },
      { bandMin: "od dwóch", bandMax: "4" },
      { bandMin: "2", bandMax: "4", kind: "pie" },
      { bandMin: "2", bandMax: "4", kind: "index-base" },
    ],
  },
  {
    widget: "chart",
    keys: ["bandMin", "bandMax"],
    // `KIND_CAPS.band`: pasmo rysuje rysownik kartezjanski (z mostkiem). Brak
    // `kind` to slupki, wiec swiezy widget pokazuje krawedzie pasma.
    why: "krawedzie pasma optimum tylko przy rodzaju, ktory pasmo rysuje",
    visible: [{}, { kind: "bar" }, { kind: "line" }, { kind: "waterfall" }, { kind: "?" }],
    hidden: [{ kind: "pie" }, { kind: "histogram" }, { kind: "fan" }, { kind: "index-base" }],
  },
  {
    widget: "chart",
    keys: ["target"],
    why: "linia celu tylko przy rodzaju, ktory ja rysuje (KIND_CAPS.target)",
    visible: [{}, { kind: "bar-horizontal" }, { kind: "area" }, { kind: "waterfall" }],
    hidden: [{ kind: "donut" }, { kind: "scatter" }, { kind: "fan" }, { kind: "small-multiples" }],
  },
  {
    widget: "chart",
    keys: ["palette"],
    // Mostek, mapa ciepla i tornado koduja kolorem znak albo wartosc, wiec
    // wybor palety nie zmienia tam rysunku (`KIND_CAPS.palette`).
    why: "paleta tylko tam, gdzie jej wybor zmienia rysunek",
    visible: [{}, { kind: "line" }, { kind: "pie" }, { kind: "index-base" }],
    hidden: [{ kind: "waterfall" }, { kind: "heatmap" }, { kind: "tornado" }],
  },
  {
    widget: "chart",
    keys: ["seriesColors"],
    // Male panele maluja wszystko jedna farba. Brak `kind` to
    // slupki, wiec swiezy widget pokazuje kolory serii.
    why: "kolory serii tylko tam, gdzie kolor ma seria",
    visible: [{}, { kind: "line" }, { kind: "scatter" }, { kind: "?" }],
    hidden: [
      { kind: "small-multiples" },
      { kind: "pie" },
      { kind: "donut" },
      { kind: "heatmap" },
      { kind: "histogram" },
    ],
  },
  {
    widget: "chart",
    keys: ["accentSeries"],
    // Ranga serii wyroznionej steruje tez ksztaltem (linia ciagla, znacznik
    // kola), wiec wybor jest w obu paletach - ale tylko tam, gdzie rodzaj
    // stosuje palete (KIND_CAPS.palette) i kolor ma seria.
    why: "seria wyrozniona w obu paletach, gdy kolor ma seria i rodzaj rysuje range",
    visible: [
      {},
      { palette: "focus" },
      { palette: "categorical" },
      { kind: "line", palette: "categorical" },
      // Punktowy rysuje chmure serii w akcencie (paleta rol od W3).
      { kind: "scatter" },
    ],
    // Male panele maluja kazdy panel jedna farba - serii wyroznionej nie czytaja.
    hidden: [
      { kind: "pie" },
      { kind: "tornado" },
      { kind: "heatmap" },
      { kind: "small-multiples" },
    ],
  },
  {
    widget: "chart",
    keys: ["accentCategory"],
    why: "wycinek w akcencie tylko na tarczy (kolor ma kategoria)",
    visible: [{ kind: "pie" }, { kind: "donut", palette: "categorical" }],
    hidden: [{}, { kind: "bar" }, { kind: "line" }],
  },
  {
    widget: "chart",
    keys: ["forecastFrom"],
    // Indeks bazy 100 jest w rodzinie kartezjanskiej, ale granicy prognozy
    // nie czyta (`indexBase.ts`) - pole byloby tam bez skutku.
    why: "granica prognozy tylko tam, gdzie czyta ja rysownik (kartezjanski i wachlarz)",
    visible: [{}, { kind: "line" }, { kind: "waterfall" }, { kind: "fan" }],
    hidden: [{ kind: "pie" }, { kind: "scatter" }, { kind: "heatmap" }, { kind: "index-base" }],
  },
  {
    widget: "chart",
    keys: ["forecastBandPct"],
    why: "pasmo niepewnosci rysuja tylko linia, pole i wachlarz",
    visible: [{ kind: "line" }, { kind: "area" }, { kind: "fan" }],
    hidden: [{}, { kind: "bar" }, { kind: "pie" }],
  },

  // ---- mapa danych ----
  {
    widget: "data-map",
    keys: ["method"],
    // Brak klucza i "0" to skala ciagla (parser `parseMapClasses`), ktora
    // metody podzialu nie uzywa.
    why: "metoda podzialu tylko przy klasach",
    visible: [{ classes: "5" }, { classes: "3" }, { classes: 7 }],
    hidden: [{}, { classes: "0" }, { classes: "" }, { classes: "abc" }, { classes: 0 }],
  },
  {
    widget: "data-map",
    keys: ["midpoint"],
    why: "srodek skali tylko w schemacie rozbieznym",
    visible: [{ scheme: "diverging" }],
    hidden: [{}, { scheme: "blue" }, { scheme: "accent" }, { scheme: "Diverging" }],
  },

  // ---- mapa swiata ----
  {
    widget: "world-map",
    keys: ["animationDuration", "loop"],
    why: "ustawienia animacji znikaja dopiero po JAWNYM jej wylaczeniu",
    visible: [{}, { animate: true }],
    hidden: [{ animate: false }],
  },

  // ---- czytanie na glos ----
  {
    widget: "tts",
    // Glos, model i nagranie wpisu ustawia sie we wpisie; ten zestaw zostaje
    // dla widgetow, ktore maja juz wlasny tekst.
    keys: ["source", "text", "voiceId", "model"],
    why: "synteza wlasnego tekstu tylko w widgetach, ktore juz go maja",
    visible: [{ source: "custom" }],
    hidden: [{}, { source: "post" }],
  },

  // ---- newsletter ----
  {
    widget: "newsletter",
    keys: ["iconName", "size"],
    // Domyslny wariant ("icon") jest zaszyty w predykacie, nie w tresci -
    // swiezy widget MUSI wiec pokazywac ikone i jej rozmiar. Wartosc `variant`
    // spoza typu string (historyczna rewizja, zly import) ma spadac na te sama
    // domyslna, a nie chowac obu kontrolek.
    why: "kafelek ikony ma tylko wariant ikonowy - domyslny i przy nie-stringowym wariancie takze",
    visible: [{}, { variant: "icon" }, { variant: "icon-only" }, { variant: 7 }, { variant: null }],
    hidden: [{ variant: "inline" }, { variant: "card" }, { variant: "minimal" }],
  },

  // ---- CTA ----
  {
    widget: "cta",
    keys: ["ctaBgFrom", "ctaBgTo", "ctaGradientAngle"],
    why: "kolory i kat gradientu tla tylko w wariancie gradientowym",
    visible: [{ variant: "gradient" }],
    hidden: [{}, { variant: "default" }, { variant: "bar" }],
  },
  {
    widget: "cta",
    keys: ["ctaBgColor"],
    why: "jednolity kolor tla wszedzie POZA gradientem (takze przy pustej tresci)",
    visible: [{}, { variant: "bar" }, { variant: "card" }],
    hidden: [{ variant: "gradient" }],
  },

  // ---- lista wydarzen ----
  {
    widget: "event-list",
    // Domyslny wariant ("cards") jest zaszyty w predykacie. Wariant spoza typu
    // string ma spadac na niego, a nie chowac liczby kolumn.
    keys: ["columns"],
    why: "liczba kolumn tylko dla kart - domyslnie i przy nie-stringowym wariancie takze",
    visible: [{}, { variant: "cards" }, { variant: 3 }, { variant: null }],
    hidden: [{ variant: "list" }],
  },

  // ---- ikony social ----
  {
    widget: "social-icons",
    keys: ["customColor"],
    why: "wlasny kolor ikon tylko przy trybie 'wlasny kolor'",
    visible: [{ colorMode: "custom" }],
    hidden: [{}, { colorMode: "brand" }, { colorMode: "official" }],
  },
  {
    widget: "social-icons",
    keys: ["customBgColor"],
    why: "wlasny kolor tla tylko przy trybie tla 'wlasne'",
    visible: [{ bgMode: "custom" }],
    hidden: [{}, { bgMode: "none" }, { bgMode: "brand" }],
  },
  {
    widget: "social-icons",
    keys: ["rowHoverColor"],
    why: "wlasny kolor podswietlenia tylko przy podswietleniu 'wlasny kolor'",
    visible: [{ rowHover: "custom" }],
    hidden: [{}, { rowHover: "house" }, { rowHover: "none" }],
  },
  {
    widget: "social-icons",
    keys: ["hoverIconColor"],
    why: "wlasny kolor ikony na hoverze tylko przy trybie ikon 'wlasny kolor'",
    visible: [{ hoverIconMode: "custom" }],
    hidden: [{}, { hoverIconMode: "auto" }, { hoverIconMode: "keep" }],
  },
  {
    widget: "social-icons",
    // Kolor serwisu maluje caly widget przy "house", a przy kolorach sieci (tak
    // jest domyslnie) tylko newsletter - o ile nie zostal wylaczony.
    keys: ["newsletterTone"],
    why: "odcien koloru serwisu tylko tam, gdzie ten kolor cos maluje",
    visible: [
      {},
      { rowHover: "brand" },
      { layout: "list", showNewsletter: "1" },
      { rowHover: "house" },
      { rowHover: "house", showNewsletter: "0" },
    ],
    hidden: [
      { showNewsletter: "0" },
      { rowHover: "brand", showNewsletter: "0" },
      { rowHover: "soft" },
      { rowHover: "outline" },
      { rowHover: "custom" },
      { rowHover: "none" },
    ],
  },
  {
    widget: "social-icons",
    keys: ["facebook", "x", "youtube", "instagram", "linkedin", "spotify"],
    why: "wlasne adresy poza trybem, ktory bierze wszystkie z opcji motywu",
    visible: [{}, { linksSource: "auto" }, { linksSource: "own" }],
    hidden: [{ linksSource: "global" }],
  },
  {
    widget: "social-icons",
    keys: ["ctaFacebook", "ctaX", "ctaYoutube", "ctaInstagram", "ctaLinkedin", "ctaSpotify"],
    why: "napis po prawej istnieje wylacznie w ukladzie listy",
    visible: [{ layout: "list" }, { layout: "list", rowHover: "house" }],
    hidden: [{}, { layout: "row" }, { layout: "List" }],
  },
  {
    widget: "social-icons",
    // Koperta newslettera stoi obok sieci w OBU ukladach. Brak klucza
    // `showNewsletter` znaczy "pokaz" - tak samo jak w rendererze.
    keys: ["newsletterUrl", "colorNewsletter"],
    why: "adres i kolor newslettera, dopoki nikt go nie wylaczyl",
    visible: [{}, { layout: "row" }, { layout: "list" }, { showNewsletter: "1" }],
    hidden: [{ showNewsletter: "0" }, { layout: "list", showNewsletter: "0" }],
  },
  {
    widget: "social-icons",
    keys: ["ctaNewsletter"],
    why: "napis po prawej przy newsletterze: tylko lista z wlaczonym newsletterem",
    visible: [{ layout: "list" }, { layout: "list", showNewsletter: "1" }],
    hidden: [{}, { layout: "row", showNewsletter: "1" }, { layout: "list", showNewsletter: "0" }],
  },

  // ---- formularze: dolacz do nas ----
  {
    widget: "join-us",
    keys: ["perk1", "perk2", "perk3", "perkIconColor", "perkSize"],
    why: "korzysci rysuja tylko uklady z druga kolumna - takze domyslny",
    visible: [{}, { variant: "split" }, { variant: "split-image" }],
    hidden: [{ variant: "card" }, { variant: "inline" }],
  },
  {
    widget: "join-us",
    keys: [
      "imageUrl",
      "imageAlt",
      "imageAltEn",
      "imageFit",
      "imagePosition",
      "imageAspect",
      "imageOverlay",
      "imageGradient",
    ],
    why: "obraz ma tylko uklad z obrazem",
    visible: [{ variant: "split-image" }],
    hidden: [{}, { variant: "split" }, { variant: "card" }, { variant: "inline" }],
  },
  {
    widget: "join-us",
    keys: ["namePlaceholder"],
    why: "jedno pole na imie i nazwisko tylko przy wylaczonych obu osobnych",
    visible: [{}, { showFirstName: "0", showLastName: "0" }, { showFirstName: false }],
    hidden: [{ showFirstName: "1" }, { showLastName: "1" }, { showFirstName: true }],
  },
  {
    widget: "join-us",
    keys: ["interestsLabel", "interestSlugs", "interestsDisplay", "requireInterests"],
    why: "ustawienia tematow, dopoki wybor zainteresowan jest wlaczony (domyslnie tak)",
    visible: [{}, { showInterests: "1" }, { showInterests: true }],
    hidden: [{ showInterests: "0" }, { showInterests: false }],
  },

  // ---- formularze konta ----
  {
    widget: "login-form",
    keys: ["registerHref"],
    why: "strona rejestracji, dopoki formularz pokazuje link do niej (domyslnie tak)",
    visible: [{}, { showRegister: "1" }, { showRegister: true }],
    hidden: [{ showRegister: "0" }, { showRegister: false }],
  },
  {
    widget: "login-form",
    keys: ["forgotHref"],
    why: "strona odzyskiwania hasla, dopoki formularz pokazuje link do niej (domyslnie tak)",
    visible: [{}, { showForgot: "1" }, { showForgot: true }],
    hidden: [{ showForgot: "0" }, { showForgot: false }],
  },
  {
    widget: "register-form",
    keys: ["consentText"],
    why: "tresc zgody, dopoki zgoda jest wymagana (domyslnie tak)",
    visible: [{}, { requireConsent: "1" }, { requireConsent: true }],
    hidden: [{ requireConsent: "0" }, { requireConsent: false }],
  },
  {
    widget: "register-form",
    keys: ["newsletterLabel"],
    // Starsze strony maja klucz `showNewsletterOptIn`; nowy ma pierwszenstwo.
    why: "tresc zapisu, dopoki formularz proponuje newsletter (domyslnie tak)",
    visible: [
      {},
      { newsletterOptIn: true },
      { showNewsletterOptIn: "1" },
      { newsletterOptIn: true, showNewsletterOptIn: "0" },
    ],
    hidden: [
      { newsletterOptIn: false },
      { showNewsletterOptIn: "0" },
      { newsletterOptIn: false, showNewsletterOptIn: "1" },
    ],
  },

  // ---- formularze: kontakt (jeden schemat, dwa typy widgetu) ----
  ...(["contact", "contact-form"] as const).flatMap((widget): VisibilityCase[] => [
    {
      widget,
      keys: ["consentText"],
      why: "tresc zgody, dopoki zgoda jest wymagana (domyslnie tak)",
      visible: [{}, { requireConsent: "1" }, { requireConsent: true }],
      hidden: [{ requireConsent: "0" }, { requireConsent: false }],
    },
    {
      widget,
      keys: ["newsletterLabel"],
      why: "tresc zapisu dopiero po zaproponowaniu newslettera (domyslnie nie)",
      visible: [{ showNewsletterOptIn: "1" }, { showNewsletterOptIn: true }],
      hidden: [{}, { showNewsletterOptIn: "0" }],
    },
    {
      widget,
      keys: ["buttonAlign"],
      why: "wyrownanie przycisku ma sens tylko pod formularzem (tak jest domyslnie)",
      visible: [{}, { buttonPosition: "" }, { buttonPosition: "bottom" }],
      hidden: [{ buttonPosition: "inline-right" }],
    },
    {
      widget,
      keys: ["bgOverlay"],
      why: "przyciemniac mozna dopiero obraz - ktorykolwiek z dwoch",
      visible: [{ bgImage: "/a.jpg" }, { bgImageMobile: "/b.jpg" }],
      hidden: [{}, { bgImage: "", bgImageMobile: "" }],
    },
    {
      widget,
      keys: ["borderColor"],
      why: "ramke rysuje tylko karta (uklad domyslny)",
      visible: [{}, { variant: "" }, { variant: "card" }],
      hidden: [{ variant: "flat" }],
    },
  ]),

  // ---- widgety dynamiczne wpisu ----
  {
    widget: "post-meta",
    // `asBool` z domyslna TRUE: pusta tresc znaczy "data widoczna", wiec format
    // daty tez ma byc do wyboru. Historyczne zapisy "1"/"0" i 1/0 musza dzialac
    // tak samo jak natywny boolean - inaczej starszy dokument gubi kontrolke.
    keys: ["dateFormat"],
    why: "format daty tylko przy widocznej dacie - domyslnie widocznej, w kazdym zapisie historycznym",
    visible: [{}, { showDate: true }, { showDate: "1" }, { showDate: 1 }, { showDate: "tak" }],
    hidden: [{ showDate: false }, { showDate: "0" }, { showDate: 0 }, { showDate: "nie" }],
  },
  {
    widget: "post-tags-dyn",
    keys: ["label"],
    why: "tresc etykiety tylko przy wlaczonej etykiecie - domyslnie wlaczonej",
    visible: [{}, { showLabel: true }, { showLabel: "1" }],
    hidden: [{ showLabel: false }, { showLabel: "0" }],
  },
  {
    widget: "post-breadcrumbs",
    keys: ["home"],
    why: "etykieta strony glownej tylko przy wlaczonej stronie glownej - domyslnie wlaczonej",
    visible: [{}, { showHome: true }, { showHome: "1" }],
    hidden: [{ showHome: false }, { showHome: "0" }],
  },
  {
    widget: "post-cover",
    // Jedyny predykat `asBool` z domyslna FALSE w calym rejestrze: pusta tresc
    // ma UKRYWAC podpis, zgodnie z `default: false` przy `showCaption`.
    keys: ["caption"],
    why: "podpis pod okladka dopiero po jawnym wlaczeniu - domyslnie wylaczony",
    visible: [{ showCaption: true }, { showCaption: "1" }],
    hidden: [{}, { showCaption: false }, { showCaption: "0" }],
  },

  // ---- karta promocyjna ----
  {
    widget: "promo-card",
    keys: ["eventId", "showEventMeta"],
    // Pusta tresc = tryb "link" (tak wstawia karte rejestr), wiec picker
    // wydarzenia MUSI byc wtedy ukryty. Gdyby warunek sie odwrocil, redakcja
    // dostalaby picker wydarzenia nad kartą, ktora i tak prowadzi pod reczny
    // adres - czyli kontrolke bez skutku.
    why: "picker wydarzenia i wiersz meta tylko w trybie wydarzenia",
    visible: [{ mode: "event" }],
    hidden: [{}, { mode: "link" }, { mode: "Event" }, { mode: 1 }],
  },
  {
    widget: "promo-card",
    keys: ["heightPx"],
    // Kadr o proporcjach liczy wysokosc sam; pole wysokosci ma sens WYLACZNIE
    // dla "auto". Pusta tresc = domyslne "16:9" ze schematu, czyli ukryte.
    why: "wysokosc kadru tylko przy kadrze o stalej wysokosci",
    visible: [{ ratio: "auto" }],
    hidden: [{}, { ratio: "16:9" }, { ratio: "1:1" }, { ratio: "Auto" }],
  },
  // ---- darowizny: zgodnosc z rendererem pilnuje DonationsWidgetView.test.tsx ----
  {
    widget: "donations",
    keys: ["subtitle"],
    why: "waski pasek nie ma miejsca na opis",
    visible: [{}, { variant: "hero" }, { variant: "thermometer" }],
    hidden: [{ variant: "inline-bar" }],
  },
  {
    widget: "donations",
    keys: ["goalCents"],
    why: "cel tylko tam, gdzie jest pasek postepu",
    visible: [{}, { variant: "progress" }, { variant: "thermometer" }],
    hidden: [{ variant: "stats-strip" }, { variant: "compact-card" }, { variant: "inline-bar" }],
  },
  {
    widget: "donations",
    keys: ["showMonth"],
    why: "suma miesieczna poza paskiem i termometrem",
    visible: [{}, { variant: "compact-card" }],
    hidden: [{ variant: "inline-bar" }, { variant: "thermometer" }],
  },
  {
    widget: "donations",
    keys: ["showCount"],
    why: "liczba darczyncow poza karta boczna i termometrem",
    visible: [{}, { variant: "inline-bar" }],
    hidden: [{ variant: "compact-card" }, { variant: "thermometer" }],
  },
  {
    widget: "donations",
    keys: ["showRecent"],
    why: "ostatnie wplaty rysuje tylko termometr",
    visible: [{ variant: "thermometer" }],
    hidden: [{}, { variant: "hero" }],
  },
  {
    widget: "donations",
    keys: ["href"],
    why: "przycisk prowadzacy od razu do wplaty nie czyta wlasnego adresu",
    visible: [{}, { mode: "link" }],
    hidden: [{ mode: "quick" }, { mode: "form" }],
  },
  // ---- listy wpisow ----
  {
    widget: "post-list",
    keys: ["orderDir"],
    why: "kolejnosc losowa nie ma kierunku",
    visible: [{}, { orderBy: "title" }],
    hidden: [{ orderBy: "random" }],
  },
  {
    widget: "post-list",
    keys: ["popularDays"],
    why: "okres popularnosci tylko przy sortowaniu po popularnosci",
    visible: [{ orderBy: "popular" }],
    hidden: [{}, { orderBy: "title" }],
  },
  {
    widget: "post-list",
    keys: ["showCover", "showExcerpt", "excerptWeight"],
    why: "ranking nie ma obrazow ani zajawek",
    visible: [{}, { variant: "flex-grid" }],
    hidden: [{ variant: "ranked" }],
  },
  {
    widget: "post-list",
    keys: ["imageAspect"],
    why: "proporcje obrazu ustala uklad z duzym wpisem",
    visible: [{}, { variant: "list" }],
    hidden: [{ variant: "flex-grid" }, { variant: "ranked" }],
  },
  {
    widget: "post-list",
    keys: ["columns", "mobileHorizontalScroll"],
    why: "kolumny maja tylko siatki kart",
    visible: [{}, { variant: "boxed-list" }],
    hidden: [{ variant: "list" }, { variant: "ranked" }],
  },
  {
    widget: "post-list",
    keys: [
      "indexSizePx",
      "indexWeight",
      "indexSide",
      "indexVAlign",
      "indexColor",
      "indexColorDark",
      "indexOpacity",
    ],
    why: "numeracje rysuja dwa warianty",
    visible: [{ variant: "numbered" }, { variant: "ranked" }],
    hidden: [{}, { variant: "card" }],
  },
  {
    widget: "carousel",
    keys: ["orderDir"],
    why: "kolejnosc losowa nie ma kierunku",
    visible: [{}, { orderBy: "title" }],
    hidden: [{ orderBy: "random" }],
  },
  {
    widget: "carousel",
    keys: ["popularDays"],
    why: "okres popularnosci tylko przy sortowaniu po popularnosci",
    visible: [{ orderBy: "popular" }],
    hidden: [{}, { orderBy: "title" }],
  },
  {
    widget: "carousel",
    keys: ["autoplayIntervalMs"],
    why: "czas slajdu tylko przy samoczynnym przewijaniu",
    visible: [{ autoplay: true }],
    hidden: [{}, { autoplay: false }],
  },
  {
    widget: "rated-list",
    keys: [
      "categoriesFilter",
      "excludeCategories",
      "tagsFilter",
      "excludeTags",
      "postFormatFilter",
      "authorFilter",
      "postIdsFilter",
      "excludePostIds",
      "orderBy",
      "numberOfPosts",
      "postOffset",
    ],
    why: "filtry wpisow dzialaja tylko dla wpisow z serwisu",
    visible: [{ source: "dynamic" }],
    hidden: [{}, { source: "manual" }],
  },
  {
    widget: "rated-list",
    keys: ["showRating"],
    why: "wpis z serwisu nie ma oceny",
    visible: [{}, { source: "manual" }],
    hidden: [{ source: "dynamic" }],
  },
  {
    widget: "rated-list",
    keys: ["readMoreText", "readMoreColor", "readMoreColorDark"],
    why: "ustawienia linku dopiero po jego wlaczeniu",
    visible: [{ showReadMore: true }],
    hidden: [{}, { showReadMore: false }],
  },
  {
    widget: "rated-list",
    keys: ["scrollMaxHeightPx"],
    why: "wysokosc ramki tylko przy przewijaniu w ramce",
    visible: [{ scrollingMode: "scroll" }],
    hidden: [{}, { scrollingMode: "loadmore" }],
  },
  {
    widget: "rated-list",
    keys: ["pageSize"],
    why: "porcja pozycji tylko z przyciskiem",
    visible: [{ scrollingMode: "loadmore" }],
    hidden: [{}, { scrollingMode: "scroll" }],
  },
  {
    widget: "rated-list",
    keys: ["gridBorderWidthPx", "gridBorderColor"],
    why: "grubosc i kolor linii, gdy linie sa wlaczone",
    visible: [{ gridBorders: "between" }, { gridBorders: "full" }],
    hidden: [{}, { gridBorders: "none" }],
  },
  {
    widget: "rated-list",
    keys: ["columnsDesktop", "columnsTablet", "columnsMobile"],
    why: "pasek przewijany w bok nie ma kolumn",
    visible: [{}, { scrollingMode: "none" }, { scrollingMode: "loadmore" }],
    hidden: [{ scrollingMode: "carousel" }],
  },
  {
    widget: "rated-list",
    keys: ["columnGapPx"],
    why: "odstep w poziomie: miedzy kolumnami albo pozycjami paska",
    visible: [
      { columnsDesktop: 2 },
      { columnsTablet: 2 },
      { columnsMobile: 2 },
      { scrollingMode: "carousel" },
    ],
    hidden: [{}, { columnsDesktop: 1 }],
  },
  {
    widget: "rated-list",
    keys: ["rowGapPx"],
    why: "odstep wierszy siatki; jedna kolumna ma odstep pozycji",
    visible: [{ columnsDesktop: 2 }, { columnsMobile: 2 }],
    hidden: [{}, { columnsDesktop: 3, scrollingMode: "carousel" }],
  },
  {
    widget: "rated-list",
    keys: ["itemSpacingPx"],
    why: "odstep pozycji w jednej kolumnie i po obu stronach linii miedzy nimi",
    visible: [{}, { columnsDesktop: 2, gridBorders: "between" }],
    hidden: [{ columnsDesktop: 2 }, { scrollingMode: "carousel" }],
  },
  {
    widget: "rated-list",
    keys: [
      "categorySizePx",
      "categoryWeight",
      "categoryUppercase",
      "categoryColor",
      "categoryColorDark",
    ],
    why: "wyglad kategorii dopiero po jej wlaczeniu",
    visible: [{ showCategory: true }],
    hidden: [{}, { showCategory: false }],
  },
  {
    widget: "rated-list",
    keys: ["metaSizePx", "metaColor", "metaColorDark"],
    why: "wyglad autora i daty, gdy widac ktorekolwiek z nich",
    visible: [{}, { showDate: true, showAuthorName: false, showAuthorAvatar: false }],
    hidden: [{ showAuthorName: false, showAuthorAvatar: false }],
  },
  {
    widget: "rated-list",
    keys: ["excerptLines", "excerptColor", "excerptColorDark"],
    why: "wyglad zajawki, gdy jest wlaczona",
    visible: [{}, { showExcerpt: true }],
    hidden: [{ showExcerpt: false }, { showExcerpt: "false" }],
  },
  {
    widget: "rated-list",
    keys: ["bookmarkSizePx", "bookmarkColor", "bookmarkColorDark"],
    why: "wyglad ikony zakladki dopiero po jej wlaczeniu",
    visible: [{ showBookmark: true }],
    hidden: [{}, { showBookmark: false }],
  },
  {
    widget: "rated-list",
    keys: ["postFormatColor", "postFormatColorDark"],
    why: "kolor ikony formatu dopiero po jej wlaczeniu",
    visible: [{ showPostFormat: true }],
    hidden: [{}, { showPostFormat: false }],
  },
  // ---- naglowki i etykieta sekcji ----
  {
    widget: "section-label",
    keys: ["indexNumber", "numberSize"],
    why: "numer rysuja tylko niektore warianty",
    visible: [{ variant: "editorial-index" }, { variant: "dotted-leader" }],
    hidden: [{}, { variant: "left-bar" }],
  },
  {
    widget: "section-label",
    keys: ["numberFont"],
    why: "wariant z kropkami nie zmienia kroju numeru",
    visible: [{ variant: "editorial-index" }],
    hidden: [{}, { variant: "dotted-leader" }],
  },
  {
    widget: "section-label",
    keys: ["category", "categoryFont", "categorySize"],
    why: "kategorie rysuja tylko niektore warianty",
    visible: [{ variant: "double-deck-masthead" }],
    hidden: [{}, { variant: "editorial-index" }],
  },
  {
    widget: "section-label",
    keys: ["action", "href", "actionColor"],
    why: "ustawienia linku znikaja razem z nim",
    visible: [{}, { showAction: true }],
    hidden: [{ showAction: false }],
  },
  {
    widget: "section-label",
    keys: ["actionSize"],
    why: "w wariancie domyslnym rozmiar linku przypina arkusz",
    visible: [{ variant: "left-bar" }],
    hidden: [{}, { variant: "left-bar", showAction: false }],
  },
  {
    widget: "section-label",
    keys: ["showRule"],
    why: "linie wylacza sie tylko tam, gdzie wariant ja rysuje osobno",
    visible: [{}, { variant: "editorial-index" }],
    hidden: [{ variant: "left-bar" }],
  },
  {
    widget: "section-label",
    keys: ["arrow"],
    why: "strzalka stoi przy linku",
    visible: [{}, { variant: "left-bar" }],
    hidden: [{ showAction: false }, { variant: "slanted-ribbon-rule" }],
  },
  {
    widget: "section-label",
    keys: ["gapX"],
    why: "odstep poziomy maja warianty z kilkoma czesciami",
    visible: [{}, { variant: "dotted-leader" }],
    hidden: [{ variant: "left-bar" }],
  },
  {
    widget: "section-label",
    keys: ["gapY"],
    why: "odstep pionowy maja warianty w kilku wierszach",
    visible: [{ variant: "editorial-index" }],
    hidden: [{}, { variant: "kicker-tag-rule" }],
  },
  {
    widget: "section-label",
    keys: ["titleFont"],
    why: "trzy warianty maja staly kroj pisma",
    visible: [{}, { variant: "left-bar" }],
    hidden: [{ variant: "badge-filled" }],
  },
  ...(["animated-heading", "text-rotate"] as const).map((widget): VisibilityCase => ({
    widget,
    keys: ["align"],
    why: "widget wyrównuje wspólne „Wyrównanie zawartości”; dawny wybór zostaje do cofnięcia",
    visible: [{ align: "center" }, { align: "right" }],
    hidden: [{}, { align: "" }, { align: "left" }],
  })),
  {
    widget: "animated-heading",
    keys: ["highlight"],
    why: "zmieniajace sie teksty zastepuja tekst z efektem",
    visible: [{}, { mode: "hover-underline" }],
    hidden: [{ mode: "rotate" }],
  },
  {
    widget: "animated-heading",
    keys: ["rotateWords"],
    why: "lista tekstow tylko w trybie zmiany",
    visible: [{ mode: "rotate" }],
    hidden: [{}, { mode: "highlight" }],
  },
  {
    widget: "animated-heading",
    keys: ["durationMs"],
    why: "czas dotyczy rysowania ksztaltu albo zmiany tekstu",
    visible: [{}, { mode: "rotate", shape: "none" }],
    hidden: [{ shape: "none" }, { mode: "hover-underline" }],
  },
  {
    widget: "animated-heading",
    keys: ["delayMs"],
    why: "opoznic mozna tylko rysowanie ksztaltu",
    visible: [{}, { mode: "rotate" }],
    hidden: [{ shape: "none" }, { mode: "hover-allsides" }],
  },
  {
    widget: "animated-heading",
    keys: ["loop"],
    why: "powtarza sie tylko rysowanie ksztaltu",
    visible: [{}, { shape: "circle" }],
    hidden: [{ mode: "rotate" }, { shape: "none" }, { mode: "hover-underline" }],
  },
  {
    widget: "text-rotate",
    keys: ["loop", "rotationInterval"],
    why: "tempo ma znaczenie, gdy teksty sie zmieniaja",
    visible: [{}, { auto: true }],
    hidden: [{ auto: false }, { auto: "false" }],
  },
  {
    widget: "text-rotate",
    keys: ["staggerFrom", "staggerDurationMs"],
    why: "caly tekst naraz nie ma czesci",
    visible: [{}, { splitBy: "words" }],
    hidden: [{ splitBy: "lines" }],
  },
];

describe("visibleWhen: kazdy warunek ma dowod na POKAZANIE i na UKRYCIE pola", () => {
  it.each(CASES.map((c) => [`${c.widget}: ${c.why}`, c] as const))("%s", (_name, testCase) => {
    expect(testCase.visible.length, "przypadek bez dowodu na pokazanie").toBeGreaterThan(0);
    expect(testCase.hidden.length, "przypadek bez dowodu na ukrycie").toBeGreaterThan(0);

    for (const key of testCase.keys) {
      const isVisible = predicateOf(testCase.widget, key);
      for (const content of testCase.visible) {
        expect(
          isVisible(content),
          `${testCase.widget}.${key} MA byc widoczne dla ${JSON.stringify(content)}`,
        ).toBe(true);
      }
      for (const content of testCase.hidden) {
        expect(
          isVisible(content),
          `${testCase.widget}.${key} MA byc ukryte dla ${JSON.stringify(content)}`,
        ).toBe(false);
      }
    }
  });
});

describe("visibleWhen: domyslna zaszyta w predykacie zgadza sie z deklaracja pola", () => {
  it("separator - domyslna szerokosc 100 to ta sama liczba, ktora chowa wyrownanie", () => {
    expect(defaultOf("divider", "widthPct")).toBe(100);
    const isVisible = predicateOf("divider", "align");
    // Dokladnie na progu (100) pole znika, jeden krok ponizej sie pojawia.
    expect(isVisible({ variant: "line", widthPct: defaultOf("divider", "widthPct") })).toBe(false);
    expect(isVisible({ variant: "line", widthPct: 95 })).toBe(true);
    // Pusta tresc MUSI zachowywac sie tak samo jak tresc z wpisana domyslna.
    expect(isVisible({ variant: "line" })).toBe(false);
  });

  it("okladka wpisu - `default: false` przy showCaption to ta sama domyslna, co w predykacie", () => {
    expect(defaultOf("post-cover", "showCaption")).toBe(false);
    expect(predicateOf("post-cover", "caption")({})).toBe(false);
  });

  it("meta wpisu - `default: true` przy showDate to ta sama domyslna, co w predykacie", () => {
    expect(defaultOf("post-meta", "showDate")).toBe(true);
    expect(predicateOf("post-meta", "dateFormat")({})).toBe(true);
  });

  it("newsletter - kafelek ikony jest widoczny dla domyslnego wariantu ze schematu", () => {
    const variants = (WIDGET_SCHEMAS.newsletter ?? [])
      .find((f) => f.key === "variant")
      ?.options?.map((o) => o.value);
    expect(variants).toContain("icon");
    // Pusta tresc = wariant domyslny "icon", zaszyty w samym predykacie.
    expect(predicateOf("newsletter", "iconName")({})).toBe(true);
    expect(predicateOf("newsletter", "size")({})).toBe(true);
  });

  it("lista wydarzen - liczba kolumn jest widoczna dla domyslnego wariantu 'cards'", () => {
    const variants = (WIDGET_SCHEMAS["event-list"] ?? [])
      .find((f) => f.key === "variant")
      ?.options?.map((o) => o.value);
    expect(variants).toContain("cards");
    expect(predicateOf("event-list", "columns")({})).toBe(true);
  });
});

describe("visibleWhen: bramka kompletnosci dowodu", () => {
  it("kazde pole warunkowe w calym rejestrze schematow jest opisane przypadkiem", () => {
    const proven = new Set(CASES.flatMap((c) => c.keys.map((key) => `${c.widget}.${key}`)));
    const missing: string[] = [];
    for (const [type, fields] of Object.entries(WIDGET_SCHEMAS)) {
      for (const field of fields ?? []) {
        if (field.visibleWhen && !proven.has(`${type}.${field.key}`)) {
          missing.push(`${type}.${field.key}`);
        }
      }
    }
    expect(
      missing,
      "Nowy warunek `visibleWhen` bez wpisu w CASES - bramka osiagalnosci sprawdzi tylko,\n" +
        "czy da sie pole POKAZAC. Dopisz przypadek z dowodem na UKRYCIE, w tym dla pustej tresci.",
    ).toEqual([]);
  });

  it("zaden przypadek nie odwoluje sie do pola, ktore stracilo warunek", () => {
    for (const testCase of CASES) {
      for (const key of testCase.keys) {
        expect(() => predicateOf(testCase.widget, key)).not.toThrow();
      }
    }
  });
});
