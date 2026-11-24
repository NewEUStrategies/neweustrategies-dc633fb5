// Serializowalna treść dokumentu prawnego (ikony jako nazwy, nie komponenty).
// Jedno źródło prawdy dla publicznej strony oraz dla wersjonowania w /admin.
import type { LegalDocContent } from "../types";
import { PRIVACY_META } from "../meta";
import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_ENTITY,
  PRIVACY_UPDATED,
  PAYMENT_PROVIDER_NAME,
  LEGAL_ENTITY_FULL,
} from "@/lib/legal/entity";
import {
  LEGAL_ENTITY_ADDRESS,
  LEGAL_ENTITY_KRS,
  LEGAL_ENTITY_NIP,
  PRIVACY_HUB_PATH,
  SUPERVISORY_AUTHORITY,
} from "@/lib/legal/registration";
import {
  RECRUITMENT_FUTURE_MONTHS,
  RECRUITMENT_RETENTION_AFTER_CLOSE_MONTHS,
} from "@/lib/careers/recruitmentConsent";

// Sekcja „rekrutacja" to klauzula informacyjna dla kandydatów (art. 13 RODO),
// do której prowadzi link z formularza /zatrudniamy i z wiadomości E0
// (docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md, D.1). Okresy pochodzą ze stałych
// `recruitmentConsent.ts` - tych samych, które czyta treść zgody i poczta.
const RECRUITMENT_RETENTION_MONTHS = RECRUITMENT_RETENTION_AFTER_CLOSE_MONTHS;

// Klauzula ogólna (art. 13 i 14 RODO). Sekcja „administrator" podaje PEŁNĄ
// identyfikację (art. 13 ust. 1 lit. a) z `registration.ts`, a nie samą nazwę
// handlową, i mówi wprost o braku IOD (lit. b). „Źródła danych" (art. 14
// ust. 2 lit. f) i „Prawo sprzeciwu" przedstawione osobno (art. 21 ust. 4)
// mają własne sekcje, bo przepis wymaga, żeby nie ginęły w innych treściach.

