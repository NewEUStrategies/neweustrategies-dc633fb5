# Wytyczne dotyczące reklam - poprawki do wklejenia w CMS (2026-11)

Stan: 2026-11-24. Dotyczy strony `/wytyczne-dotyczace-reklam`. Strona nie ma trasy w kodzie: renderuje ją
`src/routes/$.tsx` z wiersza `public.pages` (`id = 38a009f6-e32e-43ab-a8d4-39e5036f51c3`, treść
zasiana migracją `20260727054734_06e67e97-…sql`). Zmiana treści odbywa się w edytorze stron
(`/admin/pages`), nie w repozytorium; ten plik niczego w bazie nie zmienia.

Źródło tekstu aktualnego: opublikowana strona pobrana 2026-11-24. Cytaty poniżej są dosłowne,
skrócone wielokropkiem tam, gdzie zmiana nie dotyczy całego akapitu.

## 1. Najważniejsze problemy

1. **Tekst jest adaptacją cudzych wytycznych i odwołuje się do nieistniejących jednostek.** Struktura i
   sformułowania odpowiadają publicznym wytycznym reklamowym agencji Reuters: „Trust Principles”,
   jednostka content marketingu „Plus”, „Professional”, „Redaktor ds. Etyki i Standardów”, wytyczne
   FDA dla reklamy leków w USA. W repozytorium nie ma śladu jednostek „New European Strategies Plus”,
   „New European Strategies Professional”, „Redaktora ds. Etyki i Standardów”, „Zespołu ds.
   Prywatności” ani przyjętych przez Fundację „Trust Principles”. Dokument przypisuje więc wydawcy
   procedury, których nie da się wykonać, a reklamodawca może je podnosić w sporze. Ryzyko
   dodatkowe: przejęcie cudzego utworu (sprawdzić licencję źródła, jeśli tekst był tłumaczony).
2. **Oznaczanie reklam jest warunkowe („jeśli konieczne”).** Prawo wymaga oznaczenia zawsze, gdy
   przekaz jest płatny: art. 36 ust. 3 Prawa prasowego, art. 16 ust. 1 pkt 4 ustawy o zwalczaniu
   nieuczciwej konkurencji (UZNK), art. 7 pkt 11 ustawy o przeciwdziałaniu nieuczciwym praktykom
   rynkowym (UPNPR - kryptoreklama jako praktyka zawsze nieuczciwa), art. 9 ust. 1 ustawy
   o świadczeniu usług drogą elektroniczną (UŚUDE).
3. **Kategorie „dopuszczone” są sprzeczne z prawem polskim lub z regulaminem serwisu.** Leki na
   receptę - zakaz reklamy publicznej (art. 57 ust. 1 Prawa farmaceutycznego); alkohol - zakaz poza
   piwem (art. 13¹ ustawy o wychowaniu w trzeźwości); hazard - zakazy z art. 29 ustawy o grach
   hazardowych, a regulamin serwisu (`/regulamin`, zasady dozwolonego korzystania) wymienia hazard
   wśród treści zakazanych; reklama polityczna - od 10 października 2025 r. obowiązki z rozporządzenia
   (UE) 2024/900 (TTPA), którym „Opłacone przez …” nie odpowiada.
4. **Część prywatności opisuje mechanizmy, których platforma nie ma.** Kod nie dopuszcza pikseli ani
   cookies reklamodawców: piksele reklamowe ładuje wyłącznie `ConsentScriptInjector`, a GTM blokuje
   własny kod HTML (`GTM_BLOCKLIST`). Pomiar reklam i materiałów sponsorów jest własny i zbiorczy
   (wpisy `ad_event` i `sponsor_event` w rejestrze `src/lib/cookieBanner/registry.ts`). Tekst
   odsyła do nieistniejącej „Polityki Cookies i Reklam Opartych na Zainteresowaniach” i błędnie
   definiuje szczególne kategorie danych (wiek i lokalizacja nie należą do art. 9 RODO).
5. **Brak identyfikacji wydawcy, kanału zgłoszeń i powiązania z regulaminem.**

## 2. Decyzje właściciela przed publikacją

- D1. Czy NES przyjmuje reklamy polityczne? Rekomendacja: nie, dopóki nie wdroży obowiązków TTPA
  (etykieta, informacja o przejrzystości, rejestr, ograniczenia targetowania). Sekcja 6 projektu
  (rozdział 8 tego pliku) zawiera oba warianty.
