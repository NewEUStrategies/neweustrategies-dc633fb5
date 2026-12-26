# NES SEO engine: analiza treści pod SEO, AEO i GEO

NES SEO engine to nasz własny silnik analizy treści. Ocenia wpis albo
stronę w edytorze (zakładka „NES SEO engine" we wpisie, karta pod SEO na stronie),
osobno dla PL i EN. Każda reguła mówi, co zmierzyła,
jaka jest norma, dlaczego to ma znaczenie i co zrobić. Druga połowa silnika czyta
Search Console: czy treść działa i jak zareagować na dobry albo słaby wynik.

Wynik 0-100 mierzy **przygotowanie tekstu**, nie szansę na pozycję. Google nie
zna tej liczby. Zielony wynik i brak ruchu to normalna sytuacja, od której
zaczyna się druga część: dane.

## Budowa

| Moduł                                               | Odpowiada za                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `lib/seo/contentAnalysis/norms.ts`                  | Wszystkie progi, wagi grup, siła dowodu i źródło każdej reguły. Jedyne takie miejsce |
| `lib/seo/contentAnalysis/extract.ts`, `outline.ts`  | HTML, bloki i kreator → jedna lista: nagłówki, akapity, listy, linki, obrazy         |
| `lib/seo/contentAnalysis/language.ts`, `lexicon.ts` | Zdania, sylaby, rdzenie, strona bierna, listy fraz spamowych i pustych (PL i EN)     |
| `lib/seo/contentAnalysis/*Checks.ts`                | 50 reguł w pięciu grupach                                                            |
| `lib/seo/contentAnalysis/analyze.ts`                | Wynik grup i wynik ogólny, kolejka „Zacznij od tego"                                 |
| `lib/seo/contentAnalysis/copy/`                     | Teksty PL i EN. Brak tekstu dla reguły lub powodu to błąd kompilacji                 |
| `lib/seo/contentAnalysis/targets.ts`                | Fraza, synonimy, etap lejka i zamiar (tabela `content_seo_targets`)                  |
| `lib/seo/contentAnalysis/naming.ts`                 | Propozycja tytułu i adresu z frazy głównej                                           |
| `lib/analytics/gscPerformance.ts`                   | Okresy, szum a zmiana, oczekiwany CTR, okazje, rywalizacja stron, diagnoza           |
| `lib/analytics/gscPerformance.functions.ts`         | Kwerendy do Google: rola admina i domena najemcy sprawdzane przed wywołaniem         |
| `lib/analytics/gscCache.server.ts`                  | Pamięć gotowych raportów Google na godzinę, po kontroli roli i domeny                |
| `lib/analytics/contentEffect.ts`                    | Efekt zmiany: ruch przed i po na tle reszty serwisu                                  |
| `lib/analytics/scoreValidity.ts`                    | Czy ocena przewiduje ruch: korelacja rang z przedziałem ufności                      |
| `lib/seo/contentAnalysis/source.ts`                 | Zapisana treść → wejście silnika. Wspólne dla edytora i oceniania wszystkich treści  |
| `lib/seo/contentScores.ts`                          | Zapisane oceny obok ruchu: kolejki pracy, zaległości, sortowanie                     |
| `lib/seo/contentMeasurements.ts`                    | Odczyt i zapis ocen, dziennika zmian i skutków czytania                              |
| `components/admin/seo/content-analysis/`            | Panel w edytorach                                                                    |
| `components/admin/seo/search-performance/`          | Kafle, okazje i ruchy wspólne z ekranem `/admin/seo/search-console`                  |
| `components/admin/seo/content-results/`             | Ekran `/admin/seo/results`: wszystkie treści z oceną i ruchem                        |
| `lib/seo/contentScan.server.ts`                     | Ocena i linki każdej opublikowanej treści liczone na serwerze                        |
| `lib/seo/linkMap.ts`, `linkViews.ts`                | Mapa linków wewnętrznych: ekran `/admin/seo/links` i podpowiedzi w edytorze          |
| `lib/seo/seoBulkEdit.ts`, `seoBulkCsv.ts`           | Edycja wielu tytułów i opisów naraz, eksport i import CSV                            |
| `lib/seo/entity*.ts`                                | Pola SEO i analiza wydarzeń, kategorii, programów i profili autorów                  |
| `lib/content/showInText.ts`, `editText.ts`          | Pokazanie fragmentu na kanwie edytora i punktowa zmiana tekstu                       |
| `lib/seo/aiText.functions.ts`                       | Propozycje AI: tytuł, opis, zdanie, tekst alternatywny                               |
| `lib/analytics/positionHistory.ts`                  | Pozycja na frazę główną tydzień po tygodniu                                          |
| `lib/seo/weeklyDigest.ts`                           | Treść cotygodniowego podsumowania na e-mail                                          |

Silnik jest czysty: bez sieci, bez Reacta i bez zegara (`now` jest wejściem).
Analizowany jest tylko dokument **aktywnego** edytora (`activeContent`), bo po
zmianie silnika treści w bazie zostaje też stara wersja.

**Nowa reguła:** identyfikator w `types.ts`, wpis w `CHECKS` (grupa, waga, siła
dowodu, źródło), próg w `NORMS`, funkcja w odpowiednim `*Checks.ts`, tekst w obu
słownikach i test na słabym oraz dobrym przykładzie. Po każdej zmianie, która
może dać inny wynik tej samej treści (reguła, próg, waga), podnieś
`ENGINE_VERSION` w `norms.ts`. Zapisane oceny zostaną wtedy oznaczone jako
nieaktualne i trafią do ponownego policzenia, zamiast udawać porównywalne.

**Teksty reguł** wczytuje `loadCopy.ts` tylko w języku panelu.

## Jak powstaje wynik

Reguła daje 1 (spełniona), 0,5 (do poprawy) albo 0 (brak); reguły, które nie
dotyczą treści, nie liczą się wcale. Grupa to średnia ważona wagami 1-3, wynik
ogólny to średnia grup z wagami etapu:

| Etap              | SEO | AEO | GEO | Czytelność | Zaufanie | Dlaczego tak                                         | Po czym oceniać                                       |
| ----------------- | --- | --- | --- | ---------- | -------- | ---------------------------------------------------- | ----------------------------------------------------- |
| Świadomość (TOFU) | 30  | 25  | 20  | 15         | 10       | Czytelnik szuka odpowiedzi, często nie wejdzie dalej | Wyświetlenia, wyświetlenia w AI, kliknięcia bez marki |
| Rozważanie (MOFU) | 25  | 20  | 30  | 10         | 15       | Porównuje, więc rozstrzygają dowody i źródła         | Kliknięcia, pozycja, czas zaangażowania, zapisy       |
| Decyzja (BOFU)    | 30  | 10  | 15  | 20         | 25       | Musi szybko zrozumieć ofertę i jej zaufać            | CTR, konwersje, kliknięcia z marką                    |
| Utrzymanie        | 15  | 15  | 15  | 35         | 20       | Odbiorca już jest; liczy się, czy rozumie i wraca    | Powroty, newsletter, kliknięcia z marką               |

**Wagi są decyzją redakcyjną, nie wynikiem badania.** Naruszenie krytyczne
(noindex, ukryty tekst, upychanie frazy) ogranicza wynik do 49, bo dobre akapity
nie naprawią strony, której Google nie pokaże.

## Skąd normy i ile są warte

Każda reguła pokazuje w panelu jedno z trzech oznaczeń:

- **oficjalne** - zaleca to dokumentacja Google. Dotyczy zalecenia; konkretna
  liczba bywa nasza (np. 75 znaków adresu);
- **badanie** - zależność zmierzona, zwykle korelacja albo test laboratoryjny;
- **praktyka** - konwencja branżowa bez twardego dowodu.

| Norma                         | Wartość                               | Podstawa                                                                                                                       |
| ----------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Tytuł i opis w wyniku         | szerokość w pikselach (`serp.ts`)     | Google nie podaje limitu; tnie do szerokości ekranu [1][2]                                                                     |
| Gęstość frazy                 | 0,5-3%, powyżej 4% krytycznie         | Zakres Yoast [3]; upychanie jest naruszeniem zasad Google [4], a w teście GEO obniżało widoczność o ok. 8-10% [5]              |
| Fraza w śródtytułach          | 30-75% H2 i H3                        | Yoast [3]                                                                                                                      |
| Pierwszy akapit               | 40-70 słów (strona: od 12)            | Praktyka; badanie Semrush wiąże jasność i streszczenie z cytowaniem w AI [6]                                                   |
| Odpowiedź pod pytaniem        | do 60 słów                            | Praktyka, długość typowego fragmentu                                                                                           |
| Śródtytuły-pytania            | od 40%                                | Semrush [6]; próg nasz                                                                                                         |
| Dane liczbowe, źródła, cytaty | 4 na 1000 słów; 1 na 500 słów; min. 1 | Test GEO: cytaty +41%, statystyki +31%, wskazanie źródeł +27% [5]; progi nasze                                                 |
| Zdania powyżej 20 słów        | PL do 15%, EN do 25%                  | Yoast [3]                                                                                                                      |
| Akapit, sekcja                | do 150 słów, do 300 słów              | Yoast [3]                                                                                                                      |
| Czytelność PL (FOG-PL)        | do 12-15 zależnie od etapu            | Broda i in.: prasa 12, Wikipedia 13, popularnonaukowe 14 [7]                                                                   |
| Czytelność EN (Flesch)        | od 40-55 zależnie od etapu            | Skala Flescha; próg nasz                                                                                                       |
| Strona bierna, słowa łączące  | do 10%, od 20%                        | Yoast podaje 30% dla słów łączących [3]; próg niższy, bo dowód jest najsłabszy w grupie                                        |
| Świeżość                      | przegląd po 12 miesiącach             | Asystenci AI cytują treści średnio o 25,7% nowsze niż wyniki organiczne, ale AI Overviews już nie [8]. Sama data nie wystarcza |

### Czego silnik celowo nie mówi

- **„Napisz co najmniej N słów".** Google pisze wprost, że nie ma preferowanej
  długości [9].
- **„Podziel tekst na kawałki pod AI", „dodaj llms.txt", „dodaj specjalny
  schemat".** Według przewodnika Google żadna z tych rzeczy nie jest potrzebna
  do AI Overviews ani AI Mode [10]. Zwięzłe sekcje zalecamy z powodu czytelnika.
- **„Zrób stronę na każdy wariant zapytania".** To nadużycie skalowanej treści [4].
- **„Słowo spamowe obniży pozycję".** Google nie publikuje listy słów. Lista
  wyłapuje język, który podważa zaufanie: presję, obietnice bez pokrycia, puste
  superlatywy. Badanie Semrush łączy ton promocyjny z rzadszym cytowaniem o ok.
  26% [6].

### Ograniczenia dowodów

- Test GEO [5] prowadzono na GPT-3.5 i jednej odpowiedzi złożonej z pięciu
  źródeł. Nie dotyczy AI Overviews; na Perplexity efekt statystyk wyniósł +9%.
- Badania Semrush i Ahrefs to korelacje. Obie firmy sprzedają narzędzia do
  mierzenia tego, co badają.
- FOG-PL i Flesch liczą długość zdań i słów, nie sens. FOG pomija nazwy własne,
  jak w definicji Gunninga [15], więc tekst pełen nazw instytucji ma wynik
  niższy niż w narzędziach, które liczą każde długie słowo.
- Analiza języka nie używa modelu: rdzenie są przybliżone, a strona bierna i
  nazwy własne rozpoznawane po wzorcach. Reguły oparte na nich mają niską wagę.
  Udział strony biernej obejmuje też formy bezosobowe („podpisano umowę").

## Search Console

### Co i jak pobieramy

- **Sumy z kwerendy bez wymiarów.** Tabela zapytań pomija zapytania rzadkie
  (zanonimizowane), więc suma jej wierszy zaniża wynik [11].
- **Pełne tygodnie: 7, 28 i 84 dni**, porównane z poprzednim okresem albo rokiem
  wcześniej (364 dni, ten sam dzień tygodnia). Trzy ostatnie dni pomijamy, bo są
  niepełne. Doby liczone są w czasie pacyficznym, jak w Google.
- **Raport AI (`scope: generativeAi`)** od 18 maja 2026: wyświetlenia, kliknięcia
  i CTR, bez pozycji i bez zapytań [11][12]. Gdy Google go nie zwróci, panel
  mówi „brak danych", a nie „zero".
- **Podział na markę (`brandedClassification`)** od 21 lutego 2026. Wzrost
  kliknięć z marką to zasługa rozpoznawalności, nie SEO.
- **Discover (`type: discover`)**: wyświetlenia i kliknięcia, bez pozycji.
- **AI i Discover według stron**, po 20 najczęściej pokazywanych.
- **Rynek**: wszystkie kraje, Polska, UE bez Polski, spoza UE. Kraje idą jako
  jedna lista w filtrze (`filterLists`) [11][16]. Suma rynków bywa mniejsza niż
  wszystkie kraje, bo Google nie zna kraju części wyświetleń.
- **Do 25 000 wierszy** na kwerendę, czyli tyle, ile Google zwraca naraz. Wiersze
  przychodzą od największej liczby kliknięć, więc przy większym serwisie ginie
  ogon bez kliknięć, a nie czołówka.
- Gotowy raport zostaje w pamięci serwera przez godzinę. Raport niepełny (np. AI
  się nie udało) nie jest zapamiętywany.
- Jedna chwilowa awaria (429, 5xx) jest ponawiana. Sumy są konieczne; raport AI,
  Discover, marka i rywalizacja stron mogą się nie udać bez utraty reszty.

### Kiedy zmiana jest zmianą

Różnicę nazywamy dopiero, gdy przekracza przypadek z 95-procentową pewnością
(iloraz dwóch zmiennych Poissona). Spadek z 4 do 2 kliknięć to „-50%" i zarazem
szum. Treści młodszej niż 28 dni nie oceniamy, a poniżej 100 wyświetleń panel
prosi o cierpliwość.

### Co robić

| Diagnoza                             | Co widać                                      | Reakcja                                                                                         | Kiedy sprawdzić      |
| ------------------------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------- |
| Rośnie                               | kliknięcia w górę                             | **Nie przebudowuj.** Zostaw adres, tytuł i H1; dodaj następny krok i treści na pokrewne pytania | co miesiąc           |
| W czołówce                           | pozycja 1-3, bez zmian                        | Utrzymuj fakty i linki; podlinkuj stąd treści, które chcesz podnieść                            | co kwartał           |
| Rosną tylko wyświetlenia             | nowe zapytania na dalszych miejscach          | Odpowiedz sekcją na najwyżej trzy z nich                                                        | 2-3 miesiące         |
| Mniej wyświetleń, te same kliknięcia | odpadły zapytania nie na temat                | Nic nie naprawiaj                                                                               | miesiąc              |
| Wysoko, ale mało kliknięć            | CTR poniżej połowy oczekiwanego               | Przepisz tytuł i opis; treści nie ruszaj                                                        | 28 dni               |
| Pozycje 4-20                         | widoczna, bez ruchu                           | Dodaj brakujące odpowiedzi, dane i linki wewnętrzne                                             | 2-3 miesiące         |
| Dalej niż 20                         | forma nie pasuje do zamiaru albo temat zajęty | Zmień formę lub zawęź temat; połącz bliźniacze treści                                           | 3 miesiące           |
| Kliknięcia spadają, wyświetlenia nie | odpowiedź pada nad wynikami                   | Dodaj to, czego streszczenie nie odda; mierz AI, markę i zapisy                                 | miesiąc, rok do roku |
| Utracona pozycja                     | pozycja gorsza o ponad 1 miejsce              | Najpierw aktualizacje Google i technika, potem porównanie z tym, co stoi wyżej                  | 2-3 miesiące         |
| Mniejszy popyt                       | wyświetlenia w dół, pozycja bez zmian         | Porównaj rok do roku; odśwież przed sezonem                                                     | przed sezonem        |
| Brak wyświetleń                      | zero w obu okresach                           | Indeksacja, linki wewnętrzne, popyt na frazę                                                    | 4 tygodnie           |

Teksty kroków są w `copy/pl.ts` i `copy/en.ts` (`diagnoses`); tabela jest skrótem.

Google: skutek zmian widać po kilku dniach albo dopiero po kilku miesiącach [13].
Zmieniaj jedną rzecz naraz, inaczej nie wiadomo, co zadziałało.

Oczekiwany CTR pochodzi z danych serwisu (od 1000 wyświetleń i 5 zapytań na danej
pozycji), a gdzie ich brakuje, z Advanced Web Ranking [14]: pozycja 1 - 20,0%,
2 - 10,4%, 3 - 3,9%. Przy AI Overview odpowiednio 9,7%, 3,7% i 1,7%. To
Stany Zjednoczone i komputery, więc porównanie z nim jest orientacyjne.
Tę samą krzywą czyta pulpit BI (`gscInsights.ts`).

## Czy to działa

Ocena bez sprawdzenia na ruchu jest opinią. Trzy pomiary mają ją zweryfikować;
wszystkie zaczynają zbierać dane od wdrożenia migracji `20261225113000`.

### Historia ocen (`content_scores`)

Jedna ocena na treść, język i dzień. Zapis robi panel edytora, gdy treść jest
opublikowana i nie ma niezapisanych zmian, oraz przycisk „Oceń teraz" na
`/admin/seo/results`, który liczy zaległe treści partiami w przeglądarce. Ocena
jest nieaktualna, gdy po niej zmieniła się treść, cel albo wersja silnika.

### Efekt zmiany (`content_changes`)

Wyzwalacz bazy zapisuje dzień (czas pacyficzny, jak w Google) i pole: tytuł,
opis, treść, adres, publikację. Dziennik nie sięga wstecz.

Efekt to iloraz ilorazów: ruch strony po zmianie do ruchu sprzed zmiany,
podzielony przez to samo dla **reszty serwisu**. Odejmuje to sezon, aktualizacje
Google i zmianę popytu wspólną dla całego serwisu. Okna mają po 14-28 dni
z każdej strony. Werdykt pada tylko wtedy, gdy 95-procentowy przedział nie
obejmuje braku różnicy.

To wskazówka, nie dowód: strona nie została wylosowana do zmiany, a w tym samym
czasie mógł dojść link. Zwykle poprawia się teksty, które właśnie straciły ruch,
więc część odbicia nastąpiłaby i tak (regresja do średniej). Gdy w oknie była
druga zmiana, panel to dopisuje.

### Trafność oceny

Korelacja rang Spearmana między oceną a kliknięciami, osobno dla oceny ogólnej
i pięciu grup, z przedziałem Bonetta i Wrighta [17]. Wchodzą tylko treści
z aktualną oceną, niezmienione i opublikowane przed początkiem okresu; poniżej 20
takich treści panel nie podaje wyniku. Trzy wnioski:

- **idzie w parze z ruchem** - cały przedział powyżej zera; można używać oceny
  do ustalania kolejności prac;
- **nie rozstrzyga** - przedział obejmuje zero; najczęstszy wynik przy
  kilkudziesięciu treściach;
- **idzie w przeciwną stronę** - przejrzyj wagi w `norms.ts`, zanim zaczniesz
  poprawiać teksty.

Związek nie jest przyczyną: popularny temat zbiera ruch przy każdej ocenie.
Sprawdzaj po 28 i 84 dniach; pięć grup naraz to pięć okazji do przypadkowego
trafienia, więc pojedynczą grupę „na plus" potwierdź w drugim okresie.

### Skutki czytania

`admin_content_outcomes` liczy wizyty z tekstem oraz zapisy, formularze i przejścia
do zakupu **w tej samej wizycie, po otwarciu tekstu**, a dla wpisów także
czytelników, powroty innego dnia i medianę czasu czytania. Są to dane własne
serwisu, tylko za zgodą na analitykę, więc liczby są niższe niż w Search Console
i nie należy ich dzielić przez siebie. Przypisanie pokazuje, że tekst był na
drodze do zapisu, a nie że go spowodował. Czas porównuj z długością tekstu
(tempo z ustawień „Czas czytania").

## Ekran „Ocena i ruch"

`/admin/seo/results` łączy ocenę z ruchem po adresie i dzieli treści na kolejki.
„Dużo wyświetleń" znaczy: co najmniej mediana tego serwisu w tym okresie.

| Kolejka           | Warunek                           | Co zrobić                          |
| ----------------- | --------------------------------- | ---------------------------------- |
| Popraw najpierw   | ocena poniżej 80, dużo wyświetleń | Usuń braki z listy w edytorze      |
| Tracą ruch        | istotny spadek kliknięć           | Data spadku, konkurencja, świeżość |
| Podlinkuj         | ocena od 80, mało wyświetleń      | Linki z popularnych treści, kanały |
| Niewidoczne       | zero wyświetleń                   | Indeksacja, noindex, linki         |
| Za młode          | publikacja w trakcie okresu       | Poczekać cztery tygodnie           |
| Bez pilnych zadań | reszta                            | Nie zmieniać bez powodu            |

Ruch widzi administrator. Redaktor widzi i liczy oceny; autor tylko je widzi,
bo baza pozwala mu zapisać ocenę wyłącznie własnych treści.

## Ocena obok tekstu

W obu edytorach zakładka „Ocena" pokazuje listę problemów obok pisanej treści.
Problem, który ma swoje miejsce w tekście, prowadzi do niego: kanwa przewija się
i na chwilę podświetla fragment. Podświetla przeglądarka (CSS Custom Highlight
API), więc do zapisywanego tekstu nie trafia żaden znacznik. Każda podpowiedź,
która zmienia tekst, przechodzi przez historię edytora i da się ją cofnąć.

## Ocenianie na serwerze

Baza układa kolejkę (`content_scan_due`): treść wraca do niej po zmianie tekstu,
celu albo wersji silnika. Zadanie w tle czyta kolejną porcję co kilka minut, liczy
ocenę tym samym silnikiem co edytor i zapisuje linki. Nikt nie musi otwierać
treści, żeby jej ocena była aktualna.

## Mapa linków

`/admin/seo/links` pokazuje cztery rzeczy: treści, do których nic nie linkuje,
zepsute linki wewnętrzne, treści filarowe i linki każdej treści. Google pisze, że
do każdej ważnej strony powinien prowadzić link z innej strony serwisu, i nie
podaje idealnej liczby linków (19).

- Zepsuty adres jest jedną pozycją, nawet gdy stoi w dziesięciu tekstach. Można go
  poprawić w treści albo przekierować.
- Adresu trasy z parametrem nie da się sprawdzić z listy treści. Ekran pisze wtedy
  „nie sprawdzono" zamiast zgłaszać fałszywy alarm.
- Treść filarową wskazuje redakcja. Ostrzegamy, gdy ma mniej niż trzy linki
  z innych treści albo nie była zmieniana od pół roku. Oba progi to praktyka
  redakcyjna, a nie zasada Google.

Panel w edytorze proponuje też linki do dodania: słowa stoją już w tekście, a treść,
którą nazywają, istnieje.

## Edycja zbiorcza

`/admin/seo/content` pozwala zmienić tytuły i opisy wielu treści i zapisać je razem.
Import CSV niczego nie zapisuje: pokazuje różnice do zatwierdzenia. Pusta komórka
znaczy „bez zmian". Jeśli ktoś zmienił treść po eksporcie pliku, wiersz staje się
konfliktem do rozstrzygnięcia.

## Wydarzenia, kategorie, programy i autorzy

Mają te same pola SEO i tę samą analizę co wpisy (tabela `entity_seo`). Bez własnych
wartości strona używa tytułu i opisu wyprowadzonych z treści, a panel pokazuje je
jako podpowiedź.

- Analiza czyta zapisaną treść, więc zmiany w formularzu widzi dopiero po zapisie.
- Strona publiczna pokazuje zmianę do kwadransa później, bo jest w pamięci podręcznej.
- Wyłączenie wydarzenia z wyszukiwarki obejmuje wszystkie jego zakładki.
- Kategorie typu „organizacja" nie mają karty SEO, bo nie mają własnej strony.
- Te treści nie mają historii ocen, propozycji nazwy ani widoku „Wyniki w Google":
  dane z Search Console interpretujemy tylko dla wpisów i stron.

## Propozycje AI

Redaktor może poprosić o tytuł, opis, tekst alternatywny obrazu albo poprawkę
zdania. Funkcja niczego nie zapisuje: do treści trafia tylko propozycja, którą ktoś
wybierze. Odrzucamy propozycje z liczbą, której nie ma w tekście, za długie
i powtarzające oryginał. Do modelu idzie tytuł, fraza i tekst, bez danych konta redaktora.

Działa z kluczem `LOVABLE_API_KEY`; model zmienia zmienna `AI_TEXT_MODEL`. Bez klucza
przycisk mówi, że usługa nie jest włączona, a reszta panelu działa bez zmian.

## Pozycja na frazę główną

Widok „Wyniki w Google" pokazuje rok danych tydzień po tygodniu, dla tej strony i tej
frazy razem z jej odmianą. Dane czytamy na żywo i ich nie przechowujemy, bo Google
trzyma 16 miesięcy. Tydzień bez wyświetleń przerywa linię: brak danych to nie jest
pozycja. Pozycja jest średnią, więc pojedynczy tydzień z kilkoma wyświetleniami może
skoczyć o kilkanaście miejsc.

## Cotygodniowe podsumowanie

Każda osoba z redakcji włącza je sama na ekranie „Ocena i ruch". W poniedziałek od
7:00 dostaje listę: zepsute linki, oceny niższe o co najmniej 5 punktów, nowe teksty
poniżej 80 punktów, treści filarowe do przejrzenia i treści bez linków. Gdy nie ma
nic do zrobienia, wiadomość nie wychodzi.

Wiadomość nie zawiera liczb z Google. Panel pokazuje je dopiero po dodatkowym
potwierdzeniu tożsamości i skrzynka e-mail nie może być drogą dookoła. O tym, czy
osoba nadal należy do redakcji i ma potwierdzony adres, rozstrzyga baza w chwili
wysyłki (`claim_seo_digests`).

## Gdy odpowiedzi AI pomijają treść

Przewodnik w panelu dzieli przyczyny na cztery obszary: dostępność, jasność, autorytet
i zaufanie. Podział pochodzi z artykułu Semrush (20), firmy, która sprzedaje pomiar
widoczności w AI, więc sprawdziliśmy go z dokumentacją Google (10). Kolejność ma
uzasadnienie: strona, która nie jest zaindeksowana i dopuszczona do wyników
z fragmentem tekstu, nie pojawi się w odpowiedzi.

Lista i ekrany są w `visibilityAreas.ts`, teksty w `copy/`. Test pilnuje, że każdy
odsyłacz prowadzi do istniejącego ekranu.

Google pisze, że nie wymaga pliku llms.txt, specjalnych znaczników ani osobnej wersji
tekstu dla AI (10). Plik llms.txt serwis umiał publikować już wcześniej; zostaje, ale nie
rozwijamy go dalej. Decyzją właściciela nie śledzimy też cytowań w ChatGPT i Perplexity.

## Propozycja nazwy

Panel podaje do trzech tytułów i adres zbudowane z frazy głównej. Układ jest jeden:
**fraza główna: co czytelnik dostaje**. Drugą część wybiera zamiar i rodzaj treści,
a pytanie („ile kosztuje…") i instrukcja („jak napisać…") zachowują swoją formę.

- Fraza stoi pierwsza i w mianowniku. Google ucina tytuł od końca, a szablon nie
  próbuje odmieniać cudzych słów, więc nie robi w nich błędów.
- Google nie podaje limitu znaków, tylko ucina tytuł do szerokości ekranu (1).
  Ostrzegamy więc o szerokości samego tytułu; ucięta nazwa serwisu niczego nie zabiera.
- Części w nawiasach kwadratowych uzupełnia autor. Silnik nie zna wniosku tekstu
  i go nie wymyśla.
- Adres to do pięciu znaczących słów frazy, bez polskich znaków i bez daty (18).
  Opublikowanej treści panel nie proponuje nowego adresu.

Test pilnuje, że każda propozycja przechodzi reguły tytułu, H1 i adresu. Propozycja
nie wpływa na ocenę.

## Wyjaśnienia pojęć

Przy każdym polu, kaflu i kolumnie stoi znak „i" (`atoms/TermHelp.tsx`): co to
znaczy i do czego służy. Działa po najechaniu, z klawiatury i po stuknięciu,
a pola formularza czytają wyjaśnienie przez `aria-describedby`. Nowe pojęcie na tych
ekranach dostaje wyjaśnienie razem z etykietą.

## Zapis celu

`content_seo_targets` trzyma frazę, synonimy, etap i zamiar. Najemcę i autora
ustala baza, nie przeglądarka; zapis mają redaktorzy swojego najemcy. Jeśli kod
trafi na produkcję przed migracją, panel działa, a pod polami widać, że cel nie
zostanie zapisany.

## Źródła

1. Google Search Central. [Influencing your title links](https://developers.google.com/search/docs/appearance/title-link).
2. Google Search Central. [Control your snippets](https://developers.google.com/search/docs/appearance/snippet).
3. Yoast. [Content analysis scoring criteria](https://github.com/Yoast/wordpress-seo/tree/trunk/packages/yoastseo/src/scoring/assessments). Progi jako fakty; listy słów są własne.
4. Google Search Central. [Spam policies for Google web search](https://developers.google.com/search/docs/essentials/spam-policies).
5. Aggarwal, Pranjal i in. „GEO: Generative Engine Optimization". KDD 2024. [arXiv:2311.09735](https://arxiv.org/abs/2311.09735).
6. Semrush. [Content optimization for AI search study](https://www.semrush.com/blog/content-optimization-ai-search-study). 2025.
7. Broda, Bartosz i in. „Measuring Readability of Polish Texts". LREC 2014. [PDF](http://www.lrec-conf.org/proceedings/lrec2014/pdf/427_Paper.pdf).
8. Ahrefs. [AI Assistants Prefer to Cite "Fresher" Content](https://ahrefs.com/blog/do-ai-assistants-prefer-to-cite-fresh-content/). 2025.
9. Google Search Central. [Creating helpful, reliable, people-first content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content).
10. Google Search Central. [AI optimization guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide).
11. Google. [Search Analytics: query](https://developers.google.com/webmaster-tools/v1/searchanalytics/query).
12. Google. [Generative AI performance report](https://support.google.com/webmasters/answer/16984139).
13. Google Search Central. [Debugging drops in Google Search traffic](https://developers.google.com/search/docs/monitor-debug/debugging-search-traffic-drops).
14. Advanced Web Ranking. [Organic CTR](https://www.advancedwebranking.com/seo/organic-ctr). Lipiec 2026.
15. Readability Formulas. [The Gunning Fog Index](https://readabilityformulas.com/the-gunnings-fog-index-or-fog-readability-formula/).
16. Waisberg, Daniel, i in. [Search Analytics API update](https://developers.google.com/search/blog/2026/11/search-analytics-api-update). Google Search Central Blog, 16 listopada 2026.
17. Bonett, Douglas G., i Thomas A. Wright. „Sample Size Requirements for Estimating Pearson, Kendall and Spearman Correlations". _Psychometrika_ 65 (2000): 23-28. [doi:10.1007/BF02294183](https://doi.org/10.1007/BF02294183).
18. Google Search Central. [URL structure best practices](https://developers.google.com/search/docs/crawling-indexing/url-structure).
19. Google Search Central. [Link best practices for Google](https://developers.google.com/search/docs/crawling-indexing/links-crawlable).
20. Lindley, Alex. [AI search strategy: 4 layers of brand visibility](https://www.semrush.com/blog/ai-search-strategy/). Semrush Blog, 23 października 2026.
