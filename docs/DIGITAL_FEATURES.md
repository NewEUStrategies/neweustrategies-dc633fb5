# NES Digital Features

Formalny moduł interaktywnych „digital features" w stylistyce think-tanków
(think-tank: _Digital Features_ / _Charts_ / _Microsites_). Nie jest to „ozdobiony
artykuł" - to komponowalne widgety danych osadzane w istniejącym **builderze**
(Elementor-style), które łączą narrację, dane, mapę, wykresy, filtry,
metodologię i źródła w jeden eksplorowalny produkt.

## Model think-tank a NES

think-tank wydziela trzy kategorie; tak mapują się na architekturę NES:

| Kategoria think-tank | Co to jest                                                     | Realizacja w NES                                                                 |
| -------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Charts**           | Pojedyncze wykresy / mapy danych                               | Widgety `chart` + `data-map` (silnik `src/components/charts`) - **już istniały** |
| **Digital Features** | Interaktywne raporty: narracja + dane + mapa + filtry + metoda | **Ten moduł** - widgety `feature-*` komponowane w builderze na jednej stronie    |
| **Microsites**       | Trwałe, autonomiczne produkty z własną nawigacją i marką       | Strona buildera (`/admin/pages`) jako „hub" + podstrony; osobna nawigacja/menu   |