- D2. Hazard: rekomendacja - nie przyjmować (spójność z regulaminem i z warunkami operatora
  płatności). Przy decyzji przeciwnej punkt trzeba zastąpić warunkami art. 29 ustawy o grach
  hazardowych (wyłącznie podmioty z zezwoleniem, bez gier zakazanych w reklamie) i zmienić regulamin.
- D3. Czy istnieje jednostka content marketingu (dawne „NES Plus”) i jak się nazywa. Projekt używa
  roboczej nazwy „Studio partnerskie New European Strategies” - do zastąpienia albo usunięcia.
- D4. Kto zatwierdza współpracę sponsorską i reklamę wrażliwą (projekt: redaktor naczelny albo
  osoba wyznaczona przez Zarząd Fundacji).
- D5. Czy NES planuje reklamę behawioralną na swoich stronach. Projekt zakłada, że nie (reklama
  kontekstowa, pomiar własny); zmiana wymaga też zmian w polityce cookies i prywatności.

## 3. Sekcja 1 - Zasady ogólne

**Aktualnie:** „New European Strategies zobowiązuje się do bezstronnego i niezależnego
dziennikarstwa. Przyjmowanie funduszy na reklamę lub treści sponsorowane pozwala New European
Strategies poszerzać zakres relacji z globalnych wydarzeń, zgodnie z zasadami Trust Principles.” …
„Jeśli konieczne, reklama powinna być oznaczona jako „Reklama” (lub równoważnym określeniem).”

**Proponowane:**

> ## 1. Zasady ogólne
>
> Wydawcą serwisu neweuropeanstrategies.com jest Fundacja New European Strategies z siedzibą
> w Warszawie, ul. Tytusa Chałubińskiego 8, 00-613 Warszawa, KRS 0001195512, NIP 7011278375.
> Wytyczne określają, na jakich zasadach przyjmujemy reklamy i współpracę sponsorską, tak aby nie
> naruszały niezależności redakcyjnej ani zaufania czytelników. Uzupełniają regulamin serwisu
> (/regulamin), politykę prywatności (/polityka-prywatnosci) i politykę cookies (/cookies).
>
> - Żadna umowa reklamowa ani sponsorska nie daje reklamodawcy wpływu na treści redakcyjne.
> - Autorzy i redaktorzy treści redakcyjnych nie tworzą, nie redagują i nie zatwierdzają reklam ani
>   materiałów reklamowych i nie występują w nich.
> - Każda reklama i każdy materiał opłacony przez podmiot trzeci jest oznaczony w sposób niebudzący
>   wątpliwości, że nie stanowi materiału redakcyjnego, wraz ze wskazaniem podmiotu, na którego
>   zlecenie jest publikowany (§5).
> - Reklamodawca odpowiada za zgodność reklamy z prawem, prawdziwość twierdzeń i posiadanie praw do
>   jej elementów. Reklamy nie wyrażają poglądów Fundacji ani redakcji.
> - Możemy odmówić publikacji albo usunąć reklamę, która jest niezgodna z prawem, nieprawdziwa,
>   wprowadzająca w błąd, sprzeczna z tymi wytycznymi lub z regulaminem serwisu albo zagraża
>   wiarygodności serwisu.

**Uzasadnienie:** identyfikacja wydawcy i podmiotu zlecającego (art. 9 UŚUDE, art. 5 UŚUDE);
oznaczanie bezwarunkowe (art. 36 ust. 3 Prawa prasowego, art. 16 ust. 1 pkt 4 UZNK, art. 7 pkt 11
UPNPR); usunięcie odwołań do „Trust Principles” i „relacji z globalnych wydarzeń”, których Fundacja
nie przyjęła.

## 4. Sekcja 2 - Reklama display

**Aktualnie:** „Reklamodawca musi zaakceptować warunki reklamowe New European Strategies.” … „Reklamy
muszą być zgodne z wszystkimi technicznymi i kreatywnymi specyfikacjami New European Strategies.” …
„… ze względu na rasę, pochodzenie narodowe, religię, niepełnosprawność, płeć, wiek lub orientację
seksualną.”

**Proponowane:**

> ## 2. Reklama display
>
> - Publikacja reklamy wymaga zawarcia umowy (zamówienia) z Fundacją; specyfikację formatów
>   przekazujemy przy zamówieniu.
> - Reklamodawca potwierdza na piśmie, że ma prawa do wszystkich elementów reklamy (znaki towarowe,
>   utwory, wizerunek osób) i uzyskał wymagane zgody.
> - Znaków New European Strategies nie można używać w reklamach bez uprzedniej pisemnej zgody
>   Fundacji.
> - Nie przyjmujemy reklam dyskryminujących ze względu na rasę, pochodzenie etniczne lub narodowe,
>   religię lub światopogląd, niepełnosprawność, płeć, wiek lub orientację seksualną, ani reklam
>   naruszających godność człowieka lub dobre obyczaje (art. 16 ust. 1 pkt 1 UZNK).
> - Reklamy nie mogą naśladować wyglądu materiałów redakcyjnych serwisu.

