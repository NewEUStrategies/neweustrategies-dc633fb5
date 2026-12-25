# Panel administracyjny: audyt funkcji, bezpieczeństwa, danych i interfejsu

Data: 24 grudnia 2026. Gałąź: `claude/admiring-meitner-jukv9g`, PR #570.

## Zakres i sposób sprawdzania

- **Ekrany.** 215 adresów pod `/admin`, otwartych w przeglądarce na danych testowych, przed zmianami i po nich.
- **Role.** Administrator, superadministrator, redaktor, autor, czytelnik i administrator innego najemcy.
- **Dane.** Liczby z ekranów porównane z zapytaniami do bazy, także przy ponad 1000 wierszy.
- **Kod.** Reguły dostępu w bazie, funkcje serwerowe panelu, zapis ustawień i unieważnianie pamięci podręcznej.

Audyt nie obejmował bazy produkcyjnej, prawdziwych płatności ani wysyłki poczty.

## Co było źle i zostało naprawione

### Bezpieczeństwo

| Ustalenie                                                                                  | Skutek przed zmianą                                                      | Stan po zmianie                                                              |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Reguły CRM przepuszczały superadministratora każdego najemcy                               | Odczyt i zmiana cudzych kontaktów, notatek i zgód                        | Każda reguła wymaga własnego najemcy; test bazy oblewa rolę bez tego warunku |
| Funkcje panelu nie sprawdzały drugiego składnika logowania                                 | Samo hasło wystarczało do zaproszeń, podszywania się i diagnostyki wpłat | Wszystkie funkcje panelu odmawiają; test nie wpuści nowej bez tej kontroli   |
| Redaktor mógł bezpośrednim żądaniem odwołać wydarzenie, zmienić limit miejsc lub je usunąć | Uruchomienie zwrotów poza uprawnieniami                                  | Tylko administrator, egzekwowane w bazie                                     |
| Czytelnik mógł wstawić fałszywą wersję do historii treści                                  | Podstawiony tekst przy przywracaniu                                      | Wersje zapisuje wyłącznie serwer                                             |
| Stare reguły pop-upów, szablonów i globalnych widgetów nie wymagały roli                   | Zapis przez konto bez uprawnień redakcyjnych                             | Reguły usunięte                                                              |
| Wycofanie zaproszenia nie odbierało nadanej roli                                           | Konto zachowywało dostęp                                                 | Rola, link i hasło tymczasowe wygasają                                       |
| Numer usługi Google Analytics był wspólny dla wszystkich organizacji                       | Raport właściciela widoczny innym                                        | Osobny dla każdego najemcy                                                   |
| Publiczny formularz i zapis do newslettera nadpisywały istniejącą kartę CRM                | Obca osoba zmieniała dane kontaktu, znając telefon                       | Dopasowanie tylko po adresie, bez zmiany istniejącej karty                   |

### Dane i wymiana między modułami

- **Limit 1000 wierszy.** Kampanie, lista kont, subskrybenci, analityka, przekierowania i kupony brały tylko pierwszy tysiąc. Teraz liczy je baza, a listy mają strony i pełny eksport.
- **Pieniądze.** Kokpit, księga, kupony i raporty miały różne definicje przychodu: mieszały waluty i płatności testowe, pomijały zwroty. Jest jedna definicja liczona w bazie.
- **Wydarzenia.** Odwołanie obejmuje opłacone pakiety, a osoby bez konta dostają e-mail. Frekwencja nie pokazuje już 2170%.
- **Ustawienia.** Ekrany zapisywały cały zestaw i cofały cudze zmiany. Zapisują tylko zmienione pola, na świeżym wierszu.
- **Zgody.** Zgoda nadana przez personel zostawia wpis w rejestrze; oczekujący zapis już nie udaje zgody.
- **Ankiety.** Odpowiedzi mają podpisy na stronie i w panelu, a wyniki prawdziwe liczby.
- **Adresy.** Zmiana adresu programu, podcastu i historii zostawia przekierowanie. Pętle przekierowań nie przechodzą zapisu ani importu.
- **Fałszywy sukces.** Zapis, który nie zmienił żadnego wiersza, jest błędem. Nieudany odczyt pokazuje błąd zamiast pustej listy.
- **Niedziałające ekrany.** Strona wskaźników przychodu kończyła się błędem, a szczegóły i zakładanie organizacji nie otwierały się.

### Interfejs

- **Pasek boczny.** Grupy z ikonami, wyszukiwarka, przypięte pozycje, zwinięty pasek z wysuwanym menu i szuflada na telefonie.
- **Menu według roli.** Pozycje wynikają z praw w bazie. Autor widział ponad 60 pozycji, z których większość była pusta albo odmawiała zapisu.
- **Nagłówek i zakładki.** Jeden wspólny wzór tytułu, opisu i przycisków. Każda karta przeglądarki ma własną nazwę.
- **Wysokości.** Pola, listy i przyciski stojące obok siebie mają 32 px (44 px na ekranie dotykowym), a tekst i ikony stoją na środku.
- **Potwierdzenia.** Okno panelu zamiast okna przeglądarki.
- **Dostępność.** Na 86 sprawdzonych ekranach było 765 kontrolek bez nazwy dla czytnika ekranu. Widocznych nie została żadna.
- **Telefon.** Żaden ekran nie wychodzi poza szerokość. W studiu wydarzenia menu zostawiało na treść około 130 px; teraz jest szufladą.

