# Analiza treści: SEO, AEO, GEO, czytelność i zaufanie

Silnik ocenia wpis albo stronę w edytorze (zakładka „Analiza treści" we wpisie,
karta pod SEO na stronie), osobno dla PL i EN. Każda reguła mówi, co zmierzyła,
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
| `lib/analytics/gscPerformance.ts`                   | Okresy, szum a zmiana, oczekiwany CTR, okazje, rywalizacja stron, diagnoza           |
| `lib/analytics/gscPerformance.functions.ts`         | Kwerendy do Google: rola admina i domena najemcy sprawdzane przed wywołaniem         |
| `components/admin/seo/content-analysis/`            | Panel w edytorach                                                                    |
| `components/admin/seo/search-performance/`          | Kafle, okazje i ruchy wspólne z ekranem `/admin/seo/search-console`                  |

Silnik jest czysty: bez sieci, bez Reacta i bez zegara (`now` jest wejściem).
Analizowany jest tylko dokument **aktywnego** edytora (`activeContent`), bo po
zmianie silnika treści w bazie zostaje też stara wersja.

**Nowa reguła:** identyfikator w `types.ts`, wpis w `CHECKS` (grupa, waga, siła
dowodu, źródło), próg w `NORMS`, funkcja w odpowiednim `*Checks.ts`, tekst w obu
słownikach i test na słabym oraz dobrym przykładzie.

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
- FOG-PL i Flesch liczą długość zdań i słów, nie sens. Nazwy instytucji
  podnoszą FOG w tekstach o polityce, więc próg traktuj jako sygnał.
- Analiza języka nie używa modelu: rdzenie są przybliżone, a strona bierna i
  nazwy własne rozpoznawane po wzorcach. Reguły oparte na nich mają niską wagę.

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
- Jedna chwilowa awaria (429, 5xx) jest ponawiana. Sumy są konieczne; raport AI,
  marka i rywalizacja stron mogą się nie udać bez utraty reszty.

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
Pulpit BI (`gscInsights.ts`) używa starszej, wyższej tabeli (18% dla pozycji 1-3)
i może ocenić ten sam CTR surowiej.

## Zapis celu

`content_seo_targets` trzyma frazę, synonimy, etap i zamiar. Najemcę i autora
ustala baza, nie przeglądarka; zapis mają redaktorzy swojego najemcy. Jeśli kod
trafi na produkcję przed migracją, panel działa, a pod polami widać, że cel nie
zostanie zapisany.

## Źródła

1. Google Search Central. [Influencing your title links](https://developers.google.com/search/docs/appearance/title-link).
2. Google Search Central. [Control your snippets](https://developers.google.com/search/docs/appearance/snippet).
3. Yoast. [Content analysis scoring criteria](https://github.com/Yoast/wordpress-seo/tree/trunk/packages/yoastseo/docs/scoring). Progi jako fakty; listy słów są własne.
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