**Uzasadnienie:** odwołanie do nieistniejących „warunków reklamowych” zastąpione umową;
uzupełnienie o przesłankę z art. 16 ust. 1 pkt 1 UZNK (godność człowieka, dobre obyczaje).

## 5. Sekcja 3 - Współpraca sponsorska

**Aktualnie:** „Sponsoring oznacza, że strona trzecia finansuje … materiały New European Strategies
Plus …” … „Sponsoring treści redakcyjnych i wydarzeń powinien być zatwierdzony przez redaktora
naczelnego lub osobę przez niego wyznaczoną …” … „Treści tworzone przez New European Strategies
Plus powinny być przypisane New European Strategies Plus …”

**Proponowane:**

> ## 3. Współpraca sponsorska
>
> Sponsorowanie oznacza, że podmiot trzeci finansuje w całości lub części materiał redakcyjny,
> serię publikacji lub wydarzenie.
>
> **Materiały redakcyjne finansowane przez sponsora**
>
> - Każdą współpracę zatwierdza redaktor naczelny albo osoba wyznaczona przez Zarząd Fundacji
>   [D4], oceniając, czy temat ma wartość dla czytelników niezależnie od finansowania.
> - Sponsor może zaproponować ogólny obszar tematyczny. Nie wybiera rozmówców, nie dostarcza
>   tez, nie otrzymuje tekstu przed publikacją i nie zatwierdza go.
> - Materiał powstaje według tych samych standardów co pozostałe treści redakcyjne.
> - Materiał jest oznaczony na początku etykietą z §5 wraz z nazwą sponsora.
>
> **Materiały reklamowe przygotowywane dla klienta** [D3]
>
> - Materiały przygotowane na zlecenie i według wskazań klienta są reklamą. Tworzy je
>   [Studio partnerskie New European Strategies], a nie autorzy treści redakcyjnych.
> - Oznaczamy je etykietą „Materiał reklamowy” z nazwą klienta (§5) i nie przypisujemy redakcji.

**Uzasadnienie:** usunięcie fikcyjnych jednostek; rozróżnienie materiału redakcyjnego
współfinansowanego od materiału reklamowego. Ten drugi bez etykiety „reklama” lub „materiał
reklamowy” stanowi kryptoreklamę (art. 7 pkt 11 UPNPR, art. 16 ust. 1 pkt 4 UZNK).

## 6. Sekcja 4 - Prywatność, pliki cookie i targetowanie

**Aktualnie:** „… zgodne z Polityką Prywatności New European Strategies oraz Polityką Cookies
i Reklam Opartych na Zainteresowaniach …” … „Gromadzenie lub wykorzystywanie szczególnych kategorii
danych (takich jak wiek, lokalizacja, rasa, poglądy polityczne itp.) musi być wcześniej zatwierdzone
przez Zespół ds. Prywatności …” … „rezygnacji z ich wykorzystywania lub sprzedaży” … „Reklamodawcy
muszą uzyskać uprzednią pisemną zgodę New European Strategies na instalację plików cookies …” oraz
cały punkt 4.4 o reklamie behawioralnej.

**Proponowane:**

> ## 4. Prywatność, pliki cookie i targetowanie
>
> - W reklamach i materiałach sponsorów nie osadzamy skryptów, pikseli, znaczników ani plików
>   cookie reklamodawców i nie przekazujemy reklamodawcom danych osobowych czytelników.
> - Wyświetlenia i kliknięcia reklam oraz materiałów sponsorów mierzymy sami i przekazujemy
>   reklamodawcy wyłącznie zbiorcze raporty. Pomiar obejmuje tylko osoby, które wyraziły zgodę
>   marketingową, na zasadach opisanych w polityce cookies (/cookies).
> - Reklamy dobieramy kontekstowo - do sekcji, tematu lub słów kluczowych treści - a nie na
>   podstawie profilu czytelnika [D5]. Reklamodawca nie może zamówić emisji bezpośrednio przy
>   materiale dotyczącym jego samego.
> - Nie wykorzystujemy do doboru reklam danych szczególnych kategorii w rozumieniu art. 9 RODO
>   (m.in. pochodzenie rasowe lub etniczne, poglądy polityczne, przekonania religijne lub
>   światopoglądowe, zdrowie, orientacja seksualna).
> - Zasady przetwarzania danych czytelników opisują polityka prywatności (/polityka-prywatnosci)
>   i polityka cookies (/cookies). Kontakt w sprawach danych: office@neweuropeanstrategies.com.