Wzory układu z 21st.dev, bez przejmowania ich stylu: [Collapsible](https://21st.dev/@felipemenezes098/components/collapsible-05), [Page header](https://21st.dev/@olewandowski1/components/page-header-2), [App dashboard shell](https://21st.dev/@isaiahbjork/components/app-dashboard-shell).

## Wdrożenie

Baza musi dostać migracje **przed** kodem. Wpisy dziennika: idx 465-499 (`0465_crm_policies_tenant_scope` … `0499_coupon_valid_until_whole_last_day`), jednym wyzwalaczem według `docs/RUNBOOK_MIGRACJE_LOVABLE.md`.

Numery przesunęły się po scaleniu PR #567 i #569 (wcześniej 454-489). Jeśli ich migracje (454-464) nie są jeszcze wdrożone, ten sam wyzwalacz wykona je najpierw.

Kupon założony starym panelem po migracji, a przed publikacją kodu, nadal zgaśnie na początku ostatniego dnia. Kopie kuponów wysłane wcześniej do Stripe zachowują starą datę.

## Weryfikacja

| Sprawdzenie                                                                                                        | Wynik                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| 215 ekranów, komputer i telefon, jasny motyw                                                                       | Bez błędów strony, surowych kluczy i wylewającej się treści                                              |
| 215 ekranów, komputer, ciemny motyw                                                                                | Bez błędów strony, surowych kluczy i wylewającej się treści                                              |
| Role redaktora i autora, 90 ekranów na rolę                                                                        | Ekran spoza uprawnień mówi, kto ma dostęp; reszta działa                                                 |
| Testy plików zależnych od zmian                                                                                    | Przechodzą (1210 plików). Pełnego zestawu repozytorium nie uruchomiono w jednym przebiegu                |
| Kontrola typów i ESLint na zmienionych plikach                                                                     | Bez błędów                                                                                               |
| Testy bazy (pgTAP), 327 plików                                                                                     | 323 przechodzą; 4 oblewają tak samo na bazie bez tych migracji, bo brakuje tu `pg_net` i `plpgsql_check` |
| Po scaleniu z PR #567 i #569: 1116 plików testów, 215 ekranów (każdy raz: komputer albo telefon), 335 plików pgTAP | Przechodzą poza 4 plikami pgTAP z wiersza wyżej                                                          |
| 18 statycznych kontroli bazy i migracji                                                                            | Przechodzą                                                                                               |

Budżet paczki jest przekroczony: `overall` 5739,3 KB przy limicie 5700 KB i `css` 104,4 KB przy limicie 104 KB (sam `main` ma 5688,9 KB). Podniesienie progu jest decyzją właściciela.

GitHub Actions kończy każde zadanie bez uruchomienia, bo budżet organizacji jest wyczerpany. Wyniki pochodzą więc z lokalnego środowiska i nie mają niezależnego potwierdzenia.

## Czego nie zrobiono

- Układ treści ekranów SEO, analityki i wydarzeń został bez przebudowy; dostały wspólną powłokę, a poprawki dotyczyły działania.
- Zapis menu zastępuje całe menu i nie ostrzega, że ktoś zmienił je w międzyczasie. To samo dotyczy menu mobilnego i paska tematów.
- Wyszukiwanie użycia pliku nie obejmuje podcastów, wydarzeń, historii, programów, kategorii, klubów, newslettera, pop-upów, reklam, ustawień ani profili. Okno usuwania nie pokazuje, gdzie plik jest użyty.
- Zapis wpisu nie zgłasza błędu usuwania starych kategorii i tagów.
- Kilka list ma stały limit bez informacji: linki prezentowe (100), dziennik (200), zgłoszenia i kontakt (500), kalendarz (500), relacja na żywo (200).
- Część pól w edytorach widgetów i bloków nadal nie ma nazwy dla czytnika ekranu.
- Import z WordPressa i panel boczny edytora strony mają polskie teksty wpisane w kod.

## Decyzje podjęte (2026-12-24)

- **Cena biletu:** redaktor może zmieniać cenę, link do spotkania i tryb zapisów. Baza na to pozwala i pilnuje tego test. Studio wydarzenia otwiera tylko administrator, więc redaktor ma na liście wydarzeń osobne okno „Cena i zapisy” z tymi polami (przy rejestracji zewnętrznej także z jej adresem). Okno nie nadpisuje zmian, które ktoś zapisał w międzyczasie.
- **Kupony:** istniejące kody z samą datą działają do końca ostatniego dnia (wpis 0499). Kody biletowe z godziną zostają bez zmian.
- **Ustawienia bez efektu:** usunięte z panelu, a zapisane wartości zostają w bazie. Zniknęły: ikona, logo i adres strony, e-mail administratora, język, strefa, formaty daty i czasu oraz pierwszy dzień tygodnia; w opcjach motywu układ nagłówka, menu główne, wyszukiwarka, nagłówek mobilny, przyciski logowania, logo organizacji, zakładki, domyślny rozmiar przycisku i etykieta nad polem. Pole „Logo wydawcy” w SEO pokazuje teraz tylko to, czego używa strona.

## Decyzje do podjęcia

| Temat            | Pytanie                                                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Zgody            | Czy zgoda wpisana przez personel po wycofaniu ma wznawiać automatyczne wiadomości?                                     |
| Formularz        | Czy zgoda z formularza kontaktowego ma czekać na potwierdzenie adresu?                                                 |
| Media            | Czy przed usunięciem pliku sprawdzać wszystkie moduły? Rekomendacja: tak.                                              |
| Zaproszenia      | Czy publiczny profil autora ma powstawać dopiero po przyjęciu zaproszenia?                                             |
| Ukrywanie strony | Do szybkiego usunięcia z wyników Google lepszy jest `noindex` przy otwartym `robots.txt`. Czy tak ustawić przełącznik? |

Do sprawdzenia na produkcji: opłacone zamówienia bez daty wpłaty, aktywne pop-upy założone przez konta bez roli redakcyjnej, stare nieprzyjęte zaproszenia z rolą redakcyjną.
