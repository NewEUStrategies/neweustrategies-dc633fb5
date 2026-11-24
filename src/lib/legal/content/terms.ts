// Serializowalna treść dokumentu prawnego (ikony jako nazwy, nie komponenty).
// Jedno źródło prawdy dla publicznej strony oraz dla wersjonowania w /admin.
//
// ZAKRES PRAWNY (2026-11-24). Regulamin jest regulaminem świadczenia usług
// drogą elektroniczną w rozumieniu art. 8 ustawy z 18 lipca 2002 r. o
// świadczeniu usług drogą elektroniczną, więc musi zawierać co najmniej:
// rodzaje i zakres usług, wymagania techniczne, zakaz dostarczania treści
// bezprawnych, warunki zawierania i rozwiązywania umów oraz tryb reklamacji
// (art. 8 ust. 3), a usługodawca - pełne dane identyfikacyjne (art. 5) i
// informację o szczególnych zagrożeniach (art. 6). Każdy z tych elementów ma
// tu własną sekcję; strażnikiem jest `__tests__/termsCompliance.test.ts`.
//
// Postanowienia o odpowiedzialności i zmianach wzorca rozróżniają konsumenta
// (oraz przedsiębiorcę na prawach konsumenta, art. 385⁵ KC) od pozostałych
// przedsiębiorców, bo wobec konsumenta ograniczenie odpowiedzialności i zmiana
// regulaminu bez ważnej przyczyny są klauzulami z art. 385³ pkt 2 i 10 KC.
import type { LegalDocContent } from "../types";
import { TERMS_META } from "../meta";
import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_ENTITY,
  LEGAL_ENTITY_FULL,
  TERMS_UPDATED,
  PAYMENT_PROVIDER_BUYER_TERMS_URL,
  PAYMENT_PROVIDER_DISCLOSURE,
  PAYMENT_PROVIDER_NAME,
  REFUND_WINDOW_DAYS,
} from "@/lib/legal/entity";
import {
  LEGAL_ENTITY_ADDRESS,
  LEGAL_ENTITY_COURT,
  LEGAL_ENTITY_KRS,
  LEGAL_ENTITY_NIP,
  PRIVACY_HUB_PATH,
} from "@/lib/legal/registration";

/** Ustawienia bezpieczeństwa konta (hasło, sesje, logowanie dwuskładnikowe). */
const SECURITY_SETTINGS_PATH = "/profile/security";