**Uzasadnienie:** opis zgodny z kodem (piksele wyłącznie przez `ConsentScriptInjector`, blokada
własnego HTML w GTM, pomiar własny `ad_event`/`sponsor_event` po zgodzie marketingowej); poprawna
lista szczególnych kategorii (art. 9 ust. 1 RODO); usunięcie terminologii CCPA („sprzedaż danych”)
i odwołań do nieistniejących dokumentów i zespołów. Zakaz profilowania na danych szczególnych
odpowiada art. 26 ust. 3 DSA - przy statusie mikroprzedsiębiorcy (art. 19 DSA) przyjmujemy go
dobrowolnie, art. 9 RODO stosuje się bez wyjątku.

## 7. Sekcja 5 - Oznaczanie

**Aktualnie:** „Reklamy natywne powinny być oznaczone jako „REKLAMA” (lub równoważne określenie) na
górze reklamy. Jeśli konieczne jest dodatkowe wyróżnienie …” … „Sponsorzy nie są zaangażowani
w tworzenie tej ani żadnej innej treści redakcyjnej New European Strategies.” … „Sponsorowane
przez …” … „Ten [artykuł/materiał] został przygotowany dla [Nazwa marki] przez New European
Strategies Plus, jednostkę zajmującą się marketingiem treści …”

**Proponowane:**

> ## 5. Oznaczanie
>
> Etykieta stoi na początku przekazu, jest czytelna bez przewijania i powiększania i zawiera nazwę
> podmiotu, na którego zlecenie publikujemy przekaz.
>
> | Rodzaj przekazu                                | Etykieta                                                                                                         |
> | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
> | Reklama display i natywna                      | „REKLAMA” + nazwa reklamodawcy                                                                                   |
> | Materiał redakcyjny finansowany przez sponsora | „MATERIAŁ SPONSOROWANY - sponsor: [nazwa]. Sponsor nie miał wpływu na treść.”                                    |
> | Materiał reklamowy przygotowany dla klienta    | „MATERIAŁ REKLAMOWY przygotowany dla [nazwa]”                                                                    |
> | Wydarzenie sponsorowane                        | „Partner wydarzenia: [nazwa]” w zapowiedzi i materiałach wydarzenia                                              |
> | Publikacje w mediach społecznościowych         | „Reklama” lub „Materiał reklamowy” z oznaczeniem marki oraz narzędzie platformy do oznaczania współpracy płatnej |
>
> Reklama nie może naśladować układu, czcionek i elementów graficznych materiałów redakcyjnych.

**Uzasadnienie:** dotychczasowe zdanie o braku zaangażowania sponsorów nie informuje, że materiał
był opłacony, więc nie spełnia art. 7 pkt 11 UPNPR. „Przygotowany przez jednostkę marketingu
treści” nie jest oznaczeniem „niebudzącym wątpliwości” (art. 36 ust. 3 Prawa prasowego, art. 9
ust. 1 UŚUDE). Oznaczenia w mediach społecznościowych zgodne z rekomendacjami Prezesa UOKiK
dotyczącymi oznaczania treści reklamowych (2022).

## 8. Sekcja 6 - Kategorie szczególne

**Aktualnie:** „New European Strategies akceptuje reklamy dotyczące zakładów, loterii lub hazardu, o ile
są one legalne.” … „akceptuje reklamy napojów alkoholowych, o ile są one legalne.” … „akceptuje
reklamy leków na receptę … wytyczne FDA dotyczące reklamy bezpośredniej do konsumenta (DTC) w Stanach
Zjednoczonych …” … „W przypadku reklam politycznych … „Opłacone przez [nazwa organizacji]”.” …
„New European Strategies może nie akceptować następujących kategorii reklam:” (lista z pustymi
punktami).

**Proponowane:**

