# Rekrutacja: dane kandydatów, retencja CV i ścieżka przedłużania zgody

**Data:** 2026-11-23
**Status:** WDROŻONE w kodzie na gałęzi `claude/clever-clarke-debwp5`
(części D.1-D.3, D.6 i E - patrz część F); do weryfikacji przez radcę
prawnego/adwokata przed scaleniem. Procedura wewnętrzna (D.4) i rejestr
czynności (D.5) wymagają przyjęcia przez administratora.
**Administrator:** Fundacja New European Strategies, ul. Tytusa Chałubińskiego 8,
00-613 Warszawa, KRS 0001195512, NIP 7011278375
(`src/lib/legal/registration.ts`).

Dokument odpowiada na trzy pytania: (1) czy mamy aktualne regulacje dotyczące
przetwarzania danych kandydatów, (2) czy mamy zasady przechowywania CV, (3) czy
mamy ścieżkę mailingową przedłużania zgody na przetwarzanie CV. Część A opisuje
stan faktyczny ustalony w kodzie, część B luki, część C decyzje do podjęcia,
część D gotowe projekty brakujących dokumentów, część E specyfikację zmian
technicznych.

---

## A. Stan faktyczny (ustalony w repozytorium)

| Obszar                                             | Czy istnieje            | Gdzie                                                                                                                                                           | Ocena                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Polityka prywatności serwisu                       | Tak                     | `src/lib/legal/content/privacy.ts` (`/polityka-prywatnosci`, aktualizacja 2026-11-21)                                                                           | Nie zawiera ani jednego zdania o rekrutacji: brak celu, podstawy, okresu przechowywania i odbiorców danych kandydatów.                                                                                                                                                                                         |
| Dokument „RODO" (prawa osób)                       | Tak                     | `src/lib/legal/content/rodo.ts` (`/rodo`)                                                                                                                       | Ogólny, poprawny; obejmuje także kandydatów, ale nie opisuje ich sytuacji.                                                                                                                                                                                                                                     |
| Polityka przetwarzania danych (skrót rejestru)     | Tak                     | `src/lib/legal/content/dataProcessing.ts`                                                                                                                       | Brak czynności „rekrutacja" w skrócie rejestru i w okresach przechowywania.                                                                                                                                                                                                                                    |
| Rejestr czynności przetwarzania (art. 30 RODO)     | Częściowo               | `docs/RODO_REJESTR_CZYNNOSCI_HUB_2026-10.md`                                                                                                                    | Obejmuje wyłącznie hub „Przychód i lejek"; rekrutacja pojawia się tylko w zdaniu, że kandydaci nie wychodzą na szynę zdarzeń. Brak wpisu dla rekrutacji.                                                                                                                                                       |
| Klauzula informacyjna dla kandydata (art. 13 RODO) | **Nie**                 | formularz `src/components/careers/organisms/CareersApplyForm.tsx`                                                                                               | Formularz nie wyświetla klauzuli ani linku do niej.                                                                                                                                                                                                                                                            |
| Zgoda w formularzu                                 | Tak, jedna, obowiązkowa | `src/lib/i18n-careers.ts:299-300`, `src/lib/careers/applicationSchema.ts:128`                                                                                   | Treść: „Zgadzam się na przetwarzanie moich danych w celu prowadzenia rekrutacji przez New European Strategies." Wadliwa konstrukcja (sekcja B, L3).                                                                                                                                                            |
| Zgoda na przyszłe rekrutacje                       | **Nie**                 | —                                                                                                                                                               | Brak osobnego pola.                                                                                                                                                                                                                                                                                            |
| Retencja pliku CV                                  | Tak                     | `supabase/migrations/20260814110000_careers_pipeline_and_cv_retention.sql`, `src/lib/server/careerCvRetention.server.ts`, panel `/admin/hiring` → „Retencja CV" | Usuwa plik 365 dni (domyślnie, zakres 1-3650) od zamknięcia procesu (zatrudniony / odrzucony / wycofany) oraz pliki porzuconego kreatora po 24 h. Działa poprawnie, ale obejmuje tylko plik (sekcja B, L5-L7).                                                                                                 |
| Retencja pozostałych danych kandydata              | Pośrednio               | `supabase/migrations/20261020161100_data_retention_executor.sql`                                                                                                | Imię, nazwisko, e-mail, telefon, LinkedIn, link do CV i wiadomość podlegają wyłącznie ogólnej anonimizacji nieaktywnych kontaktów CRM (domyślnie 24 mies. od ostatniej aktywności, zakres 12-36).                                                                                                              |
| Ścieżka mailingowa przedłużania zgody              | **Nie**                 | —                                                                                                                                                               | Jedyny mechanizm „przedłużenia" to wewnętrzne przedłużenie kontaktu CRM przez personel (`data_retention_crm_extensions`, +12 mies., powód 3-500 znaków) bez udziału kandydata. Kandydat dostaje wyłącznie ogólną autoodpowiedź formularza kontaktowego (`buildAutoReply`, `src/lib/contact.functions.ts:138`). |
| Dowód zgody                                        | Tak                     | `contact_messages.consents` (klucz `recruitment`, treść i język)                                                                                                | Zapis istnieje, ale bez wersji treści i bez kanału wycofania dla kandydata.                                                                                                                                                                                                                                    |

**Odpowiedź skrócona:** mamy dobrze zbudowany mechanizm techniczny usuwania
plików CV, ale nie mamy żadnego dokumentu prawnego dotyczącego rekrutacji
(klauzuli informacyjnej, sekcji w polityce prywatności, wpisu do rejestru
czynności, procedury wewnętrznej) ani zgody na przyszłe rekrutacje i ścieżki
mailingowej jej przedłużania. Projekty wszystkich brakujących elementów są
w części D.

---

## B. Luki i ryzyka

**L1. Brak obowiązku informacyjnego (art. 13 RODO).** Kandydat przekazuje
imię, nazwisko, e-mail, telefon, LinkedIn i CV, nie otrzymując informacji
o administratorze (pełna nazwa fundacji, adres), celach, podstawach, okresie
przechowywania, odbiorcach i prawach. Polityka prywatności nie wypełnia tej
luki, bo rekrutacji nie opisuje. To naruszenie o najwyższym priorytecie: jest
weryfikowalne przez każdego kandydata i organ nadzorczy bez dostępu do
systemu.

**L2. Rozbieżność okresów przechowywania.** Polityka prywatności deklaruje dla
„korespondencji i zgłoszeń" do 24 miesięcy od zakończenia sprawy; panel ustawia
retencję pliku CV na 365 dni; dane kontaktowe kandydata żyją do anonimizacji
kontaktu CRM (24 mies. od ostatniej aktywności). Kandydat nie ma jak ustalić,
który okres go dotyczy, a administrator nie ma spójnej reguły do wykazania
(zasada rozliczalności, art. 5 ust. 2 RODO).