export const TERMS_CONTENT: LegalDocContent = {
  pl: {
    eyebrow: "Warunki",
    // Tytuł + lead żyją w ../meta.ts (head() tras czyta je bez pełnej treści).
    ...TERMS_META.pl,
    updated: `Ostatnia aktualizacja: ${TERMS_UPDATED}`,
    footnote: `Regulamin prowadzi ${LEGAL_ENTITY_FULL}. Przyczyny, terminy i tryb wprowadzania zmian opisuje sekcja „Zmiany regulaminu”.`,
    sections: [
      {
        id: "uslugodawca",
        icon: "Building2",
        heading: "Usługodawca",
        paragraphs: [
          `Serwis neweuropeanstrategies.com prowadzi ${LEGAL_ENTITY_FULL} z siedzibą w Warszawie, ${LEGAL_ENTITY_ADDRESS}, wpisana do rejestru stowarzyszeń, innych organizacji społecznych i zawodowych, fundacji oraz samodzielnych publicznych zakładów opieki zdrowotnej oraz do rejestru przedsiębiorców Krajowego Rejestru Sądowego pod numerem KRS ${LEGAL_ENTITY_KRS}; akta rejestrowe prowadzi ${LEGAL_ENTITY_COURT.pl}. NIP: ${LEGAL_ENTITY_NIP} (dalej: "my", "Usługodawca"). Zawierasz z nami umowę o świadczenie usług drogą elektroniczną.`,
          `Kontakt: ${LEGAL_CONTACT_EMAIL}; adres do korespondencji: ${LEGAL_ENTITY_ADDRESS}. Dane rejestrowe i streszczenie statutu znajdziesz na stronie /statut.`,
          `W dalszej części regulaminu posługujemy się także nazwą skróconą ${LEGAL_ENTITY}.`,
        ],
      },
      {
        id: "akceptacja",
        icon: "FileCheck2",
        heading: "Zawarcie umowy i akceptacja regulaminu",
        paragraphs: [
          "Regulamin udostępniamy nieodpłatnie przed zawarciem umowy, w sposób umożliwiający jego pozyskanie, odtwarzanie i utrwalenie - na przykład funkcją drukowania lub zapisu strony w przeglądarce.",
          "Umowa o korzystanie z ogólnodostępnych treści zostaje zawarta z chwilą rozpoczęcia korzystania z Serwisu, a umowa o prowadzenie konta - z chwilą jego założenia, po zapoznaniu się z regulaminem i jego akceptacji. Akceptację wyrażasz, zaznaczając pole w formularzu rejestracji, a przy koncie zakładanym przez Google - w oknie wyświetlanym po pierwszym zalogowaniu; zapisujemy wtedy wersję regulaminu i czas akceptacji (szczegóły: polityka prywatności). Do czasu akceptacji funkcje konta pozostają niedostępne, a konto Google bez akceptacji w ciągu 30 dni od wyświetlenia prośby usuwamy. Obie umowy zawieramy na czas nieoznaczony. Zakupy i subskrypcje regulują dodatkowo dokumenty wskazane w sekcji „Dokumenty uzupełniające”.",
          `Możesz w każdej chwili, bez kosztów i bez podawania przyczyny, zakończyć korzystanie z Serwisu, usunąć konto w centrum prywatności (${PRIVACY_HUB_PATH}) albo wypisać się z newslettera linkiem zamieszczonym w każdej wiadomości.`,
          "Konto zakłada i płatne usługi zamawia wyłącznie osoba pełnoletnia, mająca pełną zdolność do czynności prawnych - we własnym imieniu albo w imieniu organizacji, do której reprezentowania jest umocowana. Przeglądanie ogólnodostępnych treści nie wymaga konta.",
          "Jeśli nie akceptujesz regulaminu, prosimy o niekorzystanie z Serwisu.",
        ],
      },
      {
        id: "dokumenty",
        icon: "FileText",
        heading: "Dokumenty uzupełniające",
        paragraphs: [
          "Regulamin jest dokumentem podstawowym. W zakresie, w jakim korzystasz z danej usługi, częścią umowy są także dokumenty wymienione niżej. W sprawach w nich uregulowanych pierwszeństwo ma dokument szczegółowy, a w sprawach zwrotów - polityka zwrotów i reklamacji. Żaden z nich nie ogranicza praw konsumenta wynikających z regulaminu ani z przepisów prawa.",
          "Polityka prywatności (/polityka-prywatnosci), polityka cookies (/cookies), dokument o sztucznej inteligencji i przejrzystości (/przejrzystosc-ai) oraz strona statutu (/statut) mają charakter informacyjny: opisują, jak przetwarzamy dane, z jakich narzędzi korzystamy i kim jesteśmy.",
        ],
        bullets: [
          "Regulamin subskrypcji i zakupów (/regulamin-subskrypcji-i-zakupow) - plany, odnowienia, zmiany cen, prawo odstąpienia i zgodność usług cyfrowych z umową.",
          "Polityka zwrotów i reklamacji (/zwroty-i-reklamacje) - umowna gwarancja zwrotu i reklamacje jakościowe.",
          "Regulamin wydarzeń i biletów (/regulamin-wydarzen-i-biletow) - rejestracja, bilety, rezygnacja i kontrola wejścia.",
          "Regulamin klubów dyskusyjnych (/regulamin-klubow-dyskusyjnych) - członkostwo i zasady poufności w klubach.",
          "Zasady moderacji komentarzy i treści (/moderacja-komentarzy) - treści niedozwolone, zgłaszanie treści, uzasadnienia decyzji i odwołania.",
        ],
      },
      {
        id: "uslugi",
        icon: "Activity",
        heading: "Zakres usług",
        bullets: [
          "Dostęp do analiz, wywiadów, policy papers i podcastów - w części bezpłatnie, w części w ramach płatnej subskrypcji.",
          "Konto użytkownika wraz z profilem, siecią kontaktów i wiadomościami.",
          "Komentarze pod publikacjami oraz kluby dyskusyjne dla ich członków.",
          "Newsletter oraz powiadomienia o wydarzeniach.",
          "Płatne bilety na wydarzenia oraz dobrowolne darowizny na cele statutowe fundacji - jednorazowe lub cykliczne, przez nasz formularz wpłat (/donate) albo zewnętrzny serwis zbiórkowy (zrzutka.pl). Darowizna nie daje dostępu do treści płatnych; zasady opisują regulamin subskrypcji i zakupów oraz polityka zwrotów i reklamacji.",
        ],
        paragraphs: [
          "Dokładamy należytej staranności, aby Serwis działał nieprzerwanie, ale nie gwarantujemy działania wolnego od przerw i błędów. Możemy prowadzić prace serwisowe i rozwijać funkcje; planowane przerwy techniczne zapowiadamy, a skutki dłuższych przerw w usługach płatnych rozliczamy zgodnie z regulaminem subskrypcji i zakupów.",
        ],
      },
      {
        id: "wymagania",
        icon: "MonitorSmartphone",
        heading: "Wymagania techniczne i bezpieczeństwo",
        paragraphs: [
          "Do korzystania z Serwisu wystarczą urządzenie z dostępem do internetu (komputer, tablet lub telefon) i przeglądarka spełniająca wymagania poniżej. Konto, zakupy i wydarzenia mają dodatkowe wymagania wskazane na liście.",
        ],
        bullets: [
          "Aktualna przeglądarka: Chrome lub Edge w wersji 107 lub nowszej, Firefox 104 lub nowszy albo Safari 16 lub nowsze.",
          "Włączona obsługa JavaScript oraz plików cookie niezbędnych do działania Serwisu.",
          "Aktywny adres e-mail - do założenia konta, potwierdzeń oraz wiadomości serwisowych.",
          "Do zakupów: metoda płatności obsługiwana przez operatora płatności. Do udziału w wydarzeniu: urządzenie, które wyświetli identyfikator z kodem QR (zasady opisuje regulamin wydarzeń i biletów).",
          "Szczególne zagrożenia: korzystanie z usług świadczonych drogą elektroniczną wiąże się z ryzykiem wyłudzenia danych logowania (phishing), złośliwego oprogramowania i przejęcia konta. Nigdy nie prosimy o podanie hasła ani kodu weryfikacyjnego w odpowiedzi na wiadomość e-mail, SMS ani w rozmowie telefonicznej.",
          `Zalecamy unikalne hasło, logowanie dwuskładnikowe (${SECURITY_SETTINGS_PATH}) oraz aktualizowanie systemu i przeglądarki.`,
        ],
      },
      {
        id: "cookies-reklamy",
        icon: "Cookie",
        heading: "Pliki cookie, analityka i reklamy",
        bullets: [
          "Pliki cookie niezbędne do działania Serwisu (logowanie, koszyk, zapis Twoich wyborów) działają zawsze.",
          "Narzędzia analityczne (Google Analytics 4, Microsoft Clarity) uruchamiamy wyłącznie po zgodzie analitycznej; bez niej nie są wczytywane i nie wysyłają żadnych danych.",
          "Piksele reklamowe - Google Ads, piksel Meta (Facebook, Instagram), LinkedIn Insight Tag, piksel X Ads oraz - gdy prowadzimy kampanie w TikTok - piksel TikTok - uruchamiamy wyłącznie po zgodzie marketingowej. Służą do pomiaru skuteczności naszych reklam i docierania z reklamą do osób, które odwiedziły Serwis.",
          "Zgody są dobrowolne i niezależne od siebie, a ich brak nie ogranicza dostępu do treści ani funkcji Serwisu. Decyzję zmienisz w każdej chwili w centrum preferencji (/cookies); sygnał Global Privacy Control traktujemy jak odmowę.",
        ],
        paragraphs: [
          "Szczegóły - dostawców, zakres danych, okresy przechowywania i Twoje prawa - opisują polityka prywatności (/polityka-prywatnosci) i polityka cookies (/cookies).",
        ],
      },
      {
        id: "konto",
        icon: "ShieldAlert",
        heading: "Konto i bezpieczeństwo",
        bullets: [
          "Podajesz prawdziwe dane i aktualizujesz je w razie zmiany.",
          "Odpowiadasz za zachowanie poufności danych logowania oraz za aktywność na swoim koncie.",
          "Niezwłocznie zgłaszasz nam podejrzenie nieuprawnionego dostępu.",
        ],
      },
      {
        id: "zakazy",
        icon: "Ban",
        heading: "Zasady dozwolonego korzystania (Acceptable Use Policy)",
        paragraphs: [
          "Zakazane jest dostarczanie treści o charakterze bezprawnym. W szczególności nie wolno:",
        ],
        bullets: [
          "Działać niezgodnie z prawem, dopuszczać się oszustw, rozsyłać spamu ani nadużywać komunikacji z innymi użytkownikami.",
          "Naruszać praw własności intelektualnej ani dóbr osobistych osób trzecich.",
          "Ingerować w bezpieczeństwo Serwisu: wprowadzać złośliwego oprogramowania, skanować podatności, obchodzić limitów ani masowo pobierać treści (scraping).",
          "Odsprzedawać, redystrybuować ani udostępniać płatnych treści osobom bez ważnego dostępu.",
          "Publikować w Serwisie (w profilu, komentarzach, wątkach klubów i materiałach) ani oferować innym użytkownikom: materiałów dla dorosłych, mowy nienawiści, nawoływania do przemocy i nękania, broni i amunicji, narkotyków i substancji kontrolowanych, hazardu, spekulacyjnych kryptoaktywów, piramid finansowych oraz produktów naruszających prawa autorskie lub znaki towarowe. Szczegółowe kategorie treści niedozwolonych określają zasady moderacji (/moderacja-komentarzy).",
          `Treść bezprawną lub sprzeczną z regulaminem zgłosisz na ${LEGAL_CONTACT_EMAIL} z dopiskiem „zgłoszenie treści” w tytule albo - po zalogowaniu - bezpośrednio z widoku wypowiedzi. Zgłoszenie może złożyć każdy, także osoba bez konta; rozpatrujemy je bez zbędnej zwłoki, nie później niż w 14 dni.`,
          "Na naruszenie reagujemy środkiem proporcjonalnym do jego wagi - od ukrycia treści, przez ograniczenie funkcji, po zawieszenie konta. Rozwiązanie umowy ze skutkiem natychmiastowym stosujemy przy naruszeniach rażących lub powtarzających się; opłatę za niewykorzystany okres zwracamy wtedy proporcjonalnie, chyba że naruszenie miało charakter oszustwa.",
        ],
      },
      {
        id: "wlasnosc",
        icon: "Copyright",
        heading: "Własność intelektualna",
        paragraphs: [
          `Serwis, jego oprogramowanie, znaki towarowe, warstwa graficzna oraz publikowane materiały pozostają własnością ${LEGAL_ENTITY} lub naszych licencjodawców. Otrzymujesz ograniczoną, niewyłączną i nieprzenoszalną licencję na korzystanie z treści w zakresie wykupionego planu i wyłącznie na własny użytek.`,
          "Publikując własne treści (profil, komentarze, materiały) udzielasz nam ograniczonej licencji na ich hosting i przetwarzanie wyłącznie w celu świadczenia usługi.",
        ],
      },
      {
        id: "platnosci",
        icon: "CreditCard",
        heading: "Płatności i subskrypcje",
        bullets: [
          "Subskrypcje odnawiają się automatycznie w wybranym okresie rozliczeniowym do momentu anulowania.",
          `Ceny prezentujemy w Serwisie; podatek od sprzedaży nalicza, pobiera i rozlicza nasz operator płatności, ${PAYMENT_PROVIDER_NAME}, zgodnie z Twoją jurysdykcją.`,
          "Subskrypcję możesz anulować w dowolnej chwili w portalu klienta - dostęp zachowujesz do końca opłaconego okresu.",
          "Szczegółowe zasady planów, odnowień, zmian cen, prawa odstąpienia i reklamacji określa regulamin subskrypcji i zakupów (/regulamin-subskrypcji-i-zakupow).",
          `Jeśli płacisz przez Link, korzystanie z portfela Link reguluje dodatkowo regulamin kupującego ${PAYMENT_PROVIDER_NAME}.`,
        ],
        paragraphs: [
          `Warunki kupującego ${PAYMENT_PROVIDER_NAME}: ${PAYMENT_PROVIDER_BUYER_TERMS_URL}.`,
        ],
      },
      {
        id: "payment-provider",
        icon: "Store",
        heading: "Sprzedawca i operator płatności",
        paragraphs: [PAYMENT_PROVIDER_DISCLOSURE.pl],
      },
      {
        id: "zwroty",
        icon: "RotateCcw",
        heading: "Zwroty",
        paragraphs: [
          `Obowiązuje gwarancja zwrotu pieniędzy przez ${REFUND_WINDOW_DAYS} dni od zakupu. Szczegóły opisuje nasza polityka zwrotów pod adresem /zwroty-i-reklamacje - zgłoszenie przyjmujemy pod adresem ${LEGAL_CONTACT_EMAIL}, a rozliczenie zwrotu realizuje nasz operator płatności.`,
          "Gwarancja jest zobowiązaniem umownym i nie ogranicza ustawowego prawa odstąpienia od umowy, opisanego w regulaminie subskrypcji i zakupów.",
        ],
      },
      {
        id: "reklamacje",
        icon: "MessageSquareWarning",
        heading: "Reklamacje",
        paragraphs: [
          `Reklamację dotyczącą działania Serwisu lub usług świadczonych drogą elektroniczną złożysz e-mailem na ${LEGAL_CONTACT_EMAIL} albo pisemnie na adres ${LEGAL_ENTITY_ADDRESS}.`,
        ],
        bullets: [
          "Podaj, czego dotyczy reklamacja (adres e-mail konta, numer zamówienia lub link do treści), opisz problem i wskaż oczekiwany sposób jego rozwiązania. Brak któregoś z tych elementów nie powoduje odrzucenia reklamacji - poprosimy o uzupełnienie.",
          "Odpowiadamy w terminie 14 dni od otrzymania reklamacji, na adres e-mail, z którego ją wysłano, albo na inny wskazany przez Ciebie adres. Jeżeli nie odpowiemy konsumentowi w tym terminie, reklamację uważa się za uznaną (art. 7a ustawy o prawach konsumenta).",
          "Reklamacje płatności, subskrypcji i zgodności usług cyfrowych z umową oraz pozasądowe sposoby rozwiązywania sporów opisują regulamin subskrypcji i zakupów (/regulamin-subskrypcji-i-zakupow) i polityka zwrotów i reklamacji (/zwroty-i-reklamacje).",
          "Odwołania od decyzji moderacyjnych rozpatrujemy w trybie opisanym w zasadach moderacji (/moderacja-komentarzy).",
        ],
      },
      {
        id: "zawieszenie",
        icon: "UserX",
        heading: "Zawieszenie i rozwiązanie umowy",
        bullets: [
          "Możemy zawiesić lub zamknąć dostęp w przypadku istotnego naruszenia regulaminu, braku płatności, ryzyka bezpieczeństwa lub oszustwa albo powtarzających się naruszeń zasad.",
          "Decyzję o usunięciu lub ukryciu treści albo o ograniczeniu, zawieszeniu lub zamknięciu konta z powodu treści bezprawnych lub naruszenia regulaminu uzasadniamy (art. 17 rozporządzenia (UE) 2022/2065, DSA) i wskazujemy drogę odwołania. O zawieszeniu za powtarzające się naruszenia uprzedzamy, chyba że chodzi o treść bezprawną o charakterze przestępczym.",
          "Jeśli naruszenie da się usunąć, wyznaczamy rozsądny termin na jego usunięcie.",
          `Konto możesz usunąć samodzielnie w centrum prywatności (${PRIVACY_HUB_PATH}). Usunięcie konta zamyka otwarte subskrypcje, a dane usuwamy zgodnie z polityką prywatności.`,
        ],
      },
      {
        id: "zmiany",
        icon: "History",
        heading: "Zmiany regulaminu",
        bullets: [
          "Regulamin możemy zmienić wyłącznie z ważnych przyczyn: zmiany przepisów prawa lub ich wykładni przez sądy i organy, decyzji lub zaleceń organu nadzoru, zmiany zakresu lub sposobu świadczenia usług (wprowadzenia nowych funkcji albo wycofania dotychczasowych), zmiany operatora płatności lub innego dostawcy, od którego zależy świadczenie usług, potrzeby zapewnienia bezpieczeństwa Serwisu i przeciwdziałania nadużyciom, a także usunięcia niejasności lub omyłek.",
          "O zmianie informujemy co najmniej 14 dni przed jej wejściem w życie - na tej stronie, wiadomością na adres e-mail przypisany do konta, ze wskazaniem zmienionych postanowień, oraz komunikatem w Serwisie po zalogowaniu. Po wejściu zmiany w życie poprosimy Cię o jej potwierdzenie; zapisujemy daty zawiadomień i potwierdzenia. Krótszy termin stosujemy wyłącznie wtedy, gdy wymagają tego przepisy prawa albo decyzja organu.",
          "Jeśli nie akceptujesz zmian, możesz przed dniem ich wejścia w życie wypowiedzieć umowę, usuwając konto lub anulując subskrypcję.",
          "Jeżeli zmiana usługi cyfrowej istotnie i negatywnie wpływa na dostęp do niej lub korzystanie z niej, konsumentowi przysługuje ponadto prawo nieodpłatnego wypowiedzenia umowy w terminie 30 dni i zwrotu ceny za okres po jej rozwiązaniu, na zasadach rozdziału 5b ustawy o prawach konsumenta.",
          "Zmiany nie działają wstecz i nie zmieniają ceny ani zakresu okresu, za który już zapłaciłeś. Zmiany cen subskrypcji odnawialnych opisuje regulamin subskrypcji i zakupów (zawiadomienie co najmniej 30 dni wcześniej).",
        ],
      },
      {
        id: "odpowiedzialnosc",
        icon: "Scale",
        heading: "Odpowiedzialność, prawo właściwe i spory",
        bullets: [
          "Wobec konsumentów oraz osób fizycznych zawierających umowę bezpośrednio związaną z działalnością gospodarczą, która nie ma dla nich charakteru zawodowego (art. 7aa ustawy o prawach konsumenta i art. 385⁵ Kodeksu cywilnego), odpowiadamy na zasadach ogólnych, w tym za zgodność treści i usług cyfrowych z umową. Żadne postanowienie regulaminu nie wyłącza ani nie ogranicza tej odpowiedzialności.",
          "Wobec pozostałych użytkowników działających jako przedsiębiorcy nie odpowiadamy za utracone korzyści, a naszą łączną odpowiedzialność ograniczamy do kwoty opłat wniesionych w ciągu 12 miesięcy poprzedzających zdarzenie. Ograniczenia te nie dotyczą szkody wyrządzonej umyślnie (art. 473 § 2 Kodeksu cywilnego) ani szkody na osobie.",
          "Za treści publikowane przez innych użytkowników odpowiadamy na zasadach art. 6 DSA: po uzyskaniu wiedzy o bezprawnym charakterze treści niezwłocznie uniemożliwiamy do niej dostęp.",
          "Regulamin podlega prawu polskiemu. Wybór prawa nie pozbawia konsumenta ochrony przyznanej przepisami, których nie można wyłączyć w drodze umowy, na mocy prawa państwa jego zwykłego pobytu (art. 6 ust. 2 rozporządzenia (WE) nr 593/2008, Rzym I).",
          "Spory z konsumentami oraz z osobami wskazanymi w pierwszym punkcie rozstrzyga sąd właściwy według przepisów ogólnych, a spory z pozostałymi przedsiębiorcami - sąd właściwy dla siedziby Usługodawcy.",
        ],
      },
      {
        id: "kontakt",
        icon: "Mail",
        heading: "Kontakt",
        paragraphs: [
          `Pytania dotyczące regulaminu, płatności, faktur i zwrotów: ${LEGAL_CONTACT_EMAIL}; korespondencja pisemna: ${LEGAL_ENTITY_FULL}, ${LEGAL_ENTITY_ADDRESS}. Techniczną obsługę transakcji i podatków zapewnia nasz operator płatności, ${PAYMENT_PROVIDER_NAME}.`,
        ],
      },
    ],
  },
  en: {
    eyebrow: "Terms",
    ...TERMS_META.en,
    updated: `Last updated: ${TERMS_UPDATED}`,
    footnote: `These terms are maintained by ${LEGAL_ENTITY_FULL}. The reasons, notice periods and procedure for changes are set out in "Changes to these terms".`,
    sections: [
      {
        id: "uslugodawca",
        icon: "Building2",
        heading: "Who you contract with",
        paragraphs: [
          `neweuropeanstrategies.com is operated by ${LEGAL_ENTITY_FULL}, registered office in Warsaw, ${LEGAL_ENTITY_ADDRESS}, entered in the register of associations, other social and professional organisations, foundations and independent public healthcare institutions and in the register of entrepreneurs of the National Court Register (KRS) under number ${LEGAL_ENTITY_KRS}; the registry files are kept by the ${LEGAL_ENTITY_COURT.en}. Tax ID (NIP): ${LEGAL_ENTITY_NIP} ("we", "the Provider"). You enter into an agreement for the provision of electronic services with us.`,
          `Contact: ${LEGAL_CONTACT_EMAIL}; correspondence address: ${LEGAL_ENTITY_ADDRESS}. Registration details and a summary of the statute are at /statut.`,
          `In the rest of these terms we also use the short name ${LEGAL_ENTITY}.`,
        ],
      },
      {
        id: "akceptacja",
        icon: "FileCheck2",
        heading: "Entering into the agreement",
        paragraphs: [
          "We make these terms available free of charge before the agreement is concluded, in a form that lets you obtain, reproduce and store them - for example with your browser's print or save-page function.",
          'The agreement for using publicly available content is concluded when you start using the service, and the account agreement when you create an account after reading and accepting these terms. You accept them by ticking the box in the sign-up form or, for an account created through Google, in the dialog shown after your first sign-in; we then record the version of the terms and the time of acceptance (details in the privacy notice). Until you accept, account features remain unavailable, and a Google account without acceptance within 30 days of the request being displayed is deleted. Both are concluded for an indefinite period. Purchases and subscriptions are additionally governed by the documents listed under "Supplementary documents".',
          `You may at any time, free of charge and without giving a reason, stop using the service, delete your account in the privacy centre (${PRIVACY_HUB_PATH}) or unsubscribe from the newsletter via the link in every message.`,
          "Only adults with full legal capacity may create an account or order paid services - on their own behalf or on behalf of an organisation they are authorised to represent. Reading publicly available content does not require an account.",
          "If you do not accept these terms, please do not use the service.",
        ],
      },
      {
        id: "dokumenty",
        icon: "FileText",
        heading: "Supplementary documents",
        paragraphs: [
          "These terms are the primary document. To the extent you use a given service, the documents listed below also form part of the agreement. On matters they regulate, the specific document prevails, and on refunds the refund and complaints policy prevails. None of them limits the consumer rights granted by these terms or by law.",
          "The privacy notice (/polityka-prywatnosci), the cookie policy (/cookies), the artificial intelligence and transparency page (/przejrzystosc-ai) and the statute page (/statut) are informational: they describe how we process data, which tools we use and who we are.",
        ],
        bullets: [
          "Subscriptions and purchases (/regulamin-subskrypcji-i-zakupow) - plans, renewals, price changes, the right of withdrawal and conformity of digital services.",
          "Refund and complaints policy (/zwroty-i-reklamacje) - the contractual money-back guarantee and quality complaints.",
          "Events and tickets (/regulamin-wydarzen-i-biletow) - registration, tickets, cancellation and entry control.",
          "Discussion club rules (/regulamin-klubow-dyskusyjnych) - membership and confidentiality in clubs.",
          "Comment and content moderation (/moderacja-komentarzy) - prohibited content, notices, statements of reasons and appeals.",
        ],
      },
      {
        id: "uslugi",
        icon: "Activity",
        heading: "What we provide",
        bullets: [
          "Access to analyses, interviews, policy papers and podcasts - partly free, partly under a paid subscription.",
          "A user account with a profile, professional connections and messaging.",
          "Comments on publications and discussion clubs for their members.",
          "Newsletter and event notifications.",
          "Paid event tickets and voluntary donations to the foundation's statutory purposes - one-off or recurring, through our donation form (/donate) or an external fundraising platform (zrzutka.pl). A donation does not give access to paid content; the rules are in the subscriptions and purchases terms and the refund and complaints policy.",
        ],
        paragraphs: [
          "We take due care to keep the service available, but we do not guarantee uninterrupted or error-free performance. We may run maintenance and change features; planned downtime is announced in advance, and the effects of longer outages of paid services are settled under the subscriptions and purchases terms.",
        ],
      },
      {
        id: "wymagania",
        icon: "MonitorSmartphone",
        heading: "Technical requirements and security",
        paragraphs: [
          "To use the service you need a device with internet access (computer, tablet or phone) and a browser meeting the requirements below. Accounts, purchases and events have additional requirements listed here.",
        ],
        bullets: [
          "An up-to-date browser: Chrome or Edge version 107 or later, Firefox 104 or later, or Safari 16 or later.",
          "JavaScript and the cookies strictly necessary for the service enabled.",
          "An active email address - for creating an account, confirmations and service messages.",
          "For purchases: a payment method supported by our payment provider. For events: a device able to display the QR badge (see the events and tickets terms).",
          "Specific risks: using electronic services involves the risk of credential phishing, malware and account takeover. We never ask for your password or a verification code in reply to an email or text message, or over the phone.",
          `We recommend a unique password, two-factor sign-in (${SECURITY_SETTINGS_PATH}) and keeping your operating system and browser up to date.`,
        ],
      },
      {
        id: "cookies-reklamy",
        icon: "Cookie",
        heading: "Cookies, analytics and ads",
        bullets: [
          "Cookies necessary for the Service to work (sign-in, cart, saving your choices) are always on.",
          "Analytics tools (Google Analytics 4, Microsoft Clarity) run only after analytics consent; without it they are not loaded and send no data.",
          "Ad pixels - Google Ads, the Meta Pixel (Facebook, Instagram), the LinkedIn Insight Tag, the X Ads pixel and - when we run campaigns on TikTok - the TikTok pixel - run only after marketing consent. They measure how our ads perform and let us reach people who have visited the Service with ads.",
          "Consents are voluntary and independent of each other, and refusing them does not limit access to the Service's content or features. You can change your decision at any time in the preference centre (/cookies); we treat the Global Privacy Control signal as a refusal.",
        ],
        paragraphs: [
          "The details - providers, data, retention periods and your rights - are in the privacy notice (/polityka-prywatnosci) and the cookie policy (/cookies).",
        ],
      },
      {
        id: "konto",
        icon: "ShieldAlert",
        heading: "Account and security",
        bullets: [
          "Provide accurate information and keep it up to date.",
          "Keep your credentials confidential; you are responsible for activity under your account.",
          "Report any suspected unauthorised access to us without delay.",
        ],
      },
      {
        id: "zakazy",
        icon: "Ban",
        heading: "Acceptable Use Policy",
        paragraphs: ["Providing unlawful content is prohibited. In particular, you may not:"],
        bullets: [
          "Act unlawfully, commit fraud, send spam or abuse communication with other users.",
          "Infringe third-party intellectual property or personal rights.",
          "Interfere with the security of the service: introduce malware, probe for vulnerabilities, circumvent limits or bulk-scrape content.",
          "Resell, redistribute or share paid content with people who have no valid access.",
          "Publish in the service (in your profile, comments, club threads and materials) or offer to other users: adult material, hate speech, incitement to violence and harassment, weapons and ammunition, drugs and controlled substances, gambling, speculative crypto assets, pyramid schemes, or anything infringing copyright or trademarks. The detailed categories of prohibited content are set out in the moderation rules (/moderacja-komentarzy).",
          `Report unlawful content or content contrary to these terms to ${LEGAL_CONTACT_EMAIL} with "content report" in the subject line or - when signed in - directly from the post. Anyone may report, including people without an account; we review reports without undue delay and within 14 days at the latest.`,
          "We respond to a breach with a measure proportionate to its seriousness - from hiding content, through restricting features, to suspending the account. Termination with immediate effect is reserved for serious or repeated breaches; any unused paid period is then refunded pro rata unless the breach was fraudulent.",
        ],
      },
      {
        id: "wlasnosc",
        icon: "Copyright",
        heading: "Intellectual property",
        paragraphs: [
          `The service, its software, trade marks, design and published materials remain the property of ${LEGAL_ENTITY} or our licensors. You receive a limited, non-exclusive, non-transferable licence to use the content within your plan and for your own use only.`,
          "By publishing your own content (profile, comments, materials) you grant us a limited licence to host and process it solely to provide the service.",
        ],
      },
      {
        id: "platnosci",
        icon: "CreditCard",
        heading: "Payments and subscriptions",
        bullets: [
          "Subscriptions renew automatically for the selected billing period until cancelled.",
          `Prices are shown in the service; sales tax is calculated, collected and remitted by our payment provider, ${PAYMENT_PROVIDER_NAME}, for your jurisdiction.`,
          "You can cancel at any time in the customer portal - access continues until the end of the paid period.",
          "Plans, renewals, price changes, the right of withdrawal and complaints are governed in detail by the subscriptions and purchases terms (/regulamin-subskrypcji-i-zakupow).",
          `If you pay with Link, use of the Link wallet is additionally governed by the ${PAYMENT_PROVIDER_NAME} buyer terms.`,
        ],
        paragraphs: [`${PAYMENT_PROVIDER_NAME} buyer terms: ${PAYMENT_PROVIDER_BUYER_TERMS_URL}.`],
      },
      {
        id: "payment-provider",
        icon: "Store",
        heading: "Seller and payment provider",
        paragraphs: [PAYMENT_PROVIDER_DISCLOSURE.en],
      },
      {
        id: "zwroty",
        icon: "RotateCcw",
        heading: "Refunds",
        paragraphs: [
          `We offer a ${REFUND_WINDOW_DAYS}-day money-back guarantee. Details are in our refund policy at /zwroty-i-reklamacje - submit requests to ${LEGAL_CONTACT_EMAIL} and the refund itself is processed by our payment provider.`,
          "The guarantee is a contractual commitment and does not limit the statutory right of withdrawal described in the subscriptions and purchases terms.",
        ],
      },
      {
        id: "reklamacje",
        icon: "MessageSquareWarning",
        heading: "Complaints",
        paragraphs: [
          `You can submit a complaint about the service or its electronic services by email to ${LEGAL_CONTACT_EMAIL} or in writing to ${LEGAL_ENTITY_ADDRESS}.`,
        ],
        bullets: [
          "Tell us what the complaint concerns (account email, order number or a link to the content), describe the problem and say how you would like it resolved. A missing element does not lead to rejection - we will ask you to complete it.",
          "We reply within 14 days of receiving the complaint, to the email address it was sent from or another address you indicate. If we do not reply to a consumer within that period, the complaint is deemed accepted (Article 7a of the Polish Consumer Rights Act).",
          "Complaints about payments, subscriptions and the conformity of digital services, as well as out-of-court dispute resolution, are covered by the subscriptions and purchases terms (/regulamin-subskrypcji-i-zakupow) and the refund and complaints policy (/zwroty-i-reklamacje).",
          "Appeals against moderation decisions follow the procedure in the moderation rules (/moderacja-komentarzy).",
        ],
      },
      {
        id: "zawieszenie",
        icon: "UserX",
        heading: "Suspension and termination",
        bullets: [
          "We may suspend or terminate access for material breach, non-payment, security or fraud risk, or repeated policy violations.",
          "Decisions to remove or hide content, or to restrict, suspend or close an account, on the ground of unlawful content or a breach of these terms come with a statement of reasons (Article 17 of Regulation (EU) 2022/2065, the DSA) and information on how to appeal. We warn before suspending for repeated breaches, unless the content is unlawful and criminal in nature.",
          "If the breach can be remedied, we give you a reasonable time to do so.",
          `You can delete your account yourself in the privacy centre (${PRIVACY_HUB_PATH}). Deleting the account closes open subscriptions, and data is removed in line with the privacy notice.`,
        ],
      },
      {
        id: "zmiany",
        icon: "History",
        heading: "Changes to these terms",
        bullets: [
          "We may change these terms only for valid reasons: changes in the law or in its interpretation by courts and authorities, decisions or recommendations of a supervisory authority, changes in the scope or manner of providing the services (introducing new features or withdrawing existing ones), a change of payment provider or another supplier on which the services depend, the need to keep the service secure and prevent abuse, and the removal of ambiguities or errors.",
          "We announce each change at least 14 days before it takes effect - on this page, by email to the address linked to your account identifying the amended provisions, and with a notice in the service after you sign in. Once the change takes effect we will ask you to confirm it; we record when notices were given and when you confirmed. A shorter period applies only where the law or an authority's decision requires it.",
          "If you do not accept the changes, you may terminate the agreement before they take effect by deleting your account or cancelling your subscription.",
          "If a change to a digital service materially and negatively affects access to it or its use, a consumer also has the right to terminate the agreement free of charge within 30 days and to a refund of the price for the period after termination, under Chapter 5b of the Polish Consumer Rights Act.",
          "Changes do not apply retroactively and do not alter the price or scope of a period you have already paid for. Price changes for renewing subscriptions are governed by the subscriptions and purchases terms (at least 30 days' notice).",
        ],
      },
      {
        id: "odpowiedzialnosc",
        icon: "Scale",
        heading: "Liability, governing law and disputes",
        bullets: [
          "Towards consumers and natural persons concluding an agreement directly related to their business that is not of a professional nature for them (Article 7aa of the Polish Consumer Rights Act and Article 385(5) of the Polish Civil Code), we are liable under the general rules, including for the conformity of digital content and services. No provision of these terms excludes or limits that liability.",
          "Towards other users acting as businesses, we are not liable for lost profits, and our aggregate liability is capped at the fees paid in the 12 months preceding the event. These limits do not apply to damage caused intentionally (Article 473(2) of the Polish Civil Code) or to personal injury.",
          "For content published by other users we are liable under Article 6 of the DSA: once we become aware that content is unlawful, we disable access to it without delay.",
          "These terms are governed by Polish law. This choice of law does not deprive a consumer of the protection afforded by provisions that cannot be derogated from by agreement under the law of the country of their habitual residence (Article 6(2) of Regulation (EC) No 593/2008, Rome I).",
          "Disputes with consumers and with the persons referred to in the first point are resolved by the court competent under the general rules; disputes with other businesses by the court competent for the Provider's registered office.",
        ],
      },
      {
        id: "kontakt",
        icon: "Mail",
        heading: "Contact",
        paragraphs: [
          `Questions about these terms, payments, invoices and refunds: ${LEGAL_CONTACT_EMAIL}; written correspondence: ${LEGAL_ENTITY_FULL}, ${LEGAL_ENTITY_ADDRESS}. Technical processing of transactions and taxes is provided by our payment provider, ${PAYMENT_PROVIDER_NAME}.`,
        ],
      },
    ],
  },
};