> ## 6. Kategorie szczególne
>
> Reklamodawca odpowiada za zgodność reklamy z prawem państw, w których jest emitowana. Niezależnie od
> tego stosujemy poniższe zasady.
>
> **Nie przyjmujemy reklam:**
>
> - produktów leczniczych wydawanych na receptę (art. 57 ust. 1 ustawy - Prawo farmaceutyczne);
> - napojów alkoholowych innych niż piwo (art. 13¹ ustawy o wychowaniu w trzeźwości
>   i przeciwdziałaniu alkoholizmowi);
> - wyrobów tytoniowych, papierosów elektronicznych, pojemników zapasowych i wyrobów powiązanych;
> - broni i amunicji;
> - gier hazardowych, zakładów wzajemnych i kasyn internetowych [D2];
> - organizacji religijnych;
> - treści erotycznych lub pornograficznych;
> - produktów i usług, których reklama jest zakazana przepisami albo które regulamin serwisu wymienia
>   wśród treści zakazanych.
>
> **Przyjmujemy na warunkach dodatkowych:**
>
> - Piwo - wyłącznie w formie i z ostrzeżeniem wymaganymi art. 13¹ ustawy o wychowaniu w trzeźwości
>   (m.in. ostrzeżenie zajmujące 20% powierzchni reklamy), bez kierowania do osób niepełnoletnich.
> - Leki bez recepty i wyroby medyczne - wyłącznie z treścią obowiązkową wymaganą Prawem
>   farmaceutycznym (art. 52-64) lub przepisami o wyrobach medycznych.
> - Suplementy diety i żywność - bez przypisywania właściwości zapobiegania chorobom lub ich leczenia
>   i wyłącznie z oświadczeniami zdrowotnymi dopuszczonymi rozporządzeniem (WE) nr 1924/2006.
>
> **Reklama polityczna** [D1]
>
> - Wariant A (rekomendowany): nie przyjmujemy reklam politycznych w rozumieniu rozporządzenia (UE)
>   2024/900 ani materiałów wyborczych komitetów.
> - Wariant B: przyjmujemy wyłącznie reklamy spełniające rozporządzenie (UE) 2024/900 - z etykietą
>   reklamy politycznej, nazwą sponsora i informacją o przejrzystości (art. 11-12), bez technik
>   targetowania opartych na danych osobowych, chyba że spełniają art. 18 - oraz przepisy Kodeksu
>   wyborczego (oznaczenie komitetu, cisza wyborcza). Każdą reklamę zatwierdza osoba wskazana w §3.
>
> Możemy odmówić publikacji każdej reklamy, podając reklamodawcy przyczynę.

**Uzasadnienie:** dotychczasowy tekst dopuszczał reklamy objęte ustawowymi zakazami (leki na
receptę - art. 57 ust. 1 Prawa farmaceutycznego i art. 88 ust. 1 dyrektywy 2001/83/WE; alkohol poza
piwem - art. 13¹ ustawy o wychowaniu w trzeźwości) i odwoływał się do prawa USA (FDA). Hazard:
art. 29 ustawy o grach hazardowych zakazuje reklamy gier cylindrycznych, w karty, w kości i na
automatach, a reklama zakładów wzajemnych jest dopuszczalna tylko dla podmiotów z zezwoleniem
i na warunkach ustawy; przyjmowanie tej kategorii jest dodatkowo sprzeczne z regulaminem serwisu.
Reklama polityczna: rozporządzenie (UE) 2024/900 stosuje się od 10 października 2025 r. i nakłada na
wydawcę reklamy politycznej obowiązki, których sama formuła „Opłacone przez …” nie spełnia. Lista
„może nie akceptować” zawierała puste punkty i była sformułowana warunkowo mimo kategorycznych
zakazów w treści.

## 9. Nowa sekcja 7 - Zgłoszenia

> ## 7. Zgłoszenia
>
> Reklamę, która Twoim zdaniem jest niezgodna z prawem lub z tymi wytycznymi, zgłoś na
> office@neweuropeanstrategies.com z dopiskiem „zgłoszenie reklamy” w tytule, podając link do
> strony i opis problemu. Zgłoszenia rozpatrujemy na zasadach opisanych w zasadach moderacji
> (/moderacja-komentarzy).

**Uzasadnienie:** kanał zgłoszeń treści bezprawnych (art. 16 DSA), spójny z dokumentem o moderacji,
który wskazuje ten sam adres.

## 10. Po wklejeniu

- Usunąć wszystkie znaczniki [D1]-[D5] po decyzjach właściciela.
- Sprawdzić, czy regulamin serwisu po bieżącej zmianie nadal wymienia hazard wśród treści
  zakazanych; sekcja 6 wytycznych musi być z nim zgodna.
- Jeżeli w przyszłości platforma dopuści piksele reklamodawców albo reklamę behawioralną, zmienić
  sekcję 4 wytycznych razem z polityką cookies, polityką prywatności i rejestrem `src/lib/cookieBanner/registry.ts`.
