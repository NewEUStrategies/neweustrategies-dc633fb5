# Audyt widgetów CMS Elementor i CMS Gutenberg

Data: 22-23 grudnia 2026. Gałąź: `claude/gifted-mayer-8a4asp`, [PR 567](https://github.com/NewEUStrategies/neweustrategies-dc633fb5/pull/567).

## 1. Wnioski

Audyt objął 98 widgetów CMS Elementor i 101 typów bloków CMS Gutenberg. Znaleziono 128 usterek: 26 o najwyższym priorytecie (P1), 79 ważnych (P2) i 23 drobne (P3). Naprawiono 124, 3 naprawiono częściowo, a 1 wymaga zmiany w bazie danych.

Najwięcej usterek miało jedną przyczynę: panel opcji i strona publiczna czytały to samo ustawienie w różny sposób i żaden test tego nie porównywał. Redaktor zmieniał opcję, zapisywał stronę i nic się nie działo, albo panel pokazywał inną wartość niż ta, którą widział czytelnik.

Oba edytory mają teraz ten sam lewy panel: bibliotekę widgetów i opcje zaznaczonego elementu w tych samych zakładkach, z tymi samymi polami i nazwami. Zgodności pilnują testy, które przechodzą po całym rejestrze, więc obejmą też nowe widgety.

**Przed wdrożeniem trzeba obejrzeć najważniejsze strony.** Część ustawień kolumn i sekcji była dotąd zapisywana, ale ignorowana. Teraz działają, więc strony, na których redakcja je kiedyś ustawiła, zmienią wygląd (szczegóły w punkcie 7).

## 2. Zakres i metoda

Audyt podzielono na pięć obszarów: rejestry i zależności, działanie widgetów, wspólny panel, działanie bloków, praca w edytorze bloków. Usterka trafiała na listę dopiero z dowodem: testem, który ją odtwarza, albo dokładnym wskazaniem miejsca w kodzie i skutku. Osobny przegląd próbował każdą z nich obalić. Naprawy sprawdzano testami i w przeglądarce, na lokalnej kopii z fikcyjnymi danymi.

Czego audyt nie objął: bazy produkcyjnej, prawdziwego eksportu z WordPressa, czytników ekranu i fizycznych telefonów. W tych obszarach wnioski opierają się na kodzie i na emulacji.

## 3. Skąd wzięły się rozbieżności

Oba edytory powstawały jako osobne silniki. Każdy miał własny spis elementów, własne formularze i własny słownik. Przez to ten sam element nazywał się inaczej, miał inną ikonę, leżał w innej kategorii i miał inne opcje.

Wartość domyślna ustawienia była zapisana w trzech miejscach: w spisie elementów, w panelu i w kodzie strony. Gdy ktoś zmieniał jedno z nich, pozostałe zostawały po staremu. Stąd ponad 40% list wyboru otwierało się puste, przełączniki pokazywały „wyłączone” przy włączonej funkcji, a liczby w polach nie były tymi, których używała strona.

Taki układ sprzyjał szybkiemu dodawaniu nowych widgetów: autor pisał własny edytor i nie musiał uzgadniać go z resztą. Koszt ponosiła redakcja, która uczyła się każdego widgetu od nowa, a błędy wychodziły dopiero na opublikowanej stronie.

## 4. Wspólny panel

### 4.1 Układ

| Element                     | Było                                                                               | Jest                                                                                             |
| --------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Miejsce opcji               | Elementor po lewej, Gutenberg po prawej i częściowo w treści                       | Po lewej w obu edytorach                                                                         |
| Biblioteka                  | Dwa spisy, różne kategorie, nazwy i ikony; opisy tylko w blokach i tylko po polsku | Jedna biblioteka: 11 kategorii, opisy PL i EN, wyszukiwanie bez polskich znaków i w obu językach |
| Zakładki opcji              | W Elementorze Treść, Styl i Zaawansowane, w Gutenbergu jedna lista                 | Treść, Styl i Zaawansowane w obu                                                                 |
| Ustawienia wyglądu          | W Elementorze często w „Treści”, w Gutenbergu w „Stylu”                            | Zawsze w „Stylu”                                                                                 |
| Edycja bloków               | Około 62 bloki edytowane jako formularze w środku tekstu                           | Na stronie widać gotowy blok, opcje są w panelu                                                  |
| Bloki w kolumnach i grupach | Bez panelu opcji                                                                   | Te same opcje co na zewnątrz                                                                     |

Zakładki odpowiadają układowi, który Elementor opisuje dla twórców widgetów: treść, styl i ustawienia zaawansowane wspólne dla wszystkich elementów.[^1] Bibliotekę w lewej części ekranu, z kategoriami i wyszukiwaniem, ma także edytor WordPressa.[^2]

Między tymi wzorcami jest sprzeczność. Elementor przenosi do panelu niemal wszystko. WordPress zaleca, żeby podstawowa obsługa bloku nie wymagała panelu bocznego, bo na telefonie jest ukryty, a na komputerze bywa zwinięty.[^3] Przyjęto rozwiązanie pośrednie: tekst nadal pisze się wprost na stronie, a panel zawiera opcje i rozwija się po wstawieniu elementu.

### 4.2 Pola

Ten sam rodzaj ustawienia ma wszędzie to samo pole. Spójność wewnątrz jednego produktu ogranicza liczbę rzeczy, których użytkownik musi się nauczyć.[^4]

| Ustawienie                                 | Było                                                                    | Jest                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------- | --------------------------------------------------------------- |
| Tak lub nie                                | W 94 z 213 miejsc Elementora lista rozwijana, gdzie indziej pole wyboru | Przełącznik                                                     |
| Obraz                                      | Często samo pole na adres                                               | Podgląd, wgranie pliku i biblioteka mediów                      |
| Link                                       | Zwykłe pole; adres bez `https://` prowadził donikąd                     | Podpowiedzi stron, biblioteka plików, uzupełnianie adresu       |
| Wpis, osoba, wydarzenie, klub, menu, temat | Wpisywanie identyfikatora albo trzy różne okna                          | Jedna wyszukiwarka z klawiaturą i komunikatem o błędzie         |
| Lista pozycji                              | Wszystkie pozycje rozwinięte naraz, często bez zmiany kolejności        | Zwarte wiersze: przeciąganie, strzałki, duplikowanie, miniatury |
| Dane wykresu i mapy                        | Różne w obu edytorach, tabela ucięta przez panel                        | Jedno duże okno arkusza                                         |
| Liczba i rozmiar                           | Pusta albo zmyślona wartość, pole walczące z wpisywaniem                | Wartość, której używa strona, strzałki i swobodne pisanie       |
| Tekst formatowany                          | Surowy HTML w akordeonie, zakładkach i biogramach                       | Edytor z paskiem formatowania                                   |

### 4.3 Klawiatura i dostępność

Każdą czynność przeciągania można wykonać też przyciskiem albo skrótem, a przyciski panelu mają co najmniej 24 na 24 piksele. Oba wymagania pochodzą z WCAG 2.2 (kryteria 2.5.7 i 2.5.8).[^5] Mniejsze są tylko strzałki w polach liczbowych; tę samą zmianę daje wpisanie wartości albo strzałki klawiatury. Pola, przełączniki i listy mają nazwy dla czytnika ekranu, drzewo struktury i zmiana szerokości panelu działają z klawiatury według wzorców WAI-ARIA,[^6] a wyłączony przełącznik jest widoczny także w ciemnym motywie.

Po zmianie kolejności, usunięciu i zamknięciu okna kursor zostaje tam, gdzie był. Skróty cofania, kopiowania i usuwania działają tylko w edytorze, w którym jest kursor.

## 5. Najpoważniejsze usterki (P1)

| Nr   | Usterka                                                                                                          | Jak jest teraz                                                                                                               |
| ---- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| B-01 | Formularz kontaktowy odrzuca zgłoszenia, gdy redaktor ukryje pole albo zdejmie z niego wymagalność               | Serwer przyjmuje zgłoszenie bez pól, które redakcja ukryła lub uznała za nieobowiązkowe. Sprawdzono wszystkie 64 układy pól. |
| B-02 | Wybór eksperta w panelu publikuje jego niepubliczny adres e-mail                                                 | Adres nie jest już kopiowany. Redaktor wpisuje go sam, jeśli ma być widoczny.                                                |
| B-03 | „Nie powtarzaj wpisów” ukrywa wpisy samego widgetu, aż lista staje się pusta                                     | Widget pomija tylko wpisy pokazane wyżej na stronie, nigdy własne.                                                           |
| B-04 | Slider z własnymi slajdami gubi powiązany wpis: brak tytułu, linku, kategorii i autora                           | Wszystkie źródła slajdów idą jedną drogą, a podgląd rysuje ten sam komponent co strona.                                      |
| B-05 | Instrukcje dla redaktora są widoczne dla gości na opublikowanej stronie                                          | Wskazówki dla redaktora widać wyłącznie w edytorze.                                                                          |
| B-06 | Odliczanie ogłasza „Wydarzenie trwa!” wiele dni po jego zakończeniu                                              | Odliczanie rozróżnia trzy stany: przed, w trakcie i po. Doszedł „Tekst po zakończeniu” i ukrywanie po terminie.              |
| B-07 | Widget darowizn podpisuje kwoty inną walutą niż ta, w której je zebrano                                          | Kwoty mają zawsze walutę, w której je zebrano.                                                                               |
| D-01 | Formularz kontaktowy bez pola zgody zapisuje zgodę RODO, której nikt nie wyraził                                 | Zgoda zapisuje się tylko wtedy, gdy osoba zobaczyła pole i je zaznaczyła. To samo dotyczy formularza briefu.                 |
| D-02 | Przypis z ukrytego bloku jest publikowany w sekcji „Przypisy”                                                    | Przypisy z ukrytych bloków nie trafiają na stronę.                                                                           |
| D-03 | Spis treści pokazuje ukryte nagłówki, a pomija nagłówki w kontenerach i H1                                       | Spis treści pomija ukryte nagłówki, a obejmuje nagłówki w kontenerach.                                                       |
| D-04 | Przekształcenie bloku gubi `style`: ukryty blok staje się publiczny                                              | Przekształcony blok zachowuje ukrycie, wyrównanie i odstępy.                                                                 |
| D-05 | Wersja audio artykułu pomija wszystkie akapity i czyta na głos ukryte bloki                                      | Odsłuch czyta akapity, a pomija ukryte bloki.                                                                                |
| D-06 | Wklejka z Google Docs zlewa cały dokument w jeden akapit                                                         | Nagłówki, akapity, listy i tabele wchodzą jako osobne bloki.                                                                 |
| D-07 | Import list z WordPressa 6.1+ niszczy listy                                                                      | Lista wchodzi w całości, z podlistami i numeracją.                                                                           |
| D-08 | Import z WordPress.com gubi osadzone filmy                                                                       | Film, dźwięk i ramka stają się blokiem osadzenia z adresem i podpisem.                                                       |
| D-09 | Import WordPressa: przyciski znikają, a treść spoza komentarzy `wp:` przepada                                    | Przyciski zachowują napis i adres, a tekst spoza bloków zostaje we wpisie.                                                   |
| E-01 | Jedno Ctrl+Z w edytorze wpisu cofa całą sesję pisania, a autozapis utrwala stratę                                | Cofnięcie obejmuje jeden krok pisania, nie całą sesję.                                                                       |
| E-02 | Okno edytora bloków w builderze: Ctrl+Z gubi cały wpisany tekst i uruchamia ciągłą pętlę zapisów                 | Okno ma własną historię zmian. Pętla zapisów zniknęła.                                                                       |
| E-03 | Po przełączeniu z PL na EN Ctrl+Z wstawia do wersji angielskiej polski akapit                                    | Każda wersja językowa ma własną historię.                                                                                    |
| E-04 | Skróty z okna edytora bloków wykonują się też na stronie za oknem: duplikat, wklejenie i usuwanie widgetu        | Skrót działa tylko w tym edytorze, w którym jest kursor.                                                                     |
| E-05 | Znaki & i < oraz twarda spacja w nagłówkach i punktach listy publikują się jako kod, np. „R&amp;D”               | Znaki `&`, `<` i twarda spacja publikują się dosłownie.                                                                      |
| E-06 | Blok ukryty na opublikowanej stronie wycieka do przypisów i spisu treści                                         | Ukryty blok nie wycieka do przypisów ani spisu treści.                                                                       |
| E-07 | Odsłuch artykułu czyta na głos ukryte bloki i pomija wszystkie akapity                                           | Jak D-05.                                                                                                                    |
| E-08 | „Przekształć w…” na ukrytym bloku publikuje jego treść                                                           | Jak D-04.                                                                                                                    |
| E-09 | Klik w blok wewnątrz kontenera nie odznacza poprzedniego: panel i skróty zmieniają niewłaściwy blok              | Zaznaczony jest zawsze jeden, właściwy blok, także w kontenerze.                                                             |
| E-10 | Lista wpisana z klawiatury rozpada się na osobne listy (1., 1., 1.), a „## ” tworzy nagłówek schowany w akapicie | Lista pisana z klawiatury jest jedną listą, a „## ” tworzy prawdziwy nagłówek.                                               |

## 6. Pozostałe ustalenia

- **D-10** (wymaga migracji). Wyszukiwanie czyta tekst w bazie danych. Potrzebna jest nowa funkcja pomijająca ukryte bloki i nazwy techniczne oraz przeliczenie indeksu.
- **D-49** (częściowo). Kategorię wybiera się już z listy zamiast wpisywać adres. Liczenie archiwów powyżej 500 wpisów i kolejność kategorii po angielsku wymagają funkcji w bazie.
- **D-16** (częściowo). Nowe linki wewnętrzne nie dostają `nofollow`. Linki zewnętrzne zapisane wcześniej zachowują ten znacznik, bo nie da się odróżnić świadomego wyboru od automatu.
- **D-25** (częściowo). Kliknięcia trafiają do właściwego artykułu. Dwa widgety „Tekst” na jednej stronie nadal mają powtórzone identyfikatory.

| Nr   | Priorytet | Usterka                                                                                                                           | Stan            |
| ---- | --------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| B-08 | P2        | Domyślny widget Newsletter to link „Zapisz się”, który donikąd nie prowadzi                                                       | naprawione      |
| B-09 | P2        | Domyślne linki formularza logowania „Nie pamiętasz hasła?” i „Załóż konto” prowadzą do nieistniejących stron                      | naprawione      |
| B-10 | P2        | „E-mail odbiorcy (override)” w formularzu kontaktowym nie działa, a identyfikator formularza zmienia się z układem strony         | naprawione      |
| B-11 | P2        | Kanwa pokazuje powtórzone wpisy, których na stronie nie ma, a slider i lista z ocenami nie biorą udziału w „Nie powtarzaj wpisów” | naprawione      |
| B-12 | P2        | Mega menu w układzie showcase gubi kartę wyróżnioną, wpisy kategorii i link „Zobacz”                                              | naprawione      |
| B-13 | P2        | Widget slotu reklamowego ignoruje targetowanie, a wstrzymany slot znika z kanwy bez słowa                                         | naprawione      |
| B-14 | P2        | Rekomendacje dla gości: nagłówek zastępczy z panelu nigdy się nie pokazuje, a lista jest zawsze pusta                             | naprawione      |
| B-15 | P2        | Lista wydarzeń: trwające wydarzenie trafia do minionych, a dzisiejsze ma etykietę „Już jutro”                                     | naprawione      |
| B-16 | P2        | Prelegenci z wydarzenia: lista ucięta do 24 osób bez możliwości zmiany                                                            | naprawione      |
| B-17 | P2        | „Konkretne wpisy” tracą kolejność ustaloną przez redakcję, a „Losowo” tasuje tylko pierwsze wpisy                                 | naprawione      |
| B-18 | P2        | Podgląd i licznik w panelu listy wpisów pokazują co innego niż strona                                                             | naprawione      |
| B-19 | P2        | Usunięta lub przemianowana kategoria: panel pokazuje „Wszystkie”, a strona nie ma żadnych wpisów                                  | naprawione      |
| B-20 | P2        | Slider: sortowanie „Tytuł A→Z” układa wpisy od Z do A                                                                             | naprawione      |
| B-21 | P2        | Lista z ocenami: dwa egzemplarze na stronie nadpisują sobie kolory, a schemat „jasny” nie działa                                  | naprawione      |
| B-22 | P2        | Lista z ocenami: data wpisana po polsku daje „Invalid Date” albo zły dzień                                                        | naprawione      |
| B-23 | P2        | Newsletter: tytuł, tekst przycisku i część pól panelu nie mają wpływu na formularz                                                | naprawione      |
| B-24 | P2        | Darowizny: pola panelu bez efektu w części wariantów i nieprawdziwa podpowiedź o zrzutka.pl                                       | naprawione      |
| B-25 | P2        | Przycisk wyszukiwarki: tryb, nagłówek i rozmiar tekstu bez efektu, wysokość i promień po cichu obcinane                           | naprawione      |
| B-26 | P2        | Formularz wyszukiwania na stronie angielskiej otwiera polską wyszukiwarkę                                                         | naprawione      |
| B-27 | P2        | Odliczanie do wydarzenia w szkicu każe w kanwie wybrać wydarzenie, które już wybrano                                              | naprawione      |
| B-28 | P2        | Błąd bazy wygląda jak brak treści, w kanwie i na stronie                                                                          | naprawione      |
| B-29 | P2        | Część widgetów znika z kanwy bez podpowiedzi, czego brakuje                                                                       | naprawione      |
| B-30 | P2        | Ponad 40% list wyboru w panelu jest pustych na domyślnej treści widgetu                                                           | naprawione      |
| B-31 | P2        | Wyczyszczone pole liczbowe daje wartość 1 zamiast domyślnej                                                                       | naprawione      |
| B-32 | P2        | Karuzela: 7 z 10 wariantów wygląda identycznie, a kolumny i numeracja nie działają                                                | naprawione      |
| B-33 | P2        | Karuzela: nie da się wpisać czasu autoodtwarzania z klawiatury                                                                    | naprawione      |
| B-34 | P2        | Menu konta: adresy logowania i rejestracji z panelu nie działają przy domyślnych pozycjach                                        | naprawione      |
| B-35 | P2        | Wybór wydarzenia: tylko 100 najnowszych i bez wyszukiwania, starsze lub usunięte daje puste pole                                  | naprawione      |
| B-36 | P3        | Potwierdzenie zakupu: sprzeczne komunikaty o dostępie                                                                             | naprawione      |
| B-37 | P3        | Dwa formularze tego samego typu na stronie mają te same identyfikatory pól                                                        | naprawione      |
| B-38 | P3        | Wykres: „Legenda”, „Etykiety wartości”, „Siatka” i „Kolory serii” nie działają w wielu rodzajach                                  | naprawione      |
| B-39 | P3        | Kategorie i tagi: same etykiety bez linków, kolejności i limitu                                                                   | naprawione      |
| B-40 | P3        | Pojedyncze ustawienia bez efektu: separator paska wiadomości, podcasty, media autora, „Start” w okruszkach                        | naprawione      |
| B-41 | P3        | Domyślny nagłówek nowej instalacji ma w pasku pełny formularz newslettera zamiast linku                                           | naprawione      |
| B-42 | P3        | Błędna odmiana liczebników: „1 prelegentów”, „1 wpisów”                                                                           | naprawione      |
| B-43 | P3        | Wpis przeniesiony do kosza nadal widać w kanwie w sliderze, pasku wiadomości, „Na czasie” i liście z ocenami                      | naprawione      |
| D-10 | P2        | Wyszukiwarka znajduje wpisy po treści ukrytych bloków i po nazwach technicznych                                                   | wymaga migracji |
| D-11 | P2        | Pozostałe ciche straty przy imporcie WordPressa i wklejce z sieci                                                                 | naprawione      |
| D-12 | P2        | Widok kodu obiecuje odtworzenie treści, a 90 ze 101 typów bloków przepada                                                         | naprawione      |
| D-13 | P2        | Przekształcenia bloków tracą treść i publikują surowe `[fn]`                                                                      | naprawione      |
| D-14 | P2        | Kolor tekstu, zakreślacz i wyrównanie akapitu oraz nagłówka widać tylko w edytorze                                                | naprawione      |
| D-15 | P2        | Przełącznik „W spisie treści” nic nie robi, a przycisk H1 publikuje H2                                                            | naprawione      |
| D-16 | P2        | Każdy link wstawiony w edytorze, także wewnętrzny, dostaje `nofollow`                                                             | częściowo       |
| D-17 | P2        | Adres wpisany bez `https://` daje martwy link albo element znika                                                                  | naprawione      |
| D-18 | P2        | Pasek ogólny widgetu: wyrównanie, szerokość, odstęp, tło i kotwica nie działają na stronie                                        | naprawione      |
| D-19 | P2        | Bloki w kolumnach, grupach i siatkach nie mają panelu ustawień                                                                    | naprawione      |
| D-20 | P2        | Okładka: pole adresu znika po pierwszym znaku, brak nakładki i wysokości                                                          | naprawione      |
| D-21 | P2        | Siatka ma zawsze 3 kolumny                                                                                                        | naprawione      |
| D-22 | P2        | Hero i hero wideo nie są wyśrodkowane w pionie                                                                                    | naprawione      |
| D-23 | P2        | Baner obrazkowy obcina na telefonie przycisk i tytuł                                                                              | naprawione      |
| D-24 | P2        | Wyrównanie „Szerokie” zwęża blok, a „Pełna szerokość” zwykle nic nie zmienia                                                      | naprawione      |
| D-25 | P2        | Dwa dokumenty na stronie: kliknięcie przypisu i spisu treści prowadzi do pierwszego artykułu                                      | częściowo       |
| D-26 | P2        | W doczytanym następnym wpisie i w podglądzie znikają bloki zależne od wpisu                                                       | naprawione      |
| D-27 | P2        | Bloki z danymi w kolumnach i grupach nie mają treści w HTML-u z serwera                                                           | naprawione      |
| D-28 | P2        | „O autorze” z wybranym autorem pokazuje najpierw autora wpisu                                                                     | naprawione      |
| D-29 | P2        | „Licznik wyświetleń wpisu” zawsze pokazuje „0 wyświetleń”                                                                         | naprawione      |
| D-30 | P2        | Martwe opcje bloków dynamicznych                                                                                                  | naprawione      |
| D-31 | P2        | „Podział strony” i „Więcej” nie mają żadnego działania                                                                            | naprawione      |
| D-32 | P2        | Pola liczbowe zmieniają wpisywaną liczbę                                                                                          | naprawione      |
| D-33 | P2        | Blok „Zaloguj / Wyloguj” domyślnie prowadzi do strony 404                                                                         | naprawione      |
| D-34 | P2        | Formularze kont: domyślne linki wracają na tę samą stronę, „Zapamiętaj mnie” nic nie robi                                         | naprawione      |
| D-35 | P2        | Recenzja bez kryteriów publikuje ocenę „0.0 / 10”                                                                                 | naprawione      |
| D-36 | P2        | Przykładowe wartości nowych bloków trafiają na stronę, także angielską                                                            | naprawione      |
| D-37 | P2        | Tekst między „<” a „>” znika z opisów                                                                                             | naprawione      |
| D-38 | P2        | Treść zamkniętych sekcji akordeonu i FAQ nie istnieje w HTML-u strony                                                             | naprawione      |
| D-39 | P2        | Podziały wierszy giną w kilkunastu polach, a „markdown” w akordeonie nie działa                                                   | naprawione      |
| D-40 | P2        | Karuzela: niewidoczne slajdy są w kolejności Tab i nie ma przycisku pauzy                                                         | naprawione      |
| D-41 | P2        | Porównywarka zdjęć blokuje przewijanie strony na telefonie                                                                        | naprawione      |
| D-42 | P3        | Polecany produkt: pusty szary kwadrat bez zdjęcia, bez tytułu znika cała karta                                                    | naprawione      |
| D-43 | P3        | Wariant „Split” formularzy konta wygląda tak samo jak „Karta”                                                                     | naprawione      |
| D-44 | P3        | Przycisk „Zaokrąglenie” obrazka pokazuje odwrotny stan                                                                            | naprawione      |
| D-45 | P3        | Wyrównanie i marginesy z panelu nie działają dla części bloków i w kontenerach                                                    | naprawione      |
| D-46 | P3        | Dwa takie same formularze na stronie mają powtórzone identyfikatory pól                                                           | naprawione      |
| D-47 | P3        | Uszkodzony blok w kontenerze usuwa cały kontener, a brak `data` wywraca artykuł                                                   | naprawione      |
| D-48 | P3        | Kilkanaście pól adresów omija `safeUrl` i przepuszcza `data:` oraz `vbscript:`                                                    | naprawione      |
| D-49 | P3        | Ukryte limity i kolejność bloków z danymi                                                                                         | częściowo       |
| D-50 | P3        | Polskie i angielskie napisy wpisane na sztywno                                                                                    | naprawione      |
| D-51 | P3        | Hero i hero wideo dodają drugi nagłówek H1 na stronie                                                                             | naprawione      |
| D-52 | P3        | „Etykiety wartości” nie działają na domyślnym wykresie i edytor nie mówi dlaczego                                                 | naprawione      |
| E-11 | P2        | Bloku w kontenerze nie da się ustawić w panelu: przycisk w kolumnie nie ma gdzie dostać linku, a blok HTML treści                 | naprawione      |
| E-12 | P2        | Przekształcenia po cichu gubią autora cytatu, linki, pogrubienia i podział na akapity                                             | naprawione      |
| E-13 | P2        | Pasek ustawień 96 typów bloków: szerokość, odstęp, tło i kotwica nic nie robią                                                    | naprawione      |
| E-14 | P2        | Pasek nagłówka: wyrównanie i „w spisie treści” nie działają, a H1 wypada ze spisu                                                 | naprawione      |
| E-15 | P2        | Kanwa nie pokazuje ukrycia, wyrównania ani marginesów; dla 5 typów wyrównanie nie działa też na stronie                           | naprawione      |
| E-16 | P2        | Wklejenie kilku akapitów do akapitu ignoruje karetkę i zaznaczenie                                                                | naprawione      |
| E-17 | P2        | Skopiowane bloki wklejone w nagłówku giną częściowo i bez komunikatu                                                              | naprawione      |
| E-18 | P2        | Blok listy: Enter nie dzieli punktu, pusta pozycja nie kończy listy, a Tab więzi klawiaturę                                       | naprawione      |
| E-19 | P2        | Backspace na początku nagłówka pod pustym akapitem zamienia nagłówek w zwykły tekst                                               | naprawione      |
| E-20 | P2        | Panel wstawiania bloku: fokus ginie, Escape i klik obok go nie zamykają, kilka paneli może być otwartych naraz                    | naprawione      |
| E-21 | P2        | Wyszukiwarka bloków nie znajduje nazw bez polskich znaków ani w drugim języku, a Enter bywa wstawia inny blok                     | naprawione      |
| E-22 | P2        | Pisanie w polach panelu zapełnia historię cofania: jeden znak to jeden krok                                                       | naprawione      |
| E-23 | P2        | Skróty edytora bloków działają podczas pisania w innych polach wpisu, np. w tytule                                                | naprawione      |
| E-24 | P2        | Zaznaczenie bloków przechodzi między PL i EN: wklejenie lub Delete w EN niszczy tłumaczenie                                       | naprawione      |
| E-25 | P2        | Escape w oknie edytora treści zamyka całe okno zamiast menu lub zaznaczenia                                                       | naprawione      |
| E-26 | P2        | Usunięcie lub edycja przypisu pod kanwą kasuje historię cofania                                                                   | naprawione      |
| E-27 | P2        | Pola panelu i treści bloków nie mają nazw dla czytnika ekranu                                                                     | naprawione      |
| E-28 | P2        | Przenoszenie i akcje na blokach są bez myszy niewidoczne, nieme albo niedostępne                                                  | naprawione      |
| E-29 | P2        | Pisanie zwalnia wraz z długością wpisu, bo każdy znak przerysowuje wszystkie bloki                                                | naprawione      |
| E-30 | P3        | Zaznaczanie bloków: Delete na jednym bloku nic nie robi, a prawy przycisk gubi zaznaczenie wielu                                  | naprawione      |
| E-31 | P3        | Polskie teksty w angielskim interfejsie edytora bloków                                                                            | naprawione      |
| E-32 | P3        | Okno edytora treści w builderze zawsze otwiera wersję polską                                                                      | naprawione      |
| E-33 | P3        | Widok kodu gubi ukrycie, wyrównanie i marginesy oraz podwaja znacznik <p>                                                         | naprawione      |

### Usterki znalezione w trakcie przebudowy

Poza listą naprawiono między innymi:

- Tekst edytowany wprost na stronie w CMS Elementor miał zawsze 12 pikseli, niezależnie od ustawionego rozmiaru.
- Po zaznaczeniu widgetu strona w edytorze połykała następne kliknięcie i każde upuszczenie elementu.
- Animacja, własny CSS, identyfikator i tło po najechaniu w sekcji oraz odstępy i wyrównanie kolumny zapisywały się bez skutku.
- W listach wgrany plik mógł trafić do sąsiedniej pozycji, a dwukrotne kliknięcie strzałki cofało ruch.
- Przypisy w widgecie „Zakładki” nigdy się nie rozwijały, a treść zamkniętych odpowiedzi nie istniała w kodzie strony.
- Formularz rejestracji pokazywał w panelu inne pola niż strona, bo część z nich bierze z ustawień całego serwisu.
- Kilkadziesiąt pól pokazywało w panelu inną wartość domyślną niż ta, której używa strona.
- Panel mieszał polski z angielskim i używał języka programistów. Ponad 1800 nieużywanych tekstów usunięto.

## 7. Do decyzji i do sprawdzenia

**Obejrzeć przed wdrożeniem.** Zaczną działać ustawienia, które wcześniej były ignorowane: odstępy, wyrównanie, animacja i identyfikator kolumny; animacja, własny CSS i tło po najechaniu sekcji; zaokrąglenie i cień bez ramki; położenie widgetu w kolumnie. Zmieni się wygląd tylko tych stron, na których ktoś je ustawił.

**Sprawdzić dane osobowe.** Karty autorów i członków zespołu zapisane przed naprawą B-02 mogą nadal zawierać prywatny adres e-mail. Trzeba je przejrzeć ręcznie, bo program nie odróżni adresu wpisanego celowo od skopiowanego.

**Wymaga osobnej migracji bazy.** Wyszukiwarka wpisów (D-10), archiwa powyżej 500 wpisów (D-49) oraz wyzwalacz, który przy pustym imieniu w formularzu kontaktowym czyści nazwisko w CRM. To ostatnie serwer na razie naprawia po zapisie.

**Decyzje właściciela.**

- Slot reklamowy wstawiony jako widget słucha teraz targetowania kampanii. Zespół reklam powinien o tym wiedzieć.
- Odsłuch działa we wpisie. Na zwykłych stronach i z własnym tekstem nadal nie działa dla czytelników.
- Mapa z pustym adresem pokazuje Warszawę.
- Po wydarzeniu przycisk karty prowadzi do strony wydarzenia i pomija własny napis oraz adres.
- Kreator nie ogranicza głębokości zagnieżdżania bloków.
- Ocena wpisu gwiazdkami zapisuje się tylko w przeglądarce czytelnika.

**Znane ograniczenia.** Import WordPressa pomija skróty galerii i motywu Foxiz oraz układ kolumn. Komórki w edytorze tabeli nie mają nazw dla czytnika ekranu. Kreator newslettera i edytor menu nadal mają własne okna wyboru, bo nie należą do widgetów.

## 8. Ochrona przed nawrotem

Testy przechodzą po całych rejestrach, więc nowy widget jest sprawdzany od razu po dodaniu:

- każda opcja panelu zmienia stronę, a wartość pokazana w pustym polu jest tą, której używa strona,
- ten sam element ma w obu edytorach tę samą nazwę, ikonę, kategorię, opis i zakładki opcji,
- ustawienia kontenerów docierają do strony,
- wskazówki dla redaktora i przykładowe dane nie trafiają do czytelników,
- każde pole ma nazwę, a każdy tekst wersję polską i angielską.

## 9. Weryfikacja

_Uzupełnione po końcowym przebiegu._

[^1]: Elementor, „Elementor Tabs”, _Elementor Developers_, dostęp 23 grudnia 2026, <https://developers.elementor.com/docs/editor/elementor-tabs/>.

[^2]: WordPress, „Work with Blocks”, _Documentation_, dostęp 23 grudnia 2026, <https://wordpress.org/documentation/article/work-with-blocks/>.

[^3]: WordPress, „Block Design”, _Block Editor Handbook_, dostęp 23 grudnia 2026, <https://developer.wordpress.org/block-editor/how-to-guides/designers/block-design/>.

[^4]: Nielsen Norman Group, „Maintain Consistency and Adhere to Standards (Usability Heuristic #4)”, dostęp 23 grudnia 2026, <https://www.nngroup.com/articles/consistency-and-standards/>.

[^5]: World Wide Web Consortium, _Web Content Accessibility Guidelines (WCAG) 2.2_, dostęp 23 grudnia 2026, <https://www.w3.org/TR/WCAG22/>; W3C Web Accessibility Initiative, „Understanding Success Criterion 2.5.8: Target Size (Minimum)”, dostęp 23 grudnia 2026, <https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html>.

[^6]: World Wide Web Consortium, _WAI-ARIA Authoring Practices 1.2_, W3C Working Group Note, 29 listopada 2021, <https://www.w3.org/TR/2021/NOTE-wai-aria-practices-1.2-20211129/>.