export const PRIVACY_CONTENT: LegalDocContent = {
  pl: {
    eyebrow: "Prywatność",
    // Tytuł + lead żyją w ../meta.ts (head() tras czyta je bez pełnej treści).
    ...PRIVACY_META.pl,
    updated: `Ostatnia aktualizacja: ${PRIVACY_UPDATED}`,
    footnote: `Tę politykę prowadzi ${LEGAL_ENTITY}. Aktualizujemy ją, gdy zmieniają się nasze procesy lub przepisy - istotne zmiany komunikujemy na tej stronie.`,
    sections: [
      {
        id: "administrator",
        icon: "Building2",
        heading: "Administrator danych",
        paragraphs: [
          `Administratorem Twoich danych osobowych jest ${LEGAL_ENTITY_FULL} z siedzibą w Warszawie, ${LEGAL_ENTITY_ADDRESS}, wpisana do Krajowego Rejestru Sądowego pod numerem KRS ${LEGAL_ENTITY_KRS}, NIP ${LEGAL_ENTITY_NIP}, wydawca serwisu neweuropeanstrategies.com (dalej: "Serwis", "my"). Pełne dane rejestrowe podajemy na stronie statutu (/statut).`,
          `Występujemy jako administrator (data controller) w rozumieniu art. 4 pkt 7 RODO i samodzielnie decydujemy o celach i sposobach przetwarzania danych opisanych poniżej - z wyjątkiem zbierania danych przez piksel Meta i LinkedIn Insight Tag, gdzie jesteśmy współadministratorami (sekcja „Analityka i pomiar reklam”).`,
          `Kontakt w sprawach ochrony danych: ${LEGAL_CONTACT_EMAIL} albo pisemnie na adres siedziby. Nie wyznaczyliśmy inspektora ochrony danych, ponieważ nie zachodzi żadna z przesłanek art. 37 ust. 1 RODO; wiadomość z dopiskiem „RODO” w tytule trafia od razu do osoby odpowiedzialnej za ochronę danych.`,
        ],
      },
      {
        id: "dane",
        icon: "Database",
        heading: "Jakie dane zbieramy i w jakim celu",
        bullets: [
          "Dane konta: imię i nazwisko, adres e-mail, hasło (w postaci skrótu), język i preferencje - w celu założenia i obsługi konta.",
          "Zapis akceptacji regulaminu i zawiadomień o jego zmianach: wersja i skrót treści zaakceptowanego dokumentu, data i godzina, język, sposób akceptacji (formularz rejestracji, okno po zalogowaniu albo belka informacyjna) i typ przeglądarki, a także daty wysłania, doręczenia i wyświetlenia zawiadomień o zmianach - w celu wykazania, na jakich warunkach zawarliśmy umowę i że powiadomiliśmy Cię o zmianach (art. 384 i 384¹ Kodeksu cywilnego). Adresu IP w tym zapisie nie przechowujemy.",
          "Dane profilu i społeczności: zdjęcie, biogram, organizacja, kontakty i wiadomości - w celu udostępnienia funkcji profesjonalnej sieci kontaktów.",
          "Treści i aktywność w Serwisie: komentarze, wątki i odpowiedzi w klubach dyskusyjnych, historia czytania i śledzone tematy - w celu udostępnienia funkcji społecznościowych i moderacji, a za zgodą na personalizację także dopasowania rekomendacji i newslettera (profilowanie o niskim ryzyku, bez decyzji wywołujących skutki prawne - szczegóły: /rodo).",
          "Dane uczestników wydarzeń: dane podane przy rejestracji, rodzaj biletu, identyfikator z kodem QR i zapisy kontroli wejścia - w celu organizacji wydarzenia i wpuszczenia uczestników (szczegóły, w tym skanowanie na stoiskach partnerów wyłącznie za odrębną zgodą: /regulamin-wydarzen-i-biletow).",
          "Dane subskrypcji i zamówień: wybrany plan, status subskrypcji, identyfikator transakcji, historia dostępu - w celu realizacji umowy i nadania uprawnień.",
          "Dane newslettera: adres e-mail, imię, zgody (z wersją treści, którą widziałeś) i statusy doręczeń - w celu wysyłki zamówionych treści; otwarcia i kliknięcia wiadomości - wyłącznie za osobną zgodą na pomiar, potwierdzoną przyciskiem na stronie z linku w wiadomości wysłanej na Twój adres, w celu dopasowania treści i częstotliwości wysyłki oraz statystyki (szczegóły i osobne wycofanie zgody na pomiar: /komunikacja-i-marketing#pomiar).",
          "Dane kontaktowe i zgłoszenia: treść formularzy, korespondencja - w celu udzielenia odpowiedzi i obsługi zgłoszeń.",
          "Dane kandydatów do pracy i współpracy: imię i nazwisko, dane kontaktowe, profil LinkedIn, CV (plik albo link), wybrana rola i treść zgłoszenia - w celu przeprowadzenia rekrutacji, a za osobną zgodą także przyszłych rekrutacji (szczegóły w sekcji „Rekrutacja - informacja dla kandydatów”).",
          "Dane techniczne i analityczne: adres IP, identyfikatory urządzenia i przeglądarki, logi bezpieczeństwa, zdarzenia korzystania z Serwisu - w celu zapewnienia bezpieczeństwa, zapobiegania nadużyciom i rozwoju produktu.",
          "Dane z plików cookie i pikseli reklamowych (wyłącznie za zgodą): identyfikatory plików cookie, odwiedzane adresy, źródło wejścia, wykonane działania (np. zapis, rejestracja, zakup wraz z kwotą i walutą) - w celu statystyk, poprawy Serwisu i pomiaru skuteczności naszych reklam (szczegóły w sekcji „Analityka i pomiar reklam”).",
        ],
        paragraphs: [
          "Danych kart płatniczych nie zbieramy ani nie przechowujemy - pełne dane płatnicze przetwarza nasz operator płatności, Stripe. Przy obsłudze płatności, subskrypcji i faktur w naszym imieniu Stripe działa jako podmiot przetwarzający. W zakresie zapobiegania oszustwom, obowiązków w zakresie przeciwdziałania praniu pieniędzy i weryfikacji klientów (AML/KYC), wymogów instytucji finansowych i organów publicznych oraz rozwoju własnych usług Stripe jest odrębnym administratorem i przetwarza dane na zasadach swojej polityki prywatności (stripe.com/privacy); tak określa to umowa powierzenia Stripe (Data Processing Agreement, sekcja 2). Korzystanie z portfela Link podlega polityce prywatności Link (link.com/privacy).",
          `Konto zakłada wyłącznie osoba pełnoletnia, a Serwis nie jest skierowany do dzieci. Jeżeli uważasz, że przetwarzamy dane dziecka, napisz na ${LEGAL_CONTACT_EMAIL}.`,
        ],
      },
      {
        id: "podstawy",
        icon: "Scale",
        heading: "Podstawy prawne przetwarzania",
        bullets: [
          "Art. 6 ust. 1 lit. b RODO - wykonanie umowy: prowadzenie konta, realizacja subskrypcji, dostęp do treści i wydarzeń.",
          "Art. 6 ust. 1 lit. c RODO - obowiązek prawny: rozliczenia podatkowe i księgowe, obsługa żądań uprawnionych organów.",
          "Art. 6 ust. 1 lit. f RODO - prawnie uzasadniony interes: bezpieczeństwo Serwisu, przeciwdziałanie nadużyciom, analityka produktowa, dochodzenie roszczeń i obrona przed nimi, w tym wykazanie akceptacji regulaminu i zawiadomienia o jego zmianach.",
          "Art. 6 ust. 1 lit. a RODO - zgoda: newsletter marketingowy, pomiar otwarć i kliknięć wiadomości, personalizacja rekomendacji i newslettera, pliki cookies inne niż niezbędne, narzędzia analityczne i piksele reklamowe, wybrane powiadomienia. Zgodę możesz wycofać w każdej chwili - zgodę na pomiar także osobno, bez rezygnacji z newslettera.",
          "Art. 399 ustawy z 12 lipca 2024 r. - Prawo komunikacji elektronicznej - zapisywanie i odczyt informacji na Twoim urządzeniu (pliki cookie i podobne technologie) poza niezbędnymi wymaga Twojej uprzedniej zgody.",
        ],
        paragraphs: [
          "Podanie danych jest dobrowolne. Bez danych niezbędnych do założenia konta, zakupu lub rejestracji na wydarzenie nie możemy jednak zawrzeć ani wykonać umowy, a dane do dokumentu księgowego są wymogiem ustawowym (przepisy o rachunkowości i o podatku od towarów i usług). Odmowa lub wycofanie zgód nie ogranicza dostępu do treści ani funkcji Serwisu.",
        ],
      },
      {
        id: "zrodla",
        icon: "ClipboardList",
        heading: "Skąd mamy Twoje dane",
        paragraphs: [
          "Większość danych otrzymujemy bezpośrednio od Ciebie - przy zakładaniu konta, zapisie, zakupie, rejestracji na wydarzenie albo w korespondencji. Część danych pochodzi z innych źródeł (art. 14 RODO):",
        ],
        bullets: [
          "Od osoby, która zapisała Cię na wydarzenie w ramach biletu grupowego, albo od organizacji, która przekazała Ci zaproszenie w ramach pakietu partnerskiego - imię i nazwisko, adres e-mail i dane potrzebne do rejestracji.",
          "Od operatora płatności (Stripe) - status płatności i identyfikator transakcji, potrzebne do nadania dostępu i rozliczeń.",
          "Z Twojej przeglądarki i urządzenia - dane techniczne zbierane automatycznie podczas korzystania z Serwisu, a dane z plików cookie i pikseli wyłącznie za zgodą (opis wyżej).",
          "Nie kupujemy baz adresowych i nie wzbogacamy danych informacjami od brokerów danych.",
        ],
      },
      {
        id: "odbiorcy",
        icon: "Share2",
        heading: "Komu udostępniamy dane",
        bullets: [
          "Stripe Payments Europe, Ltd. (Irlandia) oraz podmioty z grupy Stripe - nasz operator płatności: obsługa transakcji, subskrypcji, faktur oraz naliczania i rozliczania podatku od sprzedaży w imieniu sprzedawcy, którym jesteśmy my (jako podmiot przetwarzający), a w zakresie zapobiegania oszustwom, obowiązków AML/KYC i wymogów regulacyjnych - jako odrębny administrator.",
          "Dostawcy infrastruktury i hostingu bazy danych, plików oraz aplikacji.",
          "Dostawcy poczty transakcyjnej i newslettera - wysyłka wiadomości systemowych i raporty doręczeń.",
          "Dostawcy analityki i monitoringu błędów: Google Ireland Ltd. (Google Analytics, Google Tag Manager), Microsoft Ireland Operations Ltd. (Clarity) oraz - gdy włączymy to narzędzie - Plausible Insights OÜ (Plausible) - wyłącznie po zgodzie analitycznej; Lovable - pomiar odwiedzin bez plików cookie w ramach hostingu. Szczegóły w sekcji „Analityka i pomiar reklam”.",
          "Dostawcy reklam - wyłącznie po zgodzie marketingowej: Google Ireland Ltd. (Google Ads), Meta Platforms Ireland Ltd. (Facebook, Instagram), LinkedIn Ireland Unlimited Company, X Internet Unlimited Company (X) oraz TikTok Technology Limited (TikTok) - ten ostatni tylko wtedy, gdy prowadzimy kampanie w TikTok.",
          "Partnerzy i wystawcy wydarzeń - wyłącznie za Twoją odrębną zgodą wyrażoną przy skanie identyfikatora na ich stoisku; od tej chwili są odrębnymi administratorami Twoich danych kontaktowych (/regulamin-wydarzen-i-biletow).",
          "Inni użytkownicy Serwisu - w zakresie, w jakim sam publikujesz dane: profil zgodnie z ustawieniem widoczności w katalogu osób, komentarze i wypowiedzi w klubach dyskusyjnych.",
          "Doradcy prawni, księgowi i audytorzy - w zakresie niezbędnym do obsługi naszej działalności.",
          "Uprawnione organy publiczne - gdy wymagają tego przepisy prawa.",
        ],
        paragraphs: [
          "Nie sprzedajemy danych osobowych. Dostawcy reklam otrzymują dane z Twojej przeglądarki (a w przypadku Meta i X także kopię zdarzeń z naszego serwera) wyłącznie po zgodzie marketingowej i wyłącznie do pomiaru oraz kierowania naszych reklam; Meta, LinkedIn, X i TikTok mogą je dalej wykorzystywać jako samodzielni administratorzy na zasadach swoich polityk prywatności.",
        ],
      },
      {
        id: "transfery",
        icon: "Globe2",
        heading: "Przekazywanie poza EOG",
        paragraphs: [
          "Część naszych dostawców przetwarza dane poza Europejskim Obszarem Gospodarczym. W takich przypadkach opieramy transfer na decyzji o odpowiednim stopniu ochrony albo na standardowych klauzulach umownych Komisji Europejskiej wraz z dodatkowymi środkami bezpieczeństwa.",
          "Dotyczy to m.in. Google, Microsoft, Meta i LinkedIn: ich spółki w USA uczestniczą w unijno-amerykańskich ramach ochrony danych (EU-US Data Privacy Framework), objętych decyzją Komisji Europejskiej z 10 lipca 2023 r. o odpowiednim stopniu ochrony. Przekazywanie danych z piksela X do X Corp. w USA odbywa się na podstawie standardowych klauzul umownych stosowanych przez X. Przekazywanie danych z piksela TikTok poza EOG odbywa się na zasadach i z zabezpieczeniami opisanymi w polityce prywatności TikTok.",
        ],
      },
      {
        id: "retencja",
        icon: "Timer",
        heading: "Jak długo przechowujemy dane",
        bullets: [
          "Dane konta i profilu - przez czas posiadania konta, a po jego usunięciu do 30 dni w kopiach technicznych.",
          "Zapis akceptacji regulaminu i zawiadomień o zmianach - przez czas posiadania konta; po jego usunięciu w postaci pseudonimizowanej, bez identyfikatora konta, przez 6 lat licząc od końca roku, w którym usunięto konto (okres przedawnienia roszczeń, art. 118 Kodeksu cywilnego), a następnie usuwamy go automatycznie. Konto założone przez Google, dla którego regulamin nie został zaakceptowany w ciągu 30 dni od wyświetlenia prośby o akceptację, usuwamy wraz z danymi.",
          "Dane rozliczeniowe i dokumenty księgowe (w tym faktury) - do końca szóstego roku po roku, w którym powstały, czyli do upływu przedawnienia zobowiązań podatkowych (ustawa o rachunkowości, Ordynacja podatkowa, ustawa o VAT).",
          "Dane newslettera - do czasu wycofania zgody, a następnie na liście wykluczeń wyłącznie w celu respektowania rezygnacji.",
          "Logi bezpieczeństwa i zdarzenia techniczne - do 12 miesięcy.",
          "Korespondencja i zgłoszenia (poza zgłoszeniami rekrutacyjnymi) - do 24 miesięcy od zakończenia sprawy.",
          `Dane kandydatów - do zakończenia rekrutacji i przez ${RECRUITMENT_RETENTION_MONTHS} miesięcy po jej zakończeniu w celu obrony przed roszczeniami; za zgodą na przyszłe rekrutacje - do jej wygaśnięcia (${RECRUITMENT_FUTURE_MONTHS} miesięcy od wyrażenia lub przedłużenia) albo wycofania.`,
          "Pliki cookie i podobne technologie - przez okresy podane w polityce cookies (/cookies); wybór zgód zapisany w przeglądarce - do 12 miesięcy; zapis decyzji o zgodach na koncie wraz z ich historią - przez czas istnienia konta, także po wycofaniu zgody, jako dowód rozliczalności (art. 7 ust. 1 RODO); usunięcie konta usuwa go.",
          "Pomiar odwiedzin bez plików cookie - dane szczegółowe 90 dni, dzienne podsumowania rok. Dane w narzędziach Google, Microsoft, Meta, LinkedIn, X i TikTok - przez okresy ustalone przez tych dostawców.",
        ],
        paragraphs: ["Po upływie tych okresów dane usuwamy lub nieodwracalnie anonimizujemy."],
      },
      {
        id: "prawa",
        icon: "UserCheck",
        heading: "Twoje prawa",
        bullets: [
          "Dostęp do danych i uzyskanie ich kopii (art. 15 RODO).",
          "Sprostowanie nieprawidłowych lub niekompletnych danych (art. 16 RODO).",
          "Usunięcie danych - prawo do bycia zapomnianym (art. 17 RODO). Usunięcie konta nie obejmuje ewidencji transakcji, którą musimy przechowywać z mocy prawa (art. 17 ust. 3 lit. b RODO): zapisy zostają, ale odcinamy je od Twojej tożsamości - identyfikator konta i adres e-mail znikają, w ich miejsce wchodzi nieodwracalny pseudonim, a po upływie okresu retencji zapis usuwamy automatycznie.",
          "Ograniczenie przetwarzania (art. 18 RODO).",
          "Przenoszenie danych przetwarzanych na podstawie zgody lub umowy do Ciebie albo do innego administratora (art. 20 RODO).",
          "Sprzeciw wobec przetwarzania opartego na prawnie uzasadnionym interesie (art. 21 RODO) - zasady opisujemy osobno w sekcji „Prawo sprzeciwu”.",
          "Wycofanie zgody w dowolnym momencie, bez wpływu na zgodność z prawem wcześniejszego przetwarzania (art. 7 ust. 3 RODO).",
          `Skarga do organu nadzorczego (art. 77 RODO): ${SUPERVISORY_AUTHORITY.pl}, albo do organu państwa Twojego zwykłego pobytu lub miejsca pracy.`,
        ],
        paragraphs: [
          `Żądania realizujemy bez zbędnej zwłoki, nie później niż w ciągu miesiąca; w sprawach złożonych termin może zostać przedłużony o kolejne dwa miesiące, o czym informujemy w pierwszym miesiącu (art. 12 ust. 3 RODO). Część praw wykonasz samodzielnie w panelu prywatności (${PRIVACY_HUB_PATH}); pozostałe żądania wyślij na ${LEGAL_CONTACT_EMAIL}. Instrukcję krok po kroku znajdziesz na stronie RODO (/rodo).`,
        ],
      },
      {
        id: "sprzeciw",
        icon: "UserX",
        heading: "Prawo sprzeciwu",
        paragraphs: [
          "W każdej chwili możesz wnieść sprzeciw - z przyczyn związanych z Twoją szczególną sytuacją - wobec przetwarzania Twoich danych na podstawie naszego prawnie uzasadnionego interesu (art. 6 ust. 1 lit. f RODO), w tym profilowania. Przestaniemy wtedy przetwarzać dane w tym celu, chyba że wykażemy ważne prawnie uzasadnione podstawy nadrzędne wobec Twoich interesów, praw i wolności albo podstawy do ustalenia, dochodzenia lub obrony roszczeń (art. 21 ust. 1 RODO).",
          "Sprzeciw wobec przetwarzania danych na potrzeby marketingu bezpośredniego, w tym profilowania w tym zakresie, jest bezwarunkowy: nie musisz go uzasadniać, a po jego otrzymaniu przestajemy przetwarzać dane w tym celu (art. 21 ust. 2 i 3 RODO).",
          `Sprzeciw zgłosisz na ${LEGAL_CONTACT_EMAIL}. Nie wymagamy formularza.`,
        ],
      },
      {
        id: "bezpieczenstwo",
        icon: "ShieldCheck",
        heading: "Bezpieczeństwo",
        bullets: [
          "Szyfrowanie transmisji (TLS) oraz szyfrowanie danych w spoczynku po stronie dostawcy bazy danych.",
          "Kontrola dostępu oparta na rolach i zasadach bezpieczeństwa na poziomie wierszy w bazie danych.",
          "Ograniczanie liczby prób logowania i monitoring nadużyć.",
          "Rejestrowanie zdarzeń administracyjnych oraz regularne przeglądy uprawnień.",
        ],
      },
      {
        id: "cookies",
        icon: "Cookie",
        heading: "Pliki cookies",
        paragraphs: [
          `Cookies inne niż niezbędne uruchamiamy dopiero po Twojej zgodzie. Zgody analityczna i marketingowa są niezależne, zamknięcie banera niczego nie włącza, a sygnał Global Privacy Control traktujemy jak odmowę. Kategorie, pełną listę plików cookie z okresami i centrum preferencji opisujemy w polityce cookies dostępnej pod adresem /cookies - decyzję możesz zmienić w każdej chwili przyciskiem „Zarządzaj preferencjami” na tej stronie albo w ustawieniach prywatności konta (${PRIVACY_HUB_PATH}).`,
        ],
      },
      {
        id: "pomiar-reklamy",
        icon: "Megaphone",
        heading: "Analityka i pomiar reklam",
        paragraphs: [
          "Poniższe narzędzia - poza pomiarem bez plików cookie prowadzonym przez dostawcę hostingu, opisanym niżej - uruchamiamy dopiero po Twojej zgodzie w banerze. Wycofanie zgody zatrzymuje wysyłkę danych objętych zgodą od razu.",
        ],
        bullets: [
          "Pomiar odwiedzin bez plików cookie (Lovable, nasz dostawca hostingu): nie używa plików cookie, niczego nie zapisuje na urządzeniu, nie przechowuje adresów IP i nie identyfikuje odwiedzających. Rejestruje odwiedzane strony, źródło wejścia, kraj, przeglądarkę, system i typ urządzenia, czas na stronie, szybkość ładowania i błędy - u każdego odwiedzającego - a kliknięcia i zdarzenia Serwisu dopiero po zgodzie analitycznej (nigdy przy sygnale Global Privacy Control). Lovable zbiera te dane w naszym imieniu; jak je przetwarza, wyjaśnia polityka prywatności Lovable (https://lovable.dev/privacy). Podstawa: prawnie uzasadniony interes w statystyce Serwisu (art. 6 ust. 1 lit. f RODO).",
          "Google Analytics 4 (Google Ireland Ltd.) uruchamiamy wyłącznie po zgodzie analitycznej. Bez niej skrypt Google nie jest wczytywany i nie wysyła żadnych danych - dotyczy to także danych o zakupach przekazywanych do Google Analytics z naszego serwera. Po wycofaniu zgody przestajemy wysyłać zdarzenia; wczytany już skrypt pozostaje w pamięci przeglądarki do opuszczenia strony, z włączonym wyłącznikiem pomiaru.",
          "Google Tag Manager (Google Ireland Ltd.) - wyłącznie po zgodzie analitycznej: kontener, który uruchamia znaczniki Google w zakresie udzielonych przez Ciebie zgód. Plausible Analytics (Plausible Insights OÜ, Estonia) - wyłącznie po zgodzie analitycznej i tylko wtedy, gdy włączymy to narzędzie: statystyki odwiedzin bez plików cookie. Ewentualne dodatkowe skrypty konfigurowane w panelu administracyjnym również uruchamiamy wyłącznie po zgodzie analitycznej.",
          "Microsoft Clarity (Microsoft Ireland Operations Ltd.) - za zgodą analityczną: mapy kliknięć i przewijania oraz nagrania sesji, w których wpisywane treści są maskowane. Służą wyłącznie poprawie czytelności i nawigacji.",
          "Google Ads (Google Ireland Ltd.) - za zgodą marketingową: pomiar konwersji z reklam (formularz kontaktowy, wniosek do klubu, rejestracja, newsletter, zapis na wydarzenie, zakup z kwotą i numerem transakcji) oraz listy odbiorców do remarketingu. Nie przekazujemy Google Twoich danych kontaktowych.",
          "Piksel Meta (Meta Platforms Ireland Ltd.) - za zgodą marketingową: zdarzenia takie jak odsłona, wyświetlenie treści, wyszukiwanie, kontakt, zapis, rejestracja, rozpoczęcie płatności i zakup z kwotą, do pomiaru i kierowania naszych reklam na Facebooku i Instagramie. Z przeglądarki wysyłamy wyłącznie parametry bez danych osobowych; piksel ma jednak włączone automatyczne dopasowanie - jeśli wpiszesz w formularz adres e-mail lub numer telefonu, Meta może otrzymać ich skrót (SHA-256), aby dopasować zdarzenie do konta w swoich serwisach. Te same zdarzenia przekazujemy Meta również z naszego serwera (API konwersji) - wraz z adresem IP, krajem ustalonym z adresu IP, informacją o przeglądarce i identyfikatorami plików cookie _fbp/_fbc, a jeśli jesteś zalogowany - także ze skrótem (SHA-256) adresu e-mail konta i identyfikatora konta - aby nie ginęły, gdy przeglądarka zablokuje piksel; Meta łączy obie kopie i liczy zdarzenie raz. Bez zgody marketingowej serwer niczego nie wysyła.",
          "LinkedIn Insight Tag (LinkedIn Ireland Unlimited Company) - za zgodą marketingową: odsłony i konwersje (zapis, rejestracja, zakup) do pomiaru kampanii LinkedIn i zbiorczych statystyk odbiorców (np. branża, wielkość firmy). Nie widzimy, kim są poszczególni odwiedzający.",
          "Piksel X Ads (X Internet Unlimited Company) - za zgodą marketingową: odsłony stron do pomiaru skuteczności naszych reklam w serwisie X i docierania z reklamą do osób, które odwiedziły Serwis. Piksel odczytuje identyfikator kliknięcia reklamy z adresu i zapisuje własne pliki cookie (m.in. _twpid, _twclid). Zdarzenia konwersji (np. wysłanie formularza, rejestracja, zakup z kwotą) przekazujemy też z naszego serwera przez X Conversion API - z tym samym identyfikatorem zdarzenia, adresem strony, adresem IP, nazwą przeglądarki (User-Agent) i identyfikatorem kliknięcia reklamy X, żeby X policzył je raz; nie przekazujemy X Twoich danych kontaktowych. X przetwarza te dane jako samodzielny administrator na zasadach swojej polityki prywatności (https://x.com/privacy). Reklamy dopasowane do zainteresowań w X wyłączysz także w ustawieniach konta X (Prywatność i bezpieczeństwo -> Preferencje reklam) albo na stronie www.youronlinechoices.eu.",
          "Piksel TikTok (TikTok Technology Limited, Irlandia) - wyłącznie za zgodą marketingową i tylko wtedy, gdy prowadzimy kampanie reklamowe w TikTok: odsłony stron do pomiaru skuteczności naszych reklam w TikTok i docierania z reklamą do osób, które odwiedziły Serwis. Piksel zapisuje własne pliki cookie (m.in. _ttp, ttclid, ttcsid) na okres do 13 miesięcy od ostatniego użycia. Zdarzeń z naszego serwera do TikTok nie przekazujemy. TikTok przetwarza te dane na zasadach swoich warunków dla reklamodawców i polityki prywatności (https://www.tiktok.com/legal/privacy-policy-eea), także w zakresie przekazywania ich poza Europejski Obszar Gospodarczy.",
          "Współadministrowanie: w zakresie zbierania i przekazania danych przez piksel Meta i LinkedIn Insight Tag jesteśmy współadministratorami z Meta Platforms Ireland Ltd. i LinkedIn Ireland Unlimited Company (art. 26 RODO). Za dalsze przetwarzanie odpowiadają te spółki jako samodzielni administratorzy; prawa wobec nich możesz wykonywać bezpośrednio albo przez nas.",
          "Nie podejmujemy wobec Ciebie decyzji opartych wyłącznie na zautomatyzowanym przetwarzaniu, które wywoływałyby skutki prawne (art. 22 RODO). Dopasowanie reklam odbywa się po stronie dostawców reklam.",
        ],
      },
      {
        id: "rekrutacja",
        icon: "Users",
        heading: "Rekrutacja - informacja dla kandydatów",
        paragraphs: [
          `Administratorem danych osób ubiegających się o zatrudnienie lub współpracę (w tym przez formularz /zatrudniamy) jest ${LEGAL_ENTITY_FULL} z siedzibą w Warszawie, ${LEGAL_ENTITY_ADDRESS}, KRS ${LEGAL_ENTITY_KRS}, NIP ${LEGAL_ENTITY_NIP}. Kontakt we wszystkich sprawach danych osobowych: ${LEGAL_CONTACT_EMAIL} (w tytule wystarczy słowo „RODO”).`,
          "Bieżącej rekrutacji nie opieramy na zgodzie, więc wysłanie zgłoszenia nie wymaga zaznaczania żadnego pola zgody. Zgody w formularzu są nieobowiązkowe i dotyczą wyłącznie przyszłych rekrutacji oraz danych, których przepisy nie wymagają.",
        ],
        bullets: [
          "Cel i podstawa - bieżąca rekrutacja: art. 6 ust. 1 lit. b RODO (działania podejmowane na Twoje żądanie przed zawarciem umowy), a przy rekrutacji na umowę o pracę także art. 6 ust. 1 lit. c RODO w związku z art. 22¹ § 1 Kodeksu pracy w zakresie imienia i nazwiska, daty urodzenia, danych kontaktowych, wykształcenia, kwalifikacji zawodowych i przebiegu dotychczasowego zatrudnienia.",
          "Cel i podstawa - inne dane podane z własnej inicjatywy (np. zdjęcie, zainteresowania): art. 6 ust. 1 lit. a RODO w związku z art. 22¹ᵃ Kodeksu pracy, wyłącznie jeżeli zaznaczysz odpowiednie pole zgody. Brak tej zgody nie wpływa na ocenę zgłoszenia. Prosimy, abyś nie podawał(a) danych o zdrowiu, wyznaniu, poglądach politycznych ani innych danych szczególnych kategorii.",
          `Cel i podstawa - przyszłe rekrutacje: art. 6 ust. 1 lit. a RODO, wyłącznie jeżeli zaznaczysz odpowiednie pole zgody. Zgoda obowiązuje ${RECRUITMENT_FUTURE_MONTHS} miesięcy od jej wyrażenia lub przedłużenia. Osobom, które wysłały zgłoszenie przez dawny formularz, zanim wprowadziliśmy te zasady (ze zgodą „na przetwarzanie danych w celu prowadzenia rekrutacji przez New European Strategies”), zgodę tę traktujemy jako obejmującą także przyszłe rekrutacje - przez ${RECRUITMENT_FUTURE_MONTHS} miesięcy od zgłoszenia, nie krócej jednak niż 45 dni od wprowadzenia tych zasad; nie dotyczy to osób zatrudnionych, kandydatów, którzy sami wycofali zgłoszenie, ani zgłoszeń, których CV już usunęliśmy. Informujemy o tym e-mailem z linkiem do strony, na której zgodę wycofasz jednym przyciskiem, a przed upływem okresu pytamy o przedłużenie; brak odpowiedzi oznacza wygaśnięcie zgody.`,
          "Cel i podstawa - ustalenie, dochodzenie lub obrona roszczeń związanych z rekrutacją, w tym z tytułu naruszenia zasady równego traktowania: art. 6 ust. 1 lit. f RODO (nasz prawnie uzasadniony interes). W tym celu dane są wyłącznie przechowywane, z dostępem ograniczonym do osób upoważnionych.",
          "Dobrowolność: podanie danych jest dobrowolne, ale bez danych potrzebnych do bieżącej rekrutacji nie możemy rozpatrzyć zgłoszenia. Zgody są całkowicie dobrowolne; ich brak lub wycofanie nie może być przyczyną niekorzystnego traktowania.",
          `Okres przechowywania: dane z bieżącej rekrutacji - do jej zakończenia, a następnie przez ${RECRUITMENT_RETENTION_MONTHS} miesięcy w celu obrony przed roszczeniami; dane objęte zgodą na przyszłe rekrutacje - do upływu okresu zgody lub jej wycofania (a jeżeli okres po zakończeniu rekrutacji jeszcze trwa - do jego końca). Przed upływem okresu zgody zapytamy Cię e-mailem, czy chcesz ją przedłużyć; brak odpowiedzi oznacza wygaśnięcie zgody. Jeżeli zawrzemy z Tobą umowę, dane potrzebne do jej wykonania przeniesiemy do dokumentacji pracowniczej albo dokumentacji umowy. Zapis wyrażenia lub wycofania zgody (adres e-mail, treść i wersja zgody, data) przechowujemy jako dowód rozliczalności (art. 7 ust. 1 RODO) przez okres przedawnienia roszczeń liczony od wygaśnięcia lub wycofania zgody. Po upływie tych okresów dane, w tym plik CV, usuwamy lub nieodwracalnie anonimizujemy.`,
          "Odbiorcy: wyłącznie podmioty przetwarzające dane w naszym imieniu na podstawie umowy powierzenia - dostawcy infrastruktury chmurowej, bazy danych i przechowywania plików, dostawca poczty transakcyjnej oraz, w razie potrzeby, nasi doradcy prawni. Danych osoby, której jedyną relacją z nami jest zgłoszenie rekrutacyjne, nie przekazujemy automatycznie do narzędzi zewnętrznych połączonych z naszym CRM (systemów CRM partnerów, komunikatorów zespołu, webhooków), dostawcom reklam ani analityki i nie wykorzystujemy ich do marketingu.",
          "Przekazywanie poza EOG: jeżeli dostawca przetwarza dane poza Europejskim Obszarem Gospodarczym, przekazanie opiera się na decyzji Komisji Europejskiej stwierdzającej odpowiedni stopień ochrony (w tym EU-US Data Privacy Framework) albo na standardowych klauzulach umownych.",
          `Twoje prawa: dostęp do danych i ich kopia, sprostowanie, usunięcie, ograniczenie przetwarzania, przenoszenie danych przetwarzanych na podstawie zgody lub umowy, sprzeciw wobec przetwarzania opartego na prawnie uzasadnionym interesie oraz wycofanie zgody w dowolnym momencie, bez wpływu na zgodność z prawem przetwarzania przed wycofaniem. Zgodę na przyszłe rekrutacje wycofasz linkiem z wiadomości, którą od nas otrzymasz w związku z rekrutacją; każdą zgodę - także na dane wykraczające poza zakres wymagany przepisami - wycofasz, pisząc na ${LEGAL_CONTACT_EMAIL}. Przysługuje Ci skarga do organu nadzorczego: ${SUPERVISORY_AUTHORITY.pl}.`,
          "Decyzje zautomatyzowane: nie podejmujemy decyzji rekrutacyjnych wyłącznie w sposób zautomatyzowany, w tym w drodze profilowania (art. 22 RODO). Każde zgłoszenie ocenia człowiek.",
        ],
      },
      {
        id: "kontakt",
        icon: "Mail",
        heading: "Kontakt",
        paragraphs: [
          `W sprawach prywatności, płatności, faktur i zwrotów napisz na ${LEGAL_CONTACT_EMAIL}. Techniczną obsługę transakcji zapewnia nasz operator płatności, ${PAYMENT_PROVIDER_NAME}.`,
        ],
      },
    ],
  },
  en: {
    eyebrow: "Privacy",
    ...PRIVACY_META.en,
    updated: `Last updated: ${PRIVACY_UPDATED}`,
    footnote: `This notice is maintained by ${LEGAL_ENTITY}. We update it whenever our processes or the law change - material changes are announced on this page.`,
    sections: [
      {
        id: "administrator",
        icon: "Building2",
        heading: "Data controller",
        paragraphs: [
          `The controller of your personal data is ${LEGAL_ENTITY_FULL}, registered office in Warsaw, ${LEGAL_ENTITY_ADDRESS}, entered in the National Court Register (KRS) under number ${LEGAL_ENTITY_KRS}, tax ID (NIP) ${LEGAL_ENTITY_NIP}, publisher of neweuropeanstrategies.com (the "Service", "we"). Full registration details are on the statute page (/statut).`,
          `We act as controller within the meaning of Article 4(7) GDPR and decide on our own on the purposes and means of the processing described below - except for the collection of data through the Meta Pixel and the LinkedIn Insight Tag, where we are joint controllers (see "Analytics and ad measurement").`,
          `Data protection contact: ${LEGAL_CONTACT_EMAIL} or in writing to our registered office. We have not appointed a data protection officer because none of the conditions in Article 37(1) GDPR applies; a message with "GDPR" in the subject line goes straight to the person responsible for data protection.`,
        ],
      },
      {
        id: "dane",
        icon: "Database",
        heading: "What data we collect and why",
        bullets: [
          "Account data: name, email address, hashed password, language and preferences - to create and operate your account.",
          "Record of your acceptance of the terms and of notices about changes to them: the version and content hash of the accepted document, date and time, language, how you accepted (sign-up form, dialog after signing in or notice bar) and browser type, as well as when change notices were sent, delivered and displayed - to show on which terms we concluded the agreement and that we notified you of changes (Articles 384 and 384¹ of the Polish Civil Code). We do not keep your IP address in this record.",
          "Profile and community data: photo, bio, organisation, connections and messages - to provide the professional networking features.",
          "Content and activity in the Service: comments, threads and replies in discussion clubs, reading history and followed topics - to provide the community features and moderation and, with consent to personalisation, to tailor recommendations and the newsletter (low-risk profiling with no decisions producing legal effects - details: /rodo).",
          "Event participant data: the data given at registration, ticket type, the QR badge and entry check records - to organise the event and admit participants (details, including scanning at partner stands only with separate consent: /regulamin-wydarzen-i-biletow).",
          "Subscription and order data: selected plan, subscription status, transaction identifier, access history - to perform the contract and grant entitlements.",
          "Newsletter data: email address, first name, consents (with the version of the text you saw) and delivery status - to send the content you requested; message opens and clicks - only with separate consent to measurement, confirmed with the button on the page opened from a link in an email sent to your address, to tailor the content and sending frequency and keep statistics (details and withdrawing consent to measurement separately: /komunikacja-i-marketing#pomiar).",
          "Contact and support data: form content and correspondence - to answer and handle your request.",
          'Data of job and collaboration candidates: name, contact details, LinkedIn profile, CV (file or link), the chosen role and the application text - to run the recruitment and, with separate consent, future recruitment (details in the "Recruitment - information for candidates" section).',
          "Technical and analytics data: IP address, device and browser identifiers, security logs, usage events - for security, abuse prevention and product improvement.",
          'Cookie and ad pixel data (only with consent): cookie identifiers, the addresses you visit, the referring source, actions you take (e.g. a sign-up, registration, purchase with its amount and currency) - for statistics, improving the Service and measuring how our ads perform (details in the "Analytics and ad measurement" section).',
        ],
        paragraphs: [
          "We never collect or store card details - full payment data is processed by our payment provider, Stripe. When handling payments, subscriptions and invoices on our behalf, Stripe acts as a processor. For fraud prevention, anti-money laundering and know-your-customer (AML/KYC) obligations, requirements of financial institutions and public authorities, and the development of its own services, Stripe is an independent controller and processes data under its own privacy policy (stripe.com/privacy); this is set out in Stripe's Data Processing Agreement (section 2). Use of the Link wallet is governed by the Link privacy policy (link.com/privacy).",
          `Only adults can create an account and the Service is not directed at children. If you believe we process a child's data, write to ${LEGAL_CONTACT_EMAIL}.`,
        ],
      },
      {
        id: "podstawy",
        icon: "Scale",
        heading: "Legal bases",
        bullets: [
          "Article 6(1)(b) GDPR - performance of a contract: account, subscriptions, access to content and events.",
          "Article 6(1)(c) GDPR - legal obligation: tax and accounting duties, lawful requests from authorities.",
          "Article 6(1)(f) GDPR - legitimate interests: security of the Service, abuse prevention, product analytics, establishing and defending legal claims, including proof of terms acceptance and of notices about changes to the terms.",
          "Article 6(1)(a) GDPR - consent: marketing newsletter, measurement of message opens and clicks, personalisation of recommendations and the newsletter, non-essential cookies, analytics tools and ad pixels, selected notifications. Consent can be withdrawn at any time - consent to measurement also separately, without unsubscribing from the newsletter.",
          "Article 399 of the Polish Electronic Communications Law of 12 July 2024 - storing and reading information on your device (cookies and similar technologies) beyond what is strictly necessary requires your prior consent.",
        ],
        paragraphs: [
          "Providing data is voluntary. Without the data needed to create an account, make a purchase or register for an event we cannot, however, conclude or perform the contract, and the data for an accounting document is a statutory requirement (accounting and VAT law). Refusing or withdrawing consents does not limit access to the content or features of the Service.",
        ],
      },
      {
        id: "zrodla",
        icon: "ClipboardList",
        heading: "Where your data comes from",
        paragraphs: [
          "Most data comes directly from you - when you create an account, sign up, make a purchase, register for an event or write to us. Some data comes from other sources (Article 14 GDPR):",
        ],
        bullets: [
          "From the person who registered you for an event under a group ticket, or from the organisation that sent you an invitation under a partner package - your name, email address and the data needed for the registration.",
          "From the payment provider (Stripe) - the payment status and transaction identifier, needed to grant access and for billing.",
          "From your browser and device - technical data collected automatically while you use the Service, and cookie and pixel data only with consent (described above).",
          "We do not buy mailing lists and do not enrich data with information from data brokers.",
        ],
      },
      {
        id: "odbiorcy",
        icon: "Share2",
        heading: "Who we share data with",
        bullets: [
          "Stripe Payments Europe, Ltd. (Ireland) and other Stripe group entities - our payment provider: transaction processing, subscription management, invoicing and calculating/remitting sales tax on behalf of the seller, which is us (as a processor), and - for fraud prevention, AML/KYC obligations and regulatory requirements - as an independent controller.",
          "Infrastructure providers hosting the database, files and application.",
          "Transactional email and newsletter providers - system messages and delivery reporting.",
          'Analytics and error-monitoring providers: Google Ireland Ltd. (Google Analytics, Google Tag Manager), Microsoft Ireland Operations Ltd. (Clarity) and - when we enable that tool - Plausible Insights OÜ (Plausible) - only after analytics consent; Lovable - cookieless visit measurement as part of hosting. Details in "Analytics and ad measurement".',
          "Advertising providers - only after marketing consent: Google Ireland Ltd. (Google Ads), Meta Platforms Ireland Ltd. (Facebook, Instagram), LinkedIn Ireland Unlimited Company, X Internet Unlimited Company (X), and TikTok Technology Limited (TikTok) - the latter only when we run campaigns on TikTok.",
          "Event partners and exhibitors - only with your separate consent given when your badge is scanned at their stand; from then on they are independent controllers of your contact details (/regulamin-wydarzen-i-biletow).",
          "Other users of the Service - to the extent you publish data yourself: your profile according to your people directory visibility setting, comments and contributions in discussion clubs.",
          "Legal, accounting and audit advisers - as needed to run our business.",
          "Public authorities - where required by law.",
        ],
        paragraphs: [
          "We do not sell personal data. Advertising providers receive data from your browser (and, for Meta and X, also a copy of events from our server) only after marketing consent and only to measure and target our ads; Meta, LinkedIn, X and TikTok may use it further as independent controllers under their own privacy policies.",
        ],
      },
      {
        id: "transfery",
        icon: "Globe2",
        heading: "International transfers",
        paragraphs: [
          "Some providers process data outside the European Economic Area. In those cases the transfer relies on an adequacy decision or on the European Commission's standard contractual clauses together with supplementary safeguards.",
          "This includes Google, Microsoft, Meta and LinkedIn: their US entities participate in the EU-US Data Privacy Framework, covered by the European Commission's adequacy decision of 10 July 2023. Data from the X pixel is transferred to X Corp. in the US on the basis of the standard contractual clauses used by X. Transfers of data from the TikTok pixel outside the EEA follow the rules and safeguards described in TikTok's privacy policy.",
        ],
      },
      {
        id: "retencja",
        icon: "Timer",
        heading: "Retention",
        bullets: [
          "Account and profile data - for as long as the account exists, plus up to 30 days in technical backups.",
          "Record of terms acceptance and change notices - for as long as the account exists; after deletion in pseudonymised form, without the account identifier, for 6 years from the end of the year in which the account was deleted (the limitation period for claims, Article 118 of the Polish Civil Code), after which we delete it automatically. An account created through Google for which the terms were not accepted within 30 days of the acceptance request being displayed is deleted together with its data.",
          "Billing data and accounting documents (including invoices) - until the end of the sixth year after the year in which they were created, i.e. until tax liabilities become time-barred (Polish Accounting Act, Tax Ordinance and VAT Act).",
          "Newsletter data - until consent is withdrawn, then kept on a suppression list solely to honour the opt-out.",
          "Security logs and technical events - up to 12 months.",
          "Correspondence and support tickets (other than job applications) - up to 24 months after the case is closed.",
          `Candidates' data - until the recruitment ends and for ${RECRUITMENT_RETENTION_MONTHS} months afterwards for the defence of claims; with consent to future recruitment - until that consent expires (${RECRUITMENT_FUTURE_MONTHS} months from when it is given or extended) or is withdrawn.`,
          "Cookies and similar technologies - for the periods listed in the cookie policy (/cookies); the consent choice saved in your browser - up to 12 months; the record of consent decisions on your account with their history - for as long as the account exists, including after a consent is withdrawn, as evidence of accountability (Article 7(1) GDPR); deleting the account deletes it.",
          "Cookieless visit measurement - detailed data for 90 days, daily summaries for a year. Data in Google, Microsoft, Meta, LinkedIn, X and TikTok tools - for the periods set by those providers.",
        ],
        paragraphs: ["After these periods data is deleted or irreversibly anonymised."],
      },
      {
        id: "prawa",
        icon: "UserCheck",
        heading: "Your rights",
        bullets: [
          "Access to your data and a copy of it (Article 15 GDPR).",
          "Rectification of inaccurate or incomplete data (Article 16 GDPR).",
          "Erasure - the right to be forgotten (Article 17 GDPR). Deleting your account does not cover the transaction ledger we are legally required to keep (Article 17(3)(b) GDPR): those entries stay, but we sever them from your identity - the account id and e-mail address are dropped and replaced with an irreversible pseudonym, and the entry is purged automatically once the retention period lapses.",
          "Restriction of processing (Article 18 GDPR).",
          "Portability of data processed on the basis of consent or a contract, to you or to another controller (Article 20 GDPR).",
          'Objection to processing based on legitimate interests (Article 21 GDPR) - the rules are set out separately in "Right to object".',
          "Withdrawal of consent at any time, without affecting the lawfulness of prior processing (Article 7(3) GDPR).",
          `Complaint to a supervisory authority (Article 77 GDPR): the ${SUPERVISORY_AUTHORITY.en}, or the authority of the Member State of your habitual residence or place of work.`,
        ],
        paragraphs: [
          `We answer without undue delay and within one month at the latest; for complex requests the period may be extended by a further two months, which we tell you about within the first month (Article 12(3) GDPR). Some rights you can exercise yourself in the privacy panel (${PRIVACY_HUB_PATH}); send any other request to ${LEGAL_CONTACT_EMAIL}. A step-by-step guide is on the GDPR page (/rodo).`,
        ],
      },
      {
        id: "sprzeciw",
        icon: "UserX",
        heading: "Right to object",
        paragraphs: [
          "You may object at any time - on grounds relating to your particular situation - to the processing of your data based on our legitimate interest (Article 6(1)(f) GDPR), including profiling. We will then stop processing the data for that purpose unless we demonstrate compelling legitimate grounds that override your interests, rights and freedoms, or grounds for the establishment, exercise or defence of legal claims (Article 21(1) GDPR).",
          "An objection to processing for direct marketing purposes, including profiling related to it, is unconditional: you do not have to justify it, and once we receive it we stop processing the data for that purpose (Article 21(2) and (3) GDPR).",
          `Send your objection to ${LEGAL_CONTACT_EMAIL}. No form is required.`,
        ],
      },
      {
        id: "bezpieczenstwo",
        icon: "ShieldCheck",
        heading: "Security",
        bullets: [
          "Encryption in transit (TLS) and encryption at rest on the database provider side.",
          "Role-based access control and row-level security policies in the database.",
          "Login rate limiting and abuse monitoring.",
          "Audit logging of administrative actions and regular access reviews.",
        ],
      },
      {
        id: "cookies",
        icon: "Cookie",
        heading: "Cookies",
        paragraphs: [
          `Non-essential cookies are only set after your consent. Analytics and marketing consents are independent, closing the banner grants nothing, and we treat the Global Privacy Control signal as a refusal. Categories, the full list of cookies with their durations and the preference centre are described in our cookie policy at /cookies - you can change your decision at any time with the "Manage preferences" button on that page or in your account privacy settings (${PRIVACY_HUB_PATH}).`,
        ],
      },
      {
        id: "pomiar-reklamy",
        icon: "Megaphone",
        heading: "Analytics and ad measurement",
        paragraphs: [
          "The tools below - apart from the hosting provider's cookieless measurement, described below - start only after you consent in the banner. Withdrawing consent immediately stops the data covered by that consent from being sent.",
        ],
        bullets: [
          "Cookieless visit measurement (Lovable, our hosting provider): uses no cookies, stores nothing on your device, does not keep IP addresses and does not identify visitors. It records the pages visited, where visitors came from, their country, browser, operating system and device type, time on page, page load speed and errors - for every visitor - while clicks and site events are sent only after analytics consent (never with the Global Privacy Control signal). Lovable collects this data for us; Lovable's privacy policy (https://lovable.dev/privacy) explains how it handles it. Legal basis: legitimate interest in Service statistics (Article 6(1)(f) GDPR).",
          "Google Analytics 4 (Google Ireland Ltd.) runs only after analytics consent. Without it the Google script is not loaded and sends no data - this also covers purchase data passed to Google Analytics from our server. After you withdraw consent we stop sending events; a script already loaded stays in the browser's memory until you leave the page, with the measurement kill switch on.",
          "Google Tag Manager (Google Ireland Ltd.) - only after analytics consent: a container that runs Google tags within the scope of the consents you have given. Plausible Analytics (Plausible Insights OÜ, Estonia) - only after analytics consent and only when we enable that tool: visit statistics without cookies. Any additional scripts configured in the admin panel also run only after analytics consent.",
          "Microsoft Clarity (Microsoft Ireland Operations Ltd.) - with analytics consent: click and scroll heatmaps and session recordings in which typed input is masked. Used solely to improve readability and navigation.",
          "Google Ads (Google Ireland Ltd.) - with marketing consent: ad conversion measurement (contact form, club application, registration, newsletter, event sign-up, purchase with its value and transaction number) and remarketing audience lists. We do not pass your contact details to Google.",
          "Meta Pixel (Meta Platforms Ireland Ltd.) - with marketing consent: events such as page view, content view, search, contact, sign-up, registration, checkout start and purchase with its value, to measure and target our ads on Facebook and Instagram. From the browser we only send parameters without personal data; the pixel does, however, have automatic matching enabled - if you type an email address or phone number into a form, Meta may receive a hash of it (SHA-256) to match the event to an account on its services. We also pass the same events to Meta from our server (Conversions API) - together with the IP address, the country derived from it, browser information and the _fbp/_fbc cookie identifiers, and - if you are signed in - a hash (SHA-256) of your account email address and account ID - so they are not lost when a browser blocks the pixel; Meta merges both copies and counts the event once. Without marketing consent our server sends nothing.",
          "LinkedIn Insight Tag (LinkedIn Ireland Unlimited Company) - with marketing consent: page views and conversions (sign-up, registration, purchase) to measure LinkedIn campaigns and aggregate audience statistics (e.g. industry, company size). We cannot see who individual visitors are.",
          "X Ads pixel (X Internet Unlimited Company) - with marketing consent: page views to measure how our ads on X perform and to reach people who have visited the Service with ads. The pixel reads the ad click identifier from the address and sets its own cookies (including _twpid, _twclid). Conversion events (e.g. a form sent, a sign-up, a purchase with its amount) are also passed from our server through the X Conversion API - with the same event identifier, page address, IP address, browser name (User-Agent) and X ad click identifier, so X counts them once; we do not pass your contact details to X. X processes this data as an independent controller under its privacy policy (https://x.com/privacy). You can also turn off interest-based ads on X in your X account settings (Privacy and safety -> Ad preferences) or at www.youronlinechoices.eu.",
          "TikTok pixel (TikTok Technology Limited, Ireland) - with marketing consent only, and only when we run ad campaigns on TikTok: page views to measure how our ads on TikTok perform and to reach people who have visited the Service with ads. The pixel sets its own cookies (including _ttp, ttclid, ttcsid) for up to 13 months from last use. We send no server-side events to TikTok. TikTok processes this data under its advertiser terms and privacy policy (https://www.tiktok.com/legal/privacy-policy-eea), including as regards transfers outside the European Economic Area.",
          "Joint controllership: for the collection and transmission of data through the Meta Pixel and the LinkedIn Insight Tag we are joint controllers with Meta Platforms Ireland Ltd. and LinkedIn Ireland Unlimited Company (Article 26 GDPR). Those companies are responsible for any further processing as independent controllers; you can exercise your rights against them directly or through us.",
          "We do not take decisions about you based solely on automated processing that produce legal effects (Article 22 GDPR). Ad matching takes place on the advertising providers' side.",
        ],
      },
      {
        id: "rekrutacja",
        icon: "Users",
        heading: "Recruitment - information for candidates",
        paragraphs: [
          `The controller of the data of people applying for employment or collaboration (including through the /zatrudniamy form) is ${LEGAL_ENTITY_FULL}, registered office in Warsaw, ${LEGAL_ENTITY_ADDRESS}, National Court Register (KRS) ${LEGAL_ENTITY_KRS}, tax ID (NIP) ${LEGAL_ENTITY_NIP}. Contact on all personal data matters: ${LEGAL_CONTACT_EMAIL} (the word "GDPR" in the subject line is enough).`,
          "We do not base the current recruitment on consent, so sending an application does not require ticking any consent box. The consents in the form are optional and cover only future recruitment and data the law does not require.",
        ],
        bullets: [
          "Purpose and legal basis - the current recruitment: Article 6(1)(b) GDPR (steps taken at your request before entering into a contract) and, for an employment contract, also Article 6(1)(c) GDPR in conjunction with Article 22¹ § 1 of the Polish Labour Code as regards your name, date of birth, contact details, education, professional qualifications and employment history.",
          "Purpose and legal basis - other data you provide on your own initiative (e.g. a photo, interests): Article 6(1)(a) GDPR in conjunction with Article 22¹ᵃ of the Polish Labour Code, only if you tick the relevant consent box. Not giving this consent does not affect the assessment of your application. Please do not provide data about your health, religion, political opinions or any other special category data.",
          `Purpose and legal basis - future recruitment: Article 6(1)(a) GDPR, only if you tick the relevant consent box. The consent is valid for ${RECRUITMENT_FUTURE_MONTHS} months from when it is given or extended. For people who applied through the previous form before these rules were introduced (with consent "to the processing of my data for the purposes of recruitment by New European Strategies"), we treat that consent as also covering future recruitment - for ${RECRUITMENT_FUTURE_MONTHS} months from the application, but not less than 45 days from the introduction of these rules; this does not apply to people we hired, candidates who withdrew their application themselves or applications whose CV we have already deleted. We inform them by email with a link to a page where one button withdraws the consent, and before the period ends we ask whether to extend it; no answer means the consent expires.`,
          "Purpose and legal basis - establishing, exercising or defending claims related to the recruitment, including claims for breach of the principle of equal treatment: Article 6(1)(f) GDPR (our legitimate interest). For this purpose the data is only stored, with access limited to authorised persons.",
          "Voluntary nature: providing data is voluntary, but without the data needed for the current recruitment we cannot consider your application. The consents are entirely voluntary; not giving or withdrawing them cannot result in any unfavourable treatment.",
          `Retention: data from the current recruitment - until it ends and then for ${RECRUITMENT_RETENTION_MONTHS} months for the defence of claims; data covered by consent to future recruitment - until the consent period expires or the consent is withdrawn (and, if the period after the recruitment is still running, until it ends). Before the consent period expires we will ask you by email whether you want to extend it; no answer means the consent expires. If we enter into a contract with you, the data needed to perform it will be moved to the employee or contract records. We keep the record of giving or withdrawing consent (email address, text and version of the consent, date) as proof of accountability (Article 7(1) GDPR) for the limitation period for claims, counted from when the consent expires or is withdrawn. After these periods the data, including the CV file, is deleted or irreversibly anonymised.`,
          "Recipients: only processors acting on our behalf under a data processing agreement - providers of cloud infrastructure, databases and file storage, the transactional email provider and, where needed, our legal advisers. We do not automatically pass the data of a person whose only relationship with us is the job application to external tools connected to our CRM (partner CRM systems, team messaging, webhooks), to advertising or analytics providers, and we do not use it for marketing.",
          "Transfers outside the EEA: where a provider processes data outside the European Economic Area, the transfer relies on a European Commission adequacy decision (including the EU-US Data Privacy Framework) or on standard contractual clauses.",
          `Your rights: access to your data and a copy, rectification, erasure, restriction of processing, portability of data processed on the basis of consent or a contract, objection to processing based on legitimate interest, and withdrawal of consent at any time without affecting the lawfulness of processing before the withdrawal. You can withdraw consent to future recruitment using the link in the messages we send you about the recruitment; you can withdraw any consent - including consent to data beyond the scope required by law - by writing to ${LEGAL_CONTACT_EMAIL}. You have the right to lodge a complaint with the supervisory authority: ${SUPERVISORY_AUTHORITY.en}.`,
          "Automated decisions: we do not make recruitment decisions solely by automated means, including profiling (Article 22 GDPR). A person assesses every application.",
        ],
      },
      {
        id: "kontakt",
        icon: "Mail",
        heading: "Contact",
        paragraphs: [
          `For privacy, payment, invoice and refund matters write to ${LEGAL_CONTACT_EMAIL}. Technical transaction processing is provided by our payment provider, ${PAYMENT_PROVIDER_NAME}.`,
        ],
      },
    ],
  },
};
