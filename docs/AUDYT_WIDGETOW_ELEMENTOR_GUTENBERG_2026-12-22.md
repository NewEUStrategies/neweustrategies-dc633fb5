# Audyt widgetów CMS Elementor i CMS Gutenberg

Data: 22-24 grudnia 2026. Gałąź: `claude/gifted-mayer-8a4asp`, [PR 567](https://github.com/NewEUStrategies/neweustrategies-dc633fb5/pull/567).

## 1. Wnioski

Audyt objął 98 widgetów CMS Elementor i 101 typów bloków CMS Gutenberg. Znaleziono 185 usterek: 34 o najwyższym priorytecie (P1), 116 ważnych (P2) i 35 drobnych (P3). Naprawiono 183 z nich, a 2 naprawiono częściowo. Dwie poprawki dotyczą wyszukiwarki i zaczną działać po wdrożeniu jednej migracji bazy.

Najwięcej usterek miało jedną przyczynę: panel opcji i strona publiczna czytały to samo ustawienie w różny sposób i żaden test tego nie porównywał. Redaktor zmieniał opcję, zapisywał stronę i nic się nie działo, albo panel pokazywał inną wartość niż ta, którą widział czytelnik.

Oba edytory mają teraz ten sam lewy panel: bibliotekę widgetów i opcje zaznaczonego elementu w tych samych zakładkach, z tymi samymi polami i nazwami. Zgodności pilnują testy, które przechodzą po całym rejestrze, więc obejmą też nowe widgety. W całej platformie przyciski i etykiety mają teraz domyślnie zaokrąglenie 6 pikseli, a pole i przycisk obok niego tę samą wysokość.

**Przed wdrożeniem trzeba obejrzeć najważniejsze strony.** Część ustawień kolumn i sekcji była dotąd zapisywana, ale ignorowana. Teraz działają, więc strony, na których redakcja je kiedyś ustawiła, zmienią wygląd (szczegóły w punkcie 7).

## 2. Zakres i metoda

Audyt podzielono na sześć obszarów: rejestry i zależności (A), działanie widgetów (B), wspólny panel (C), działanie bloków (D), praca w edytorze bloków (E) oraz wygląd w przeglądarce (F). Ustalenia z obszarów A i C weszły do przebudowy panelu, więc w tabelach są tylko numery B, D, E i F. Usterka trafiała na listę dopiero z dowodem: testem, który ją odtwarza, albo dokładnym wskazaniem miejsca w kodzie i skutku. Osobny przegląd próbował każdą z nich obalić. W obszarze F każdą opcję wyglądu narysowano w przeglądarce z inną wartością i sprawdzono, czy strona się zmieniła: 2026 opcji na 12 218 zrzutach ekranu. Naprawy sprawdzano testami i w przeglądarce, na lokalnej kopii z fikcyjnymi danymi.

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
| Nazwy ustawień              | To samo pole miało dwie nazwy, np. „Podtytuł” i „Opis”                             | Te same nazwy, także w zakładkach sekcji                                                         |
| Edycja bloków               | Około 62 bloki edytowane jako formularze w środku tekstu                           | Na stronie widać gotowy blok, opcje są w panelu                                                  |
| Bloki w kolumnach i grupach | Bez panelu opcji                                                                   | Te same opcje co na zewnątrz                                                                     |
| Tekst na kanwie             | Mały krój panelu, dłuższe teksty ucięte                                            | Krój, rozmiar i odstępy ze strony, cały tekst                                                    |
| Pola w „Stylu”              | Wszystkie wspólne pola przy każdym widgecie, także bez skutku                      | Tylko te, które zmieniają wybrany element                                                        |
| Podgląd telefonu i tabletu  | Zwężony układ z komputera                                                          | Układ, który strona ma na tym urządzeniu                                                         |

Zakładki odpowiadają układowi, który Elementor opisuje dla twórców widgetów: treść, styl i ustawienia zaawansowane wspólne dla wszystkich elementów.[^1] Bibliotekę w lewej części ekranu, z kategoriami i wyszukiwaniem, ma także edytor WordPressa.[^2]

Między tymi wzorcami jest sprzeczność. Elementor przenosi do panelu niemal wszystko. WordPress zaleca, żeby podstawowa obsługa bloku nie wymagała panelu bocznego, bo na telefonie jest ukryty, a na komputerze bywa zwinięty.[^3] Przyjęto rozwiązanie pośrednie: tekst nadal pisze się wprost na stronie, a panel zawiera opcje i rozwija się po wstawieniu elementu.

### 4.2 Pola

Ten sam rodzaj ustawienia ma wszędzie to samo pole. Spójność wewnątrz jednego produktu ogranicza liczbę rzeczy, których użytkownik musi się nauczyć.[^4]

| Ustawienie                                 | Było                                                                              | Jest                                                             |
| ------------------------------------------ | --------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Tak lub nie                                | W 94 z 213 miejsc Elementora lista rozwijana, gdzie indziej pole wyboru           | Przełącznik                                                      |
| Obraz                                      | Często samo pole na adres                                                         | Podgląd, wgranie pliku i biblioteka mediów                       |
| Link                                       | Zwykłe pole; adres bez `https://` prowadził donikąd                               | Podpowiedzi stron, biblioteka plików, uzupełnianie adresu        |
| Wpis, osoba, wydarzenie, klub, menu, temat | Wpisywanie identyfikatora albo trzy różne okna                                    | Jedna wyszukiwarka z klawiaturą i komunikatem o błędzie          |
| Lista pozycji                              | Wszystkie pozycje rozwinięte naraz, często bez zmiany kolejności                  | Zwarte wiersze: przeciąganie, strzałki, duplikowanie, miniatury  |
| Dane wykresu i mapy                        | Różne w obu edytorach, tabela ucięta przez panel                                  | Jedno duże okno arkusza                                          |
| Liczba i rozmiar                           | Pusta albo zmyślona wartość, pole walczące z wpisywaniem                          | Wartość, której używa strona, strzałki i swobodne pisanie        |
| Tekst formatowany                          | Surowy HTML w akordeonie, zakładkach i biogramach                                 | Edytor z paskiem formatowania                                    |
| Wysokość i kształt                         | Pola 28-40 pikseli, przyciski 28-44, zaokrąglenie 4, 5 lub 6 pikseli albo pigułka | Pole i przycisk obok niego równe, przyciski i etykiety 6 pikseli |

### 4.3 Klawiatura i dostępność

Każdą czynność przeciągania można wykonać też przyciskiem albo skrótem, a przyciski panelu mają co najmniej 24 na 24 piksele. Oba wymagania pochodzą z WCAG 2.2 (kryteria 2.5.7 i 2.5.8).[^5] Mniejsze są tylko strzałki w polach liczbowych; tę samą zmianę daje wpisanie wartości albo strzałki klawiatury. Pola, przełączniki i listy mają nazwy dla czytnika ekranu, drzewo struktury i zmiana szerokości panelu działają z klawiatury według wzorców WAI-ARIA,[^6] a wyłączony przełącznik jest widoczny także w ciemnym motywie.

Po zmianie kolejności, usunięciu i zamknięciu okna kursor zostaje tam, gdzie był. Skróty cofania, kopiowania i usuwania działają tylko w edytorze, w którym jest kursor.

## 5. Najpoważniejsze usterki (P1)

| Nr   | Usterka                                                                                                                               | Jak jest teraz                                                                                                               |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| B-01 | Formularz kontaktowy odrzuca zgłoszenia, gdy redaktor ukryje pole albo zdejmie z niego wymagalność                                    | Serwer przyjmuje zgłoszenie bez pól, które redakcja ukryła lub uznała za nieobowiązkowe. Sprawdzono wszystkie 64 układy pól. |
| B-02 | Wybór eksperta w panelu publikuje jego niepubliczny adres e-mail                                                                      | Adres nie jest już kopiowany. Redaktor wpisuje go sam, jeśli ma być widoczny.                                                |
| B-03 | „Nie powtarzaj wpisów” ukrywa wpisy samego widgetu, aż lista staje się pusta                                                          | Widget pomija tylko wpisy pokazane wyżej na stronie, nigdy własne.                                                           |
| B-04 | Slider z własnymi slajdami gubi powiązany wpis: brak tytułu, linku, kategorii i autora                                                | Wszystkie źródła slajdów idą jedną drogą, a podgląd rysuje ten sam komponent co strona.                                      |
| B-05 | Instrukcje dla redaktora są widoczne dla gości na opublikowanej stronie                                                               | Wskazówki dla redaktora widać wyłącznie w edytorze.                                                                          |
| B-06 | Odliczanie ogłasza „Wydarzenie trwa!” wiele dni po jego zakończeniu                                                                   | Odliczanie rozróżnia trzy stany: przed, w trakcie i po. Doszedł „Tekst po zakończeniu” i ukrywanie po terminie.              |
| B-07 | Widget darowizn podpisuje kwoty inną walutą niż ta, w której je zebrano                                                               | Kwoty mają zawsze walutę, w której je zebrano.                                                                               |
| D-01 | Formularz kontaktowy bez pola zgody zapisuje zgodę RODO, której nikt nie wyraził                                                      | Zgoda zapisuje się tylko wtedy, gdy osoba zobaczyła pole i je zaznaczyła. To samo dotyczy formularza briefu.                 |
| D-02 | Przypis z ukrytego bloku jest publikowany w sekcji „Przypisy”                                                                         | Przypisy z ukrytych bloków nie trafiają na stronę.                                                                           |
| D-03 | Spis treści pokazuje ukryte nagłówki, a pomija nagłówki w kontenerach i H1                                                            | Spis treści pomija ukryte nagłówki, a obejmuje nagłówki w kontenerach.                                                       |
| D-04 | Przekształcenie bloku gubi `style`: ukryty blok staje się publiczny                                                                   | Przekształcony blok zachowuje ukrycie, wyrównanie i odstępy.                                                                 |
| D-05 | Wersja audio artykułu pomija wszystkie akapity i czyta na głos ukryte bloki                                                           | Odsłuch czyta akapity, a pomija ukryte bloki.                                                                                |
| D-06 | Wklejka z Google Docs zlewa cały dokument w jeden akapit                                                                              | Nagłówki, akapity, listy i tabele wchodzą jako osobne bloki.                                                                 |
| D-07 | Import list z WordPressa 6.1+ niszczy listy                                                                                           | Lista wchodzi w całości, z podlistami i numeracją.                                                                           |
| D-08 | Import z WordPress.com gubi osadzone filmy                                                                                            | Film, dźwięk i ramka stają się blokiem osadzenia z adresem i podpisem.                                                       |
| D-09 | Import WordPressa: przyciski znikają, a treść spoza komentarzy `wp:` przepada                                                         | Przyciski zachowują napis i adres, a tekst spoza bloków zostaje we wpisie.                                                   |
| E-01 | Jedno Ctrl+Z w edytorze wpisu cofa całą sesję pisania, a autozapis utrwala stratę                                                     | Cofnięcie obejmuje jeden krok pisania, nie całą sesję.                                                                       |
| E-02 | Okno edytora bloków w builderze: Ctrl+Z gubi cały wpisany tekst i uruchamia ciągłą pętlę zapisów                                      | Okno ma własną historię zmian. Pętla zapisów zniknęła.                                                                       |
| E-03 | Po przełączeniu z PL na EN Ctrl+Z wstawia do wersji angielskiej polski akapit                                                         | Każda wersja językowa ma własną historię.                                                                                    |
| E-04 | Skróty z okna edytora bloków wykonują się też na stronie za oknem: duplikat, wklejenie i usuwanie widgetu                             | Skrót działa tylko w tym edytorze, w którym jest kursor.                                                                     |
| E-05 | Znaki & i < oraz twarda spacja w nagłówkach i punktach listy publikują się jako kod, np. „R&amp;D”                                    | Znaki `&`, `<` i twarda spacja publikują się dosłownie.                                                                      |
| E-06 | Blok ukryty na opublikowanej stronie wycieka do przypisów i spisu treści                                                              | Ukryty blok nie wycieka do przypisów ani spisu treści.                                                                       |
| E-07 | Odsłuch artykułu czyta na głos ukryte bloki i pomija wszystkie akapity                                                                | Jak D-05.                                                                                                                    |
| E-08 | „Przekształć w…” na ukrytym bloku publikuje jego treść                                                                                | Jak D-04.                                                                                                                    |
| E-09 | Klik w blok wewnątrz kontenera nie odznacza poprzedniego: panel i skróty zmieniają niewłaściwy blok                                   | Zaznaczony jest zawsze jeden, właściwy blok, także w kontenerze.                                                             |
| E-10 | Lista wpisana z klawiatury rozpada się na osobne listy (1., 1., 1.), a „## ” tworzy nagłówek schowany w akapicie                      | Lista pisana z klawiatury jest jedną listą, a „## ” tworzy prawdziwy nagłówek.                                               |
| E-34 | Cytat, ramka i tekst wstępnie sformatowany ucinają na kanwie tekst dłuższy niż jeden lub dwa wiersze                                  | Pole rośnie razem z tekstem, więc widać całość.                                                                              |
| F-01 | Galeria, mapa i okładka wpisu bez wybranego wyrównania są na stronie niewidoczne, a film i osadzona strona mają 150 pikseli wysokości | Zajmują całą szerokość kolumny i mają wybraną wysokość.                                                                      |
| F-02 | Artykuł z CMS Elementor używa na komputerze ustawień dla tabletu albo telefonu                                                        | O urządzeniu decyduje szerokość okna, a nie szerokość kolumny tekstu.                                                        |
| F-03 | Napis na przycisku odliczania i karty promocyjnej ma we wpisie kolor tła przycisku, więc go nie widać                                 | Napis ma kolor przewidziany dla przycisku. Test sprawdza każdy odnośnik z własnym tłem.                                      |
| F-04 | Sekcja rozciągnięta na całe okno przesuwa się we wpisie w lewo i chowa pierwszą kolumnę                                               | Sięga obu krawędzi okna. Obok panelu bocznego zostaje w kolumnie.                                                            |
| F-05 | Podgląd telefonu i tabletu w CMS Elementor rysuje układ z komputera                                                                   | Podgląd bierze reguły strony dla wybranej szerokości. Przed zmianą inaczej wyglądały 33 z 68 widgetów.                       |
| F-06 | Mapy, filmu i osadzonej strony nie da się zaznaczyć kliknięciem na kanwie                                                             | Kliknięcie zaznacza widget, a przeciąganie działa jak w pozostałych.                                                         |
| F-07 | Nagłówki we wpisach z CMS Gutenberg wyglądają jak zwykły tekst, gdy w kolorach globalnych nie zapisano ich rozmiaru                   | Biorą rozmiar z „Rozmiarów czcionek”. Zapisany rozmiar nadal ma pierwszeństwo.                                               |

## 6. Pozostałe ustalenia

- **D-10** (naprawione po wdrożeniu bazy). Wyszukiwarka czyta tekst w bazie danych. Migracja z tego PR pomija ukryte bloki, nazwy techniczne, ustawienia i adresy oraz przelicza zapisany indeks. Do wdrożenia migracji wyszukiwarka działa po staremu.
- **F-37** (naprawione po wdrożeniu bazy). Ta sama migracja: w indeksie zostaje tylko treść edytora, z którego strona korzysta.
- **D-16** (częściowo). Nowe linki wewnętrzne nie dostają `nofollow`. Linki zewnętrzne zapisane wcześniej zachowują ten znacznik, bo nie da się odróżnić świadomego wyboru od automatu.
- **D-54** (częściowo). Nowe odnośniki przyjmują wygląd z ustawienia „Linki”. Zapisane wcześniej zachowują podkreślenie, żeby opublikowane strony nie zmieniły się same.

| Nr   | Priorytet | Usterka                                                                                                                           | Stan                         |
| ---- | --------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| B-08 | P2        | Domyślny widget Newsletter to link „Zapisz się”, który donikąd nie prowadzi                                                       | naprawione                   |
| B-09 | P2        | Domyślne linki formularza logowania „Nie pamiętasz hasła?” i „Załóż konto” prowadzą do nieistniejących stron                      | naprawione                   |
| B-10 | P2        | „E-mail odbiorcy (override)” w formularzu kontaktowym nie działa, a identyfikator formularza zmienia się z układem strony         | naprawione                   |
| B-11 | P2        | Kanwa pokazuje powtórzone wpisy, których na stronie nie ma, a slider i lista z ocenami nie biorą udziału w „Nie powtarzaj wpisów” | naprawione                   |
| B-12 | P2        | Mega menu w układzie showcase gubi kartę wyróżnioną, wpisy kategorii i link „Zobacz”                                              | naprawione                   |
| B-13 | P2        | Widget slotu reklamowego ignoruje targetowanie, a wstrzymany slot znika z kanwy bez słowa                                         | naprawione                   |
| B-14 | P2        | Rekomendacje dla gości: nagłówek zastępczy z panelu nigdy się nie pokazuje, a lista jest zawsze pusta                             | naprawione                   |
| B-15 | P2        | Lista wydarzeń: trwające wydarzenie trafia do minionych, a dzisiejsze ma etykietę „Już jutro”                                     | naprawione                   |
| B-16 | P2        | Prelegenci z wydarzenia: lista ucięta do 24 osób bez możliwości zmiany                                                            | naprawione                   |
| B-17 | P2        | „Konkretne wpisy” tracą kolejność ustaloną przez redakcję, a „Losowo” tasuje tylko pierwsze wpisy                                 | naprawione                   |
| B-18 | P2        | Podgląd i licznik w panelu listy wpisów pokazują co innego niż strona                                                             | naprawione                   |
| B-19 | P2        | Usunięta lub przemianowana kategoria: panel pokazuje „Wszystkie”, a strona nie ma żadnych wpisów                                  | naprawione                   |
| B-20 | P2        | Slider: sortowanie „Tytuł A→Z” układa wpisy od Z do A                                                                             | naprawione                   |
| B-21 | P2        | Lista z ocenami: dwa egzemplarze na stronie nadpisują sobie kolory, a schemat „jasny” nie działa                                  | naprawione                   |
| B-22 | P2        | Lista z ocenami: data wpisana po polsku daje „Invalid Date” albo zły dzień                                                        | naprawione                   |
| B-23 | P2        | Newsletter: tytuł, tekst przycisku i część pól panelu nie mają wpływu na formularz                                                | naprawione                   |
| B-24 | P2        | Darowizny: pola panelu bez efektu w części wariantów i nieprawdziwa podpowiedź o zrzutka.pl                                       | naprawione                   |
| B-25 | P2        | Przycisk wyszukiwarki: tryb, nagłówek i rozmiar tekstu bez efektu, wysokość i promień po cichu obcinane                           | naprawione                   |
| B-26 | P2        | Formularz wyszukiwania na stronie angielskiej otwiera polską wyszukiwarkę                                                         | naprawione                   |
| B-27 | P2        | Odliczanie do wydarzenia w szkicu każe w kanwie wybrać wydarzenie, które już wybrano                                              | naprawione                   |
| B-28 | P2        | Błąd bazy wygląda jak brak treści, w kanwie i na stronie                                                                          | naprawione                   |
| B-29 | P2        | Część widgetów znika z kanwy bez podpowiedzi, czego brakuje                                                                       | naprawione                   |
| B-30 | P2        | Ponad 40% list wyboru w panelu jest pustych na domyślnej treści widgetu                                                           | naprawione                   |
| B-31 | P2        | Wyczyszczone pole liczbowe daje wartość 1 zamiast domyślnej                                                                       | naprawione                   |
| B-32 | P2        | Karuzela: 7 z 10 wariantów wygląda identycznie, a kolumny i numeracja nie działają                                                | naprawione                   |
| B-33 | P2        | Karuzela: nie da się wpisać czasu autoodtwarzania z klawiatury                                                                    | naprawione                   |
| B-34 | P2        | Menu konta: adresy logowania i rejestracji z panelu nie działają przy domyślnych pozycjach                                        | naprawione                   |
| B-35 | P2        | Wybór wydarzenia: tylko 100 najnowszych i bez wyszukiwania, starsze lub usunięte daje puste pole                                  | naprawione                   |
| B-36 | P3        | Potwierdzenie zakupu: sprzeczne komunikaty o dostępie                                                                             | naprawione                   |
| B-37 | P3        | Dwa formularze tego samego typu na stronie mają te same identyfikatory pól                                                        | naprawione                   |
| B-38 | P3        | Wykres: „Legenda”, „Etykiety wartości”, „Siatka” i „Kolory serii” nie działają w wielu rodzajach                                  | naprawione                   |
| B-39 | P3        | Kategorie i tagi: same etykiety bez linków, kolejności i limitu                                                                   | naprawione                   |
| B-40 | P3        | Pojedyncze ustawienia bez efektu: separator paska wiadomości, podcasty, media autora, „Start” w okruszkach                        | naprawione                   |
| B-41 | P3        | Domyślny nagłówek nowej instalacji ma w pasku pełny formularz newslettera zamiast linku                                           | naprawione                   |
| B-42 | P3        | Błędna odmiana liczebników: „1 prelegentów”, „1 wpisów”                                                                           | naprawione                   |
| B-43 | P3        | Wpis przeniesiony do kosza nadal widać w kanwie w sliderze, pasku wiadomości, „Na czasie” i liście z ocenami                      | naprawione                   |
| D-10 | P2        | Wyszukiwarka znajduje wpisy po treści ukrytych bloków i po nazwach technicznych                                                   | naprawione po wdrożeniu bazy |
| D-11 | P2        | Pozostałe ciche straty przy imporcie WordPressa i wklejce z sieci                                                                 | naprawione                   |
| D-12 | P2        | Widok kodu obiecuje odtworzenie treści, a 90 ze 101 typów bloków przepada                                                         | naprawione                   |
| D-13 | P2        | Przekształcenia bloków tracą treść i publikują surowe `[fn]`                                                                      | naprawione                   |
| D-14 | P2        | Kolor tekstu, zakreślacz i wyrównanie akapitu oraz nagłówka widać tylko w edytorze                                                | naprawione                   |
| D-15 | P2        | Przełącznik „W spisie treści” nic nie robi, a przycisk H1 publikuje H2                                                            | naprawione                   |
| D-16 | P2        | Każdy link wstawiony w edytorze, także wewnętrzny, dostaje `nofollow`                                                             | częściowo                    |
| D-17 | P2        | Adres wpisany bez `https://` daje martwy link albo element znika                                                                  | naprawione                   |
| D-18 | P2        | Pasek ogólny widgetu: wyrównanie, szerokość, odstęp, tło i kotwica nie działają na stronie                                        | naprawione                   |
| D-19 | P2        | Bloki w kolumnach, grupach i siatkach nie mają panelu ustawień                                                                    | naprawione                   |
| D-20 | P2        | Okładka: pole adresu znika po pierwszym znaku, brak nakładki i wysokości                                                          | naprawione                   |
| D-21 | P2        | Siatka ma zawsze 3 kolumny                                                                                                        | naprawione                   |
| D-22 | P2        | Hero i hero wideo nie są wyśrodkowane w pionie                                                                                    | naprawione                   |
| D-23 | P2        | Baner obrazkowy obcina na telefonie przycisk i tytuł                                                                              | naprawione                   |
| D-24 | P2        | Wyrównanie „Szerokie” zwęża blok, a „Pełna szerokość” zwykle nic nie zmienia                                                      | naprawione                   |
| D-25 | P2        | Dwa dokumenty na stronie: kliknięcie przypisu i spisu treści prowadzi do pierwszego artykułu                                      | naprawione                   |
| D-26 | P2        | W doczytanym następnym wpisie i w podglądzie znikają bloki zależne od wpisu                                                       | naprawione                   |
| D-27 | P2        | Bloki z danymi w kolumnach i grupach nie mają treści w HTML-u z serwera                                                           | naprawione                   |
| D-28 | P2        | „O autorze” z wybranym autorem pokazuje najpierw autora wpisu                                                                     | naprawione                   |
| D-29 | P2        | „Licznik wyświetleń wpisu” zawsze pokazuje „0 wyświetleń”                                                                         | naprawione                   |
| D-30 | P2        | Martwe opcje bloków dynamicznych                                                                                                  | naprawione                   |
| D-31 | P2        | „Podział strony” i „Więcej” nie mają żadnego działania                                                                            | naprawione                   |
| D-32 | P2        | Pola liczbowe zmieniają wpisywaną liczbę                                                                                          | naprawione                   |
| D-33 | P2        | Blok „Zaloguj / Wyloguj” domyślnie prowadzi do strony 404                                                                         | naprawione                   |
| D-34 | P2        | Formularze kont: domyślne linki wracają na tę samą stronę, „Zapamiętaj mnie” nic nie robi                                         | naprawione                   |
| D-35 | P2        | Recenzja bez kryteriów publikuje ocenę „0.0 / 10”                                                                                 | naprawione                   |
| D-36 | P2        | Przykładowe wartości nowych bloków trafiają na stronę, także angielską                                                            | naprawione                   |
| D-37 | P2        | Tekst między „<” a „>” znika z opisów                                                                                             | naprawione                   |
| D-38 | P2        | Treść zamkniętych sekcji akordeonu i FAQ nie istnieje w HTML-u strony                                                             | naprawione                   |
| D-39 | P2        | Podziały wierszy giną w kilkunastu polach, a „markdown” w akordeonie nie działa                                                   | naprawione                   |
| D-40 | P2        | Karuzela: niewidoczne slajdy są w kolejności Tab i nie ma przycisku pauzy                                                         | naprawione                   |
| D-41 | P2        | Porównywarka zdjęć blokuje przewijanie strony na telefonie                                                                        | naprawione                   |
| D-42 | P3        | Polecany produkt: pusty szary kwadrat bez zdjęcia, bez tytułu znika cała karta                                                    | naprawione                   |
| D-43 | P3        | Wariant „Split” formularzy konta wygląda tak samo jak „Karta”                                                                     | naprawione                   |
| D-44 | P3        | Przycisk „Zaokrąglenie” obrazka pokazuje odwrotny stan                                                                            | naprawione                   |
| D-45 | P3        | Wyrównanie i marginesy z panelu nie działają dla części bloków i w kontenerach                                                    | naprawione                   |
| D-46 | P3        | Dwa takie same formularze na stronie mają powtórzone identyfikatory pól                                                           | naprawione                   |
| D-47 | P3        | Uszkodzony blok w kontenerze usuwa cały kontener, a brak `data` wywraca artykuł                                                   | naprawione                   |
| D-48 | P3        | Kilkanaście pól adresów omija `safeUrl` i przepuszcza `data:` oraz `vbscript:`                                                    | naprawione                   |
| D-49 | P3        | Ukryte limity i kolejność bloków z danymi                                                                                         | naprawione                   |
| D-50 | P3        | Polskie i angielskie napisy wpisane na sztywno                                                                                    | naprawione                   |
| D-51 | P3        | Hero i hero wideo dodają drugi nagłówek H1 na stronie                                                                             | naprawione                   |
| D-52 | P3        | „Etykiety wartości” nie działają na domyślnym wykresie i edytor nie mówi dlaczego                                                 | naprawione                   |
| D-53 | P2        | Tabela na opublikowanej stronie nie ma odstępów, więc liczba zlewa się z tekstem sąsiedniej kolumny                               | naprawione                   |
| D-54 | P2        | Odnośnik w akapicie zapisuje na stałe podkreślenie, więc ustawienie „Linki” w motywie go nie zmienia                              | częściowo                    |
| E-11 | P2        | Bloku w kontenerze nie da się ustawić w panelu: przycisk w kolumnie nie ma gdzie dostać linku, a blok HTML treści                 | naprawione                   |
| E-12 | P2        | Przekształcenia po cichu gubią autora cytatu, linki, pogrubienia i podział na akapity                                             | naprawione                   |
| E-13 | P2        | Pasek ustawień 96 typów bloków: szerokość, odstęp, tło i kotwica nic nie robią                                                    | naprawione                   |
| E-14 | P2        | Pasek nagłówka: wyrównanie i „w spisie treści” nie działają, a H1 wypada ze spisu                                                 | naprawione                   |
| E-15 | P2        | Kanwa nie pokazuje ukrycia, wyrównania ani marginesów; dla 5 typów wyrównanie nie działa też na stronie                           | naprawione                   |
| E-16 | P2        | Wklejenie kilku akapitów do akapitu ignoruje karetkę i zaznaczenie                                                                | naprawione                   |
| E-17 | P2        | Skopiowane bloki wklejone w nagłówku giną częściowo i bez komunikatu                                                              | naprawione                   |
| E-18 | P2        | Blok listy: Enter nie dzieli punktu, pusta pozycja nie kończy listy, a Tab więzi klawiaturę                                       | naprawione                   |
| E-19 | P2        | Backspace na początku nagłówka pod pustym akapitem zamienia nagłówek w zwykły tekst                                               | naprawione                   |
| E-20 | P2        | Panel wstawiania bloku: fokus ginie, Escape i klik obok go nie zamykają, kilka paneli może być otwartych naraz                    | naprawione                   |
| E-21 | P2        | Wyszukiwarka bloków nie znajduje nazw bez polskich znaków ani w drugim języku, a Enter bywa wstawia inny blok                     | naprawione                   |
| E-22 | P2        | Pisanie w polach panelu zapełnia historię cofania: jeden znak to jeden krok                                                       | naprawione                   |
| E-23 | P2        | Skróty edytora bloków działają podczas pisania w innych polach wpisu, np. w tytule                                                | naprawione                   |
| E-24 | P2        | Zaznaczenie bloków przechodzi między PL i EN: wklejenie lub Delete w EN niszczy tłumaczenie                                       | naprawione                   |
| E-25 | P2        | Escape w oknie edytora treści zamyka całe okno zamiast menu lub zaznaczenia                                                       | naprawione                   |
| E-26 | P2        | Usunięcie lub edycja przypisu pod kanwą kasuje historię cofania                                                                   | naprawione                   |
| E-27 | P2        | Pola panelu i treści bloków nie mają nazw dla czytnika ekranu                                                                     | naprawione                   |
| E-28 | P2        | Przenoszenie i akcje na blokach są bez myszy niewidoczne, nieme albo niedostępne                                                  | naprawione                   |
| E-29 | P2        | Pisanie zwalnia wraz z długością wpisu, bo każdy znak przerysowuje wszystkie bloki                                                | naprawione                   |
| E-30 | P3        | Zaznaczanie bloków: Delete na jednym bloku nic nie robi, a prawy przycisk gubi zaznaczenie wielu                                  | naprawione                   |
| E-31 | P3        | Polskie teksty w angielskim interfejsie edytora bloków                                                                            | naprawione                   |
| E-32 | P3        | Okno edytora treści w builderze zawsze otwiera wersję polską                                                                      | naprawione                   |
| E-33 | P3        | Widok kodu gubi ukrycie, wyrównanie i marginesy oraz podwaja znacznik <p>                                                         | naprawione                   |
| E-35 | P2        | Kanwa CMS Gutenberg pokazuje inny krój, rozmiar i odstępy wierszy niż opublikowany wpis                                           | naprawione                   |
| E-36 | P2        | Wpis pisany w CMS Elementor ma na kanwie mniejszy tekst niż na stronie i przykładowe dane zamiast własnych                        | naprawione                   |
| E-37 | P2        | Podpisy, tytuł rozwijanej treści i komórki tabeli mieszczą w edytorze tylko jeden wiersz                                          | naprawione                   |
| E-38 | P3        | Komórki w edytorze tabeli nie mają nazw dla czytnika ekranu                                                                       | naprawione                   |
| F-08 | P2        | Rozmiary nagłówka od „duży” wzwyż i warianty nagłówka nic nie zmieniają                                                           | naprawione                   |
| F-09 | P2        | Kolor tekstu, nagłówków i linków ustawiony w sekcji nie działa albo przemalowuje przyciski i karty                                | naprawione                   |
| F-10 | P2        | Po ustawieniu własnego koloru kontenera część napisów w środku staje się nieczytelna                                              | naprawione                   |
| F-11 | P2        | Położenie kolumny i pojedynczego widgetu w pionie nie działa                                                                      | naprawione                   |
| F-12 | P2        | Około 40 typów bloków styka się na stronie z sąsiednim akapitem                                                                   | naprawione                   |
| F-13 | P2        | Akapity w kolumnach, grupach i na stronach serwisu zlewają się w jeden blok tekstu                                                | naprawione                   |
| F-14 | P2        | Odstępy akapitów wchodzą do środka gotowych bloków: tytuł bloku hero stoi do 118 pikseli za nisko                                 | naprawione                   |
| F-15 | P2        | Tekst w kolumnach i mozaika galerii mają na telefonie od dwóch do sześciu kolumn                                                  | naprawione                   |
| F-16 | P2        | Ustawienia „Po najechaniu” omijają część widgetów, a na telefonie wygląd zostaje po dotknięciu                                    | naprawione                   |
| F-17 | P2        | Zakładka „Styl” pokazuje pola, które w wybranym widgecie niczego nie zmieniają                                                    | naprawione                   |
| F-18 | P2        | Odstęp między tytułem a opisem działa tylko w listach wpisów                                                                      | naprawione                   |
| F-19 | P2        | Nagłówek z animacją ma dwa sprzeczne wyrównania, a „Wyrównanie zawartości” pojawia się tam, gdzie nic nie przesuwa                | naprawione                   |
| F-20 | P2        | Położenie i szerokość przycisku formularza kontaktowego działają tylko na telefonie                                               | naprawione                   |
| F-21 | P2        | „Kolor akcentu” wydarzeń i prelegentów nie obejmuje napisów                                                                       | naprawione                   |
| F-22 | P2        | Ikony profili autora, newslettera i osoby bez zdjęcia zlewają się z tłem                                                          | naprawione                   |
| F-23 | P2        | Tagi, dni kalendarza i kategorie tracą napis pod kursorem                                                                         | naprawione                   |
| F-24 | P2        | Karta trasy i karty ze zdjęciem mają napisy w kolorach, których nie da się na nim odczytać                                        | naprawione                   |
| F-25 | P2        | Widget spisu treści wypisuje nagłówki tylko z pierwszego widgetu z treścią albo także spoza treści strony                         | naprawione                   |
| F-26 | P2        | Dwa takie same nagłówki prowadzą w spisie treści do tego samego miejsca                                                           | naprawione                   |
| F-27 | P2        | Ustawienia telefonu w odstępniku i formularzu kontaktowym działają dopiero poniżej 640 pikseli zamiast 768                        | naprawione                   |
| F-28 | P2        | Na kanwie CMS Gutenberg 82 ze 101 typów bloków stoją w innej odległości od sąsiada niż we wpisie                                  | naprawione                   |
| F-29 | P2        | Ustawienia motywu „Linki” i „Listy” nie działają w treści z bloków                                                                | naprawione                   |
| F-30 | P2        | Popup na komputerze dostaje ustawienia telefonu albo tabletu                                                                      | naprawione                   |
| F-31 | P2        | Cofnięcie w CMS Gutenberg usuwa naraz zmiany z dwóch bloków                                                                       | naprawione                   |
| F-32 | P2        | Czytelnik widzi przycisk odsłuchu, który kończy się błędem                                                                        | naprawione                   |
| F-33 | P2        | Zdjęcie, którego nie da się wczytać, zostawia ikonę uszkodzonego obrazu albo puste pole                                           | naprawione                   |
| F-34 | P2        | Mapa bez adresu pokazuje czytelnikom Warszawę                                                                                     | naprawione                   |
| F-35 | P2        | Menu „/” przy dolnej krawędzi okna wychodzi poza ekran                                                                            | naprawione                   |
| F-36 | P2        | Poświata i ikona zbiórki oraz pole wyboru w notatkach mają nieważny zapis koloru, więc rysują się bez niego                       | naprawione                   |
| F-37 | P2        | Wpis przełączony na drugi edytor wychodzi w wyszukiwarce także po słowach z poprzedniego                                          | naprawione po wdrożeniu bazy |
| F-38 | P2        | Przyciski i pola stojące obok siebie mają różną wysokość, a ikona szukania leży poza osią pola                                    | naprawione                   |
| F-39 | P2        | Przyciski i etykiety mają kilka różnych zaokrągleń, a ustalone 6 pikseli miało 71 z 218 przycisków w próbkach                     | naprawione                   |
| F-40 | P3        | Wpisywane hasło wchodzi pod ikonę podglądu                                                                                        | naprawione                   |
| F-41 | P3        | Rozmiar tekstu praw autorskich i relacji nie działa                                                                               | naprawione                   |
| F-42 | P3        | Pole szukania w „Bibliotece źródeł” i podpisy w „Sieci powiązań” są ucięte                                                        | naprawione                   |
| F-43 | P3        | Część ikon rysuje się w dwóch kolorach                                                                                            | naprawione                   |
| F-44 | P3        | Grubość rozdzielacza „fala” i rozmiar linku etykiety sekcji w jednym z wariantów nic nie zmieniają                                | naprawione                   |
| F-45 | P3        | Podpowiedź o wielkości zdjęcia w karcie autora podaje nieprawdziwą zasadę                                                         | naprawione                   |
| F-46 | P3        | Warianty cytatu na stronach z CMS Elementor mają rozmiar drobnego druku                                                           | naprawione                   |
| F-47 | P3        | Warianty slidera, strzałek i układów wpisu mają niezrozumiałe albo obcojęzyczne nazwy                                             | naprawione                   |
| F-48 | P3        | Karta osoby bez nazwiska ma na polskiej stronie angielską nazwę                                                                   | naprawione                   |
| F-49 | P3        | Strzałki sliderów mają na szerokości 768 pikseli rozmiar przewidziany dla telefonu                                                | naprawione                   |
| F-50 | P3        | Biblioteka mediów na szerokim ekranie pokazuje pięć kolumn zamiast sześciu                                                        | naprawione                   |

### Usterki znalezione w trakcie przebudowy

Poza listą naprawiono między innymi:

- Kroki, oś czasu, FAQ i cennik we wpisie miały na opublikowanej stronie tekst ściśnięty do kilkudziesięciu pikseli, a na telefonie po dwie litery w wierszu, bo style list z tekstu artykułu wchodziły w układ tych bloków. Próbny wpis z czterema takimi blokami skrócił się na telefonie z 5923 do 1872 pikseli.
- Style obrazów z tekstu artykułu wygrywały z wymiarami, które podaje blok. W suwaku „przed/po” lewe zdjęcie było pomniejszone do połowy ramki, a na telefonie znikał uchwyt. Awatary opinii były spłaszczone, slajdy nie wypełniały ramki, a tło bannera wideo kończyło się na telefonie w połowie.
- Napisy na przyciskach udostępniania i na białym przycisku bannera miały kolor linków, a ikony na ciemnym tle były czarne. Banner ze zdjęciem ucinał na telefonie swój przycisk.
- Tekst edytowany wprost na stronie w CMS Elementor miał zawsze 12 pikseli, niezależnie od ustawionego rozmiaru.
- Po zaznaczeniu widgetu strona w edytorze połykała następne kliknięcie i każde upuszczenie elementu.
- Animacja, własny CSS, identyfikator i tło po najechaniu w sekcji oraz odstępy i wyrównanie kolumny zapisywały się bez skutku.
- W listach wgrany plik mógł trafić do sąsiedniej pozycji, a dwukrotne kliknięcie strzałki cofało ruch.
- Przypisy w widgecie „Zakładki” nigdy się nie rozwijały, a treść zamkniętych odpowiedzi nie istniała w kodzie strony.
- Formularz rejestracji pokazywał w panelu inne pola niż strona, bo część z nich bierze z ustawień całego serwisu.
- Kilkadziesiąt pól pokazywało w panelu inną wartość domyślną niż ta, której używa strona.
- Szerokość, wysokość albo rozmiar czcionki ustawione w podglądzie telefonu zmieniały też stronę na komputerze, a osobna szerokość na telefonie nie działała wcale.
- Adres wpisany bez ukośnika („kontakt”) i nazwa pliku („raport.pdf”) prowadziły donikąd, a widget bez adresu stawał się na stronie pustym linkiem.
- Enter w liście kasował nową pozycję zamiast ją dodać.
- Akapit z importu tracił wyrównanie i obraz przy pierwszej poprawce tekstu.
- Obraz, którego wgrywanie skończyło się po przełączeniu języka, nadpisywał treść drugiej wersji językowej.
- Nie dało się wyczyścić treści zgody ani adresu profilu zapisanych dawniej pod inną nazwą: po zapisie wracały.
- Pusta pozycja w zapisanym menu rozwijanym wyłączała całą stronę.
- Na wąskim ekranie podgląd nagłówka serwisu zasłaniał pasek narzędzi edytora, a w CMS Elementor tryb ciemny i przyciski cofania wypadały poza ten pasek.
- Kanwa obu edytorów rysowała część widgetów inaczej niż strona, bo zwarte style panelu wchodziły w ich ramki. Odstęp w pasku logotypów miał 16 pikseli zamiast 32, a w zakładkach 12 zamiast 16. Wynik końcowego porównania kanwy ze stroną jest w punkcie 9.
- Okno „Edytuj treść” w CMS Elementor mogło zamienić cały edytor w stronę błędu, gdy część kodu doładowała się z opóźnieniem. Awaria wystąpiła na serwerze deweloperskim; w gotowej budowie jej nie odtworzono.
- Wykres przepływów, sieć powiązań, mapy i slider na stronie ze spisem treści były po wczytaniu rysowane od nowa. Czytelnik mógł widzieć mignięcie, a przeglądarka wykonywała tę pracę dwa razy.
- Tabela wielkości nagłówków w ustawieniach wpisu liczyła H1-H3, choć we wpisie używa się H2-H5.
- Mapa korytarzy, metodologia i akordeon zmieniały szerokość w trakcie używania: akordeon o 14 pikseli po otwarciu, metodologia ponad dwukrotnie. Teraz zajmują stałą szerokość kolumny.
- Okruszki w artykule prowadziły do strony głównej dwoma linkami obok siebie, „Strona główna” i „Start”.
- Panel mieszał polski z angielskim i używał języka programistów. Ponad 1800 nieużywanych tekstów usunięto.

## 7. Do decyzji i do sprawdzenia

**Obejrzeć przed wdrożeniem.** Zaczną działać ustawienia, które wcześniej były ignorowane: odstępy, wyrównanie, animacja i identyfikator kolumny; animacja, własny CSS i tło po najechaniu sekcji; zaokrąglenie i cień bez ramki; położenie widgetu w kolumnie. Zmieni się wygląd tylko tych stron, na których ktoś je ustawił. Odwrotnie jest z rozmiarami ustawionymi wyłącznie w podglądzie telefonu lub tabletu: przestaną zmieniać stronę na komputerze, a szerokość wybrana dla telefonu zacznie tam działać.

We wpisach zaczną działać: kolor, zakreślacz i wyrównanie tekstu oraz szerokość, marginesy, tło i kotwica bloku. Dotąd widać je było tylko w edytorze.

**Co czytelnik zobaczy inaczej na istniejących stronach.** Zmiany wynikają z napraw i nie wymagają ponownego zapisu strony. Pierwsza tabela dotyczy treści i działania, druga wyglądu.

| Miejsce                                                           | Było                                                         | Jest                                                 |
| ----------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------- |
| Element bez adresu albo z adresem „#”                             | Link donikąd                                                 | Zwykły tekst                                         |
| Adres bez `https://` lub bez ukośnika                             | Martwy link                                                  | Działający link                                      |
| Puste menu, sponsorzy, slot reklamowy, galeria                    | Wskazówka dla redaktora widoczna dla wszystkich              | Nic                                                  |
| Nieuzupełniony blok we wpisie, np. cytat, hero, baner             | Pusta ramka                                                  | Nic                                                  |
| Ikona newslettera                                                 | Link donikąd                                                 | Okno z formularzem                                   |
| Newsletter z własnym tytułem lub przyciskiem                      | Teksty z ustawień serwisu                                    | Teksty wpisane w widgecie                            |
| Formularz logowania                                               | „Zapamiętaj mnie”, które nic nie robiło                      | Bez tego pola                                        |
| Formularz kontaktowy i „Dołącz do nas”                            | E-mail dało się ukryć lub zostawić pusty                     | E-mail zawsze widoczny i wymagany                    |
| Odliczanie po terminie                                            | „Wydarzenie trwa!”                                           | „Wydarzenie się zakończyło”                          |
| Lista wydarzeń                                                    | Trwające wydarzenie wśród minionych                          | Wśród nadchodzących                                  |
| Rekomendacje ustawione także dla niezalogowanych                  | Pusta lista                                                  | Propozycje wpisów                                    |
| Kategorie i tagi                                                  | Same etykiety                                                | Linki do archiwów                                    |
| Potwierdzenie zakupu bez zalogowania                              | „Dziękujemy za zakup” i informacja o aktywnym dostępie       | Prośba o zalogowanie                                 |
| Tytuł bloku hero                                                  | Drugi nagłówek H1 na stronie                                 | H2                                                   |
| Kroki, oś czasu, FAQ, cennik, zespół i logotypy we wpisie         | Tekst ściśnięty do kilkudziesięciu pikseli i zbędne punktory | Pełna szerokość, bez punktorów                       |
| Obrazy w blokach wpisu: „przed/po”, awatary, slajdy, banner wideo | Pomniejszone, spłaszczone albo z pustym paskiem              | Wypełniają swoją ramkę                               |
| Zdjęcia zespołu w kole i logotypy we wpisie                       | Większe, niż podaje blok                                     | Koło do 160 pikseli, logotyp do 48 pikseli wysokości |
| Przyciski udostępniania i przyciski na zdjęciach                  | Napis w kolorze linków, czarne ikony                         | Napis i ikona w kolorze przycisku                    |
| Akordeon i FAQ                                                    | Zamknięte odpowiedzi nie istniały w kodzie strony            | Są w kodzie, więc widzą je wyszukiwarki              |
| Opisy, cytaty i biogramy                                          | Podziały wierszy znikały                                     | Są zachowane                                         |
| Tabele                                                            | Komórki bez odstępów, na przykład „18,4zależy”               | Odstępy i linia pod każdym wierszem                  |
| Karuzela bez slajdów, mapa bez adresu                             | Podpowiedź dla redakcji, mapa Warszawy                       | Nic                                                  |
| Widget spisu treści                                               | Nagłówki z jednego widgetu albo także spoza treści           | Cała treść strony i tylko ona; numery mają rozdziały |
| Przycisk odsłuchu poza wpisem                                     | Widoczny, kończył się błędem                                 | Niewidoczny                                          |
| Zdjęcie, którego nie da się wczytać                               | Ikona przeglądarki albo puste miejsce                        | Inicjał, sylwetka albo zaślepka                      |
| Blok „Archiwa”                                                    | Miesiące z 500 najnowszych wpisów                            | Wszystkie miesiące                                   |
| Lista kategorii po angielsku                                      | Kategorie bez tłumaczenia na końcu                           | Kolejność widocznych nazw                            |
| Wyszukiwarka, po wdrożeniu bazy                                   | Wyniki także dla ukrytego tekstu i słów technicznych         | Tylko tekst, który widać na stronie                  |

| Wygląd                                                            | Było                                                                  | Jest                                                                                             |
| ----------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Przyciski i etykiety                                              | Zaokrąglenie 4-5 pikseli albo pigułka                                 | 6 pikseli                                                                                        |
| Pole i przycisk obok niego                                        | Różna wysokość, od 28 do 44 pikseli                                   | Jedna wysokość z ustawienia motywu; 35 pikseli, gdy nic nie zapisano, a na dotyku co najmniej 44 |
| Galeria, mapa, okładka wpisu, film, karty relacji w CMS Elementor | Zwinięte do zera albo 150 pikseli wysokości                           | Cała szerokość kolumny                                                                           |
| Artykuł z CMS Elementor i popup na komputerze                     | Ustawienia dla tabletu albo telefonu                                  | Ustawienia „Komputer”                                                                            |
| Sekcja rozciągnięta we wpisie                                     | Przesunięta w lewo                                                    | Od krawędzi do krawędzi okna                                                                     |
| Odstępy we wpisie z bloków                                        | Część bloków stykała się z tekstem, inne miały puste miejsce w środku | Równy odstęp akapitu; sekcja CTA niższa o 100 pikseli                                            |
| Akapity w kolumnach, grupach i na stronach serwisu                | Bez odstępu                                                           | Odstęp akapitu                                                                                   |
| Listy w treści z bloków                                           | 14 pikseli pod listą, lista w liście z dużym odstępem                 | Odstęp z ustawienia „Listy” (domyślnie 24 piksele), lista w liście zwarta                        |
| Nagłówki w treści z bloków bez zapisanego rozmiaru                | 17 pikseli, jak tekst                                                 | Rozmiar z „Rozmiarów czcionek”                                                                   |
| Nagłówki CMS Elementor z rozmiarem od „duży” i warianty           | Bez skutku                                                            | Działają                                                                                         |
| Linki w treści                                                    | Zawsze kolor akcentu                                                  | Wygląd z ustawienia „Linki”                                                                      |
| Kolory i wyrównania sekcji i kolumn                               | Zapisane, ale ignorowane                                              | Działają, a napisy, linie i tła w środku dobierają się do koloru                                 |
| Wygląd po najechaniu                                              | Omijał część widgetów, na telefonie zostawał po dotknięciu            | Działa z kursorem, na telefonie się nie włącza                                                   |
| Tekst w kolumnach i mozaika galerii na telefonie                  | Dwie do sześciu kolumn                                                | Jedna kolumna                                                                                    |
| Napisy i ikony na zdjęciach, tagach, kalendarzu i kartach         | Zlewały się z tłem                                                    | Czytelny kolor                                                                                   |

Bez zmian zostają: liczniki, kropki, przełączniki, awatary, czat, wiersze menu, karty i zdjęcia oraz każde zaokrąglenie zapisane w widgecie, także „pigułka”.

**Sprawdzić dane osobowe.** Karty autorów i członków zespołu zapisane przed naprawą B-02 mogą nadal zawierać prywatny adres e-mail. Trzeba je przejrzeć ręcznie, bo program nie odróżni adresu wpisanego celowo od skopiowanego.

**Wdrożyć migrację bazy.** PR zawiera jedną migrację: indeks wyszukiwarki (D-10 i F-37). Po scaleniu wdraża ją właściciel przez Lovable, według `docs/RUNBOOK_MIGRACJE_LOVABLE.md` §4. Strona działa poprawnie przed tym krokiem i po nim. Osobnej migracji wymaga wyzwalacz, który przy pustym imieniu w formularzu kontaktowym czyści nazwisko w CRM. Serwer na razie naprawia to po zapisie.

**Decyzje właściciela.**

- Domyślna paleta jest za jasna na tekst. Kolor linków i akcentów `#FA9346` ma na białym tle kontrast 2,2:1, a WCAG wymaga dla zwykłego tekstu 4,5:1.[^7] Ciemniejszy odcień wyklucza reguła marki, której pilnuje test. Trzeba wybrać między marką a czytelnością albo dodać osobny kolor dla tekstu.
- Rozmiar nagłówków ustawia się w dwóch miejscach: „Rozmiary czcionek” rządzą treścią z CMS Elementor, „Kolory globalne” treścią z bloków. Połączenie zmieniłoby opublikowane strony.
- Widget „Nagłówek” bez wybranego rozmiaru ma 15 pikseli na komputerze i około 23 na telefonie.
- Ustawienia motywu „Przyciski” zmieniają tylko kilka przycisków, bo reszta ma własny wygląd.
- Slot reklamowy wstawiony jako widget słucha teraz targetowania kampanii. Zespół reklam powinien o tym wiedzieć.
- Odsłuch poza wpisem i z własnym tekstem działa tylko dla redakcji. Udostępnienie go czytelnikom oznacza koszt syntezy mowy.
- Quiz ma w kodzie przesłonę tła, której nigdy nie było widać z powodu nieważnego zapisu koloru. Wygląd został bez zmian.
- Po wydarzeniu przycisk karty prowadzi do strony wydarzenia i pomija własny napis oraz adres.
- Kreator nie ogranicza głębokości zagnieżdżania bloków.
- Ocena wpisu gwiazdkami zapisuje się tylko w przeglądarce czytelnika.
- Długie tytuły w listach wpisów są skracane do ustalonej liczby wierszy.
- Około 20 widgetów, między innymi oś czasu, porównanie, cennik, kontakt i harmonogram, ma szerokość swojej treści zamiast całej kolumny. Tak samo jest na `main`. Wyrównanie do kolumny ujednoliciłoby wygląd, ale przesunęłoby istniejące strony.
- Przyciski i linki menu w CMS Elementor ukrywają przed stronami partnerów, że czytelnik przyszedł z portalu. Nagłówki, sekcje CTA i linki we wpisach tego nie robią. Obie zasady pochodzą z `main`; ujednolicenie decyduje o tym, co partnerzy zobaczą w swoich statystykach.

**Znane ograniczenia.** Import WordPressa pomija skróty galerii i motywu Foxiz oraz układ kolumn. Kreator newslettera i edytor menu nadal mają własne okna wyboru, bo nie należą do widgetów. Podgląd telefonu liczy wysokość okna z okna panelu, więc sekcje o wysokości podanej w procentach ekranu są w nim wyższe albo niższe niż na telefonie.

## 8. Ochrona przed nawrotem

Testy przechodzą po całych rejestrach, więc nowy widget jest sprawdzany od razu po dodaniu:

- każda opcja panelu zmienia stronę, a wartość pokazana w pustym polu jest tą, której używa strona,
- ten sam element ma w obu edytorach tę samą nazwę, ikonę, kategorię, opis i zakładki opcji,
- ustawienia kontenerów docierają do strony,
- mniejszy ekran dziedziczy ustawienia po komputerze, nigdy odwrotnie, a adresy wszędzie uzupełnia jedna reguła,
- wskazówki dla redaktora i przykładowe dane nie trafiają do czytelników,
- każde pole ma nazwę, a każdy tekst wersję polską i angielską,
- pierwszy rysunek każdego widgetu i bloku w przeglądarce jest taki jak HTML z serwera,
- zwarte style panelu nie wchodzą w ramki widgetów na kanwie, a style tekstu artykułu w listy, obrazy i przyciski bloków,
- kanwa stoi w tej samej obudowie co treść strony, a pola pisania mają te same klasy tekstu co opublikowany blok,
- odnośnik z własnym tłem ma napis w swoim kolorze, a kolory motywu mają ważny zapis,
- przycisk ma zaokrąglenie 6 pikseli, a wysokość pola i przycisku obok niego pochodzi z jednego ustawienia.

## 9. Weryfikacja

Kontrole GitHub Actions nie startują z powodu limitu budżetu, więc wszystkie wyniki pochodzą z przebiegów lokalnych. Ostatni przebieg wykonano 24 grudnia 2026 na końcowej wersji gałęzi.

| Sprawdzenie                     | Wynik                                                                                                                                                                              |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pełny zestaw testów             | @TESTY@                                                                                                                                                                            |
| Nadal czerwone                  | `previewAuthStorage` (16 testów) i `bannedDirtyOrange.gate` (1 test). Tak samo jest na `main`; nie dotyczą widgetów.                                                               |
| Typy, ESLint i bramki statyczne | @STATYCZNE@                                                                                                                                                                        |
| Budowa produkcyjna              | @BUDOWA@                                                                                                                                                                           |
| Start strony (Playwright)       | @START@                                                                                                                                                                            |
| Migracja bazy                   | Uruchomiona dwa razy na lokalnej bazie z całą historią migracji. Drugie wykonanie nic nie zapisuje. Testy bazy: 18 sprawdzeń indeksu i 12 innych plików o wyszukiwaniu bez błędów. |
| Strony w przeglądarce           | @STRONY@                                                                                                                                                                           |

### Wygląd zmierzony w przeglądarce

Każdą opcję wyglądu narysowano z inną wartością i sprawdzono, czy strona się zmienia: 2026 opcji na 12 218 zrzutach ekranu. Opcje bez skutku naprawiono albo ukryto tam, gdzie niczego nie zmieniają. Pozostałe pomiary:

| Co zmierzono                                                                 | Przed poprawką | Po poprawce                                                                          |
| ---------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------ |
| Fragmenty tekstu wyglądające na kanwie tak samo jak na stronie               | 334 z 513      | 670 z 672                                                                            |
| Typy bloków, które na kanwie stoją w innej odległości niż we wpisie          | 82 ze 101      | 0                                                                                    |
| Widgety, które w podglądzie telefonu wyglądają inaczej niż na telefonie      | 33 z 68        | @PODGLAD@                                                                            |
| Widgety, w których wygląd „po najechaniu” zostaje na telefonie po dotknięciu | 14 z 14        | 0                                                                                    |
| Nieczytelne napisy w granatowym kontenerze z białym tekstem                  | 790            | 196; zostają kolory jasnej palety i próbki, w których tekst i tło mają ten sam kolor |
| Przyciski w próbkach z zaokrągleniem 6 pikseli                               | 71 z 218       | @PROMIENIE@                                                                          |

Wysokość i wyśrodkowanie sprawdzono na @OSIE@

### Porównanie z `main`

Te same zapisane dane narysowano w obu wersjach i porównano HTML oraz zapytania do bazy: 2526 ustawień widgetów, 1307 ustawień bloków i 966 układów sekcji, kolumn i stylu. Widgety i bloki sprawdzono też po angielsku, na telefonie i po zalogowaniu, a układy na telefonie i tablecie.

Większość różnic to naprawy z tego raportu. Porównanie wykryło też dwie zmiany niezamierzone, obie usunięte przed oddaniem: wspólny element linku ukrywał przed partnerami źródło ruchu w miejscach, w których dotąd było widoczne, a blok nawigacji z nieistniejącym menu znikał zamiast pokazywać kategorie.

Indeks wyszukiwarki policzono starą i nową funkcją dla 14 684 przykładowych dokumentów. Żadne słowo widoczne na stronie z niego nie wypadło.

### Czego nie sprawdzono

Bazy produkcyjnej i prawdziwych stron redakcji, schowka systemowego, klawiatur z edytorem znaków (IME), czytników ekranu i fizycznych telefonów. Porównanie z `main` używa danych przykładowych, dlatego przegląd najważniejszych stron przed wdrożeniem pozostaje konieczny.

[^1]: Elementor, „Elementor Tabs”, _Elementor Developers_, dostęp 23 grudnia 2026, <https://developers.elementor.com/docs/editor/elementor-tabs/>.

[^2]: WordPress, „Work with Blocks”, _Documentation_, dostęp 23 grudnia 2026, <https://wordpress.org/documentation/article/work-with-blocks/>.

[^3]: WordPress, „Block Design”, _Block Editor Handbook_, dostęp 23 grudnia 2026, <https://developer.wordpress.org/block-editor/how-to-guides/designers/block-design/>.

[^4]: Nielsen Norman Group, „Maintain Consistency and Adhere to Standards (Usability Heuristic #4)”, dostęp 23 grudnia 2026, <https://www.nngroup.com/articles/consistency-and-standards/>.

[^5]: World Wide Web Consortium, _Web Content Accessibility Guidelines (WCAG) 2.2_, dostęp 23 grudnia 2026, <https://www.w3.org/TR/WCAG22/>; W3C Web Accessibility Initiative, „Understanding Success Criterion 2.5.8: Target Size (Minimum)”, dostęp 23 grudnia 2026, <https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html>.

[^7]: W3C Web Accessibility Initiative, „Understanding Success Criterion 1.4.3: Contrast (Minimum)”, dostęp 24 grudnia 2026, <https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html>.

[^6]: World Wide Web Consortium, _WAI-ARIA Authoring Practices 1.2_, W3C Working Group Note, 29 listopada 2021, <https://www.w3.org/TR/2021/NOTE-wai-aria-practices-1.2-20211129/>.