**L3. Wadliwa konstrukcja zgody.** Jedyna zgoda jest warunkiem wysłania
zgłoszenia, więc nie jest dobrowolna w rozumieniu art. 7 ust. 4 RODO
i wytycznych EDPB 05/2020. Jednocześnie dla danych z katalogu art. 22¹ § 1 KP
(rekrutacja na umowę o pracę) i dla działań przed zawarciem umowy cywilnej
zgoda nie jest właściwą podstawą: właściwe są art. 6 ust. 1 lit. b i c RODO.
Praktyczna konsekwencja: wycofanie tej „zgody" teoretycznie zmusza do
przerwania rekrutacji i usunięcia danych, choć podstawa prawna jest inna.
Ponadto zgoda wskazuje nazwę handlową („New European Strategies"), a nie
administratora („Fundacja New European Strategies").

**L4. Brak zgody na przyszłe rekrutacje.** Bez osobnej, nieobowiązkowej zgody
fundacja nie może legalnie wracać do CV odrzuconego kandydata przy kolejnym
naborze. Tymczasem uzasadnienie domyślnej wartości retencji w migracji
(`cv_retention_days`: „typowy okres, w którym rekruter wraca do odrzuconego
kandydata") zakłada dokładnie takie użycie. Przechowywanie po zakończeniu
rekrutacji bez zgody jest dopuszczalne wyłącznie w celu obrony przed
roszczeniami i wyłącznie jako przechowywanie (NSA, III OSK 2700/22), nie jako
baza do kolejnych naborów.

**L5. Retencja obejmuje tylko plik, nie zgłoszenie.** `career_cv_gc_done`
usuwa z `contact_messages.custom` wyłącznie `cv_path` i `cv_file_name`.
Po upływie retencji zostają: imię, nazwisko, e-mail, telefon, LinkedIn, treść
wiadomości, dział, rola, poziom oraz `cv_url` (link do CV na zewnętrznym
dysku), a także rekord w `crm_leads`.

**L6. CV przesłane linkiem nie podlegają retencji w ogóle.** Skan
(`career_cv_gc_scan`) wybiera zgłoszenia z niepustym `cv_path`; zgłoszenie
z samym `cv_url` nigdy nie trafia do kolejki. Link zostaje do ogólnej
anonimizacji CRM.

**L7. Proces otwarty bez górnej granicy.** „Otwarty proces nie traci CV bez
względu na wiek" (`admin.hiring.tsx:146`). Zgłoszenie pozostawione w etapie
`new` lub `screening` przechowuje CV bezterminowo (do ewentualnej anonimizacji
CRM). Brak alertu dla personelu.

**L8. Kandydat jako kontakt sprzedażowy CRM.** Zgłoszenie tworzy lead
(`crm_upsert_from_form`, `source_type = 'careers'`). Formularz rekrutacyjny
jest wyłączony ze zdarzenia `contact_message.submitted.v1`, ale nie ze
zdarzenia `crm_lead.created.v1`, którego wyzwalacz ścieżek
(`src/lib/journeys/triggers.ts:304`) nie zna pola `source_type`. Jeżeli
w panelu działa ścieżka uruchamiana utworzeniem leada, kandydat może zostać
do niej zapisany, co byłoby przetwarzaniem w celu niezgodnym z celem zbierania
(art. 5 ust. 1 lit. b RODO). Wymaga sprawdzenia aktywnych ścieżek w bazie
produkcyjnej; w repozytorium nie da się tego ustalić.

**L9. Kopie poza mechanizmem retencji.** Powiadomienie personelu
(`buildAdminNotice`, `src/lib/contact.functions.ts:166`) wysyła na skrzynkę
biura imię, nazwisko, e-mail, telefon i treść wiadomości kandydata. Te kopie
nie podlegają żadnej retencji systemowej.

**L10. Brak kanału wycofania zgody dla kandydata.** Kandydat nie ma konta,
więc panel `/profile/privacy` go nie dotyczy; jedyną drogą jest e-mail do
biura. Wycofanie zgody musi być „równie łatwe jak jej wyrażenie" (art. 7
ust. 3 RODO).

---

## C. Decyzje do podjęcia przez administratora

Każda decyzja ma rekomendację; projekty w części D przyjmują wartości
rekomendowane, zaznaczone jako `[D1]` itd., żeby po decyzji dało się je
podmienić w jednym miejscu.

**D1. Okres przechowywania danych kandydata nieprzyjętego, bez zgody na
przyszłe rekrutacje.** Spór jest realny: UODO w poradniku dla pracodawców
stoi na stanowisku, że dane należy usunąć niezwłocznie po zakończeniu
rekrutacji, a przechowywanie „na wszelki wypadek" jest niedopuszczalne;
Ministerstwo Cyfryzacji (objaśnienia z 2019 r.) dopuszcza okres odpowiadający
realnemu ryzyku roszczeń; NSA w wyroku z 20 lutego 2024 r. (III OSK 2700/22)
oddalił skargę kasacyjną Prezesa UODO i przyjął, że dane odrzuconych
kandydatów można przechowywać do upływu przedawnienia roszczeń o dyskryminację
w zatrudnieniu, tj. maksymalnie 3 lata (art. 18³ᵈ w zw. z art. 291 § 1 KP),
pod warunkiem że przetwarzanie ogranicza się do przechowywania.
**Rekomendacja: 12 miesięcy od zamknięcia procesu** (zgodne z obecnym
ustawieniem `cv_retention_days = 365`), dla całego zgłoszenia, nie tylko pliku.
Uzasadnienie: mieści się w granicy wyznaczonej przez NSA, jest krótsze niż
pełny okres przedawnienia (co ogranicza ekspozycję wobec restrykcyjnej linii
UODO), a fundacja nie ma historii roszczeń rekrutacyjnych, która uzasadniałaby
3 lata. Wariant zachowawczy: 6 miesięcy. Wariant maksymalny: 36 miesięcy.

**D2. Okres ważności zgody na przyszłe rekrutacje.** **Rekomendacja:
12 miesięcy od wyrażenia lub przedłużenia**, z możliwością kolejnych
przedłużeń wyłącznie aktywnym działaniem kandydata. Zgoda bezterminowa jest
trudna do obrony (zasada ograniczenia przechowywania, art. 5 ust. 1 lit. e
RODO), a 12 miesięcy pokrywa typowy cykl naborów małej organizacji.

**D3. Kandydat w CRM.** **Rekomendacja:** pozostawić integrację (karta
rekrutacji w CRM istnieje i jest używana), ale wykluczyć leady
`source_type = 'careers'` ze ścieżek, segmentów i kampanii, chyba że ten sam
adres ma odrębną, ważną zgodę marketingową; objąć je retencją rekrutacyjną
(D1), a nie ogólną retencją CRM.

**D4. Dane wykraczające poza art. 22¹ KP (zdjęcie, zainteresowania itp.).**
**Rekomendacja:** w formularzu poprosić, by CV ich nie zawierało, a dla
kandydatów, którzy je mimo to podają, dodać nieobowiązkowe pole zgody
(art. 6 ust. 1 lit. a RODO w zw. z art. 22¹ᵃ KP). Danych szczególnych kategorii
(zdrowie, wyznanie, poglądy) nie prosić i nie zachęcać do ich podawania.

---

## D. Projekty brakujących dokumentów

### D.1. Klauzula informacyjna dla kandydatów (art. 13 RODO)

Miejsce publikacji: nowa sekcja `rekrutacja` w polityce prywatności
(`/polityka-prywatnosci#rekrutacja`), link pod przyciskiem „Wyślij zgłoszenie"
w formularzu i w wiadomości E0. Wersja angielska jest wymagana dla
`/en`-owej wersji formularza (do przygotowania po akceptacji polskiej).

> **Informacja o przetwarzaniu danych osobowych kandydatów**
>
> **1. Administrator.** Administratorem Twoich danych osobowych jest Fundacja
> New European Strategies z siedzibą w Warszawie, ul. Tytusa Chałubińskiego 8,
> 00-613 Warszawa, wpisana do Krajowego Rejestru Sądowego pod numerem
> 0001195512, NIP 7011278375. We wszystkich sprawach dotyczących danych
> osobowych możesz pisać na adres office@neweuropeanstrategies.com (w tytule
> wystarczy słowo „RODO").
>
> **2. Cele i podstawy prawne.**
> a) Przeprowadzenie rekrutacji, do której się zgłaszasz: art. 6 ust. 1
> lit. b RODO (działania podejmowane na Twoje żądanie przed zawarciem umowy),
> a w przypadku rekrutacji na umowę o pracę także art. 6 ust. 1 lit. c RODO
> w związku z art. 22¹ § 1 Kodeksu pracy w zakresie imienia i nazwiska, daty
> urodzenia, danych kontaktowych, wykształcenia, kwalifikacji zawodowych
> i przebiegu dotychczasowego zatrudnienia.
> b) Przetwarzanie innych danych, które zawarłeś w zgłoszeniu lub CV
> z własnej inicjatywy (np. zdjęcie, zainteresowania): art. 6 ust. 1 lit. a
> RODO w związku z art. 22¹ᵃ Kodeksu pracy, wyłącznie jeżeli zaznaczyłeś
> odpowiednie pole zgody. Brak tej zgody nie wpływa na ocenę Twojego
> zgłoszenia. Prosimy, abyś nie podawał danych o zdrowiu, wyznaniu, poglądach
> politycznych ani innych danych szczególnych kategorii.
> c) Udział w przyszłych rekrutacjach: art. 6 ust. 1 lit. a RODO, wyłącznie
> jeżeli zaznaczyłeś odpowiednie pole zgody. Zgoda obowiązuje przez
> 12 miesięcy `[D2]` od jej wyrażenia lub przedłużenia.
> d) Ustalenie, dochodzenie lub obrona roszczeń związanych z rekrutacją,
> w tym roszczeń z tytułu naruszenia zasady równego traktowania: art. 6 ust. 1
> lit. f RODO (nasz prawnie uzasadniony interes). W tym celu dane są wyłącznie
> przechowywane, z dostępem ograniczonym do osób upoważnionych.
>
> **3. Dobrowolność.** Podanie danych jest dobrowolne, ale bez danych
> wymienionych w pkt 2 lit. a nie możemy rozpatrzyć zgłoszenia. Zgody z pkt 2
> lit. b i c są całkowicie dobrowolne; ich brak lub wycofanie nie może być
> przyczyną niekorzystnego traktowania.
>
> **4. Okres przechowywania.**
> a) Dane z bieżącej rekrutacji: do jej zakończenia, a następnie przez
> 12 miesięcy `[D1]` od zakończenia procesu w celu z pkt 2 lit. d.
> b) Dane objęte zgodą na przyszłe rekrutacje: do upływu okresu zgody lub do
> jej wycofania, a następnie przez okres z lit. a, jeżeli jeszcze nie upłynął.
> Przed upływem okresu zgody zapytamy Cię e-mailem, czy chcesz ją przedłużyć;
> brak odpowiedzi oznacza wygaśnięcie zgody.
> c) Jeżeli zawrzemy z Tobą umowę, dane potrzebne do jej wykonania przeniesiemy
> do dokumentacji pracowniczej albo dokumentacji umowy, gdzie obowiązują
> odrębne okresy przewidziane przepisami.
> d) Zapis treści i chwili wyrażenia lub wycofania zgody przechowujemy jako
> dowód rozliczalności (art. 7 ust. 1 RODO) przez okres przedawnienia roszczeń,
> w minimalnym zakresie (adres e-mail, treść zgody, data).
> Po upływie tych okresów dane, w tym plik CV, usuwamy lub nieodwracalnie
> anonimizujemy.
>
> **5. Odbiorcy.** Dane mogą otrzymać wyłącznie podmioty przetwarzające je
> w naszym imieniu na podstawie umowy powierzenia: dostawcy infrastruktury
> chmurowej, bazy danych i przechowywania plików, dostawca poczty
> transakcyjnej oraz, w razie potrzeby, nasi doradcy prawni. Nie przekazujemy
> danych kandydatów dostawcom reklam ani analityki i nie wykorzystujemy ich do
> marketingu.
>
> **6. Przekazywanie poza EOG.** Jeżeli dostawca przetwarza dane poza
> Europejskim Obszarem Gospodarczym, przekazanie opiera się na decyzji Komisji
> Europejskiej stwierdzającej odpowiedni stopień ochrony (w tym EU-US Data
> Privacy Framework) albo na standardowych klauzulach umownych.
>
> **7. Twoje prawa.** Masz prawo dostępu do danych i otrzymania ich kopii,
> sprostowania, usunięcia, ograniczenia przetwarzania, przenoszenia danych
> przetwarzanych na podstawie zgody lub umowy, sprzeciwu wobec przetwarzania
> opartego na prawnie uzasadnionym interesie oraz wycofania zgody w dowolnym
> momencie, bez wpływu na zgodność z prawem przetwarzania przed wycofaniem.
> Zgodę wycofasz jednym kliknięciem przez link w każdej wiadomości, którą od
> nas otrzymasz w związku z rekrutacją, albo pisząc na adres z pkt 1.
> Przysługuje Ci skarga do Prezesa Urzędu Ochrony Danych Osobowych,
> ul. Stawki 2, 00-193 Warszawa.
>
> **8. Decyzje zautomatyzowane.** Nie podejmujemy decyzji rekrutacyjnych
> wyłącznie w sposób zautomatyzowany, w tym w drodze profilowania (art. 22
> RODO). Każde zgłoszenie ocenia człowiek.