Digital Feature = **strona buildera** złożona z widgetów `feature-*` (plus
`chart`, `data-map`, `heading`, `rich-text`). Microsite = zestaw takich stron
spięty własnym menu (`/admin/appearance/menu`) i sekcją nagłówka - platforma
już to umożliwia (builder pełni rolę „page-composition engine").

## Widgety modułu

Wszystkie żyją w kategorii **„NES Digital Features"** w palecie buildera
(`WidgetLibrary`) i renderują się przez `WidgetView` jak każdy inny widget.
Silnik: `src/components/features/*`; adapter treść→config:
`src/components/builder/organisms/widget-view/FeatureWidgets.tsx`.

| Widget (`type`)           | Komponent         | Do czego                                               |
| ------------------------- | ----------------- | ------------------------------------------------------ |
| `feature-timeline`        | `Timeline`        | Oś czasu - kalendarium dossier, kroków legislacyjnych  |
| `feature-sankey`          | `SankeyDiagram`   | Przepływy - handel, energia (LNG), migracje            |
| `feature-compare`         | `CountryCompare`  | Porównywarka państw - tabela wskaźników z paskami      |
| `feature-risk-matrix`     | `RiskMatrix`      | Macierz ryzyka 5×5 (prawdopodobieństwo × wpływ)        |
| `feature-indicator`       | `IndicatorCard`   | Karta wskaźnika (KPI) - wartość, delta, sparkline      |
| `feature-network`         | `RelationNetwork` | Sieć powiązań - graf aktorów/instytucji (układ kołowy) |
| `feature-corridor-map`    | `CorridorMap`     | Mapa korytarzy - trasy z nazwami miejscowości i węzły  |
| `feature-sources`         | `SourceLibrary`   | Biblioteka źródeł - filtr po typie + wyszukiwanie      |
| `feature-methodology`     | `MethodologyNote` | Nota metodologiczna - rozwijalny blok z wersją i datą  |
| `chart` _(istniejący)_    | `Chart`           | Wykresy: liniowy, słupkowy, pole, kołowy, pierścień    |
| `data-map` _(istniejący)_ | `ChoroplethMap`   | Mapa danych (choropleta) Europy / świata               |

## Zasady wspólne (spójność z silnikiem wykresów)

- **Kolory tylko z tokenów** `--chart-1..8`, `--brand`, `--card`, `--border`,
  `--muted-foreground`. Dzięki temu tryb ciemny i wymuszony jasny canvas
  buildera działają automatycznie - żadnych zaszytych hexów w komponentach.
- **Dostępność ≠ tooltip.** Każdy widget niesie kanał tekstowy niezależny od
  grafiki: tabela danych (`FeatureDataTable`, natywny `<details>`), lista lub
  semantyczna struktura. Grafika jest wizualnym duplikatem, nie jedyną drogą do
  wartości. Testy `axe` pilnują braku naruszeń.
- **SSR-safe + zero migotania.** Animacje wejścia odpala `useRevealOnScroll`
  (ten sam hook co wykresy): SSR renderuje stan KOŃCOWY (crawler/no-JS widzi
  pełną treść), animacja uzbraja się tylko poza viewportem. `prefers-reduced-motion`
  wyłącza ruch.
- **Code-splitting.** Wszystkie renderery `feature-*` żyją w jednym module
  ładowanym przez `React.lazy` (`lazyWidgets.tsx` → chunk `FeatureWidgets`),
  więc silnik nie obciąża współdzielonego bundla Header/Footer. Strony bez tych
  widgetów nic nie dopłacają.
- **Dwujęzyczność (PL/EN).** Ramka widgetu (tytuł/opis/źródło) to pola
  `*_pl`/`*_en`. Dane wierszowe niosą tłumaczenie inline w komórce jako
  `"PL|EN"` - liczba żyje raz, tekst tłumaczy się obok. Parsery: `src/lib/features/parse.ts`.
- **Zero nowych zależności.** Cały moduł to czyste SVG/HTML + React; mapa
  korytarzy reużywa zasobów `public/geo/*.json` i projekcji generatora.

## Format danych (textarea w panelu właściwości)

Separator `;` (przyjazny polskiemu przecinkowi dziesiętnemu), jeden rekord na
wiersz, tłumaczenie w komórce po `|`. Przykłady:

```
# feature-timeline   (Data; Tytuł|Title; Opis|Description; slot 1-8)
2024-03; Prezentacja EDIS|EDIS unveiled; Pierwsza strategia|The first strategy; 1

# feature-sankey     (Źródło|Source; Cel|Target; wartość)
# nazwa użyta raz jako cel, a raz jako źródło jest etapem pośrednim
USA|USA; Terminale UE|EU terminals; 56
Terminale UE|EU terminals; Europa Śr.-Wsch.|CEE; 34

# feature-network    (Węzeł|Node; Węzeł|Node; siła 1-5; relacja|relation)
Komisja|Commission; Rada|Council; 4; współdecydowanie|co-decision

# feature-compare    (nagłówek: "; Kol1; Kol2"; wiersz: "Wskaźnik [jedn.]|..; v1; v2")
; Polska|Poland; Niemcy|Germany
Wydatki obronne [% PKB]|Defence spending [% GDP]; 4,1; 2,1

# feature-corridor-map  (Nazwa|Name; slot; lat,lon Miasto|City > lat,lon Miasto|City > ...)
Bałtyk–Adriatyk|Baltic–Adriatic; 1; 54.35,18.65 Gdańsk > 52.23,21.01 Warszawa|Warsaw > 45.44,12.32
```

W korytarzach nazwę może poprzedzać przecinek (`52.23,21.01, Warszawa`). Współrzędne mają kropkę
dziesiętną, bo przecinek rozdziela szerokość od długości. Tłumaczenie nazwy wpisane przy jednym
przystanku służy pozostałym wierszom z tym samym punktem.

## Sieć powiązań i diagram przepływów: miejsca nazw

Oba rysunki liczą układ z szerokości kolumny i z szerokości napisów, więc nazwy na siebie nie
nachodzą i nie wychodzą poza kartę. Układy są czystymi funkcjami: `src/lib/features/networkLayout.ts`
i `src/lib/features/flowLayout.ts`.

- **Sieć.** Węzły leżą na okręgu, który zajmuje miejsce pozostałe po nazwach. Nazwa stoi przy swoim
  węźle, najwyżej 30 px od niego.
- **Przepływy.** Cały rysunek ma jedną skalę, więc pasmo jest tak samo grube na obu końcach. Węzeł
  zajmuje co najmniej tyle miejsca, ile jego nazwa; gdy nazw jest dużo, rysunek jest wyższy, niż
  ustawiono w panelu. Obieg zamknięty nie ma kolejności etapów i zostaje w dwóch kolumnach.
- **Wąskie miejsca.** Gdy nazwy się nie mieszczą, węzły dostają numery, a pod rysunkiem jest lista
  „numer - nazwa". Serwer nie zna szerokości kolumny, dlatego liczy plan dla kilku przedziałów
  (`diagramSteps.ts`), a arkusz wybiera go zapytaniem o szerokość kontenera. Wysokość jest dzięki
  temu ta sama przed uruchomieniem skryptu i po nim.
- **Dymek.** Powiązania i wartości podaje wspólny dymek wykresów: po najechaniu, dotknięciu albo
  (w sieci) po przejściu do węzła klawiszem Tab. Komplet danych jest w tabeli pod rysunkiem.

## Mapa korytarzy: projekcja geo

`CorridorMap` rysuje linie i markery w tym samym układzie współrzędnych co
choropleta krajów. Generator (`scripts/generate-geo-maps.ts`) osadza w każdym
zasobie `public/geo/*.json` metadane `proj` (typ projekcji + parametry
dopasowania). Runtime (`src/lib/features/geoProject.ts`) odtwarza z nich funkcję
`lon/lat → px` - **bez duplikowania kodu projekcji** i bez ryzyka dryfu. Gdy
zcache'owany starszy zasób nie ma `proj`, warstwa korytarzy jest po prostu
pomijana (fail-safe), a choropleta i tak się renderuje.

Miejscowości mają na mapie nazwy. Nazwę przystanku wpisuje się po współrzędnych, a nazwę węzła
w polu „Markery". `corridorPlaces` (`src/lib/features/corridorPlaces.ts`) łączy jedne i drugie
w listę bez powtórzeń, więc węzeł, przez który biegną trzy trasy, ma jedną kropkę. Punkt bez nazwy
pokazuje samą kropkę, a w tabeli pod mapą - współrzędne. Na mapie węższej niż 500 px kadr zbliża się
do tras (`closeUp`), bo na całej Europie kropki leżałyby co kilka pikseli.

Mapa Europy ma stały kadr, w którym ląd dochodzi do każdej krawędzi: wokół regionu widać
Afrykę Północną, Bliski Wschód, Kaukaz, Azję Środkową i skraj Grenlandii. Te kraje noszą
w zasobie znacznik `near` - bez danych są bledsze i nie włączają pozycji „brak danych"
w legendzie, a z danymi zachowują się jak każdy inny kraj. Krym należy na wszystkich mapach
do Ukrainy, tak jak na mapie szczegółowej (kody ISO 3166-2, rezolucja ZO ONZ 68/262).

Pliki geometrii są trzymane w pamięci podręcznej bez terminu, więc **każda zmiana treści
wymaga nowego numeru wersji w nazwie**.

## Nazwy miejscowości na mapach

Mapę świata i mapę korytarzy podpisuje ten sam kod (`src/lib/maps/mapLabels.ts`,
`src/components/maps/MapLabels.tsx`). Nazwa ma stały rozmiar w pikselach, a mapa rośnie i maleje
z kolumną, dlatego `placeLabels` wybiera dla każdej nazwy jedno z dziesięciu miejsc wokół kropki
i najmniejszą szerokość mapy, przy której się tam mieści. Na węższej mapie nazwa czeka na wskazanie
kropki. Układ liczy się osobno dla mapy szerokiej, małej i najmniejszej, bo serwer nie zna jej
szerokości. Układ unika kolejno: schowania nazwy i zasłonięcia cudzej kropki, zasłonięcia trasy,
odejścia od miejsca nad kropką. Dymek z nazwą państwa albo trasy omija nazwy i wskazany punkt
(`src/components/charts/tooltipPlace.ts`).

## Mapa świata (`world-map`): państwa i połączenia

Widget `world-map` (silnik `src/components/maps/WorldMap.tsx`) rysuje mapę
państw z animowanymi łukami między punktami - „nasza sieć" / „skąd są nasi
eksperci". Decyzje warte zapamiętania:

- **Ląd jest obrazem, a kształty państw dochodzą później.** Strona od razu
  pokazuje obraz lądu z granicami (`public/geo/world-countries.v1.svg` albo
  `europe-countries.v1.svg`, po ok. 34 KB gzip). Obraz jest **maską luminancji
  wewnątrz SVG** (`<mask>` + `<image>` + prostokąt w kolorze lądu), więc jeden
  plik obsługuje tryb jasny, ciemny i kolor z panelu. Kształty do podświetlania
  (`world-50m` albo `europe-50m`, po ok. 38 KB gzip) i ich kod wczytują się
  dopiero, gdy mapa zbliża się do okna. Obraz, kształty i punkty mają ten sam
  rzut; pilnuje tego `worldMapGeo.test.ts`.
- **Kropki zostają do wyboru** (pole „Rysunek lądu"). Siatkę wylicza
  `scripts/generate-dotted-world.ts` z zasobu `public/geo/world-110m.v2.json`,
  a wynik (`world-dots.v1.svg`, 15 952 kropek na siatce 1°, ~44 KB gzip) jest
  taką samą maską. Ten wariant nie pobiera kształtów państw.
- **Kadr (`fit`) jest tym, co odróżnia kompozycję od zrzutu ekranu.** Świat
  z czterema stolicami Europy to w 85% pusty ocean. `mapFrame` pokazuje całą
  Europę z otoczeniem, gdy leżą w niej wszystkie punkty. W pozostałych
  przypadkach kadr obejmuje punkty z marginesem na łuki i nazwy oraz całą
  Europę, jeśli leży w niej choć jeden punkt. `opticalScale` koryguje grubości
  linii i promienie znaczników, żeby zbliżenie nie pogrubiało rysunku.
- **Wskazanie mówi, na co się patrzy.** Państwo dostaje nazwę i kontur rysowany
  wzdłuż granicy, a punkt - podświetlone połączenia, przy przygaszonej reszcie.
  Na dotyku wskazuje się dotknięciem, a zdejmuje dotknięciem obok mapy.
- **Animacja bez framer-motion.** `pathLength="1"` + `stroke-dashoffset`
  odtwarzają `pathLength: 0 → 1`, a `times` z pierwowzoru stają się procentami
  `@keyframes` (rachunek: `src/lib/maps/worldMapGeo.ts`, testy pilnują zgodności
  ze wzorami: stagger 0,3 s, pauza 2 s). Sam odcinek rysowania dostaje krzywą
  `cubic-bezier` w klatce startu (harmonogram zostaje `linear`), a wzdłuż trasy
  biegnie krótka „iskra" - to ona niesie kierunek połączenia. Łuk jest rysowany
  w dwóch warstwach (poświata + rdzeń); pojedyncza kreska 1 px czyta się jak
  szkic, nie jak trasa.
- **Połączenie z platformą jest tożsamościowe, nie lokalizacyjne.** W trybie
  „Eksperci" koniec łuku podpina się pod publiczny profil (`get_public_speakers`
  → `speakersByIdsQueryOptions`), więc etykieta i odsyłacz (`/author/<slug>`)
  pochodzą z żywego profilu. **Współrzędne zostają redakcyjne**: `profiles_public`
  celowo nie wystawia kolumny `location`, a wyprowadzanie pozycji osoby z danych
  profilu poszerzyłoby publiczną powierzchnię danych osobowych. Panel daje
  zamiast tego picker kraju, który wpisuje centroid do pól `lat`/`lng`
  (`src/lib/maps/countryCentroids.ts` - generowane, używane wyłącznie w adminie).

## Najlepsze potencjalne produkty NES (kompozycje)

Każdy to strona buildera łącząca kilka widgetów `feature-*`:

1. **Mapa europejskich korytarzy transportowych** - `feature-corridor-map` +
   `feature-sources` + `feature-methodology`.
2. **Tracker EDIP/EDIS i przemysłu obronnego** - `feature-timeline` +
   `feature-compare` + `feature-indicator` + `chart`.
3. **Indeks bezpieczeństwa energetycznego** - `feature-indicator` (kafle) +
   `feature-sankey` (przepływy LNG) + `data-map`.
4. **Tracker inwestycji infrastrukturalnych** - `feature-corridor-map` +
   `feature-compare` + `chart`.
5. **Mapa sankcji i obchodzenia sankcji** - `data-map` + `feature-network` +
   `feature-sources`.
6. **Dashboard pozycji państw swingujących** - `feature-compare` +
   `feature-risk-matrix` + `feature-network` (istniejący tracker dostarcza
   `PolicyPositionsMap`).

## Testy

- `src/lib/features/__tests__/parse.test.ts` - parsery (format `;`, `PL|EN`,
  walidacja, limity wierszy).
- `src/lib/features/__tests__/geoProject.test.ts` - projekcja lon/lat →
  wewnętrzny punkt kanwy, ścieżka korytarza.
- `src/lib/features/__tests__/corridorPlaces.test.ts` i
  `src/components/features/__tests__/CorridorMap.test.tsx` - miejscowości, ich
  nazwy i wskazanie trasy.
- `src/lib/maps/__tests__/mapLabels.test.ts` - nazwy nie nachodzą na siebie przy
  żadnej szerokości mapy.
- `src/components/features/__tests__/features.test.tsx` - render + `axe` dla
  ośmiu widoków.
- `schema.test.ts` (drift guard) i `lazyWidgets.test.ts` (eksporty) pokrywają
  rejestrację w builderze.
