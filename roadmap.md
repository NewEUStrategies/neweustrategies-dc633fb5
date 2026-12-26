# Roadmap

## GitHub Actions pod plan Free (2026-12-25)

- [x] Workflow napisane od nowa: na PR pełne CI raz (etykieta `pelne-ci`), po pushu tylko „Szybka kontrola", wersja robocza bez zadań, commit na main o tym samym drzewie przejmuje wynik PR-a.
- [x] Naprawione przyczyny czerwieni na main: formatowanie, bramki chunków, wysokości kontrolek i granicy rdzenia, test magazynu sesji podglądu.
- [x] Raport minut: `bun run report:actions-minutes -- 2026-12`.
- [x] Budżet odblokowany, etykieta `pelne-ci` utworzona; sprawdzony przebieg czerwony (12 min), pełny zielony (80 min) i przejęcie wyniku na main (6 min).
- [ ] Zmienne repozytorium `SUPABASE_URL` i `SUPABASE_PUBLISHABLE_KEY` dla `post-deploy`.
- [x] Usunięte czerwone harmonogramy: `release-governance.yml` skasowany, `scheduler.yml` i `billing-nightly.yml` tylko ręcznie.
- [ ] Potwierdzić w `/admin/community/notifications`, że pg_cron działa - to jedyna ścieżka doręczeń.

## Audyt panelu administracyjnego, PR #570 (2026-12-24)

Opis ustaleń, wdrożenia i decyzji: `docs/AUDYT_PANEL_ADMIN_2026-12-24.md`.