### D.2. Teksty pól formularza `/zatrudniamy`

Obecne obowiązkowe pole zgody należy **usunąć** i zastąpić poniższym układem.

Zdanie informacyjne pod przyciskiem (bez pola wyboru, bo zapoznanie się
z informacją nie jest zgodą):

> Wysyłając zgłoszenie, przekazujesz dane Fundacji New European Strategies
> w celu przeprowadzenia rekrutacji. Zasady przetwarzania, okres
> przechowywania i Twoje prawa opisujemy w
> [informacji dla kandydatów](/polityka-prywatnosci#rekrutacja).

Pole nieobowiązkowe, domyślnie niezaznaczone, klucz `recruitment_future`,
wersja `recruitment-future-2026-11`:

> ☐ Wyrażam zgodę na przetwarzanie przez Fundację New European Strategies
> moich danych osobowych zawartych w zgłoszeniu i CV w celu prowadzenia
> przyszłych rekrutacji przez 12 miesięcy od dnia wyrażenia zgody. Wiem, że
> mogę ją wycofać w każdej chwili, a przed jej wygaśnięciem otrzymam pytanie
> o przedłużenie.

Pole nieobowiązkowe `[D4]`, domyślnie niezaznaczone, klucz
`recruitment_extra_data`, wersja `recruitment-extra-2026-11`:

> ☐ Wyrażam zgodę na przetwarzanie przez Fundację New European Strategies
> danych zawartych w moim CV, które wykraczają poza zakres wymagany przepisami
> (np. zdjęcie, zainteresowania), w celu przeprowadzenia tej rekrutacji.

Wskazówka przy polu CV:

> Nie umieszczaj w CV zdjęcia, numeru PESEL, danych o zdrowiu ani innych
> informacji, które nie są potrzebne do oceny kwalifikacji.

### D.3. Zmiany w istniejących dokumentach prawnych

Polityka prywatności (`privacy.ts`), sekcja „Jakie dane zbieramy i w jakim
celu", nowy punkt:

> Dane kandydatów do pracy i współpracy: imię i nazwisko, dane kontaktowe,
> profil LinkedIn, CV (plik albo link), wybrana rola i treść zgłoszenia -
> w celu przeprowadzenia rekrutacji, a za osobną zgodą także przyszłych
> rekrutacji. Szczegóły: sekcja „Rekrutacja" niżej.

Ta sama polityka, sekcja „Jak długo przechowujemy dane", nowy punkt:

> Dane kandydatów - do zakończenia rekrutacji i przez 12 miesięcy po jej
> zakończeniu w celu obrony przed roszczeniami; za zgodą na przyszłe
> rekrutacje - do jej wygaśnięcia lub wycofania.

Nowa sekcja `id: "rekrutacja"`: pełna treść D.1. Po publikacji należy
podnieść `PRIVACY_UPDATED` w `src/lib/legal/entity.ts`.

Polityka przetwarzania danych (`dataProcessing.ts`), sekcja „Czynności
przetwarzania - skrót rejestru", nowy punkt:

> Rekrutacja: zgłoszenia, CV, etapy procesu i decyzje - działania przed
> zawarciem umowy oraz obowiązek prawny (art. 6 ust. 1 lit. b i c RODO
> w zw. z art. 22¹ KP), obrona przed roszczeniami (art. 6 ust. 1 lit. f RODO);
> baza kandydatów do przyszłych rekrutacji - wyłącznie za zgodą (art. 6 ust. 1
> lit. a RODO) ważną 12 miesięcy i przedłużaną aktywnym działaniem kandydata.

Ta sama polityka, „Okresy przechowywania", nowy punkt:

> Dane kandydatów - 12 miesięcy od zakończenia procesu rekrutacji; w bazie
> kandydatów do przyszłych rekrutacji - do wygaśnięcia lub wycofania zgody.
> Retencja obejmuje całe zgłoszenie, plik CV, link do CV i kopie w poczcie.

Po publikacji należy podnieść `DATA_PROCESSING_UPDATED`
w `src/lib/legal/registration.ts`.

### D.4. Procedura przetwarzania danych kandydatów (dokument wewnętrzny)

**§ 1. Zakres.** Procedura dotyczy wszystkich danych osób ubiegających się
o zatrudnienie lub współpracę z Fundacją New European Strategies, niezależnie
od kanału (formularz `/zatrudniamy`, e-mail, polecenie, LinkedIn) i formy
umowy (umowa o pracę, umowa cywilnoprawna, współpraca B2B, wolontariat,
staż).

**§ 2. Zasada jednego miejsca.** Dane kandydata przechowuje się wyłącznie
w module rekrutacji platformy (`/admin/careers`). CV otrzymane innym kanałem
osoba prowadząca rekrutację wprowadza do modułu, a oryginał (załącznik
e-mail, plik na dysku, wydruk) usuwa niezwłocznie, najpóźniej w ciągu 7 dni.
Zakazane jest przechowywanie CV w prywatnych skrzynkach, na dyskach
osobistych i w komunikatorach.

**§ 3. Dostęp.** Dostęp do zgłoszeń mają wyłącznie osoby z rolą personelu
upoważnione pisemnie do przetwarzania danych kandydatów. Po zakończeniu
procesu dostęp do danych przechowywanych w celu obrony przed roszczeniami ma
wyłącznie administrator lub osoba przez niego wskazana.

**§ 4. Minimalizacja.** Nie żąda się danych spoza katalogu art. 22¹ § 1 KP,
chyba że obowiązek wynika z przepisu szczególnego. Nie zadaje się pytań
o stan zdrowia, plany rodzinne, wyznanie ani poglądy. Notatki z rozmów
zawierają wyłącznie ocenę kwalifikacji związanych ze stanowiskiem.

**§ 5. Etapy i zamknięcie procesu.** Każde zgłoszenie ma etap w module
rekrutacji. Proces zamyka się zmianą etapu na „zatrudniony", „odrzucony"
albo „wycofane" niezwłocznie po decyzji. Zgłoszenie bez zmiany etapu przez
90 dni podlega przeglądowi przez osobę odpowiedzialną za rekrutację; brak
decyzji w ciągu kolejnych 90 dni oznacza zamknięcie ze statusem „odrzucony".

**§ 6. Okresy przechowywania.**

| Sytuacja                                                 | Okres                                                                                                                                                                                                                                      | Podstawa                                        | Po upływie                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------ |
| Proces otwarty                                           | do zamknięcia (z przeglądem po 90 dniach, § 5)                                                                                                                                                                                             | art. 6 ust. 1 lit. b, c RODO                    | —                                                                  |
| Odrzucony lub wycofany, bez zgody na przyszłe rekrutacje | 12 miesięcy `[D1]` od zamknięcia                                                                                                                                                                                                           | art. 6 ust. 1 lit. f RODO, tylko przechowywanie | usunięcie pliku i linku CV, anonimizacja zgłoszenia i kontaktu CRM |
| Zgoda na przyszłe rekrutacje                             | 12 miesięcy `[D2]` od wyrażenia lub przedłużenia                                                                                                                                                                                           | art. 6 ust. 1 lit. a RODO                       | jak wyżej, chyba że trwa jeszcze okres z wiersza poprzedniego      |
| Zatrudniony lub zawarta umowa                            | dane potrzebne do umowy przenosi się do dokumentacji pracowniczej lub umowy niezwłocznie; kopia rekrutacyjna w module - według tego samego ustawienia co odrzuceni (domyślnie 12 miesięcy; zalecane obniżenie do 90 dni w `/admin/hiring`) | art. 6 ust. 1 lit. b, c RODO                    | anonimizacja kopii rekrutacyjnej w module                          |
| Plik z porzuconego formularza                            | 24 godziny                                                                                                                                                                                                                                 | brak celu                                       | usunięcie                                                          |
| Kopie w poczcie (powiadomienia, załączniki)              | 7 dni od wprowadzenia do modułu                                                                                                                                                                                                            | —                                               | usunięcie                                                          |
| Zapis zgody (dowód)                                      | okres przedawnienia roszczeń po wygaśnięciu lub wycofaniu zgody                                                                                                                                                                            | art. 6 ust. 1 lit. c i f, art. 7 ust. 1 RODO    | usunięcie                                                          |

**§ 7. Wycofanie zgody i żądania.** Wycofanie zgody na przyszłe rekrutacje
realizuje się niezwłocznie, nie później niż w ciągu 3 dni roboczych. Dane
pozostają wyłącznie, jeżeli trwa jeszcze okres przechowywania z § 6 wiersz 2;
w takim przypadku kandydat otrzymuje informację o dacie usunięcia. Pozostałe
żądania z RODO realizuje się według dokumentu `/rodo`, w terminie miesiąca.

**§ 8. Zakaz wtórnego wykorzystania.** Danych kandydatów nie wykorzystuje się
do marketingu, newslettera, zaproszeń na wydarzenia, segmentacji ani ścieżek
automatyzacji, chyba że kandydat udzielił odrębnej zgody w innym kanale.
Danych kandydata bez ważnej zgody na przyszłe rekrutacje nie wolno
wykorzystać przy kolejnym naborze.

**§ 9. Korespondencja z kandydatem.** Wiadomości związane z rekrutacją
wysyła się wyłącznie według ścieżki z D.6. Nie zawierają one żadnych treści
promocyjnych.

**§ 10. Przegląd.** Procedurę przegląda się raz w roku oraz po każdej zmianie
przepisów lub orzecznictwa dotyczącego retencji danych kandydatów.

### D.5. Wpisy do rejestru czynności przetwarzania (art. 30 ust. 1 RODO)

Do dodania jako osobny dokument `docs/RODO_REJESTR_CZYNNOSCI_REKRUTACJA.md`
albo jako wpisy 11 i 12 rejestru ogólnego.

**Wpis R1: Rekrutacja**

| Pole                 | Treść                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Administrator        | Fundacja New European Strategies, dane jak w nagłówku                                                                                                                                                                                                                                                                                                                               |
| Cel                  | przeprowadzenie rekrutacji na wskazaną rolę lub zgłoszenia spontanicznego; obrona przed roszczeniami związanymi z rekrutacją                                                                                                                                                                                                                                                        |
| Podstawa             | art. 6 ust. 1 lit. b RODO; art. 6 ust. 1 lit. c RODO w zw. z art. 22¹ § 1 KP; art. 6 ust. 1 lit. a RODO w zw. z art. 22¹ᵃ KP (dane dodatkowe); art. 6 ust. 1 lit. f RODO (roszczenia)                                                                                                                                                                                               |
| Kategorie osób       | kandydaci do pracy i współpracy                                                                                                                                                                                                                                                                                                                                                     |
| Kategorie danych     | imię, nazwisko, e-mail, telefon, profil LinkedIn, CV (plik lub link) i jego treść, dział, rola, poziom doświadczenia, termin dostępności, treść wiadomości, etap procesu, ocena, notatki personelu, zapis zgód, adres IP i przeglądarka z chwili wysłania                                                                                                                           |
| Odbiorcy             | podmioty przetwarzające: infrastruktura chmurowa i baza danych, przechowywanie plików, poczta transakcyjna; doradcy prawni                                                                                                                                                                                                                                                          |
| Transfery poza EOG   | według polityki prywatności (decyzja o odpowiednim stopniu ochrony lub standardowe klauzule umowne)                                                                                                                                                                                                                                                                                 |
| Okres przechowywania | D.4 § 6                                                                                                                                                                                                                                                                                                                                                                             |
| Środki techniczne    | prywatny bucket `career-cv` z izolacją najemcy (`career_cv_path_guard`, testy `career_cv_reference_tenant_binding_test.sql`, `career_applications_tenant_isolation_test.sql`); RLS dla personelu; dziennik etapów tworzony wyzwalaczem (`career_application_log_stage`); funkcje retencji wyłącznie dla roli serwisowej (`20261007120510`); podpisane, krótkotrwałe linki do plików |
| Źródło prawdy        | `supabase/migrations/20260814110000_careers_pipeline_and_cv_retention.sql` i migracje z części E                                                                                                                                                                                                                                                                                    |

**Wpis R2: Baza kandydatów do przyszłych rekrutacji**

| Pole             | Treść                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| Cel              | kontakt z kandydatem przy kolejnych naborach                                                                |
| Podstawa         | art. 6 ust. 1 lit. a RODO                                                                                   |
| Kategorie danych | jak R1, bez notatek z oceny zamkniętego procesu, jeżeli kandydat tego zażąda                                |
| Okres            | 12 miesięcy od wyrażenia lub przedłużenia zgody; przedłużenie wyłącznie aktywnym działaniem kandydata (D.6) |
| Wycofanie        | link w każdej wiadomości rekrutacyjnej; e-mail do biura                                                     |
| Dowód zgody      | `crm_consent_log`: klucz `recruitment_future`, wersja treści, treść, kanał, chwila                          |

### D.6. Ścieżka mailingowa

**Zasady wspólne dla wszystkich wiadomości.**
Nadawca: Fundacja New European Strategies. Wiadomości mają charakter
wyłącznie informacyjny i organizacyjny; nie wolno do nich dokładać treści
promocyjnych (newsletter, wydarzenia, oferta), bo wtedy stałyby się
informacją handlową wymagającą odrębnej zgody (art. 398 ustawy - Prawo
komunikacji elektronicznej). Każda wiadomość ma stopkę z pełną nazwą i adresem
administratora, linkiem do informacji dla kandydatów i, jeżeli kandydat ma
aktywną zgodę na przyszłe rekrutacje, linkiem „Wycofaj zgodę". Linki decyzji
są podpisane, ważne wyłącznie dla adresu, na który wysłano wiadomość,
i najpóźniej do dnia wygaśnięcia zgody. Wejście na link (GET) wyświetla stronę
z przyciskami i niczego nie zmienia; decyzję zapisuje dopiero przycisk (POST).
Brak odpowiedzi nigdy nie jest traktowany jako zgoda (art. 4 pkt 11 RODO,
motyw 32). Limit: najwyżej 2 wiadomości z prośbą o przedłużenie na jeden okres
zgody.

**Schemat.**

| Kod | Zdarzenie                                                                      | Termin                                                                                                           | Odbiorca                             |
| --- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| E0  | wysłanie zgłoszenia                                                            | natychmiast                                                                                                      | każdy kandydat                       |
| E1  | zamknięcie procesu (odrzucony, wycofane)                                       | w dniu zmiany etapu                                                                                              | każdy kandydat z zamkniętym procesem |
| E2  | prośba o przedłużenie zgody                                                    | 30 dni przed wygaśnięciem                                                                                        | kandydat z aktywną zgodą             |
| E3  | przypomnienie                                                                  | 7 dni przed wygaśnięciem, jeżeli brak decyzji                                                                    | jw.                                  |
| E4  | potwierdzenie przedłużenia                                                     | natychmiast po kliknięciu                                                                                        | jw.                                  |
| E5  | potwierdzenie wycofania zgody                                                  | natychmiast po wycofaniu (po cichym wygaśnięciu - bez wiadomości: adres jest anonimizowany razem ze zgłoszeniem) | jw.                                  |
| EL  | informacja dla kandydatów sprzed zmiany formularza o uznaniu zgody (część F.2) | jednorazowo po wdrożeniu                                                                                         | kandydat z dawnego formularza        |

**E0. Potwierdzenie przyjęcia zgłoszenia**

Temat: `Otrzymaliśmy Twoje zgłoszenie - {{rola}}`

> Dzień dobry {{imię}},
>
> dziękujemy za zgłoszenie na stanowisko {{rola}}. Potwierdzamy, że do nas
> dotarło. Odpowiemy po zakończeniu wstępnej oceny zgłoszeń.
>
> Twoje dane przetwarza Fundacja New European Strategies w celu
> przeprowadzenia tej rekrutacji. Po jej zakończeniu przechowujemy je przez
> 12 miesięcy wyłącznie na wypadek ewentualnych roszczeń, a następnie usuwamy.
> {{#jeżeli zgoda_na_przyszłe}}Wyraziłeś także zgodę na udział w przyszłych
> rekrutacjach - obowiązuje ona do {{data_wygaśnięcia}}. Przed tą datą
> zapytamy, czy chcesz ją przedłużyć. Możesz ją wycofać w każdej chwili:
> {{link_wycofania}}.{{/jeżeli}}
>
> Pełna informacja o przetwarzaniu danych: {{link_klauzuli}}.
>
> Zespół Fundacji New European Strategies

**E1. Zakończenie procesu rekrutacji**

Temat: `Zakończenie rekrutacji - {{rola}}`

> Dzień dobry {{imię}},
>
> dziękujemy za udział w rekrutacji na stanowisko {{rola}}. Tym razem nie
> będziemy kontynuować procesu z Twoim udziałem.
>
> Twoje dane przechowamy do {{data_usunięcia}} wyłącznie na wypadek ewentualnych
> roszczeń związanych z tą rekrutacją, bez wykorzystywania ich w innych celach.
> Po tej dacie usuniemy je wraz z CV.
>
> {{#jeżeli brak_zgody_na_przyszłe}}Jeżeli chcesz, abyśmy wzięli Cię pod uwagę
> w kolejnych naborach, możesz wyrazić na to zgodę na 12 miesięcy:
> {{link_zgody}}. To jedyna wiadomość, w której o to pytamy; brak reakcji
> niczego nie zmienia.{{/jeżeli}}
> {{#jeżeli zgoda_na_przyszłe}}Zgodnie z Twoją zgodą zachowamy zgłoszenie
> w bazie kandydatów do przyszłych rekrutacji do {{data_wygaśnięcia}}.
> Wycofanie zgody: {{link_wycofania}}.{{/jeżeli}}
>
> Zespół Fundacji New European Strategies

Uwaga do E1: jednorazowe zaproszenie do bazy kandydatów wysyłane osobie bez
zgody mieści się w relacji, którą kandydat sam nawiązał, i w jej rozsądnych
oczekiwaniach (motyw 47 RODO), ale tylko jako pojedyncza wiadomość
organizacyjna bez przypomnień. Jeżeli administrator przyjmie wariant
zachowawczy, akapit należy usunąć.

**E2. Prośba o przedłużenie zgody**

Temat: `Czy chcesz pozostać w bazie kandydatów Fundacji New European Strategies?`

> Dzień dobry {{imię}},
>
> {{data_wyrażenia}} wyraziłeś zgodę na przetwarzanie Twoich danych i CV
> w celu przyszłych rekrutacji. Zgoda wygasa {{data_wygaśnięcia}}.
>
> Jeżeli chcesz, abyśmy nadal brali Cię pod uwagę w kolejnych naborach,
> przedłuż zgodę o 12 miesięcy: {{link_decyzji}}. Na tej samej stronie
> możesz też zaktualizować CV albo wycofać zgodę.
>
> Jeżeli nie podejmiesz decyzji, zgoda wygaśnie {{data_wygaśnięcia}}, a Twoje
> dane usuniemy{{#jeżeli trwa_okres_roszczeń}} po {{data_usunięcia}}, gdy
> upłynie okres przechowywania związany z ostatnią rekrutacją{{/jeżeli}}.
> Nie musisz nic robić, jeżeli nie jesteś zainteresowany.
>
> Zespół Fundacji New European Strategies

**E3. Przypomnienie**

Temat: `Za 7 dni wygasa Twoja zgoda na udział w przyszłych rekrutacjach`

> Dzień dobry {{imię}},
>
> przypominamy, że {{data_wygaśnięcia}} wygasa Twoja zgoda na przetwarzanie
> danych w celu przyszłych rekrutacji. Przedłużenie o 12 miesięcy:
> {{link_decyzji}}. To ostatnia wiadomość w tej sprawie; bez Twojej decyzji
> zgoda wygaśnie, a dane usuniemy.
>
> Zespół Fundacji New European Strategies

**E4. Potwierdzenie przedłużenia**

Temat: `Przedłużyliśmy Twoją zgodę do {{nowa_data_wygaśnięcia}}`

> Dzień dobry {{imię}},
>
> potwierdzamy przedłużenie zgody na przetwarzanie Twoich danych i CV w celu
> przyszłych rekrutacji do {{nowa_data_wygaśnięcia}}. Przed tą datą ponownie
> zapytamy o decyzję. Zgodę możesz wycofać w każdej chwili:
> {{link_wycofania}}.
>
> Zespół Fundacji New European Strategies

**E5. Potwierdzenie wycofania zgody lub usunięcia danych**

Temat: `Usunęliśmy Twoje dane z bazy kandydatów`

> Dzień dobry {{imię}},
>
> {{#jeżeli wycofanie}}potwierdzamy wycofanie zgody na przetwarzanie danych
> w celu przyszłych rekrutacji.{{/jeżeli}}{{#jeżeli wygaśnięcie}}Twoja zgoda
> na przetwarzanie danych w celu przyszłych rekrutacji wygasła.{{/jeżeli}}
> {{#jeżeli trwa_okres_roszczeń}}Nie będziemy już wykorzystywać Twoich danych
> w rekrutacjach. Przechowamy je wyłącznie do {{data_usunięcia}} na wypadek
> roszczeń związanych z rekrutacją z {{data_rekrutacji}}, a następnie
> usuniemy.{{/jeżeli}}{{#jeżeli brak_okresu_roszczeń}}Usunęliśmy Twoje dane
> i CV. Zachowaliśmy wyłącznie zapis wyrażenia i wycofania zgody, którego
> wymaga od nas zasada rozliczalności.{{/jeżeli}}
>
> Zespół Fundacji New European Strategies

**Strona decyzji (cel linków E1-E3).**

> Nagłówek: Twoja zgoda na udział w przyszłych rekrutacjach
> Treść: Zgoda dotyczy przetwarzania przez Fundację New European Strategies
> danych z Twojego zgłoszenia i CV w celu kolejnych naborów. Obecnie
> obowiązuje do {{data_wygaśnięcia}}.
> Przycisk główny: „Przedłuż zgodę o 12 miesięcy"
> Przycisk drugi: „Wycofaj zgodę"
> Pole opcjonalne: „Zaktualizuj CV" (wgranie nowego pliku zastępuje
> poprzedni; stary plik trafia do kolejki usunięć).
> Pod przyciskami: pełna treść zgody w wersji, której dotyczy decyzja,
> i link do informacji dla kandydatów.

---

## E. Specyfikacja zmian technicznych

Zmiany schematu wyłącznie w `supabase/migrations` z mirrorem
`bun run migrations:mirror` i wdrożeniem zgodnie z `AGENTS.md`
i `docs/RUNBOOK_MIGRACJE_LOVABLE.md`.

**T1. Formularz.** `applicationSchema.ts`: pole `consent` przestaje być
wymagane; nowe pola `futureRecruitment: boolean` i `extraDataConsent: boolean`
(domyślnie `false`). `CareersApplyForm.tsx`: zdanie informacyjne z linkiem,
dwa nieobowiązkowe pola, wskazówka przy CV; `consents` wysyła wpisy z kluczem,
treścią, wersją i językiem tylko dla zaznaczonych pól. `i18n-careers.ts`:
teksty PL/EN. Należy sprawdzić, czy `submitContactMessage` lub polityka pól
najemcy nie wymaga `consent = true` dla formularza `careers`.

**T2. Model danych.** `career_applications`: `future_consent_until
timestamptz NULL`, `future_consent_at timestamptz NULL`,
`closed_at timestamptz NULL` (ustawiane wyzwalaczem przy wejściu do etapu
zamkniętego), `review_due_at` (90 dni bez zmiany etapu). Dowód zgody
w `crm_consent_log` z kluczem `recruitment_future` i wersją treści.
Uwaga: `closed_at` jest potrzebne, bo `stage_changed_at` zmienia się także
przy ewentualnym ponownym otwarciu procesu.

**T3. Retencja całego zgłoszenia.** Rozszerzyć `career_cv_gc_scan` o:
(a) zgłoszenia z samym `cv_url`; (b) po upływie okresu `[D1]` od
`closed_at` i braku aktywnej zgody: anonimizację wiersza `contact_messages`
(wzorem `_data_retention_anonymize_lead`: imię, nazwisko, e-mail, telefon,
wiadomość, `custom`, IP, przeglądarka) oraz leada CRM, jeżeli nie ma on innej
relacji (konto, transakcja, subskrypcja, inna wiadomość); (c) wygasłą zgodę
`future_consent_until < now()` bez trwającego okresu `[D1]`. Plik nadal usuwa
job `career-cv-retention`. `career_settings` dostaje
`future_consent_months` (domyślnie 12) i `open_review_days` (domyślnie 90).

**T4. Wykluczenie z marketingu.** Dodać `source_type` do ładunku
`crm_lead.created.v1` i domyślny warunek wykluczający `careers` w zapisie na
ścieżki, segmentach i odbiorcach kampanii, o ile adres nie ma odrębnej zgody
marketingowej. Przed wdrożeniem sprawdzić w bazie produkcyjnej, czy istnieją
aktywne ścieżki uruchamiane `crm_lead.created.v1` i czy zapisały kandydatów.

**T5. Powiadomienie personelu.** Dla `form_id = 'careers'` `buildAdminNotice`
wysyła wyłącznie rolę i link do zgłoszenia w panelu, bez imienia, e-maila,
telefonu i treści.

**T6. Wiadomości E0-E5.** Szablony w systemie e-maili transakcyjnych
(PL i EN); E0 zastępuje ogólną autoodpowiedź dla formularza `careers`.
Dzienne zadanie `career-consent-notice` w `jobs-tick`: wybór E2 (wygaśnięcie
za 30 dni, brak E2 w bieżącym okresie) i E3 (za 7 dni, brak decyzji),
limit dzienny na najemcę, idempotencja na parze (zgłoszenie, okres zgody).
Token decyzji: wzorzec z próśb o potwierdzenie newslettera
(`hub_i9d_y2_reconfirm_test.sql`) - podpisany, związany z adresem, ważny do
`future_consent_until`.

**T7. Strona decyzji.** Publiczna trasa (np. `/zatrudniamy/zgoda`):
GET bez zmiany stanu, POST zapisuje przedłużenie albo wycofanie, wpis do
`crm_consent_log` z wersją treści, aktualizacja `future_consent_until`,
wysyłka E4 lub E5. Wycofanie bez trwającego okresu `[D1]` uruchamia T3
natychmiast.

**T8. Panel.** `/admin/careers`: kolumna „zgoda do", oznaczenie zgłoszeń do
przeglądu (`review_due_at`), filtr „baza kandydatów". `/admin/hiring` →
„Retencja CV": opis zmieniony z „plik CV" na „zgłoszenie i CV", nowe pola
ustawień z T3.

**T9. Testy.** pgTAP: retencja zgłoszeń z samym linkiem, anonimizacja całego
zgłoszenia, wygaśnięcie zgody, brak anonimizacji przy aktywnej zgodzie
i otwartym procesie, wykluczenie `careers` ze ścieżek. Vitest: formularz
(pola nieobowiązkowe, brak blokady wysyłki), strona decyzji (GET nie zmienia
stanu), szablony E0-E5.

**Kolejność wdrożenia.** (1) D.1 i D.3 w dokumentach prawnych oraz T1 -
usuwa najpoważniejszą lukę L1 i L3 bez zmian schematu; (2) T4 i T5 -
zamykają ryzyko wtórnego wykorzystania danych; (3) T2, T3, T8 - spójna
retencja; (4) T6, T7 - ścieżka mailingowa; (5) D.5 rejestr po wdrożeniu
mechanizmów, z odniesieniami do migracji i testów.

---

## Źródła

1. Rozporządzenie Parlamentu Europejskiego i Rady (UE) 2016/679 z dnia
   27 kwietnia 2016 r. w sprawie ochrony osób fizycznych w związku
   z przetwarzaniem danych osobowych (RODO). _Dziennik Urzędowy UE_ L 119,
   4.05.2016, s. 1-88. https://eur-lex.europa.eu/eli/reg/2016/679/oj.
2. Ustawa z dnia 26 czerwca 1974 r. - Kodeks pracy, t.j. Dz.U. 2025 poz. 277,
   art. 18³ᵃ, 18³ᵈ, 22¹, 22¹ᵃ, 22¹ᵇ, 291. Tekst art. 22¹ᵃ:
   https://lexlege.pl/kp/art-22-1a/.
3. Europejska Rada Ochrony Danych. _Wytyczne 05/2020 dotyczące zgody na
   mocy rozporządzenia 2016/679_, wersja 1.1, 4 maja 2020 r.
   https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-052020-consent-under-regulation-2016679_en.
4. Naczelny Sąd Administracyjny, wyrok z 20 lutego 2024 r., III OSK 2700/22;
   omówienie: „NSA: Dane kandydatów do pracy można przechowywać 3 lata."
   _Gazeta Prawna_.
   https://www.gazetaprawna.pl/prawnik/orzecznictwo/artykuly/10959593,nsa-dane-kandydatow-do-pracy-mozna-przechowywac-3-lata.html.
5. Polska Agencja Rozwoju Przedsiębiorczości. „Retencja danych kandydata do
   pracy, który nie został zatrudniony - co wynika z wyroku NSA."
   https://www.parp.gov.pl/component/content/article/86472:retencja-danych-kandydata-do-pracy-ktory-nie-zostal-zatrudniony-co-wynika-z-wyroku-nsa.
6. „Co zrobić z CV po zakończeniu rekrutacji - wytyczne UODO." _Prawo.pl_.
   https://www.prawo.pl/kadry/co-zrobic-z-cv-po-zakonczeniu-rekrutacji-wytyczne-uodo,309657.html.
7. „RODO w rekrutacji - objaśnienia prawne Ministra Cyfryzacji." _Prawo.pl_.
   https://www.prawo.pl/biznes/rodo-w-rekrutacji-objasnienia-prawne-ministra-cyfryzacji,360289.html.
8. Clifford Chance. _Okres retencji danych osobowych pozyskanych w trakcie
   rekrutacji personelu_. Styczeń 2019.
   https://www.cliffordchance.com/content/dam/cliffordchance/briefings/2019/01/okres-retencji-danych-osobowych-pozyskanych-w-trakcie-rekrutacji-personelu.pdf.

Uwaga metodologiczna: tekst wyroku III OSK 2700/22 i poradnika UODO
„Ochrona danych osobowych w miejscu pracy" przywołano za omówieniami (poz. 4-6);
przed publikacją D.1 prawnik powinien zweryfikować je w CBOSA
(orzeczenia.nsa.gov.pl) i na uodo.gov.pl.

---

## F. Stan wdrożenia (2026-11-23)

### F.1. Co zostało wdrożone

| Element                                                                                                                                                                                                                                                                             | Gdzie                                                                                                                                                                                     | Dowód                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Formularz bez obowiązkowej zgody, klauzula z linkiem, dwie zgody nieobowiązkowe (wersjonowane, treść kanoniczna)                                                                                                                                                                    | `src/components/careers/organisms/CareersApplyForm.tsx`, `src/lib/careers/recruitmentConsent.ts`                                                                                          | `careersApplyForm*.test.tsx`, `recruitmentConsent.test.ts`                                                      |
| Serwer: kanonizacja zgód, brak zastępczej „zgody RODO", blokada newslettera z formularza rekrutacyjnego, E0 z linkiem wycofania, powiadomienie personelu bez danych osobowych                                                                                                       | `src/lib/contact.functions.ts`, `src/lib/careers/recruitmentEmails.ts`                                                                                                                    | `contactFunctions.test.ts` (sekcja RODO), `recruitmentEmails.test.ts`                                           |
| Klauzula art. 13 w polityce prywatności (PL/EN), wpisy w polityce przetwarzania                                                                                                                                                                                                     | `src/lib/legal/content/privacy.ts` (`#rekrutacja`), `dataProcessing.ts`                                                                                                                   | `recruitmentNoticeLegal.test.ts`                                                                                |
| Migracja: zgoda na przyszłe rekrutacje, `closed_at`, retencja CAŁEGO zgłoszenia z bezpiecznym startem 14 dni, ochrona CV ważną zgodą, decyzja z linku, kolejka E1/E2/E3/EL, uznanie zgody kandydatów sprzed zmiany, kolumny systemowe poza zasięgiem personelu (GRANT na kolumnach) | `supabase/migrations/20261123120000_careers_future_consent_application_retention.sql` (lustro 0418)                                                                                       | `scripts/careers-harness/runtime_test.sql` sekcje 19-25, pgTAP `careers_future_consent_retention_test.sql` (38) |
| Granica z CRM: kandydat bez innej relacji poza ścieżkami komunikacji i integracjami zewnętrznymi; ogólna retencja CRM pomija kontakt z żywym zgłoszeniem                                                                                                                            | `supabase/migrations/20261123120100_journeys_exclude_careers_leads.sql` (lustro 0419), predykat `_crm_lead_recruitment_only`                                                              | pgTAP j.w. (sekcje 5-7), istniejące suity `journeys_*`                                                          |
| Job: retencja zgłoszeń, dren plików, wiadomości E1-E3/EL - trzy osobne kroki, awaria każdego widoczna w wyniku przebiegu                                                                                                                                                            | `src/lib/careers/consentNotices.server.ts`, kroki `careerApplicationRetention`, `careerCvRetention`, `careerConsentNotices` w `community-cron`                                            | `consentNotices.server.test.ts`, `-community-cron.test.ts`                                                      |
| Link decyzji kandydata (HMAC, nonce jednorazowy, GET bez skutków, POST z przycisku, strona w języku wiadomości, `private, no-store`)                                                                                                                                                | `src/routes/api.public.careers.consent.ts`, `src/routes/rekrutacja.zgoda.tsx`, `src/lib/careers/futureConsentToken.server.ts` na wspólnej fabryce `src/lib/http/nonceLinkToken.server.ts` | `-api.public.careers.consent.test.ts`, `futureConsentToken.test.ts`, `nonceLinkToken.test.ts`                   |
| Panel: status zgody, podstawa (w tym uznanie z dawnego formularza), filtr i znacznik „Baza kandydatów", zgoda na dane ponad art. 22¹ KP, anonimizacja, oznaczenie „Do przeglądu"                                                                                                    | `src/routes/admin.careers.tsx`, `src/lib/careers/recruitmentLayer.ts`                                                                                                                     | `adminCareersRoute.test.tsx` (sekcja RODO), `recruitmentLayer.test.ts`                                          |

### F.2. Decyzja administratora: kandydaci sprzed zmiany formularza

Polecenie administratora (2026-11-23): „osoby, które już wysłały CV - domyślnie
niech mają akceptację włączoną - taka była ich intencja do wysłania - my
ubieramy to prawnie w szczegóły".

Wykonanie (`_career_legacy_future_consent_backfill`, punkt I migracji):

- podstawa: zgoda z dawnego formularza („Zgadzam się na przetwarzanie moich
  danych w celu prowadzenia rekrutacji przez New European Strategies.") -
  treść nie zawężała celu do jednego naboru, a zgłoszenia spontaniczne z natury
  dotyczyły rekrutacji w ogóle; uznajemy ją za obejmującą przyszłe rekrutacje;
- okres: 12 miesięcy OD ZGŁOSZENIA, nie krócej niż 45 dni od wdrożenia (czas na
  informację EL i prośby E2/E3); brak odpowiedzi na prośbę o przedłużenie =
  wygaśnięcie i anonimizacja zgodnie z retencją;
- przejrzystość: jednorazowa wiadomość EL z linkiem do strony decyzji
  (wycofanie albo świadome udzielenie na 12 miesięcy) oraz zdanie w klauzuli
  `/polityka-prywatnosci#rekrutacja`;
- rozliczalność: wpis w `crm_consent_log` (`careers-legacy-consent`,
  wersja `recruitment-legacy-2026-11`) opisuje UZNANIE wcześniejszej zgody,
  nie nowe oświadczenie; panel pokazuje podstawę „uznana z dawnego formularza";
- wyłączenia: osoby zatrudnione, kandydaci, którzy sami wycofali zgłoszenie,
  zgłoszenia zanonimizowane, zgłoszenia z CV już usuniętym dawną retencją
  pliku (EL nie może twierdzić, że je trzymamy), zgłoszenia bez dawnej zgody;
- wysyłka EL: najwyżej 200 wiadomości na najemcę w ciągu doby, żeby zaległość
  historyczna nie wyszła jednym rzutem z domeny poczty transakcyjnej; wpis
  w rejestrze zgód w języku zgłoszenia.

**Ryzyko prawne (do oceny przez prawnika).** RODO nie zna zgody domniemanej:
zgoda wymaga wyraźnego działania (art. 4 pkt 11), bierność nie jest zgodą
(motyw 32), a pole zaznaczone domyślnie nie jest ważną zgodą (TSUE,
C-673/17 Planet49). Organ nadzorczy może uznać, że dawna treść („w celu
prowadzenia rekrutacji") obejmowała wyłącznie rekrutację, na którą kandydat
aplikował, a wtedy przetwarzanie w bazie kandydatów do czasu reakcji na EL/E2
byłoby pozbawione podstawy (por. upomnienie Prezesa UODO z 2022 r. za
nieusunięcie danych kandydatki, sprawa zakończona wyrokiem NSA
III OSK 2700/22). Rozwiązanie ogranicza to ryzyko - okres liczony od
zgłoszenia, jawność, jednorazowe łatwe wycofanie, wygaśnięcie bez odpowiedzi -
ale go nie usuwa. Wariant bezpieczniejszy, gdyby prawnik go zalecił: zamiast uznania
zgody - wyłącznie jednorazowa wiadomość z prośbą o świadome udzielenie zgody
(link „grant"), bez ustawiania `future_consent_until` z mocy wstecznej; zmiana
dotyczy wyłącznie funkcji `_career_legacy_future_consent_backfill` i treści EL,
reszta ścieżki zostaje bez zmian.

### F.3. Wdrożenie (kolejność)

1. Recenzja prawna części D.1 i F.2, decyzja o wariancie F.2.
2. PR z gałęzi, zielone `Required release checks`.
3. Baza: wpisy dziennika idx 418-419 (lustra 0418, 0419) zgodnie z
   `docs/RUNBOOK_MIGRACJE_LOVABLE.md` §4 (migracja przed publikacją frontu -
   nowy formularz zakłada kolumny procesu; stary front działa na nowej bazie).
4. Publikacja frontu. Jeżeli `/admin/versions` ma opublikowaną wersję polityki
   prywatności, trzeba opublikować nową wersję z treści bazowej - opublikowana
   wersja ma pierwszeństwo przed kodem.
5. Sekret `SESSION_SECRET` musi być ustawiony w środowisku serwera (podpis
   linków; bez niego E0 podaje adres e-mail zamiast linku, a E1-E3 czekają).
6. Przez 14 dni po wdrożeniu retencja zgłoszeń działa w trybie podglądu;
   liczniki w wyniku joba `career-cv-retention`
   (`careerApplicationRetention.preview`).
7. Okres przechowywania jest zablokowany w bazie na wartości z klauzuli:
   migracja wyrównuje `career_settings.cv_retention_days` do 365 i dodaje
   `CHECK (cv_retention_days = 365)`; panel `/admin/hiring` pokazuje okres
   tylko do odczytu. Zmiana okresu = nowa wersja klauzuli i migracja.
8. Wycofanie zgody na dane ponad art. 22¹ KP kandydat zgłasza e-mailem;
   personel zapisuje je w `/admin/careers` przyciskiem „Zapisz wycofanie
   zgody na dane dodatkowe" (wpis `given = false` w rejestrze zgód, chwila
   na wierszu procesu, karta przypomina o pominięciu zdjęcia i danych
   dodatkowych w ocenie oraz o prośbie o CV bez nich).

### F.4. Poprawki po przeglądzie (2026-11-23)

Przegląd wielowymiarowy PR (logika SQL, bezpieczeństwo, serwer, interfejs,
treści prawne, CI) z weryfikacją każdego ustalenia przez trzech niezależnych
recenzentów. Wprowadzone poprawki:

- personel nie zmienia kolumn zgody, nonce, zamknięcia, znaczników wiadomości
  ani anonimizacji (dotąd PATCH z panelu mógł sfałszować dowód zgody albo
  wymusić usunięcie danych) - GRANT UPDATE wyłącznie na polach procesu;
- ogólna retencja CRM nie anonimizuje już kontaktu z żywym zgłoszeniem
  (dotąd kandydat z przedłużoną zgodą albo otwartym procesem tracił dane po
  okresie CRM, a CV zostawało sierotą);
- blokada ścieżek opiera się na danych (brak innej relacji), nie na stemplu
  `source_type = careers`, który zostawał na zawsze i blokował późniejsze
  ścieżki serwisowe (wydarzenia, konto, klub);
- zdarzenia `crm_lead.*` kontaktu wyłącznie rekrutacyjnego nie trafiają do
  integracji zewnętrznych (HubSpot, Slack, webhook, CRM partnera) - zgodnie
  z klauzulą „Odbiorcy";
- E1 zaprasza do bazy kandydatów raz na zgłoszenie i nigdy po wycofaniu
  zgody; każde zamknięcie procesu ma własny klucz idempotencji;
- anonimizacja: ponowne sprawdzenie warunków pod blokadą wiersza, wpis
  wygaśnięcia zgód rekrutacyjnych w rejestrze, zanonimizowany dziennik
  wysyłek rekrutacyjnych, wyciszone zdarzenie `crm_lead.updated.v1`;
- skan retencji: wiersze najemcy w podglądzie nie blokują usuwania danych
  u pozostałych najemców;
- job: awaria usuwania danych albo poczty do kandydatów to awaria przebiegu
  (dotąd `ok: true`); nieudane zakolejkowanie poczty nie blokuje ponowienia;
- treści: okres przechowywania i termin zgody z bazy (E0), rozdzielone cele
  w E1 przy ważnej zgodzie, „kolejne 12 miesięcy od dnia decyzji" (E2/E3),
  temat E5 potwierdzający decyzję kandydata, wycofanie na stronie jednym
  przyciskiem (EL, klauzula), okres przechowywania dowodu zgody, odbiorcy,
  kanały wycofania zgody na dane dodatkowe;
- optymalizacje: kolejka wiadomości bez materializacji całego złączenia
  (indeksy pod faktyczne zapytania), domena najemcy z tej samej funkcji
  (jedno zapytanie mniej), wspólny typ `RpcCallable`, wspólna fabryka tokenów
  linków (także fail-closed dla linku newslettera), typy kolumn w
  `types.ts` zamiast rzutowań, treści zgód poza chunkami publicznych
  formularzy.

Druga runda (decyzja administratora 2026-11-23, „wdróż każdy element"):

- okres przechowywania zablokowany na 365 dni (CHECK w bazie, pole tylko do
  odczytu, E0 bez zapytania o ustawienia);
- zapis wycofania zgody na dane ponad art. 22¹ KP przez personel
  (`career_extra_data_consent_withdraw`: admin albo redaktor najemcy z sesji,
  wpis w rejestrze zgód, stan na karcie zgłoszenia);
- CI odziedziczone z `main`: formatowanie i lint (15 plików konsoli zgód
  i analityki), test HW-2 (reguły zgód przesunięte nad szablon typografii
  w `styles.css`), test tras kampanii newslettera (częściowy mock
  `@tanstack/react-start`), `zodClientOrphans` (schematy CAPI Meta/X jako
  `/* @__PURE__ */`), czystość ścieżki bootowania (rodzina `conversions`
  poza `app-initial` - liść `adsConversion.ts`);
- budżet OVERALL podniesiony decyzją właściciela do 5486 KB z rozbiciem
  przyczyn w `scripts/check-bundle-size.ts`.