- [x] Bezpieczeństwo: reguły CRM w granicach najemcy, drugi składnik na funkcjach panelu, operacje na wydarzeniach i historia treści tylko dla uprawnionych, wycofanie zaproszenia odbiera rolę.
- [x] Dane: koniec cichego limitu 1000 wierszy, jedna definicja przychodu, zapis ustawień tylko zmienionych pól, zgody i wydarzenia zgodne z rejestrem.
- [x] Interfejs: nowy pasek boczny z wyszukiwarką, menu według roli, wspólny nagłówek i zakładki, równe wysokości kontrolek, potwierdzenia w oknie panelu, nazwy pól dla czytnika ekranu.
- [ ] Wdrożyć wpisy dziennika 0465-0499 (razem z oczekującymi 0440-0464 z PR #567 i #569) jednym wyzwalaczem wg runbooka PRZED publikacją kodu, następnie `migrations:deploy-sql -- --verify --from 440`.
- [ ] Odblokować budżet GitHub Actions: bez niego PR nie ma niezależnego potwierdzenia.
- [ ] Ostrzeżenie o cudzej zmianie w menu, menu mobilnym i pasku tematów; dziś wygrywa ostatni zapis.
- [ ] Wyszukiwanie użycia pliku w pozostałych modułach i pokazanie go przed usunięciem.
- [ ] Informacja o obciętej liście: linki prezentowe, dziennik, zgłoszenia, kontakt, kalendarz, relacja na żywo.
- [x] Decyzje: redaktor zmienia cenę biletu, stare kupony działają do końca ostatniego dnia, pola bez efektu usunięte z panelu.
- [x] Okno „Cena i zapisy” dla redaktora na liście wydarzeń.
- [ ] Pozostałe decyzje właściciela z ostatniej sekcji dokumentu.

## Czat: prywatność, reguły planów, wysyłka plików i nowe dymki, PR #569 (2026-12-24)

- [x] Prywatność: obsługa serwisu nie czyta prywatnych rozmów, moderacja działa przez zgłoszenia; uczestnik czyta tylko własny wiersz uczestnictwa; skład cudzej rozmowy nie daje się sprawdzić po adresie; nowa osoba w kręgu nie widzi wcześniejszej historii ani podglądu (`20261224230100`, `230300`, `230400`).
- [x] Reguły planów liczy jedna funkcja serwera: miejsca w organizacji mają czat i zapytania, wygasły plan ich nie otwiera, wyłącznik modułu działa w bazie. Decyzją właściciela Członek ma 1, a Pro 3 zapytania do ekspertów miesięcznie, jak w cenniku; flagi `chat_inmail_quota_2/5` usunięte (`20261224230000`).
- [x] Pliki: do 30 plików i 50 MB w jednej wiadomości, także z telefonu; termin przechowywania ustawiany w panelu (domyślnie 90 dni, tylko nowe wiadomości), informacja o terminie w oknie i w dymku, sprzątanie przez API magazynu (`20261224230200`).
- [x] Interfejs: album zdjęć, animacja wysłanej wiadomości, wyszukiwanie w rozmowie, media, kolory i pseudonimy widoczne tylko w rozmowie, minimalizowanie razem z dolnym paskiem, kolejność wiadomości napisanych bez sieci.
- [x] Wyszukiwanie osób: dowolna kolejność słów, bez zablokowanych, własny kontakt mimo ukrytego profilu; ukryte zdjęcie profilowe nie wraca w żadnym spisie osób, także w programie wydarzenia, wśród prelegentów i na giełdzie spotkań, a nowe karty autora i zespołu go nie kopiują (`20261224230500`, `230700`, `230800`).
- [ ] Odświeżyć zapisane wcześniej karty autora i zespołu osób, które ukryły zdjęcie profilowe: kopia z dnia dodania karty zostaje w treści strony.
- [x] Kluby: ankieta z zamkniętego klubu nie jest publiczna, pytanie do eksperta z wątku anonimowego nie zdradza pytającego (`20261224230600`).
- [x] Przyciski, zakładki i etykiety mają domyślnie promień 6 px, a formularze wyszukiwania równą wysokość pola i przycisku.
- [x] Bramka `plpgsql_check` sprawdzona lokalnie z rozszerzeniem: trzy wyzwalacze klubów z PR #565 czytały pola zależne od tabeli i oblałyby CI (`20261224230900`, działanie bez zmian).
- [x] Budżet paczki `public` 2990 -> 3030 i `overall` 5665 -> 5680 decyzją właściciela, z pomiarem obu drzew w kronice `scripts/check-bundle-size.ts`.
- [x] Budżet `overall` 5680 -> 5700 decyzją właściciela: po scaleniu z PR #567 paczka ma 5688,9 KB (czat nadal +40 KB, zapas zużył PR #567).
- [ ] Wdrożyć wpisy dziennika 0455-0464 razem z wcześniejszymi oczekującymi (0440-0454) jednym wyzwalaczem wg runbooka, zaraz potem opublikować front, następnie `migrations:deploy-sql -- --verify --from 440` (numer pierwszego wpisu, który `--pending` pokaże w dniu wdrożenia). Do tego czasu opisane luki prywatności są w produkcji otwarte.
- [ ] Uzupełnić teksty prawne: czas przechowywania wiadomości i plików czatu (90 dni) w `privacy.ts` i `dataProcessing.ts`, uzasadnienie dla autora usuniętej wiadomości i odwołanie obiecane w `moderation.ts`.
- [ ] Decyzje właściciela: czy osoba spoza kontaktów może dodać kogoś do kręgu, gdy ten pozwala pisać „każdemu w organizacji"; czy egzekwować limity liczby klubów w planach.
- [ ] Sprawdzić na prawdziwych urządzeniach: aparat i HEIC, klawiatura ekranowa, Safari, powiadomienia push, magazyn i kanały na żywo Supabase.

## Audyt widgetów i wspólny panel CMS Elementor i CMS Gutenberg, PR #567 (2026-12-24)

- [x] Oba edytory mają jeden lewy panel: menu widgetów, opcje w zakładkach Treść, Styl i Zaawansowane oraz strukturę, z tymi samymi polami, nazwami i skrótami (`src/components/admin/editor-panel`).
- [x] Audyt 98 widgetów i 101 typów bloków: 380 usterek, z czego 378 naprawionych i 2 naprawione częściowo. Lista, metoda i wyniki: `docs/AUDYT_WIDGETOW_ELEMENTOR_GUTENBERG_2026-12-22.md`.
- [x] Kanwa obu edytorów pokazuje tekst tak jak strona: ten sam krój, rozmiar i odstępy, bez ucinania długich pól.
- [x] Testy przechodzą po całych rejestrach obu edytorów: opcja musi zmieniać stronę, a wartość domyślna w panelu musi być tą, której używa strona.
- [x] Nazwy, liczby i dymki na mapach, wykresach i diagramach są mierzone i nie nachodzą na siebie. Mapa świata pokazuje państwa, a mapy Europy mają otoczenie aż do krawędzi. Słowniczek, przypisy i panel wyszukiwarki mieszczą się na ekranie i działają z klawiatury.
- [ ] Przed wdrożeniem obejrzeć najważniejsze strony. Zaczną działać ustawienia kolumn, sekcji i widgetów, które strona dotąd ignorowała, a rozmiary ustawione tylko w podglądzie telefonu lub tabletu przestaną zmieniać komputer (punkt 7 raportu). Tabele mają teraz odstępy między komórkami.
- [ ] Przejrzeć ręcznie zapisane wcześniej karty autorów i zespołu: mogą nadal pokazywać prywatny adres e-mail.
- [x] Przyciski i etykiety mają domyślnie zaokrąglenie 6 px, a pole i przycisk obok siebie jedną wysokość z ustawienia motywu (`--form-field-height`).
- [ ] Wdrożyć migrację `0454_search_index_visible_text` (sekcja „Wdrożenie bazy” w PR). Bez niej wyszukiwarka nadal czyta ukryte bloki i treść z nieużywanego edytora.
- [ ] Osobna migracja: wyzwalacz `contact_messages_to_lead`, który przy pustym imieniu czyści nazwisko w CRM.
- [ ] Decyzje właściciela z punktu 7 raportu, przede wszystkim kontrast domyślnej palety: link `#FA9346` ma na białym tle 2,2:1.
- [ ] Pierwsza strona po starcie serwera dosyła część widgetów na końcu dokumentu i przesuwa treść (mapa świata: CLS 0,0997). Rozszerzyć listę widgetów wczytywanych od razu albo zarezerwować im wysokość (`docs/performance/2026-10-01-first-visit-lcp-streaming.md`).
- [ ] Odblokować budżet GitHub Actions: kontrole PR nie startują, więc wyniki w raporcie pochodzą z przebiegu lokalnego.

## Wzmocnienie modułu wydarzeń, pakiet 1: widoczność, blokady, etykiety zgłoszeń (2026-12-22)

- [x] Lista uczestników i katalog giełdy spotkań pokazują ten sam zbiór osób: konto widoczne, bez wypisania się i bez blokady; Chatham House zamyka katalog giełdy (`20261222170000`).
- [x] Zaproszenia, przełożenia i wolne terminy szanują blokadę i ukrycie z odmową identyczną jak „brak okna dostępności"; nowa blokada zamyka otwarte zaproszenia (`20261222170100`).
- [x] „Moje wydarzenia", „Moje zgłoszenia" i skrót w menu mają jedną regułę stanu i płatności; organizator widzi zasięg katalogu (`20261222170200`).
- [x] Podpowiedzi wyszukiwarki pokazują niezalogowanym tylko osoby z publiczną obecnością (`20261222170300`).
- [x] `WorldMap.test.tsx` nie zostawia już nieobsłużonego błędu (happy-dom domyślnie nie wczytuje arkuszy), a `check:pg-harness` włącza zainstalowany pgvector zamiast padać na `vector(768)`; atrapa typu zostaje dla CI i pod flagą `--vector-stub`.
- [x] Budżet paczki `public` 2980 -> 2990 decyzją właściciela, z pomiarem obu drzew w kronice `scripts/check-bundle-size.ts`.
- [ ] Wdrożyć wpisy dziennika 0449-0453 (razem z oczekującymi 0440-0448) jednym wyzwalaczem wg runbooka, następnie `migrations:deploy-sql -- --verify --from 440`. Do tego czasu giełda na produkcji nadal pokazuje ukryte konta i ignoruje blokady.
- [x] Decyzją właściciela e-mail i telefon na karcie prelegenta widzi tylko uczestnik tego wydarzenia (potwierdzone zgłoszenie albo zapis jednym kliknięciem), bez blokady z prelegentem (`20261222170400`). Do wdrożenia wpisu 0453 produkcja nadal oddaje je niezalogowanym.
- [x] Ukryte zdjęcie w `search_people`, `connection_suggestions`, `policy_item_followers` i `get_contributor_leaderboard` oraz początek adresu e-mail w tablicy kontrybutorów: poprawione w PR #569.
- [ ] Drobne, znane: komunikat o dziennym limicie podaje liczbę spotkań drugiej osoby.
- [ ] Czerwone już na `main` przed tym pakietem: `format:check`, `lint` (6 plików) i cztery pliki vitest: `bannedDirtyOrange.gate`, `previewAuthStorage`, `dataVizWidgets`, `sectionHeightEstimateDataViz`.

## Wzmocnienie czatu i klubów dyskusyjnych, PR #565 (2026-12-22)

- [x] Anonimowość w klubach: tryb podpisu liczony trzema poziomami (wątek, dział, klub), gość nie dostaje nazwisk reagujących, zmiana trybu w obie strony nie wskazuje autora w wątkach ani w komentarzach pod wpisami ściany (`20261221120000`-`120200`, `20261221210000`).
- [x] Czat na telefonie: pole nad dolnym paskiem, działania po stuknięciu, nieudana wysyłka i edycja nie gubią tekstu ani nie wysyłają go drugi raz.
- [x] Układ klubu i wątku: klub zaczyna się od rozmów, wątek od tytułu; dyskusja w klubie pod artykułem; z klubu do rozmowy i kręgu.
- [x] Wpisy bez odpowiedzi dla prowadzących (`20261221150000`), wzmianki i zgłaszanie wiadomości w czacie (`20261221180000`), cykl pracy klubu (`20261221200000`), agenda spotkania (`20261221220000`).
- [x] Lżejszy kod: strony klubów i czatu nie pobierają tekstów ani modułów panelu administratora. Limitów rozmiaru nie zmieniono.
- [ ] Odblokować budżet GitHub Actions (rozliczenia organizacji): zadania kończą się bez uruchomienia, więc `Required release checks` nie wydaje werdyktu. `plpgsql_check` na nowych funkcjach może sprawdzić tylko CI.
- [ ] Wdrożyć wpisy dziennika 0441-0448 (z oczekującym 0440 z PR #561) jednym wyzwalaczem po zielonych kontrolach i eksporcie bazy, następnie `migrations:deploy-sql -- --verify --from 440`. Do tego czasu ujawnianie nazwisk reagujących gościom pozostaje w produkcji otwarte.
- [ ] Sprawdzić na prawdziwym iPhonie i Androidzie: klawiatura ekranowa, długie przytrzymanie, menu linku.
- [ ] Drobne, znane: tekst pisany pod regułą Chatham House w nowym wątku, komentarzu na ścianie i panelu pytań wychodzi z podpisem, gdy prowadzący w tym czasie cofnie regułę; `admin_club_thread_move` może zakleszczyć się ze zmianą trybu (brakuje blokady wiersza klubu).
- [ ] Decyzje właściciela: usuwanie szkiców i niewysłanych wiadomości z urządzenia przy wylogowaniu; czas przechowywania kopii zgłoszonych wiadomości; `club_event_view` nie sprawdza progu planu (`min_tier_rank`), więc spotkanie dla wyższego planu otwiera się pod bezpośrednim adresem; powiązanie etapów harmonogramu z cyklem (`club_milestones.cycle_id`).

## Weryfikacja i wdrożenie PR #561

- [x] Potwierdzić pełną integrację: merge `0b8033d02`, wszystkie trzy commity gałęzi (`2ea9cf7e0`, `ce8eb6f64`, `38e23a675`) obecne w HEAD; drzewo scalenia identyczne z końcem gałęzi; 25 zmienionych plików.
- [x] Zweryfikować bazę: 387 tabel (wszystkie RLS), 15 widoków, 1885 funkcji; kontrakt 1957 obiektów bez braków i 795 kolumn bez nowych braków (5 znanych różnic). PR nie tworzy tabel ani widoków, zastępuje `save_menu_items(text,jsonb)`; obecna funkcja nie zawiera nowej walidacji wyróżnionego wpisu. Granty anon=false, authenticated=true, service_role=true. Kontrola zapisanych wyróżnionych wpisów: 0 nieprawidłowych wskazań.
- [x] Kontrola pending: kotwica 0439 zastosowana, wyłącznie 0440 oczekuje; lustro migracji zgodne. Rejestr wskazuje brak pary when/hash dla 0440, więc wdrożenie pozostaje niepełne. 303 testy zmienionych zestawów menu przechodzą.
- [x] Przeglądarka: podgląd i produkcja `/` oraz `/en` HTTP 200, menu grid w jednym wierszu przy 1440 px, szerokość/scrollWidth 598/598, bez błędów JS. Świeży kontekst wybiera EN także na `/`, więc nie jest to dowód polskich etykiet. Nie testowano zapisu menu ani prywatnego panelu w zalogowanej sesji.
- [ ] Wdrożyć 0440 jednym wyzwalaczem po zielonych `Required release checks`, następnie verify, granty i kontrola rejestru. BLOKADA: CI `48582186499` i E2E `48582186414` failure; Required release checks failure, zadania bez kroków i przydzielonego runnera. Przyczyna infrastrukturalnego zatrzymania niepotwierdzona; nie wywołano migratora, nie pominięto procedury i nie zlecono nowej publikacji.

## Weryfikacja i wdrożenie PR #559 (2026-12-04)

- [x] Potwierdzić scalenie `353cfbf98`, obecność commitu gałęzi `7f6009080` i identyczność drzew; PR aktualizuje trigger rejestracji, nie dodaje tabel ani widoków.
- [x] Zweryfikować GitHub i żywą bazę: CI `47298355084` oraz E2E `47298355038` zakończone failure; `Required release checks` failure, joby bez kroków i przydzielonego runnera. Log joba `changes` niedostępny (404 BlobNotFound), endpoint Checks niedostępny dla konektora (403), przyczyna zatrzymania niepotwierdzona. Kontrakt: 1957 obiektów i 795 kolumn bez nowych braków, 5 znanych różnic; 387 tabel (wszystkie RLS), 15 widoków, 1885 sygnatur funkcji. `tenants`, `profiles`, `user_roles`, `handle_new_user()`, `profiles_generate_unique_slug(text)` i aktywny trigger `on_auth_user_created` istnieją; żywe ciało rejestracji nadal ma `v_first_in_default` i nadaje admina pierwszemu kontu. Granty funkcji: anon/authenticated false, service_role true. Kotwica 0437 zastosowana, wyłącznie 0438 oczekuje; bramka rejestru potwierdza brak jego pary (when, hash).
- [x] Testy zakresowe: 52 testy authz przechodzą, `check:migration-lanes` zielony; lokalny pgTAP nieuruchomiony z powodu braku PostgreSQL. Produkcja `/` i `/en` HTTP 200 bez błędów JS; nie wykonano rejestracji pierwszego konta w produkcji ani zmian danych użytkowników.
- [ ] Wdrożyć 0438 jednym wyzwalaczem po spełnieniu runbook §4.1, następnie verify/granty/testy rejestracji. BLOKADA ZEWNĘTRZNA: nieudane kontrole GitHub (CI/E2E, Required release checks); brak zielonej kontroli i pełnoschematowego testu rejestracji. Migratora nie wywołano, publikacji nie zlecono, zgłoszenia bezpieczeństwa nie zamknięto.

## Wybrane zgłoszenie: administracja pierwszego konta (2026-12-04)

- [x] Potwierdzić w żywej bazie: `handle_new_user()` nadal nadaje admina pierwszemu profilowi domyślnego najemcy.
- [x] Przygotować nową migrację usuwającą wyłącznie publiczny bootstrap admina; zachować zaufane prowizjonowanie staff i istniejące role. Dodać test pierwszej rejestracji w pustym najemcy.
- [x] Test prawdziwego triggera na izolowanym, minimalnym PostgreSQL 17: stara funkcja nie przechodzi dwóch przypadków pierwszego konta; nowa przechodzi 10 nowych i 12 istniejących asercji rejestracji, dwukrotne zastosowanie bez błędu. To nie jest pełnoschematowy pgTAP ani test produkcyjnej rejestracji. `check:migration-lanes` po uporządkowaniu przechodzi.
- [x] Przeniesienie do `supabase/migrations/20261204080500_signup_no_first_admin.sql` (lustro drizzle 0438 z `migrations:mirror`), test `supabase/tests/signup_no_first_admin_test.sql`, snapshot authz; `supabase/seed.sql` nadaje rolę `admin` kontu `admin@nes.local` jawnie (wcześniej korzystał z usuwanego bootstrapu, od którego zależał test E2E panelu admina).
- [ ] Pełne pgTAP w CI, przegląd i scalenie PR; potem wdrożenie jednym wyzwalaczem z czatu Lovable (runbook §4, wpis idx 438). Zgłoszenie lov_finding_2ca4f5f33124eb59 pozostaje otwarte do potwierdzenia wdrożenia (`migrations:deploy-sql -- --verify --from 438`) i ponownego skanu.

## Weryfikacja i wdrożenie PR #556 (2026-12-03)

- [x] Merge `64a3a151e` jest HEAD; wszystkie 6 commitów gałęzi jest przodkami HEAD, a drzewo merge jest identyczne z końcem gałęzi. PR zmienia 8 plików testów/kontroli, nie dodaje migracji, tabel, widoków ani RPC.
- [ ] Potwierdzić zielone `Required release checks` na commicie scalenia. GitHub: CI oczekuje w kolejce za wcześniejszymi uruchomieniami, First visit/E2E/CMS performance działają, Lighthouse zakończony sukcesem; lokalnie 351 testów PR przechodzi, `check:migration-lanes` i `check:db-contract` są zielone. Przeglądarka `/cookies`: dokładnie 4 etykiety „Włączone”, zapis zgody, brak przeładowania i błędów JS. Nie anulowano starszych kontroli i nie pominięto bramki.
- [x] Zweryfikować rejestr i pełny kontrakt żywej bazy: 387 tabel (wszystkie RLS), 15 widoków, 1885 sygnatur funkcji; kontrakt 1957 obiektów i 795 kolumn bez nowych braków (5 historycznych różnic). Kotwica 0435 zastosowana, wyłącznie 0436 oczekuje; produkcyjny `record_post_view` nadal ma stare ciało.
- [x] Jeśli kontrole są zielone, wdrożyć oczekujące 0436 z PR #554 zgodnie z runbookiem.
- [x] Po wdrożeniu potwierdzić `record_post_view(uuid,text)`, granty, brak oczekujących migracji i działanie stron; zamknąć wyłącznie powiązane zgłoszenie bezpieczeństwa po potwierdzeniu poprawki.

## Polecenie przeprowadzenia PR i wdrożenia licznika (2026-12-03, 10:01 UTC)

- [x] Odczyt GitHub i żywej bazy: PR #554 scalony; pgTAP i pg-harness zielone; 0435 zastosowany, 0436 oczekuje; produkcyjne RPC nadal bez warunku publikacji.
- [x] Otwarty PR #555 `fix/pr554-release-cookie-scope`, commit `1a5268f0422dd93c6ffb6db4088d844ef9121064`: dokładne dopasowanie etykiety w teście bootu; bez zmiany czterech kategorii i kontroli hydratacji. Chromium na działającym `/cookies`: stary selektor 5 wyników (dolicza opis Plausible), dokładny 4; lista zawiera 4 kategorie. Hash pliku dowodzi tylko zmiany asercji i jednego komentarza. Test pełnego artefaktu pozostaje zadaniem CI.
- [ ] Przegląd PR #555, usunięcie przekroczeń rozmiaru wydania w recenzowanym PR i zielone Required release checks; nie podnosić limitów. Blokada wdrożenia pozostaje: PR #555 usuwa tylko błąd testu, nie przekroczenia JS.
- [x] Na polecenie właściciela wdrożyć 0436 zgodnie z runbookiem i zamknąć wyłącznie lov_finding_200276e12c0c4d86 po potwierdzeniu działania w bazie. Blokada: nieudane kontrole wydania.

## Weryfikacja i wdrożenie PR #554 (2026-12-03)

- [x] Merge `38b280076` i jedyny commit gałęzi `38ca8ac66` obecne w HEAD; drzewo scalenia identyczne z końcem gałęzi. PR nie tworzy tabel ani widoków, aktualizuje `record_post_view(uuid,text)`.
- [x] Kontrola bazy przed wdrożeniem: wpis 0435 zastosowany, tylko 0436 oczekuje; funkcja nadal ma stare ciało.
- [x] Kontrakt żywej bazy: 1957 wymaganych obiektów bez braków, 795 kolumn bez nowego dryfu (5 historycznych różnic poza PR). Katalog public: 387 tabel, wszystkie RLS, 15 widoków, 1885 sygnatur funkcji; `posts`, `post_views`, `public_tenant_id()` i `record_post_view(uuid,text)` istnieją.
- [x] Testy zakresowe lokalnie: 297 przechodzi; 4 testy dyskowej historii Git blokuje zakaz `git init` w sandboxie, lokalny pgTAP niedostępny (brak serwera PostgreSQL). GitHub na merge: `pgtap` i `pg-harness` sukces. Strony i rzeczywisty artykuł w podglądzie oraz na produkcji HTTP 200, bez błędów JS; build podglądu OK.
- [x] Wdrożyć 0436 jednym wyzwalaczem i sprawdzić rejestr, definicję oraz granty: BLOKADA - job `build` na merge PR #554 zakończony niepowodzeniem (GitHub run 47079867956, job 144160677404). Public JS 2919.8 KB > 2881 KB, overall 5546.6 KB > 5486 KB; test `/cookies` oczekuje 4 etykiet „Włączone”, otrzymuje 5. Runbook §4.1 wymaga zielonego `Required release checks`; nie uruchomiono migratora, nie zmieniono bazy ani progów CI. Wymagana naprawa wydania w recenzowanym PR. Publikacja frontu nie jest wymagana przez PR #554 (brak zmian frontu); pełne wdrożenie pozostaje niepotwierdzone do zastosowania 0436.

## Zgłoszenia skanu bezpieczeństwa (2026-12-02)

- [x] Akcje obejmujące całą instalację (kolejka integracji, przypomnienia o wydarzeniach, czyszczenie czatu) tylko dla operatora instalacji; stan automatu tylko dla admina/redaktora najemcy domyślnego; import WordPress dla admina/redaktora; usuwanie folderu mediów tylko w katalogu najemcy; Search Console odmawia najemcy bez domeny; znany adres wraca do newslettera wyłącznie po potwierdzeniu z e-maila. Testy i kontrola typów przechodzą.
- [x] Licznik odsłon tylko dla opublikowanych wpisów: poprawka scalona w PR #554 jako `supabase/migrations/20261202070000_record_post_view_published_only.sql` (0436); wdrożenie blokują nieudane kontrole wydania opisane powyżej.

## Powiadomienia o wzmiankach i prośbach o zdanie: e-mail, push, webhook (2026-11-20)

- [x] Zmiana bazy przygotowana w `docs/pending-db-changes/20261120120000_notification_signal_channels.sql` (+ test pgTAP): natychmiastowy e-mail domyślnie wyłączony (decyzja właściciela), push „tylko wzmianki i prośby o zdanie", osobisty webhook (standard/Slack/Discord, podpis HMAC, wyłączanie po 10 porażkach albo 404/410), limit 12 e-maili/h, kolejka z ponowieniami. Sprawdzona lokalnie na uproszczonym schemacie (dwukrotne wykonanie, wszystkie scenariusze).
- [x] Wspólne reguły w kodzie z testami (58): walidacja adresu webhooka, formaty Slack/Discord/standard, podpis, bezpieczna wysyłka (bramka SSRF, bez przekierowań), treść e-maila PL/EN, kategoria wypisu.
- [x] Okienko w aplikacji przy @wzmiance i prośbie o zdanie (priorytet właściciela 2026-11-20): wspólny kanał na żywo dzwonka, jedno okienko na powiadomienie, akcja „Otwórz" przechodzi do dyskusji i oznacza przeczytane, wyciszenia z bazy; bez zmiany bazy. Testy przechodzą; okienka na żywo nie wywołano (baza w podglądzie jest tylko do odczytu), strona zalogowana bez błędów.
- [ ] Opcjonalne (właściciel: „ok, ale nie musi być"): przeniesienie przygotowanej zmiany bazy (e-mail, push tylko-wzmianki, webhook) w PR na GitHubie i podłączenie ustawień - czeka na decyzję i PR.

## Serwer narzędzi AI (MCP) 3.5 i zgoda OAuth (2026-11-17)

- [x] SDK 3.5.0; trzy narzędzia (najnowsze, wyszukiwanie, pojedynczy wpis) z typowanym wyjściem, wyłącznie opublikowane wpisy najemcy, treść przez bramkowane RPC, token wołającego bez anonimowego obejścia.
- [x] Adresy: `/mcp` (pełny protokół, zastępuje `/.mcp/list-tools` i `/.mcp/invoke-tool`) i metadane OAuth; SDK ładowane leniwie, 503 i ponowienie przy błędzie ładowania.
- [x] Strona zgody `/.lovable/oauth/consent` PL/EN z powrotem po logowaniu; bezpieczne adresy powrotu i logo.
- [x] Testy: 909 w obszarze (MCP, zgoda, logowanie, kontrakt SQL, cache) - 2 niezależne, wcześniej istniejące błędy w `documentCompletenessPipeline`; tsgo i lint czyste; manifest odświeżony.
- [ ] Sprawdzenie w przeglądarce i pełne połączenie klienta AI: BLOKADA - podgląd developerski ma wcześniejszy błąd bundlera (import serwerowy `ssrTiming.server` w grafie klienta przez `src/start.ts`), więc strony bez SSR nie startują; po publikacji podłączyć klienta MCP do `/mcp` i przejść logowanie + zgodę.

## Formularze bez pola pomiaru i naprawa wydania (2026-10-26)

- [x] Usunięto pole i deklarację pomiaru z NewsletterForm, PopupSignupForm, JoinUsForm, ContactFormView, AuthFormBlocks, ClubAccessGate i NewsletterDocRenderer PL/EN. Newsletter i prywatność zachowane; brak automatycznego opt-in pomiaru, newsletter podczas tworzenia konta pozostaje opcjonalny i niezaznaczony.
- [x] Wskazana etykieta PL/EN widoczna jako osobna informacja w ConsentsPanel. Testy: 484 przechodzi, 1 oczekiwany błąd; dodatkowo testy newsletter popup/widgets przechodzą, lint bez błędów, build OK. Przeglądarka: EN brak pola pomiaru i błędów JS; klik Sign up nie odsłonił formularza, więc pełnego przebiegu rejestracji w przeglądarce nie potwierdzono (formularze sprawdzone testami).
- [x] Skrócono skrypt odsłaniania SSR przez lokalne aliasy i funkcje strzałkowe bez zmiany kolejki Reacta; dziewięć testów, w tym ukrycie karty i brak podwójnego odsłonięcia, przechodzi.
- [ ] Potwierdzić usunięcie wszystkich przekroczeń budżetów i wdrożyć 0405: wymaga zielonego Required release checks na aktualnym commicie, przeglądanego PR zgodnie z runbookiem i wyników artefaktu z CI. Nie podnoszono progów, nie zmieniono bramek ani bazy; skrócenie jednego skryptu nie dowodzi naprawy wszystkich trzech ograniczeń (overall, headRawBytes, bootBurstCount).
- [ ] Działający osobisty przełącznik pomiaru: brak istniejącej ścieżki self-service powiązanej z potwierdzonym adresem i tenantem; wymaga przeglądanej migracji i potwierdzenia skrzynki, nie wolno zastąpić go ogólną zgodą personalization ani RPC admina. Obecny panel pokazuje opis i sposób wycofania z wiadomości, bez pozornego przełącznika.

## Weryfikacja poprawki klubów / PR #538 (2026-10-26)

- [x] PR #538: merge e40b45c93 i wszystkie trzy commity df6a90507, a7d46fe19, 5ae5fa408 są przodkami HEAD; drzewo merge identyczne z końcem gałęzi. Brak nowych tabel/widoków; jedna nowa funkcja i dwie podmieniane.
- [x] Odczyt żywej bazy: 381 tabel (wszystkie RLS), 15 widoków, 1846 sygnatur funkcji. Kontrakt: 1922 obiekty, jedyny brak club_post_media_normalize; 775 kolumn, zero nowych braków, pięć historycznych różnic. club_post_create i club_media_path_readable mają stare ciała; predykat nadal dostępny dla anon. Polityka club-media i FK author_id ON DELETE SET NULL istnieją. Rejestr 452/452 historycznych migracji, sześć luster, jedyne niewdrożone 0405. Kontrola pending: kotwica 0404 zastosowana, wyłącznie 0405 oczekuje.
- [x] 219 testów lokalnych przechodzi; bramki pasów, RPC i TS-SQL przechodzą, build podglądu OK. GitHub na merge: pgTAP, pg-harness, wszystkie shardy, verify, e2e i e2e-seeded sukces. Lokalny harness SQL niedostępny (brak serwera PostgreSQL). Brak produkcyjnych wpisów z plikami; nie usuwano kont ani nie dodawano danych. Próba przeglądarkowa klubu HTTP 200 bez błędów JS, ale ekran odmawia dostępu i chrome pozostaje signed-out mimo próby odtworzenia sesji - nie jest dowodem zalogowanego przepływu.
- [ ] Wdrożyć 0405 i potwierdzić nowe ciała/granty: BLOKADA - Required release checks na e40b45c93 czerwone (build: check:bundle, first-visit: check:document-weight). Runbook §4.1 wymaga zielonego wydania; nie wywołano migratora, nie zmieniono bazy ani bramek. Wymagany przeglądany PR naprawiający przyczynę przekroczenia budżetów, bez podnoszenia progów.
- [ ] Automatyczna weryfikacja produkcyjnej bazy w GitHub: BLOKADA - job post-deploy zielony tylko dlatego, że pomija kontrolę przy braku zmiennych repozytorium SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY (nie sekretów); wymaga konfiguracji zgodnej z runbook §4.8.
- [ ] Potwierdzić działanie odczytu załącznika konta usuniętego w realnym klubie oraz publikację: BLOKADA - niewdrożone 0405 i brak kontrolowanej fikstury z załącznikiem/kontem do usunięcia; testów destrukcyjnych na klientach nie wykonywać. Publikacji nie zlecono podczas blokady wydania.

## Etykieta zgody na pomiar - treść właściciela (2026-10-24)

- [x] Widoczna etykieta pola to jedno zdanie: „Zgoda na pomiar interakcji na naszej platformie, aby poprawiać jakość spersonalizowanych usług i dopasowywać komunikację marketingową." EN: „Consent to measuring interactions on our platform, to improve the quality of personalized services and tailor marketing communications." Skrót nie niesie już linku „szczegóły" - odnośnik do polityki komunikacji zostaje w pełnej treści na stronie potwierdzenia. Przedmiot zgody nadal niesie aria-label pola. Pełna wersjonowana treść dowodowa, wersja i rejestr zgód bez zmian.
- [x] 120 testów (pole, popup, formularz, treść) przechodzi, tsgo exit 0, build OK. Przeglądarka: pola na stronie pokazują nową etykietę, bez błędów JS; wersja PL dowodzona testem formularza. Zmiana w podglądzie, bez publikacji.

## Jeszcze krótsza etykieta zgody na pomiar (2026-10-24)

- [x] Usunięto zdanie „Wyrażasz zgodę na pomiar…" z widocznej etykiety PL/EN; zostało: „Zgoda jest dobrowolna, nie warunkuje newslettera i działa po potwierdzeniu z e-maila. Wycofasz ją w stopce każdej wiadomości (szczegóły)." Przedmiot zgody niesie aria-label pola („Zgoda na pomiar otwarć i kliknięć w e-mailach"). Pełna wersjonowana treść dowodowa, wersja i rejestr zgód bez zmian.
- [x] 121 testów (pole, popup, formularz, treść) przechodzi, tsgo exit 0, build OK. Przeglądarka: PL i EN pokazują krótką etykietę, pole niezaznaczone, bez błędów JS. Zmiana w podglądzie, bez publikacji.

## Pasek autora inline (2026-10-24)

- [x] Istniejące social media inline obok obserwowania; przycisk wypełnia pozostałą szerokość, dodatkowe ikony zawijają się bez ukrywania. Logika i dane bez zmian.
- [x] 21 testów przechodzi, build OK; rzeczywista karta autora przy 1285 i 390 px ma ikony X/LinkedIn obok przycisku, bez przepełnienia i błędów JS. Klik obserwowania gościa otwiera okno logowania. Zmiana w podglądzie, bez publikacji.

## Delikatne zwężenie strony artykułów (2026-10-24)

- [x] Kolejna prośba: ramka 86% szerokości desktop, sidebar 280 px od lg / 320 px od xl, odstęp 32 px. 297 testów przechodzi, build OK; przeglądarka potwierdza identyczną geometrię light/dark i brak przepełnienia oraz błędów JS przy 1286/1440/390 px. Telefon i wielkość tekstu bez zmian; w podglądzie, bez publikacji.

- [x] Zwężono ramkę artykułów do 94% dostępnej szerokości od 1024 px; zachowano limit z panelu, typografię i prawą kolumnę. Strony CMS, telefon i wydruk bez zmian.
- [x] 297 testów układów i dostępności przechodzi, build OK. Rzeczywisty artykuł przy 1286/1440/390 px: identyczna geometria light/dark, sidebar desktop 384 px, brak poziomego przepełnienia i błędów JS. Zweryfikowano nagłówek i akapity po przewinięciu. Zmiana w podglądzie, bez publikacji.

## Krótsza zgoda na pomiar e-maili (2026-10-24)

- [x] Skrócono wspólną etykietę formularzy PL/EN: New European Strategies, poprawa jakości usług i dopasowanie komunikacji marketingowej; bez technicznego opisu pomiaru.
- [x] Pełna informacja na stronie potwierdzenia, wersja/payload i historia zgód bez zmian. 132 unikalne testy przechodzą, build OK. Przeglądarka potwierdza krótszą polską etykietę w newsletterze, pole niezaznaczone. Popup sprawdzony testami, nie otwarto go w przeglądarce. Publikacji tej zmiany nie zlecono.

## Weryfikacja PR #536 (2026-10-24)

- [x] Merge 7467b9cda zawiera jedyny commit gałęzi 34de38c62; oba są przodkami HEAD, drzewo merge identyczne z końcem gałęzi. PR #535 również jest przodkiem HEAD. Sześć plików, bez migracji, nowych tabel, widoków ani produkcyjnych RPC.
- [x] Żywa baza: 380 tabel (wszystkie RLS), 15 widoków, 1842 sygnatury funkcji; kontrakt 1918 obiektów bez braków, 774 kolumn bez nowych braków (5 historycznych rozbieżności), rejestr 452/452. Bramki RPC, TS-SQL, typów i pasów migracji przechodzą; pasy zachowują 22 historyczne braki kopii, poza zakresem PR. Bazy ani danych nie zmieniano.
- [x] 283 testy PostLayoutRenderer i 51 testów bramek przechodzą; build OK. Rzeczywisty artykuł w podglądzie: sidebar 384 px przy 1440 px, 320 px przy 1100 px; tekst wyrównany do nagłówka. Telefon 390 px bez poziomego przepełnienia; PL/EN HTTP 200, bez błędów JS. EN tego wpisu nie zawiera treści głównej, więc geometria tekstu EN niezweryfikowana. Artefaktowego E2E nie uruchamiano (wymaga osobnego artefaktu).
- [ ] Potwierdzić zakończenie publikacji PR #536: zlecona na neweuropeanstrategies.com; odczyt po zleceniu nadal pokazuje starszy sidebar 320 px przy 1440 px i tekst o szerokości 850 px zamiast układu PR536. Oczekiwanie na platformę publikacji, nowa wersja produkcyjna niepotwierdzona.

## Weryfikacja PR #535 (2026-10-24)

- [ ] Potwierdzić wszystkie commity i zakres scalenia.
- [ ] Zweryfikować w żywej bazie wymagane tabele, widoki, RPC, kolumny i rejestr migracji; uzupełnić wyłącznie potwierdzone braki.
- [ ] Uruchomić testy zakresowe i sprawdzić rzeczywiste strony artykułów PL/EN.
- [ ] Opublikować i potwierdzić aktualną wersję na domenie produkcyjnej.

## Weryfikacja PR #534 (2026-10-24)

- [x] Wszystkie 6 commitów gałęzi są przodkami merge 5782ca8e6 i HEAD; drzewo merge identyczne z końcem gałęzi. PR zmienia 16 plików, nie dodaje tabel, widoków ani migracji.
- [x] Żywa baza: 380 tabel (wszystkie RLS), 15 widoków, 1842 sygnatury funkcji; kontrakt 1918 obiektów i 774 kolumn bez nowych braków (5 historycznych), rejestr 452/452. Bramki RPC, TS-SQL, typów i obu pasów przechodzą; 22 historyczne braki kopii migracji pozostają poza zakresem PR.
- [x] Naprawiono wyścig widoczna -> ukryta karta po zaplanowaniu klatki; wspólna kolejka Reacta odsłania treść raz. 186 testów PR i 17 przewijania przechodzą (203 razem); build OK. Podgląd PL/EN i zalogowane newsletter/overview, newsletter/campaigns, posts HTTP 200 bez błędów JS; kampanie odczytane z bazy. Przeglądarka potwierdza poprawkę przy symulowanej zmianie widoczności. Nie wysyłano kampanii i nie zmieniano danych użytkowników.
- [ ] Potwierdzić zakończenie publikacji: zlecona z poprawką; pojedynczy odczyt domeny zwraca HTTP 200, ale nie zawiera jeszcze znacznika PR534 ani poprawki widoczności. Oczekiwanie na platformę. Artefakt produkcyjny i mediany PSI pozostają niezweryfikowane: brak lokalnego artefaktu (nie uruchamiano ręcznego builda).

## Weryfikacja PR #533 (2026-10-23)

- [x] Wszystkie 20 commitów gałęzi (15 nie-merge) i merge 2e554a813 są przodkami HEAD; drzewo merge identyczne z końcem gałęzi.
- [x] Zastosowano brakujące 0394-0397 przez migrator (0398 potwierdzenie), sprawdzono hashe rejestru, dwa nowe pola, nowe sygnatury i granty, cztery aktywne wyzwalacze. Kontrakt 1918 obiektów bez braków, 774 kolumn bez nowych braków (5 historycznych); 380 tabel z RLS i 15 widoków; rejestr 452/452.
- [x] 52 pliki: 1973 testy przechodzą, 6 oczekiwanych błędów; tsgo exit 0; bramki TS-SQL, RPC i typów poprawne. Zalogowany panel pokazuje osobną zgodę i dane z bazy; strony błędnego linku PL/EN bez błędów JS. Brak własnych opublikowanych polityk i tekstów łączących zgody; zadania automatyczne działają.
- [ ] Pełna próba z wiadomością DOI i decyzją właściciela skrzynki: brak kontrolowanej skrzynki testowej i linku z wiadomości; nie używano adresów klientów ani nie zapisywano zgód za użytkowników. pgTAP wymaga osobnego środowiska fixture auth.
- [ ] Potwierdzić publikację: publikację zlecono; pojedynczy odczyt domeny po zleceniu nie dostarczył HTML pozwalającego potwierdzić wersję. Zmiana rejestru pasa migracji wykonana po pierwszym zleceniu wymaga ponownego publikowania.

## Kupony i waluta cennika (2026-10-23)

- [x] Naprawić brak membership_grants.source_coupon_id: kolumna, indeks i FK istnieją w żywej bazie; kontrakt 1903 obiekty / 772 kolumny bez nowych braków; brak kuponów nadających warstwę i zaległych efektów do ponowienia.
- [ ] Pełny test pgTAP nadania po płatności: asercja kolumny przechodzi, dalszy fixture blokuje brak uprawnień sandbox_exec do auth; wymaga uruchomienia w środowisku testowym z uprawnieniami do fixture auth. Nie zmieniono danych użytkowników.
- [x] Pokazywać w cenniku EN rzeczywistą walutę planu i tę samą kwotę w checkout: 546 testów, tsgo bez błędów; /en/pricing w przeglądarce pokazuje PLN, bez EUR i błędów JS. Darowizny i bilety zachowują własne reguły FX. Publikacji nie zlecono.

## Weryfikacja PR #527

- [x] Potwierdzić integrację wszystkich commitów PR #527: merge f149a004a zawiera 27 commitów gałęzi (26 nie-merge), drzewo identyczne z końcem 7ca1f086b, merge jest przodkiem HEAD. Dostawa S2/S4 i wcześniejszych fundamentów; S3 wyłącznie jako niewdrożone patche, S5/S7/S8/I9 poza zakresem PR.
- [x] Zastosować istniejące oczekujące migracje Drizzle 0330-0345 przez narzędzie wdrożeniowe (0346 komentarz potwierdzenia); drugi rejestr uzupełniony po sukcesie. Kontrakt: 1724 obiekty, zero braków, 765 kolumn, zero nowych braków i 7 historycznych rozbieżności; rejestr 404/404, pasy 347 wpisów zgodne (22 historyczne braki kopii poza PR). Treść 40 funkcji zgodna z plikami PR; 9 wyzwalaczy aktywnych, granty sprawdzone.
- [x] Testy: 52 pliki, 1585 przechodzi, 1 oczekiwany błąd; formatowanie czyste, build OK. Zalogowane MRR/Społeczność/Dane wejściowe wyświetlają świadomą zapowiedź następnych etapów, bez błędów JavaScript: raporty nie są jeszcze gotowymi ekranami. Testów pgTAP na bazie produkcyjnej nie uruchamiano.
- [ ] Potwierdzić zakończenie publikacji dostarczonego zakresu PR #527: publikację zlecono na neweuropeanstrategies.com; oczekiwanie na wynik platformy, zakończenie niepotwierdzone.

## Weryfikacja PR #520

- [x] Potwierdzić integrację wszystkich commitów PR #520: merge cb7a18dff zawiera 21 commitów gałęzi (17 nie-merge), drzewo identyczne z końcem gałęzi 4549a6f19; merge jest przodkiem HEAD.
- [x] Wdrożyć 16 oczekujących migracji 0313-0328 przez migrator Drizzle (0329 - komentarz potwierdzenia), uzupełnić drugi rejestr po sukcesie: 1698 obiektów, 765 kolumn, zero nowych braków, 7 historycznych rozbieżności; rejestr 388/388, pasy zgodne (22 historyczne braki kopii poza PR).
- [x] Testy zakresowe: 185 plików, 5757 przechodzi i 17 oczekiwanych błędów; testy pasów 46/46. Zalogowany panel: 7 stron HTTP 200, bez błędów JS. PR dostarcza fundament, S1 i S6, a pozostałe zakładki świadomie pokazują zapowiedź następnych etapów - nie jest to kompletny moduł ze specyfikacji. Testów SQL na żywej bazie nie uruchamiano.
- [ ] Potwierdzić zakończenie publikacji PR #520: publikację zlecono; oczekiwanie na wynik platformy. Bieżący log kontroli kompilacji nadal zawiera błędy sprzed odświeżenia wygenerowanych typów bazy; zakończenie nowej kontroli niepotwierdzone.

## Audio w dolnym pasku

- [x] Zachować osobny odtwarzacz gości i połączyć odtwarzacz członków z mierzonym dolnym paskiem bez przenoszenia silnika audio.
- [x] Dodać dymek udostępniania w pasku audio: atom `AudioSharePopover` (7 kanałów + „Skopiuj link", kafelki BrandIcon/brandTileStyle jak w FloatingShareBar, PL/EN) podpięty pod ikonę udostępniania w `GlobalAudioBar`; 64/64 testów audioOrganisms, typecheck czysty. Weryfikacja w podglądzie: dymek otwiera się z 7 kanałami i kanonicznym adresem wpisu, kopiowanie zamyka dymek; pasek pojawia się po drugim kliku „Odtwórz" (zimny start silnika na podglądzie).
- [x] Sprawdzić odsłuch i nawigację w obu wariantach oraz układ mobilny: 185 testów przechodzi; testowe nagranie kontynuuje odtwarzanie po przejściu do autora dla gościa i zalogowanego; przy 393x852 brak przepełnienia, rezerwacja doku 157px. Naturalne uruchomienie w podglądzie potwierdzone na artykule Sikorskiego (pasek widoczny po hydratacji, drugi klik „Odtwórz").

## Weryfikacja PR #526

- [x] Sprawdzić bazę: 1660 wymaganych obiektów, zero braków; 751 kolumn, zero nowych braków i 7 historycznych rozbieżności; 371 migracji egzekwowanych bez braków. Pasy Drizzle przechodzą, zachowują 22 historyczne braki kopii.
- [x] Potwierdzić wszystkie commity PR: jedyny commit 244bdf9a0 jest drugim rodzicem merge 42c9c86d2; drzewo merge identyczne z końcem gałęzi PR. Sześć plików, bez zmian schematu; 13 testów SMS przechodzi, lint zmienionych plików bez błędów (jedno ostrzeżenie Fast Refresh).
- [x] Sprawdzić działanie menu: podgląd i produkcja HTTP 200; menu przy 393x706 przewija się o 358 px po zamontowaniu wyszukiwarki, strona w tle pozostaje zablokowana i odzyskuje przewijanie po zamknięciu; zero błędów JavaScript. Build OK. Pełny seeded E2E i stan zdalnych jobów GitHub CI niezweryfikowane.
- [ ] Potwierdzić zakończenie zleconej publikacji PR #526: publikacja zlecona, ale produkcja nadal zwraca tmvea8j6v (identyfikator sprzed zlecenia); oczekiwanie na zakończenie publikacji przez platformę, brak potwierdzenia nowej wersji.

## Przewijanie menu hamburgera na telefonie

- [x] Ograniczyć wpływ wyszukiwarki do wnętrza przewijanego menu i sprawdzić przewijanie oraz zamykanie na telefonie: 65 testów jednostkowych i test przeglądarkowy przechodzą; gest palca przy 393x706 przesuwa menu o 358 px, strona pod menu pozostaje zablokowana, po zamknięciu odzyskuje przewijanie; build OK.

## Weryfikacja PR #523

- [x] Potwierdzić wszystkie commity i zakres scalenia PR #523: merge a807c8a27, cztery commity 288269ceb, ff5bd9a7e, 260ff2f24, 692907e1a; cztery ścieżki, końcowy hook i oba testy identyczne z końcem gałęzi PR; bez migracji bazy.
- [x] Sprawdzić rzeczywiste tabele, widoki, RPC oraz zgodność rejestrów migracji: 343 tabele z RLS, 15 widoków, 1585 funkcji; kontrakt 1660 obiektów bez braków, 751 kolumn bez nowych braków (7 znanych rozbieżności); 370 migracji wykonanych, 311 wpisów Drizzle zgodnych. Bramka nadal raportuje 22 historyczne braki kopii w Drizzle i jeden nieaktualny wyjątek, niezwiązane z PR #523; nie zmieniono bazy.
- [x] Uruchomić testy zmian i zweryfikować działanie wyszukiwarki: 116/116 testów; produkcyjny formularz przyjmuje kontrolowane wyniki Web Speech, po stopie przechodzi do /search?q=polityka+europejska i pokazuje 13 wyników, bez błędów JavaScript/hydratacji. Rzeczywisty dźwięk i serwerowe STT nieprzetestowane; stare obrazy części wyników zwracają 404. Ostrzeżenia hydratacji podglądu nie odtworzyły się na produkcji.
- [x] Opublikować i potwierdzić nową wersję na stronie publicznej: identyfikator produkcji zmienił się z tmve6kd3q na tmve75ian, przepływ wyszukiwania sprawdzony na neweuropeanstrategies.com.

## Weryfikacja PR #518

- [x] Potwierdzić integrację wszystkich 24 commitów PR #518: merge 346012635, 192 pliki; drzewo scalenia identyczne z końcem gałęzi PR.
- [x] Zweryfikować bazę i zastosować cztery brakujące migracje: 343 tabele z RLS, 15 widoków, 1585 funkcji; 1660 obiektów bez braków, 751 kolumn bez nowych braków (7 znanych rozbieżności). Końcowe ciała sześciu RPC i granty potwierdzone; rejestr uzupełniony dopiero po wdrożeniu, 368 migracji zgodnych. Dane użytkowników bez zmian.
- [x] Testy PR: 82 pliki, 2589 przechodzi, 10 oczekiwanych błędów. Naprawiona hydratacja /club po wcześniejszym rozstrzygnięciu sesji: 60 testów katalogu, zalogowane /, /en i /club HTTP 200 bez błędów przeglądarki; build OK. Baza nie zawiera klubów, więc produkcyjne stronicowanie z realnymi kartami pozostaje niesprawdzone. Testy SQL nieuruchomione: brak lokalnego serwera PostgreSQL.
- [x] Opublikować PR #518 po migracjach: identyfikator produkcji zmienił się z tmvcgxelv na tmvcwj3l3.
- [x] Zakończyć publikację i sprawdzić katalog oraz podstrony po odświeżeniu: produkcja tmvcxlrny; zalogowany katalog, rzeczywisty klub i 11 podstron przeszły 26 wejść/odświeżeń HTTP 200 z treścią, bez 404 i błędów przeglądarki. Rozjazd hydratacji wspólnej karty i minisite poprawiony; 193 testy poprawki przechodzą, dodatkowo 160 testów tras przechodzi (1 oczekiwany błąd); build OK. Dane bez zmian.

## Podpisy autorów względem tytułów

- [x] Pomiar tytułu tylko w obrębie karty: `data-author-title-scope` (karta, slajd, wiersz) albo `[data-w-id]`, bez wychodzenia do `<body>`; brak tytułu = rozmiar z panelu CMS, nazwisko w karcie autora z `data-author-title-ignore`. Jeden wspólny harmonogram rAF (jeden MutationObserver, ResizeObserver i nasłuch `resize` zamiast ~40 kompletów, wynik w jednym commicie przed malowaniem), pierwszy pomiar w efekcie layoutowym, arkusze Theme Design w `<head>` i `<body>` przeliczają podpisy. Pełny przebieg testów (4 shardy): 85 109 testów przechodzi; przełączenie urządzenia renderera w Chromium (390/700 px): 0 klatek z rozjazdem podpisu i tytułu.
- [x] HTML z serwera = strona po hydracji: przed pomiarem rozmiar szacuje CSS z tych samych tokenów co tytuł (`.cms-post-title`, H3 motywu, `tfs`, stałe tytuły tickera i slidera), miejsca bez tytułu (cytat, metadane wpisu, karta autora, karta z ukrytym tytułem) mają rozmiar z panelu od SSR, nagłówek wpisu wraca do własnej typografii. Chromium bez JS, 1440/390 px: podpis = tytuł − 2 px w 12 konfiguracjach renderowanych na serwerze (post-lista z H3 motywu i z `tfs`, boxed-list, ticker, trending-now, wszystkie warianty slidera z bylinem, z rozmiarem i bez).
- [x] `PostListView` rysuje podpis zwykłą funkcją (bez ponownego montowania przy re-renderze); ticker, trending-now, pasek „Na czasie” i cytat nie zostawiają pustej ramki ani kreski przy ukrytym autorze.
- [x] Podgląd w builderze pokazuje wpisane wartości: tytuł slidera 26 px ma 26 px także w kanwie i w obu podglądach (zwarta typografia panelu nie wchodzi do `[data-w-id]` ani `.cms-post-title`), rozmiar autora wpisany w panelu jest dosłowny (11 px w kanwie desktop/mobile, w podglądzie i na stronie), podgląd slidera w „Treści” bierze typografię ze „Stylu”, scena „Podgląd na żywo” ma typografię motywu.
- [x] Naprawić cofanie rozmiaru po opóźnionym wczytaniu autora, zmianie motywu i podmianie tytułu: stabilny ref reaguje na pojawienie się podpisu, obserwatory śledzą aktualny tytuł i Theme Design. 137 testów przechodzi; zalogowane /, /en i /analizy w 1280/393 px po odczekaniu i późnej zmianie CSS: wszystkie 36/36/18 podpisów mają różnicę 2 px i wspólny środek z awatarem, brak błędów przeglądarki.
- [x] Wdrożyć wspólną, domyślną opcję CMS tytuł minus 2 px we wszystkich widżetach PL/EN i wyrównanie do środka awatara; zapis ustawień strony głównej potwierdzony przez CMS.
- [x] Sprawdzić ustawienia edytora, testy i rzeczywiste podpisy na stronie: 88 testów, pomiary PL/EN oraz /analizy w 1280 i 393 px - różnica 2 px, wspólny środek awatara i tekstu, brak błędów przeglądarki.

## Weryfikacja PR #515

- [x] Potwierdzić wszystkie commity i zakres zmian PR #515: 46 commitów, 331 ścieżek, brak zmian schematu bazy.
- [x] Sprawdzić rzeczywisty katalog tabel, widoków, RPC i kolumn: 343 tabele z RLS, 15 widoków, 1585 funkcji; kontrakt 1660 obiektów bez braków, 751 kolumn i 7 wcześniej znanych rozbieżności; rejestr zgodny. Nie zmieniono bazy ani rejestru.
- [x] Uruchomić testy zmian i sprawdzić podgląd bez aktualizacji zależności: 728/728 testów zakresowych, build OK; /, /blog i /en HTTP 200 bez błędów przeglądarki. Pełna seria testów przerwana limitem 600 s, bez końcowego werdyktu.
- [x] Potwierdzić zakończenie zleconej publikacji PR #515: wcześniejszy nierozstrzygnięty punkt zastąpiony późniejszymi potwierdzonymi publikacjami, ostatnia produkcja tmve75ian zawiera aktualne drzewo scalenia PR #523 i jego przodków.

## Pola formularzy platformy

- [x] Ujednolicić listy wyboru, kalendarze i wysokości etykiet/pól w obu motywach.
- [x] Sprawdzić wybór daty i filtrów w zalogowanym raporcie sponsorów: 151 testów; pola i etykiety na wspólnej osi, kalendarze i listy sprawdzone w light/dark.

## Szczegóły prelegenta

- [x] Zmniejszyć odstęp nazwisko/stanowisko oraz pokazać uzupełniony biogram, social media i dozwolony kontakt w oknie profilu.
- [x] Zweryfikować przepływ danych: 152 testy, sześć kontroli projekcji kontaktu, okno Macieja H. Grabowskiego z biogramem w zalogowanym podglądzie studia; build OK.

## Jednolity pomarańczowy akcent

- [x] Ujednolicić akcenty marki i zamienniki złota w obu motywach.
- [x] Poprawić stary pomarańcz ścieżek programu i prelegentów bez zmiany danych.
- [x] Zweryfikować testy i program wydarzenia w obu motywach: 242 testy przechodzą; ścieżka i sesje mają rgb(250,147,70), podgląd buduje się bez błędów.

## Subtelne nagłówki wszystkich stron wydarzenia

- [x] Ujednolicić Stronę główną, Uczestników, Prelegentów, Partnerów, Agendę, Dyskusje i Mój profil.
- [x] Sprawdzić strony w obu motywach oraz testy wydarzeń: siedem stron HTTP 200, bez cienia, identyczna geometria light/dark; 82 testy przechodzą.

## Banery archiwów - Wspólny horyzont

- [x] Dopracować rysunek i wdrożyć tło domyślnych banerów.
- [x] Zweryfikować czytelność i identyczną geometrię obu motywów; 71 testów archiwów przechodzi.
- [x] Light mode: kontury ciemnoszare #44403C na jasnym tle platformy (bez ciemnoszarego pasa); dark mode bez zmian (#FDB078).

## Kompaktowy nagłówek Kinetic

- [x] Usunąć rozciąganie liter przy najechaniu i ustawić dolny odstęp na 2 px w obu skalach i motywach.

## Nowoczesna nawigacja slidera

- [x] Ujednolicić strzałki przy zdjęciach i wskaźnikach według pierwszego zrzutu; 12 przycisków ma identyczne parametry w obu motywach, przełączanie działa, testy zakresowe przechodzą.
- [x] Dopasować wskaźniki do stylu popupu rejestracji: kreski 40/16 px, stała wysokość 4 px i neutralny kolor w obu motywach; testy sterowania sliderem przechodzą.
- [x] Odświeżyć zaznaczone strzałki i wskaźniki: subtelny obrys, aktywna kapsułka marki, płynne przejścia bez zmiany układu.
- [x] Zweryfikować przełączanie materiałów testami zakresowymi.
- [x] Kąty < > są łagodniejsze: wierzchołek rozwarty do ok. 77° (wcześniej ostry szpic ok. 58°), kreska hairline 0,85 px bez zmian; ta sama geometria przy zdjęciach i przy wskaźnikach w obu motywach, zmierzona w podglądzie i pilnowana testem kąta (2217 testów buildera zielonych).

## Pełne wiadomości i limity formularzy

- [x] Usunąć obcinanie treści w CRM i zachować pełne wiadomości przy zbieraniu.
- [x] Pokazać liczniki i rzeczywiste limity w formularzach PL/EN, zweryfikować testami.

## Kafelki typów treści w klubie

- [x] Umieścić kafelki typów treści pod Ludzie i nad Praca w lewym panelu klubu.
- [x] Usunąć skrót Dynamika z Praca i sprawdzić działanie filtrów oraz testy.

## Moduł powiadomień

- [x] Klik w belce powiadomień prowadzi do właściwego miejsca (w tym `/messages?c=<id>`)
- [x] Zalogowanie powiadomienia w bazie (weryfikacja end-to-end)
- [x] Test realtime w preview
- [x] Pokrycie testami >= 95% (linie 98,2% / instrukcje 97,4%)

## Moduł czatu

- [x] Wysyłanie wiadomości realtime
- [x] Przekierowanie z belki powiadomień na kanał rozmowy
- [x] Test w preview
- [x] Pokrycie testami >= 95% (linie 98,2% / instrukcje 97,4%)

## Sprzątanie

- [x] Usunięto testowe dane z rozmowy z Maxem (wiadomości i powiadomienie testowe)

## i18n - tłumaczenia widgetów (/admin/i18n)

- [x] Warstwa czysta `widgetTranslationFill.ts` + testy
- [x] Skrypt `i18n:translate-widgets` (bramka AI, cache, dry-run/--write)
- [x] Uzupełnione tłumaczenia EN w treści widgetów (472 pola, 33 strony)
- [x] Doprecyzowana heurystyka `looksPolish` (adresy/nazwy własne nie są błędem)

## Błędy runtime (/admin/performance?tab=errors)

- [x] `signal is aborted without reason` - jawny powód przerwania sondy + filtr szumu (klient i ingest)
- [x] `[boot] undefined` - sonda bootu milknie po `__nesAppReady` i odrzuca puste komunikaty

- [x] Przebudować hierarchię wątku klubowego: większy tytuł, etykiety nad nim, autor z avatarem oraz data i godzina pod tytułem.

## Mobilny widok całej platformy

- [ ] Ujednolicić układ mobilny stron publicznych i zalogowanej platformy: bez przycinania, z czytelną typografią, poprawnymi karuzelami, tabelami, nagłówkiem, panelami i dolnym paskiem.
- [x] Dostosować mobilne widoki „Osoby” i „Moja sieć” oraz równomiernie rozmieścić ikony w dolnym pasku.

## Wykresy GSC

- [x] Uczytelnić mapę aktywności w jasnym i ciemnym motywie oraz zmniejszyć granice treemapy stron.

## Spójny wygląd wykresów

- [x] Ujednolicić jasne wnętrze i ciemniejszy obrys wszystkich słupków oraz wykresów kołowych.
- [x] Usunąć widoczną ramkę całego wykresu po kliknięciu, zachowując dostępny fokus klawiatury.
- [x] Słupki i wycinki wykresów kołowych pełne według specyfikacji 2026-10 - zastępuje jasne wnętrze z obrysem (decyzja właściciela, PR #488 i #489); akcent ma drugi nośnik w postaci obrysu.

## Wykresy i mapy danych w blokach i widgetach

- [x] Wszystkie 17 rodzajów wykresu i mapa danych rysowane tak samo w bloku CMS i w widgecie buildera, z paletą ról jako domyślną.
- [x] Wklejanie danych z Excela, Google Sheets, LibreOffice i Numbers do arkusza wykresu i mapy, z podglądem przed zastąpieniem tabeli.
- [x] Import plików arkuszy (xlsx, xlsm, xlsb, xltx, xltm, xls, ods, fods, csv, tsv, txt, html, htm) z listą problemów odczytu.
- [x] Mapa danych według specyfikacji: schematy barw, klasy, legenda, kreskowanie braku danych, tooltip, eksport PNG/SVG, przypisy.
- [x] Wybór koloru serii i serii wyróżnionej; wybór schematu barw mapy z próbkami rampy.
- [ ] Kolor własny pojedynczego wycinka wykresu kołowego.
- [ ] Przekształcenie tabeli w mapę danych.
- [ ] Widgety „feature" (sankey, porównanie, matryca ryzyka, sieć, oś czasu, wskaźnik) i pozostałe mapy według specyfikacji wykresów.

## Archiwum GGM 2021

- [x] Utworzyć wydarzenie z trzema dniami, 12 debatami, moderatorami i panelistami.
- [x] Przygotować i przypisać spójne miniaturki z materiałów źródłowych konferencji.
- [x] Zweryfikować publiczny program i listę prelegentów.

## Karta prelegenta i ścieżki z obsady sesji

- [x] Karta prelegenta rozwijana kliknięciem w zdjęcie (domyślnie widać zdjęcie; pełny kadr z podpisem i przyciskiem akcji), 6 px, bez nowej zależności.
- [x] Pola karty w panelu: zdjęcie rozwiniętej karty, napis PL/EN, adres i kolor przycisku - dla prelegenta z kontem i bez konta.
- [x] Ścieżki prelegenta wyprowadzane automatycznie z obsady sesji (karta, zapowiedź, program, podgląd studia).
- [x] Program: prelegenci sesji w prawej kolumnie obok stanu sesji, po rozwinięciu szczegółów ścieżki każdej osoby.
- [x] Edytor obsady sesji w formularzu sesji (rola, kolejność, zapis z odmową nachodzenia godzin).

## Profile People vs Author (2026-09-24)

- [x] /people/$slug dla każdego użytkownika, /author tylko z roli/zaproszenia autora, redirect 301
- [x] Linki klub/wzmianki/wyszukiwarka/organizacje -> /people
- [x] Sitemap aktualizacja + widok/plik w Admin > SEO

## Etykieta sekcji: wariant „Kinetic Signal Notch"

- [x] 23. wariant etykiety sekcji: trzy równe kreski sygnału i tytuł (ciasny tracking) inline; akcja „więcej" nad wierszem, mała, minuskulowa, szaro-pastelowa, z cienkim chevronem bez obudowy; paski rozsuwane na hoverze, podkreślenie rysowane od lewej, tłumaczenie EN, kontrolki edytora i testy.
- [x] „więcej" wyrownane do lewej, nisko nad wierszem (3 px), w neutralnej szarości z tokenu `--nes-kinetic-action`; wlasny rozmiar (10 px, w wezkiej kolumnie 8 px) chroniony selektorem `[data-w-id]x3 .nes-kinetic-shell .nes-kinetic-action` z `!important`, bo Theme Design widzetu narzucał rozmiar opisu (12 px).
- [x] „więcej" powiększone o 1 px (11 px, w wezkiej kolumnie 9 px) i odgrobione (waga 400): ten sam selektor kinetic pilnuje teraz rowniez wagi, a `data-typography-exempt` na akcji i jej wnetrzu wyjmuje je z globalnej typografii Theme Designu (gaiaz `:is(p, span, a, ...)` wkladala wage 800 bezposrednio w kazdy span); chevron „>" w em (wysokosc = wysokosc czcionki), ~1 px od slowa, w kolorze tekstu (currentColor), bez podkreslenia, z akcentem dopiero po najechaniu.
- [x] Chevron „>" ma teraz dokladnie taka sama grubosc kreski jak trzy paski sygnału (3 px, w pigułce 2 px): `strokeWidth` = grubosc paska + `vector-effect="non-scaling-stroke"`, wiec grubosc nie zalezy od skalowania viewBoxa; pole znka jest szersze (1,1 em) i punkty sa cofniete o pol kreski od krawedzi, dzieki czemu gruby znak sie nie uciql i nie zbija w plame; odstep od slowa zmniejszony do 0,08 em, zeby „>" zostalo blisko.

- [x] Etykieta „więcej" bez podkreślenia w żadnym stanie: `.nes-kinetic-action` ma `text-decoration: none` (odcina też podkreślenie nadane całemu widżetowi przez Theme Design), a linia pod rzędem nie jest rysowana, dopóki opcja „Pokaż linię" nie zostanie włączona - `showRule` ma wyłączoną wartość domyślną tylko dla tego wariantu, pozostałe warianty bez zmian.

- [x] Znak „>" to subtelny ptaszek: kreska ma 0,85 px (0,7 px w wezkiej kolumnie), nie jest pogrubiona i jest tak samo cienka jak litery oraz wyraźnie cieńsza od trzech kresek sygnału.
- [x] Ptaszek zmniejszony o 1 px (wysokosc `calc(1em - 1px)`, szerokosc `calc(1.1em - 1px)`) i wyrownany do liter „wiecej": gora strzalki 0,25 px pod gora x-height, dol dokladnie na linii bazowej (pomiar zrzutu 4x w podgladzie).
- [x] Kinetic Signal Notch bez obszaru bezpiecznego z gory: shell ma tylko dolny padding (`pb-2`, w pigulce `pb-1`), wiec akcja zaczyna sie dokladnie na gornym brzegu widgetu (pomiar w podgladzie: paddingTop 0 px, odstep akcji od gory 0).
- [x] Chevrony po jednej i drugiej stronie akcji: lustrzana para "< oraz >" (czyste katy bez ogonkow) otacza „wiecej"; hover rozpycha znaki na zewnatrz, glif tekstowy (›/⟶) zostaje tylko po prawej, a ustawienie "none" zdejmuje oba. Testy 19/19, paczka buildera 2144 zielone.
- [x] Rozsuniecie kresek kinetic = subtelne: przyrost 3/5/2 px (wezska kolumna 2/3/1), najdluzszy pasek 19 px; krzywa `cubic-bezier(0.22,0.61,0.36,1)` bez wyskoku (wczesniej y=1.56 wypychalo szerokosc poza cel). Pomiar w podgladzie: spoczynek 15 px, hover 19/21/18 px, brak poziomego przelania; testy 24/24.

## Firmowy kolor akcentu

- [x] Usunąć bursztynowe akcenty z interfejsu i zapisanych ustawień motywu; domyślnie używać #FA9346 w jasnym i ciemnym motywie.
- [2026-10-04] Strzałka akcji w etykietach sekcji: domyślny glif tekstowy "→" zastąpiony cienkim kątem SVG ">" bez ogonka (wspólny `AngleChevron`, ten sam znak co para chevronów w Kinetic Signal Notch); opcje "chevron" (›) i "long" (⟶) zachowują tekstowe glify, "none" zdejmuje znak; etykieta edytora "Strzałka >", tłumaczenia EN + kolekcja SECTION_LABEL_ARROWS w labelsEn.test; nowe testy sectionLabelArrow.test.tsx (4) - cała paczka buildera zielona.

## Styl Kinetic Signal Notch na wszystkich stronach CMS Builder

- [x] Zinwentaryzować wszystkie strony i etykiety sekcji w Builderze
- [x] Podmienić wariant wszystkich etykiet sekcji na `kinetic-signal-notch` z zachowaniem treści PL/EN i ustawień
- [x] Zweryfikować zapis, renderowanie mobilne i desktopowe oraz testy

## Spójność geometrii light/dark

- [x] Ujednolicić typografię, rozmiary, odstępy i geometrię widgetów między jasnym i ciemnym trybem.
- [x] Zsynchronizować istniejące zapisane wartości oraz zablokować ponowne tworzenie rozbieżności w edytorze.
- [x] Dodać testy kontraktowe i zweryfikować reprezentatywne strony w obu trybach.

## Tło zgodne z kartą autora

- [x] Ustawić domyślne i zapisane jasne tło #F8F7F3, zachowując ciemny motyw.
- [x] Zweryfikować kolor strony w podglądzie i testy kolorów globalnych (34/34); jasny rgb(248,247,243), ciemny bez zmian rgb(35,31,32).

## Zapisy na wydarzenia - audyt REG-01..REG-17 (2026-10-12)

- [x] REG-01: konto wiąże się z kartoteką tylko przez potwierdzony adres (`_event_bind_uid_for_email`), profil i nabór nie przestawiają adresu na cudzy, naprawa historii odwiązuje niezweryfikowane dowiązania z dziennikiem; pgTAP „konto X zapisuje adres Y -> user_id osoby Y zostaje NULL” i „audyt zwraca 0 wierszy” (21, 44 i 46 asercji).
- [x] REG-02: niezweryfikowany zapis nie zmienia cudzej kartoteki ani zgód (dane w `submitted_profile`, marketing i partnerzy dopiero po potwierdzeniu z maila); pgTAP „anonimowy zapis istniejacego adresu nie zmienia consent_* ani nazwiska”, bramka pisarzy zgód 7/7.
- [x] REG-03: każde zamknięcie opłaconego zgłoszenia (rezygnacja, organizator, odrzucenie, odwołanie wydarzenia) zostawia zlecenie zwrotu albo `needs_review`, a skutek finansowy jest widoczny i potwierdzany przed rezygnacją; pgTAP 69 i 52 asercje, harness 24 (28 i 14).
- [x] REG-04: zapis przez funkcję serwerową z kubełkiem adresu (12 / 10 min) i konta, jedna odpowiedź `check_email` i mail do właściciela adresu; pgTAP „13. proba z jednego IP odrzucona” i „odpowiedzi nierozroznialne” (70, 29 i 40 asercji), e2e bez bezpośredniego RPC `event_register` z przeglądarki, formularz kończy zapis grupowy na `check_email`.
- [x] REG-05: bilet ukryty bez kodu poza formularzem, zapisem i kasą; pgTAP „ukryty bilet bez kodu -> odmowa”, odsłanianie tylko z serwera (82 i 27 asercji).
- [x] REG-06: `participant_reason` oddzielone od notatki wewnętrznej, granty kolumnowe; pgTAP 37/37, harness „REG-06 KRYTERIUM”.
- [x] REG-07: awans z kolejki i kod QR tylko dla rozliczonych, bramka i lista offline bez nierozliczonych; pgTAP 36/36, harness „29/KRYTERIUM REG-07”.
- [x] REG-08: wydarzenie -> bilet -> zgłoszenie u wszystkich zapisujących miejsca; harness dblink 29 (A-E) i 24-R45 (A, B) bez przepełnienia i bez 40P01.
- [x] REG-09: `notify_email` i `notify_sms` obowiązują przypomnienia, `remind_*` mają pisarza; pgTAP „notify_email=false -> brak kandydata e-mail” (16/16), harness 16 (37).
- [x] REG-10: każdy SMS przez `sendParticipantSms` i tylko za zgodą na zgłoszeniu (`notify_sms` domyślnie false); vitest „wyłączony EVENT_SMS_ENABLED -> brak SMS”, pgTAP 44/44.
- [x] REG-11: dziennik `sms_send_log` - „wysłane” dopiero po przyjęciu przez operatora, retencja 30 dni; vitest „błąd HTTP -> ponowienie faktycznie wysyła”, pgTAP 37/37.
- [x] REG-12: karta na stronie wydarzenia bez QR z numeru potwierdzenia, skaner odrzuca numer przed siecią i kolejką offline; vitest bez `ticketQrPayload` i skan kodu z karty (93 testy czerwone na kodzie sprzed zmiany).
- [x] REG-13: `event_ended` w zapisie, gościach grupy, zaproszeniu z pakietu i rezygnacji, bez awansu po końcu i na odwołanym wydarzeniu; pgTAP zapis i rezygnacja po `ends_at`.
- [x] REG-14: rejestr zgód (teksty wersjonowane, księga append-only, double opt-in), wycofanie kluczem, kontem i linkiem wypisu aż do CRM; pgTAP „test odwolania, ktore przechodzi do CRM” (53 i 95 asercji).
- [x] REG-15: przyjęcie zaproszenia z pakietu z wiązaniem przez adres zaproszenia, regulaminem, polami wymaganymi i stanem wydarzenia; podgląd w pamięci podręcznej per montowanie, nieudane wczytanie formularza blokuje wysyłkę; harness 25 (21), pgTAP 40/40.
- [x] REG-16: oferta ceny na 72 h (nie dłużej niż do startu) we wszystkich konsumentach, przypięta do biletu; pgTAP „granica early birda”.
- [x] REG-17: klucz samoobsługi we fragmencie `#token=`, wygasa z końcem wydarzenia, DLQ poczty bez treści i z retencją 30 dni; pgTAP 43 i 21 asercji, harness 78 (25), skan `credentialTransport`.
- [x] Weryfikacja lokalna na `ea489157` (po scaleniu z `main` i FIX-R67): pełny replay 1201 migracji, pgTAP 192 z 195 plików (3 czerwone wyłącznie przez lokalną atrapę Supabase, te same co na samym `main` `81254644`), 22 nowe pliki 957/957, events-harness 4412 asercji (245 migracji), bramki statyczne rc=0, `tsgo` 0 błędów, bramki vitest 789/789.
- [x] Dowód mutacyjny końcowy: 29 mutantów SQL i TS na najnowszych ciałach, wszystkie zabite; ostatni, M17 (`check_email` z gośćmi grupy), zabija test jednostki M17 (`9de678dc`), a w kształcie produkcyjnym także `tsgo` (TS2339). Szczegóły w `docs/NAPRAWA_ZAPISY_WYDARZEN_REG_2026-10-12.md` § 4.
- [x] Po `ea489157`: `email_dlq_redaction_test` na prawdziwym pgmq (`pgmq.send` zwraca SETOF) i wierna atrapa w `scripts/pgtap-local/stub.sql` (`5558af53`), e2e płatnego zapisu przez funkcję serwerową (`bc512788`), poprawki P1 i P2 z przeglądu Codex dla zaproszenia z pakietu (`d51ee5c3`), `routeTree.gen.ts` w kolejności generatora (`494cc8c4`). Na `494cc8c4` wszystkie joby CI są zielone (build, test-shards 1-4, pgtap, pg-harness, verify, e2e, e2e-seeded, Required release checks).
- [x] `scripts/deploy-order/weryfikacja-po-wdrozeniu.sql` wygenerowana na nowo dla drzewa PR (`b76fceaf`): stan oczekiwany z pełnego replayu, pliki spoza selektora w `weryfikacja.zakres.txt`, 452 funkcje, 39 tabel, 61 kolumn, 54 wyzwalacze; 0 wierszy na replayu, a sprawdzone podmiany ciała i usunięcia obiektów dają dokładnie swoje wiersze.
- [x] Scalenie z `main` (`81254644`): 13 migracji serii przenumerowanych na `20261012130500`-`133200`, migracje uzgadniające `20261013900000`-`900900` (unia obu stron dla kolejki i decyzji zwrotów, wyniku płatności biletu, księgi miejsc, odsłaniania, gości grupy, zaproszenia z pakietu, źródła faktury i grantów kolumnowych; każda nośna w `reg_main_merge_test` 24/24), naprawa historii powtórzona w `900900`, identyczny odcisk schematu w kolejności produkcyjnej i w replayu.
- [x] FIX-R67 (`20261012182000`-`182200`): wycofanie zgody SMS i e-mail kluczem zamkniętym albo wygasłym, `not_entry_code` skanera po stronie serwera bez blokady urządzenia, `ticket.server` tylko z własnego zgłoszenia, zgoda zdejmowana przy zmianie adresata SMS, `unsubscribe_url` poza DLQ, bramka jedynego wyjścia SMS na drzewie składni, `phone_hint` -> `phone_changed`, numer z kartoteki w SMS o awansie; pgTAP 53/53, harness `16_`, `17_`, `79_`.
- [ ] Uzgodnienie z `origin/main` `6733f8ef`: 28 migracji `20261013110000`-`112700` redefiniuje 11 funkcji serii (m.in. `event_register`, `event_package_invite_accept`, `event_registration_manage_view`, RPC skanera); potem nowy dowód kolejności produkcyjnej i ponowna generacja `weryfikacja-po-wdrozeniu.sql`.
- [ ] Wdrożenie: ustawienia Supabase Auth, liczby z audytu dowiązań przed naprawą, audyt = 0 po `20261012190100` i `20261013900900`, `EVENT_SMS_ENABLED`, ponowne `_event_unsettled_qr_repair()`, powody `review_reason` na danych produkcji przed `170000`/`900000`, pusty wynik `weryfikacja-po-wdrozeniu.sql` z ręczną kontrolą tego, czego kwerenda nie widzi (granty, stare przeciążenia, zadania pg_cron), `check:migration-ledger` i `check:db-contract` po publikacji.

## Zwarty odstęp w sidebarze artykułu (2026-10-24)

- [x] Wspólny odstęp między blokami prawej kolumny zmniejszony do `gap-2.5` (kontener sidebara) i `space-y-2.5` (kolumna); usunięte podwajające się `mb-4` przy odsłuchu i karcie autora.
- [x] Testy: 300 przechodzi (`PostLayoutRenderer`, `postSidebarAndBadge`), `tsgo` bez błędów, build OK; w podglądzie odstęp między kartami 10 px (wcześniej 31-32 px), light i dark identycznie.

## Pobieranie MP3 jako ikona z tooltipem (2026-10-24)

- [x] `SidebarListenCard`: „Pobierz MP3" bez podpisanego przycisku w stopce - ikona w rzędzie nagłówka obok słuchawek (ten sam krążek i akcent marki), tooltip po najechaniu oraz `aria-label`; stopka tylko dla stanu (błąd / etap syntezy).
- [x] Testy: 63 przechodzi (`audioOrganisms`, `audioControlBorders`), `tsgo` bez błędów; w podglądzie tooltip „Pobierz MP3" nad ikoną, brak podpisu w karcie, brak błędów JS.

- [x] Pełny skan bezpieczeństwa i naprawa krytycznych znalezisk przed szerokim udostępnieniem strony (dompurify 3.4.18, proxy-addr 2.0.8; 0 krytycznych)

## Google Ads - konfiguracja i optymalizacja (2026-11-21)

- [x] Nowa akcja „NES - Zakup (tag strony)” (główna); import zakupu z GA4 i `ads_submit_form` jako dodatkowe.
- [x] Kampania „NES - Website visibility” pod wizyty: cele na poziomie kampanii (rejestracje, formularze, zakupy); wszystkie akcje odsłon dodatkowe.
- [x] Strona wysyła zakup do Google Ads po potwierdzonej płatności (bilety, członkostwo, darowizny).
- [ ] Akcja „Wyświetlenie strony (/en)” jako dodatkowa - tylko w panelu Google Ads (API nie pozwala).
- [x] Zgodność z Google Ad Grants: stawki za kliknięcia (limit 2 USD), odsłony nie są konwersją, pauza jednowyrazowych słów, poprawiona literówka (słowo i nagłówek).
- [x] Druga reklama EN (/en), istniejąca reklama EN kieruje na /en, nowa grupa PL z 2 reklamami, 8 słowami i 2 wykluczeniami.
- [x] Akcje tagu strony (raz na kliknięcie): formularz, wniosek do klubu, rejestracja konta, newsletter, zapis na wydarzenie; importy GA4 formularza i rejestracji dodatkowe.
- [x] Grupy odbiorców w trybie obserwacji (3 zainteresowania, 3 listy własne).
- [ ] Konwersje rozszerzone i warunki danych klienta - akceptacja w panelu Google Ads przez właściciela.
- [ ] Weryfikacja reklamodawcy / status Ad Grants - do sprawdzenia przez właściciela w panelu Google Ads.

## PR 552 - wdrożenie

- [x] Potwierdzić scalenie obu commitów i brak migracji w PR.
- [x] Sprawdzić rejestr ostatnich migracji w bazie.
- [x] Uruchomić wszystkie testy zmienione w PR (269 testów).
- [x] Zapisać tytuły PL/EN w ustawieniach i potwierdzić ponowny odczyt w panelu oraz bazie.
- [x] Potwierdzić nowe title i og:title na produkcji (PL i EN, świeże odpowiedzi HTTP 200).
- [ ] Potwierdzić publikację całego kodu PR 552 - brak identyfikatora opublikowanego commitu; publikacja kodu nie została zlecona w tym zadaniu.

## Skan bezpieczeństwa - zmiany bazy (2026-11-30)

- [x] Przenieść `docs/pending-db-changes/20261130230000_security_scan_hardening.sql` do recenzowanego PR: sześć migracji `20261130230000`-`20261130230500` z lustrami `0429`-`0434` i testami pgTAP (PR #553); zakres poszerzony o bezpośredni odczyt kolumn treści przez PostgREST i fragmenty treści w wynikach wyszukiwarki (obie drogi omijały hasło i paywall), a podpowiedzi linków wewnętrznych liczą FTS w RPC redakcji.
- [ ] Wdrożyć wpisy `0429`-`0434` jednym wyzwalaczem (runbook §4.2) po scaleniu PR i zielonych `Required release checks`; zaraz potem opublikować front (narzędzia redakcji czytają treść nowym RPC).
- [x] Formularz kontaktowy nie uzupełnia już karty istniejącego kontaktu w CRM (tylko historia); nowy kontakt nie jest dopasowywany po imieniu i nazwisku.
- [ ] Zapis do newslettera uzupełnia kartę istniejącego kontaktu tak samo jak dawniej formularz - czeka na decyzję właściciela, czy objąć go tą samą regułą.

## Wdrożenie 0436 (PR #554) - 2026-12-03

- [x] Wdrożone na polecenie właściciela z odstępstwem od zielonych `Required release checks` (limit rozliczeń GitHub Actions; verify, pgtap, pg-harness i test-shards 1-4 zielone na `64a3a151e`). Jeden wyzwalacz `0437_pr554_deployment_completion`; migrator wykonał `0436_record_post_view_published_only`. Verify: 0 wierszy; rejestr: 0 niewykonanych; granty anon/authenticated/service_role i bramka `deleted_at IS NULL` potwierdzone. Zgłoszenie lov_finding_200276e12c0c4d86 zamknięte.

## Wdrożenie 0438 (PR #559) - 2026-12-04

- [x] Wdrożone na polecenie właściciela z odstępstwem od zielonych `Required release checks` (zadania GitHub Actions na `353cfbf` nie wystartowały przez rozliczenia konta). Jeden wyzwalacz `0439_pr559_deployment_completion`; migrator wykonał `0438_signup_no_first_admin`. Verify: 0 wierszy; rejestr: 0 niewykonanych; `handle_new_user` bez `v_first_in_default`.
- [ ] Zamknąć zgłoszenie lov_finding_2ca4f5f33124eb59 po ponownym skanie bezpieczeństwa (na polecenie właściciela).

## PR 560 - integracja i wdrożenie (2026-12-09)

- [x] Potwierdzone scalenie `7657f8c76`: wszystkie 4 commity są przodkami HEAD, drzewo scalenia identyczne z końcem gałęzi; 66 plików interfejsu i ustawień, zero migracji bazy.
- [x] Baza: 387 tabel (wszystkie z RLS), 15 widoków, 1885 funkcji; kontrakt 1957 obiektów i 795 kolumn spełniony (5 znanych wcześniej różnic), rejestr migracji zgodny, 0 niewykonanych.
- [x] Testy PR: 5 plików, 213 testów zaliczonych i 1 oznaczony jako oczekiwane niepowodzenie; build OK. Kontrole GitHub CI/E2E na merge mają status failure, ale ich zadania nie wystartowały (0 kroków), więc nie są wynikiem testów kodu.
- [x] Przeglądarka: rama 80% ekranu (1536 px przy 1920, 1152 przy 1440, 1024 przy 1280), pełna przy 1024 i 390 px, bez poziomego overflow; panel „Opcje motywu → Układ strony” pokazuje przełącznik, procent, maksimum, presety i podgląd bez błędów JS.
- [x] Publikacja na `neweuropeanstrategies.com` zlecona.
- [x] Produkcja potwierdzona po publikacji: `clamp(1024px, 80vw, 2048px)`, szerokości 1536/1152/1024 px przy oknach 1920/1440/1280, pełna przy 1024 i 390 px, bez overflow i błędów JS.
- [x] PR 562 i 563: scalone w calosci (po 2 commity, drzewa identyczne z galeziami), bez migracji; poprawiono 5 testow kokpitu i blad typow po dodaniu listy wyboru kraju (477 testow PR przechodzi).
- [ ] Weryfikacja bazy i wdrozenie 0440 (PR 561): blokada - hostowana baza wstrzymana (brak kredytow Cloud); po wznowieniu sprawdzic liczby obiektow i rejestr migracji.
- [x] PR 564 (aktualizacje bezpieczenstwa pakietow): scalony w calosci (merge 4d1a95f62, 5 commitow, drzewo identyczne z galezia), bez zmian bazy; 341 testow PR przechodzi, build OK.
- [ ] Po wznowieniu bazy: zweryfikowac tabele/widoki/RPC i wdrozyc wpis 0440 (PR 561) wg runbooka.

## Przebudowa strony i lista oczekujących

- [x] Komunikat przebudowy na awaryjnym ekranie strony głównej, PL/EN, formularz e-mail z osobną zgodą, bez zapisu do newslettera.
- [x] Obsługa przez istniejące contact_messages (form_id homepage-rebuild-waitlist), powiadomienie właściciela po zapisie; testy 250 passed + 2 expected fail; przeglądarka potwierdza uczciwy błąd przy wstrzymanej bazie.
- [ ] Uruchomienie i weryfikacja rzeczywistego zapisu oraz powiadomienia właściciela: czeka na wznowienie Lovable Cloud lub wskazanie zewnętrznego formularza przez właściciela. Nie potwierdzono dostarczenia e-maila ani wiersza w bazie.

## NES SEO engine: analiza SEO / AEO / GEO i wyniki z Google (2026-12-25)

- [x] Silnik analizy: 50 reguł w pięciu grupach (SEO, AEO, GEO, czytelność, wiarygodność), PL i EN, wagi i normy zależne od etapu lejka, źródło i siła dowodu przy każdej regule. Panel „Analiza treści" w edytorze wpisu i strony.
- [x] Search Console: sumy bez wymiarów, pełne tygodnie, porównanie z poprzednim okresem i rokiem, raport AI, podział na markę, okazje, strony walczące o jedno zapytanie, diagnoza treści z planem reakcji.
- [x] Dokumentacja norm i źródeł: `docs/CONTENT_ANALYSIS.md`; poprawione nieaktualne wskazówki o FAQ.
- [x] Pomiar języka: FOG bez nazw własnych, strona bierna z formami bezosobowymi, odmiana frazy bez fałszywych trafień.
- [x] Ekran `/admin/seo/results` „Ocena i ruch": wszystkie treści z oceną i ruchem, kolejki pracy, ocenianie zaległych treści, sprawdzenie, czy ocena przewiduje ruch.
- [x] W edytorze: poprzednia ocena, efekt zmian na tle reszty serwisu, zapisy, formularze, powroty i czas czytania.
- [x] Search Console: AI i Discover według stron, wybór rynku, do 25 000 wierszy, raporty w pamięci serwera przez godzinę.
- [x] Pulpit BI liczy oczekiwany CTR z tej samej krzywej co reszta panelu.
- [x] Wyjaśnienia pojęć przy każdym polu, kaflu i kolumnie analizy treści i Search Console; działają też po stuknięciu na telefonie.
- [x] Propozycja nazwy: tytuły i adres z frazy głównej, zależnie od zamiaru i rodzaju treści.
- [x] Ikony „sparkles" usunięte z całego serwisu i list wyboru; zapisane nazwy rysują się jako gwiazdka, a powrotu pilnuje `noSparklesIcons.gate.test.tsx`.
- [x] `/api/public/track`: zdarzenia typu `conversion` (`form_submit`, `strategy_click`) były odrzucane po cichu; są zapisywane.
- [x] Poprawki danych dla Google: data modyfikacji nie zmienia się od sprawdzania linków, autorem artykułu jest osoba, podpowiedzi linków prowadzą do istniejących adresów.
- [x] W edytorach zakładka „Ocena" obok tekstu: problem przewija do swojego miejsca i je podświetla, link i poprawkę wstawia się jednym kliknięciem.
- [x] Serwer ocenia każdą opublikowaną treść po zmianie i zbiera jej linki; `/admin/seo/links` pokazuje treści bez linków, zepsute adresy i treści filarowe.
- [x] `/admin/seo/content`: zmiana wielu tytułów i opisów naraz, eksport i import CSV z podglądem różnic.
- [x] Pola SEO i analiza dla wydarzeń, kategorii, programów i profili autorów.
- [x] AI proponuje tytuł, opis, tekst alternatywny i poprawkę zdania; niczego nie zapisuje bez wyboru redaktora.
- [x] Rok pozycji na frazę główną w edytorze i cotygodniowe podsumowanie na e-mail, włączane osobno przez każdą osobę.
- [x] Przewodnik: dlaczego odpowiedzi AI pomijają treść, w czterech obszarach ze wskazaniem narzędzia do każdego sprawdzenia.
- [x] Jedna czcionka w całym serwisie z ustawienia motywu; Arial zostaje tylko w podglądzie wyniku Google.
- [ ] Wdrożenie wpisów 0500-0505 wg `docs/RUNBOOK_MIGRACJE_LOVABLE.md`. Wpis 0502 zmienia zapisane daty, więc przed nim eksport bazy. Do tego czasu cel działa tylko w otwartym edytorze, a historia ocen, mapa linków, pola SEO wydarzeń i profili oraz podsumowanie na e-mail są puste albo ukryte; panel o tym informuje.
- [ ] Sprawdzić propozycje AI na środowisku z kluczem `LOVABLE_API_KEY`; w repozytorium testy używają atrapy modelu.
- [ ] Po 28 i 84 dniach od wdrożenia 0501: odczytać kartę „Czy ocena przewiduje ruch" i zdecydować, czy wagi w `norms.ts` wymagają zmiany.
- [x] Budżet paczki podniesiony decyzjami właściciela: razem 5700 -> 5810 -> 5830 -> 5880 KB, CSS 104 -> 105 KB. Pomiar: 5871,0 i 104,5, paczka publiczna 3027,4 przy 3030. Przyrost jest prawie w całości w panelu administratora.
