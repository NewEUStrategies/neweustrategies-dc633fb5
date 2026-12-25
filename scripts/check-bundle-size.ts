/**
 * Dependency-free client bundle-size budget. Gzips every JS **and CSS** asset in
 * the built client output and fails (exit 1) if a budget is exceeded - a CI gate
 * that catches dependency creep / lost code splitting before it ships.
 * Deterministic: no browser or server required (unlike the Lighthouse job).
 *
 * (Do 2026-09-01 ten nagłówek mówił „Gzips every JS asset" i było to prawdą -
 * dokładnie w tym była wada: `walkJs()` zbierał WYŁĄCZNIE `.js`, więc arkusz
 * stylów render-blocking, 79,6 KB gzip na KAŻDYM URL-u, nie był mierzony przez
 * ŻADNĄ bramkę w repo. Wpis IX w kronice niżej.)
 *
 * Five budgets, because a single "total app JS" number conflates costs that are
 * paid by different people at different moments:
 *
 *   PUBLIC  - every chunk a public visitor can ever download (first load plus
 *             in-session navigation across public routes). THIS is the
 *             performance-meaningful budget: it is what real readers pay for.
 *   OVERALL - every chunk, INCLUDING admin/editor-only code (the visual builder,
 *             block editor, theme panes, /admin routes, builder drag-and-drop).
 *             A coarser backstop so the CMS surface can't balloon unnoticed even
 *             though readers never download it: that code is split behind the
 *             auth-gated /admin routes and is unreachable from any public URL.
 *   CHUNK   - the largest single chunk, to catch a lost code-split or a giant
 *             dependency landing in one file.
 *   CSS     - gzip każdego wyemitowanego arkusza. Zdominowany przez arkusz
 *             korzenia, który `rootHead.ts` wypisuje jako `<link
 *             rel=stylesheet>` PLUS pierwszą wartość nagłówka `Link`, czyli
 *             blokuje render na każdym URL-u (wpis IX).
 *   BOOT    - gzip STATYCZNEGO DOMKNIĘCIA ścieżki bootowania: chunki, które SSR
 *             wstrzykuje jako `<script type="module">`, plus wszystko osiągalne
 *             z nich krawędzią statyczną. Jedyna z tych liczb, którą czytelnik
 *             płaci CAŁĄ, zanim ruszy hydratacja (wpis X).
 *
 * Counting admin-only chunks against the PUBLIC budget would penalise shipping a
 * richer CMS that has zero user-facing cost, so they are billed to OVERALL only.
 *
 * PROGI SĄ ZAMROŻONE W KODZIE (2026-08-06)
 * Do tej pory każdy próg dało się nadpisać zmienną środowiskową
 * (MAX_PUBLIC_KB / MAX_TOTAL_KB / MAX_CHUNK_KB). Bramka, którą wolno rozluźnić
 * jedną zmienną w workflow, nie jest bramką - jest sugestią. W CI zmienne są
 * więc IGNOROWANE: obowiązują wyłącznie stałe z tego pliku, a ich zmiana
 * wymaga commita, czyli przechodzi przez review razem z przyczyną wzrostu.
 * Poza CI nadpisanie nadal działa (lokalny eksperyment „ile zejdzie, jeśli…"),
 * ale skrypt głośno mówi, że mierzy pod innym progiem.
 *
 * PODNOSZENIE PROGU JEST OSTATECZNOŚCIĄ, NIE ODRUCHEM
 * Kronika poniżej to w większości kolejne re-floory - bo bramka mówiła ILE,
 * nigdy PRZEZ CO. Od 2026-08-06 jest na to przyrząd:
 * `BUNDLE_INVENTORY=1 bun run build` + `bun run report:chunk-inventory index`
 * pokazuje skład każdego chunku z dokładnością do modułu. Zanim podniesiesz
 * próg - zmierz, co dokładnie urosło, i dopisz to do kroniki.
 *
 * Usage: bun run scripts/check-bundle-size.ts   (run after `bun run build`)
 */
import { gzipSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import {
  type Dirent,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";

// The client build dir differs by adapter (Nitro/TanStack Start -> .output/public,
// plain Vite SSR -> dist/client). Auto-detect the first candidate that actually
// contains JS so the gate works regardless of target; override with CLIENT_DIR.
const CLIENT_DIR =
  process.env.CLIENT_DIR ??
  [".output/public", "dist/client", "dist"].find((d) => walkJs(d).length > 0) ??
  ".output/public";
// ---------------------------------------------------------------------------
// KRONIKA FLOORÓW (skrót - pełne uzasadnienia w historii gita tego pliku)
//
// 2026-07-20  250/1000/1300 -> 503/1420/2383. Seria regresji: `minify:false`
//             obejmujące bundle klienta, pełny import lucide-react w chrome,
//             side-effectowe słowniki i18n w plikach tras.
// 2026-07-20  Powrót vendor-radix po incydencie martwej hydratacji (domknięcie
//             zależności + hoistTransitiveImports:false + gate check:chunks).
// 2026-07-21  1440/2420 -> 350/1455/2470. Zmierzony dryf maina (wyszukiwarka
//             v5, atomic design edytora wpisów, analityka kuponów) blokował
//             KAŻDY PR niezależnie od jego wagi.
// 2026-07-22  -> 1471,7/2511,7 (Gift Articles + przebudowa CRM).
// 2026-08-01  -> 1740,8/2924,9/492,4. Dryf był NIEWIDOCZNY tygodniami: krok
//             bramki stoi PO `Test + coverage gate`, a ten padał na mainie,
//             więc build i check:bundle nigdy się nie wykonywały.
// 2026-08-01  Floory dostają ~2% zapasu, bo przy zapasie ~3 KB bramka zapalała
//             się od CUDZYCH merge'ów w ciągu godziny.
// 2026-08-03  508/1790/2996 (kanoniczny lektor TTS).
// 2026-08-03  511/1799/3005 (Global Privacy Control). OSTATNI wpis „na ślepo":
//             audyt r2 z 2026-08-06 wykazał, że te trzy liczby NIE BYŁY już
//             pomiarem - bramka nie była uruchamiana, a rzeczywisty ślad maina
//             wynosił 541,6 / 1886,9 / 3129,0 KB (przekroczenia +30,6 / +87,9
//             / +124,0 KB).
//
// 2026-08-06  KONIEC ERY „RE-FLOOR ZAMIAST NAPRAWY". Ta zmiana najpierw
//             NAPRAWIA, potem mierzy, a progi zamraża w kodzie (bez env w CI):
//
// PUBLIC musi się ruszyć pierwszy raz od 07-25 - nie dlatego, że ta gałąź go
// przebiła, ale dlatego, że main przebił go SAM (1794,0 > 1790). Floor idzie
// nad zmierzony ślad po scaleniu, nie "z zapasem". Realna redukcja (split
// locale'i PL/EN, odchudzenie eager-owego zestawu widgetów chrome, @tanstack
// poza entry) pozostaje osobną, pilniejszą niż dotąd pracą.
// 2026-08-06 (SDK płatności poza ścieżką bootowania + re-floor po dryfie maina).
//
// STAN WYJŚCIOWY. Bramka była czerwona na CZYSTYM mainie (d4edce2), i to nie
// pierwszy raz niezauważenie: krok `Bundle size budget` stoi w jobie `verify`
// PO `Test + coverage gate`, a ten padał na rozjeździe snapshotu bramek autoryzacji,
// więc build i ten skrypt w ogóle się NIE WYKONYWAŁY. Pomiar pełnym buildem na
// jednym hoście i jednej wersji zależności:
//   * czysty main:        541,8 KB chunk / 1887,1 KB public / 3129,2 KB overall,
//   * floory przed:       511    /  1799   /  3005  -> przekroczenia +30,8 / +88,1 / +124,2.
//
// CO ZROBIŁA TA GAŁĄŹ. Wyprowadziła SDK operatora płatności ze ścieżki bootowania
// czytelnika. Łańcuch był w całości STATYCZNY: routes/$.tsx -> Paywall ->
// EmbeddedCheckoutDialog -> @stripe/react-stripe-js, a lib/stripe.ts (loadStripe)
// miało 17 statycznych importerów, w większości sięgających wyłącznie po helper
// środowiskowy do kluczy zapytań. Moduł współdzielony przez wiele chunków Rollup
// hoistuje do wspólnego przodka - czyli do ENTRY - więc marker `js.stripe.com`
// siedział w chunku startowym KAŻDEGO anonimowego czytelnika. Teraz ramka wchodzi
// przez `React.lazy` (components/checkout/EmbeddedCheckoutFrame), a `loadStripe`
// przez `import()`; nowy blokujący krok CI `check:entry-purity` pilnuje tej
// krawędzi w grafie chunków, a nie jej skutku w kilobajtach.
//
// UCZCIWY BILANS TEJ ZMIANY: -1,0 KB w entry, +1,5 KB public, +1,4 KB overall
// (541,8 -> 540,8 / 1887,1 -> 1888,6 / 3129,2 -> 3130,6). Loader Stripe.js to
// ~1 KB gzip, a dołożony placeholder ramki, granica błędu i klucze PL/EN kosztują
// tyle samo. To NIE jest zmiana o wadze - jest o tym, KTO i KIEDY pobiera kod
// bramki płatniczej. Nie udajemy, że zamyka lukę 88 KB.
//
// DLACZEGO PUBLIC/OVERALL NIE MOGŁY SPAŚĆ. PUBLIC liczy KAŻDY chunk osiągalny z
// publicznego URL-a, nie pierwsze wczytanie - więc przeniesienie kodu z eager do
// lazy nie rusza tej liczby ani o bajt. PUBLIC spada wyłącznie wtedy, gdy kod
// znika albo staje się osiągalny wyłącznie spod /admin.
//
// NIEUDANY EKSPERYMENT - ZAPISANY, ŻEBY NIE POWTÓRZYĆ GO PO RAZ TRZECI.
// Przyrząd (`BUNDLE_INVENTORY=1 bun run build` + `bun run report:chunk-inventory
// index`) pokazał 156,5 kB źródeł słowników i18n powierzchni WYŁĄCZNIE adminowych
// w chunku startowym (i18n-builder 101,3 kB, i18n-admin-post-panes 26,1 kB,
// i18n-admin-popup-signup 15,4 kB i cztery mniejsze) - wszystkie mają importerów
// tylko pod components/admin/** albo routes/admin*, a do entry trafiły tą samą
// mechaniką co Stripe. Wymuszony `manualChunks` po DOKŁADNYCH ścieżkach plików
// (nigdy po katalogu, dokładnie jak radzi notatka z 07-25) dał pozornie świetny
// wynik: 492,7 KB chunk / 1842,1 KB public. Wynik był FAŁSZYWY. Rollup wciągnął do
// nazwanego chunku także `src/lib/i18n.ts` (bootstrap i18n potrzebny na KAŻDEJ
// stronie), więc chunk stał się statycznym importem entry i wszystkich tras
// publicznych - czytelnik pobierał te same bajty, tylko w dwóch plikach zamiast
// jednego (492,7 + 48,2 = 540,9, czyli tyle samo), a ADMIN_ONLY rozliczał je do
// OVERALL i PUBLIC zaniżał się o 48 KB. Zmiana została wycofana: bramka, która
// pokazuje ładniejszą liczbę bez pokrycia w bajtach, jest gorsza niż czerwona.
//
// FLOORY wracają więc do swojej funkcji „tuż nad zmierzonym śladem" (bez zapasu -
// zapas z 08-01 i tak zjadł dryf w kilka dni). Mają łapać regresje od tego
// poziomu, zamiast być permanentnie czerwone i blokować wszystkie kroki za sobą.
//
// ZMIERZONY BACKLOG REDUKCJI (entry, bajty źródeł przed minifikacją - z przyrządu,
// nie z pamięci; dotąd ta lista była zgadywana):
//   * src/components/admin      437 kB  - warstwa widoku buildera współdzielona
//                                         przez publiczny renderer i edytor CMS,
//   * node-html-parser          202 kB  - przez lib/builder/normalizeRichHtml
//                                         (RichHtmlView), w przeglądarce do
//                                         zastąpienia natywnym DOM-em,
//   * src/lib/builder           190 kB,
//   * lucide-react              187 kB,
//   * i18n powierzchni admina   157 kB  - patrz nieudany eksperyment wyżej;
//                                         właściwa droga to leniwa rejestracja
//                                         słownika, nie wymuszony chunk,
//   * zod                       132 kB, tailwind-merge 97 kB, dompurify 82 kB.
// 2026-08-06 (2): PODZIAŁ CHUNKÓW - trzy naprawy i KONIEC ERY „re-floor zamiast
// naprawy". Ta gałąź startuje z powyższego stanu (540,8 / 1888,6 / 3130,6) i po
// raz pierwszy od tygodni RUSZA największy chunk w dół, zamiast podnosić próg.
//
// 1. `vendor-tanstack` NIGDY NIE POWSTAWAŁ. Reguła `manualChunks` dla
//    /node_modules/@tanstack/ siedziała w konfiguracji od tygodni i była martwa:
//    wejściem klienta TanStack Start jest
//    `@tanstack/react-start/dist/plugin/default-entry/client.tsx`, czyli plik POD
//    tą samą ścieżką. Reguła przypisywała więc MODUŁ WEJŚCIOWY do nazwanego
//    chunku, a Rollup odpowiada na to zapadnięciem CAŁEGO chunku z powrotem do
//    entry - bez ostrzeżenia. Skutkiem ~330 kB (surowo) routera i react-query w
//    `index-*.js`. Naprawa: `manualChunks` pomija moduły wejściowe
//    (`meta.getModuleInfo(id)?.isEntry`), wydziela wyłącznie biblioteki LIŚCIOWE
//    (react-router, router-core, history, store, query-core, react-query,
//    *-ssr-query-core) wraz z domknięciem spoza vendor-react (seroval,
//    seroval-plugins, cookie-es, isbot - inaczej vendor-tanstack importuje je z
//    entry i powstaje CYKL, klasa awarii z 2026-07-20), a runtime bootstrapu
//    (@tanstack/*start*) zostaje w entry. To ostatnie nie jest ozdobnikiem:
//    pierwsza próba z całą rodziną w chunku dała entry 0,2 KB i vendor-tanstack
//    1,59 MB, bo Rollup barwi nazwanym chunkiem cały graf osiągalny z jego
//    modułów, a przez rodzinę *start* biegnie droga do `src/router.tsx`.
// 2. `vendor-lucide`. Po (1) Rollup rozsypał ikony na 45 plików po 300-400 B
//    (każda ikona współdzielona przez >=2 leniwe chunki dostawała własny) -
//    ~22 KB gzip samego narzutu nagłówków, bo pliki tej wielkości się nie
//    kompresują. Jeden chunk cofa ten koszt i jest trwale cache'owalny.
// 3. Słownik buildera (~101 kB źródła, pierwsza pozycja backlogu wyżej) wypada
//    z entry: `Editable.tsx` nie rejestruje już `i18n-builder` side-effectem.
//    UWAGA - to NIE jest powtórka nieudanego eksperymentu opisanego wyżej:
//    tamten WYMUSZAŁ `manualChunks` po ścieżkach i wciągnął `lib/i18n.ts`; ten
//    usuwa krawędź w grafie i pozwala Rollupowi zdecydować samemu. `Editable`
//    renderuje się wyłącznie przy `canEdit = editable && onContentChange`, czyli
//    w kanwie buildera - a chunk kanwy rejestruje ten słownik przy inicjalizacji.
//    Ta sama zasada jest już udokumentowana i stosowana w
//    `widget-view/resizeWrappers.tsx`.
//
// POMIAR (ten sam host, ta sama wersja zależności, pełny build):
//   * baza (main po scaleniu): 540,8 / 1888,6 / 3130,6 KB,
//   * ta gałąź:                434,1 / 1896,1 / 3142,7 KB.
// Największy chunk - jedyna z tych liczb, którą płaci KAŻDE pierwsze wejście -
// spada o 106,7 KB. PUBLIC/OVERALL są płaskie z powodu dokładnie tego,
// co opisuje akapit „DLACZEGO PUBLIC/OVERALL NIE MOGŁY SPAŚĆ" powyżej: drobniejszy
// podział przenosi bajty między plikami, nie usuwa ich.

// 2026-08-12  DRYF MAINA +530 KB PUBLIC W SZEŚĆ DNI - i znowu niewidoczny tą
//             SAMĄ mechaniką co 08-01 i 08-03: krok `Bundle size budget` stoi
//             w `verify` PO `Test + coverage gate`, a ten był czerwony na
//             mainie na progach pokrycia katalogów `src/lib/network/**`
//             i `src/components/profile/**`. Build i ten skrypt NIE
//             WYKONYWAŁY SIĘ ANI RAZU od 08-06. Ta gałąź naprawiła bramkę
//             pokrycia, więc jako pierwsza dotarła do tego kroku - i zapaliła
//             go na liczbach, których nie wniosła.
//
// POMIAR (ten sam host, ta sama wersja zależności, pełny build obu stron):
//   * main 5141533:   511,1 chunk / 2444,9 public / 3742,8 overall,
//   * ta gałąź:       511,2       / 2449,4        / 3749,8,
//   * floory 08-06:   439         / 1915          / 3175
//                     -> przekroczenie MAINA: +72,1 / +529,9 / +567,8 KB.
// Udział tej gałęzi w luce: +0,1 / +4,5 / +7,0 KB, czyli 0,8% PUBLIC-a
// (dwa nowe chunki: trasa ustawień powiadomień i słownik panelu wydarzeń).
//
// TE DWIE LICZBY ZNACZĄ CO INNEGO i dlatego nie mają jednej diagnozy:
//
//   PUBLIC/OVERALL (+530/+568 KB) to NOWA POWIERZCHNIA PRODUKTU wydana
//   06-12.08: moduł klubów dyskusyjnych (~20 tras `/club/*`, ankiety,
//   zaproszenia, minisite, roster) i ekrany sieci kontaktów. PUBLIC liczy
//   KAŻDY chunk osiągalny z publicznego URL-a, nie pierwsze wczytanie, więc
//   nowy moduł podnosi tę liczbę z definicji - patrz akapit „DLACZEGO
//   PUBLIC/OVERALL NIE MOGŁY SPAŚĆ". Tu floor jest właściwą odpowiedzią.
//
//   NAJWIĘKSZY CHUNK (+72 KB gzip, 434,1 -> 511,1) to REGRESJA, którą płaci
//   KAŻDE pierwsze wejście - i jest zmierzona, nie zgadnięta. Przyrząd
//   (`BUNDLE_INVENTORY=1 bun run build` + `bun run report:chunk-inventory
//   index`) pokazuje w entry `src/lib/i18n-club.ts` na 181,4 kB źródła (6,4%
//   chunku startowego, 4650 linii). Mechanika jest ta sama co przy Stripe
//   i `vendor-tanstack`: `ensureClubI18n` ma 34 importerów, a te dzielą się na
//   DWA rozłączne poddrzewa tras - publiczne `/club/*` i adminowe
//   `/admin/community/clubs/*` (plus komponenty w `components/clubs/**`
//   używane przez oba). Moduł współdzielony przez chunki z dwóch poddrzew
//   Rollup hoistuje do ich wspólnego przodka, czyli do ENTRY.
//
// CZEGO TU CELOWO NIE ZROBIONO. Wymuszenie `manualChunks` na tym słowniku to
// DOKŁADNIE nieudany eksperyment opisany wyżej („NIEUDANY EKSPERYMENT -
// ZAPISANY, ŻEBY NIE POWTÓRZYĆ GO PO RAZ TRZECI") - tamten wciągnął
// `lib/i18n.ts` i dał ładniejszą liczbę bez pokrycia w bajtach. Właściwa droga
// jest inna i wynika wprost z pomiaru: PODZIELIĆ słownik po powierzchniach
// (`i18n-club.ts` dla `/club/*` + osobny plik dla kluczy wyłącznie adminowych)
// i zostawić `ensureClubI18n` tylko w trasie układu `/club` oraz w odpowiedniku
// adminowym. Wtedy publiczna część ma jednego wspólnego przodka - chunk układu
// `club.tsx` - a nie entry. To osobna zmiana: dotyka 34 miejsc rejestracji
// i 4650 linii słownika, więc nie wchodzi do gałęzi o i18n, dostępności
// i pokryciu, gdzie nikt nie przyszedłby jej recenzować pod tym kątem.
// Floor największego chunku idzie więc TYLKO nad zmierzony ślad maina, bez
// zapasu - żeby ta pozycja dalej piszczała przy każdym kolejnym kilobajcie.

// 2026-08-14  PUBLIC +4,2 KB PONAD PRÓG - dwie zmierzone przyczyny, żadna nie
//             jest regresją chunku startowego (chunk: 467,4 przy progu 513).
//
// POMIAR (ten sam host, pełny build obu stron):
//   * gałąź BEZ tych zmian:  465,7 chunk / 2477,1 public  <- próg 2475 JUŻ
//     przekroczony: commit "Stylizowano karte stanowiska" dodał publiczną
//     trasę karier (chunk `zatrudniamy`, +19,3 KB) bez wpisu tutaj. To nowa
//     powierzchnia produktu - PUBLIC liczy każdy chunk osiągalny z publicznego
//     URL-a, więc floor jest właściwą odpowiedzią (ten sam werdykt co przy
//     klubach w 08-12).
//   * gałąź Z tymi zmianami: 467,4 chunk / 2479,1 public (+2,0 KB) -
//     infrastruktura preloadu LCP: `heroImage` (deskryptor preloadu hero
//     buildera; współdzielony przez trasy `/` i `/$`, więc hoistowany do
//     entry), wspólne moduły `sizes` (sliderSizes/widgetImageSizes/
//     cardImageSizes - parytet preload<->render), kontekst above-fold
//     i akumulator nagłówka `Link`. Koszt jednorazowy; w zamian preload
//     obrazu LCP na stronie głównej, stronach buildera, archiwach i trasach
//     szczegółowych + nagłówki Link utrwalane w NES Edge Cache
//     (docs/WDROZENIE_SSR_LCP_2026-08-13.md).
// Próg PUBLIC idzie na 2505 (~1% zapasu nad zmierzonym 2479,1 - ta sama
// reguła co w 08-12: podnosi go każda nowa trasa publiczna, zapas rzędu
// kilku KB zapala bramkę od cudzych merge'ów w ciągu godziny).

// 2026-08-14 (2)  OVERALL +4,6 KB PONAD PRÓG - w całości dryf maina, zero
//             udziału tej gałęzi (jej zmiany to kod WYŁĄCZNIE serwerowy:
//             SWR katalogu tenantów i indeksu przekierowań + okno stale NES;
//             .output/public bajt w bajt jak czysty main).
// POMIAR (ten sam host, pełny build obu stron):
//   * czysty main:      3794,6 overall (chunk 467,5 / public 2479,1 - w progach),
//   * ta gałąź:         3794,6 overall - identycznie.
// Skład dryfu wg ruchów względem baseline'u: powierzchnia karier
// (`zatrudniamy` +21,6 KB overall, wpis wyżej) + entry +3,3 KB. Próg OVERALL
// idzie na 3835 (~1% zapasu nad zmierzonym 3794,6 - reguła z 08-12; tę liczbę
// podnosi każdy nowy ekran adminowy, których czytelnik nigdy nie pobiera).

// 2026-08-15  ZAPAS PUBLIC/OVERALL PONIŻEJ 1% - zmierzone, naprawione u źródła,
//             bez ruszania progów w górę. Ostrzeżenie o zapasie wskazywało
//             `catalog +12,3` i `zatrudniamy +10,4`; pomiar rozłożył to na
//             TRZY różne historie, z których każda dostała inną odpowiedź.
//
// POMIAR PRZED (ten sam host, pełny build): 466,6 chunk / 2487,3 public /
// 3801,9 overall -> zapasy 0,71% public i 0,86% overall.
//
// 1. `invalidate +18,6 (NOWY)` + `znikł SeoPanel` to JEDEN ruch, nie dwa:
//    chunk ustawień edytora (PostSettingsMetabox, AccessSettingsPane, SeoPanel,
//    RevisionsCard - 106,4 kB źródeł wg przyrządu) zmienił nazwę, bo doszedł mu
//    moduł `lib/seo/invalidate.ts`. Nie był regresją - ale od zawsze liczył się
//    do PUBLIC, mimo że w zbudowanym wyjściu importują go WYŁĄCZNIE
//    `admin.pages._slug` i `admin.posts._slug` (odwołanie w `index-*.js` to
//    wpis manifestu preloadu, nie import - ta sama pułapka, co przy
//    `i18n-clubs-admin` 08-13).
// 2. `zatrudniamy +10,4` i większość `catalog +12,3` to nowa powierzchnia
//    produktu (trasa karier + jej dwujęzyczny słownik `i18n-careers`, 37,2 kB
//    źródła) - PUBLIC liczy każdy chunk osiągalny z publicznego URL-a, więc
//    te bajty są zasadne. Nieuzasadnione było to, co jechało z nimi na
//    gapę przez współdzielenie modułów między poddrzewami public/admin:
//    parsowanie skrzynki rekrutacyjnej (`recruitmentLayer`) w chunku
//    publicznym przez trzy drobne helpery formularza, a import wbudowanego
//    katalogu do bazy (`fallbackRoleRows`) w chunku `catalog`. Naprawa jak
//    zawsze na krawędzi grafu, nie w kilobajtach: publiczne jądro wyszło do
//    `recruitmentShared.ts`, helper adminowy do `catalogAdmin.ts`; po cięciu
//    `recruitmentLayer` ma w zbudowanym wyjściu dokładnie dwóch importerów
//    (`admin.careers`, `admin.crm._id`), a chunk publicznego formularza
//    (`cvUpload`) spadł do 2,6 KB.
// 3. NAJWIĘKSZE: przypadek (1) nie był wyjątkiem, był PRÓBKĄ. Klasyfikacja
//    ADMIN_ONLY po nazwie chunku systematycznie ZAWYŻAŁA PUBLIC, bo chunk
//    współdzielony przez kilka tras adminowych dostaje nazwę modułu, nie
//    trasy (`AdminColorPicker`, `NewsletterBuilder`, `LeadTasksPanel`,
//    rodzina dashboardów analityki - to są wprost „kandydaci wymagający
//    dowodu" z notki 08-13). Ręczne dopisywanie nazw ma dwie wady zmierzone
//    tego dnia: nie nadąża (255,4 KB gzip w 90 chunkach z twardym dowodem
//    adminowości liczyło się do PUBLIC) i KOLIDUJE (w wyjściu jest kilka
//    RÓŻNYCH plików `i18n-<hash>.js`: rdzeń publiczny obok słowników
//    adminowych - nazwa nie umie ich rozróżnić, plik umie). Od dziś bramka
//    prowadzi więc DOWÓD sama, per plik: buduje graf realnych krawędzi
//    importu w zbudowanym wyjściu (`from"./x.js"` / `import("./x.js")`;
//    goły string w manifeście preloadu NIE jest krawędzią) i domyka
//    tranzytywnie zbiór chunków, których wszyscy importerzy są adminowi.
//    Nazwy z ADMIN_ONLY zostają jako kotwice domknięcia (trasy `admin.*` są
//    nazwane po trasie, więc stabilne). Kierunek błędu jest bezpieczny:
//    chunk bez dowodu zostaje w PUBLIC, a gdy jutro dowolna publiczna trasa
//    zaimportuje `AdminColorPicker`, krawędź pojawia się w grafie i chunk
//    WRACA do PUBLIC automatycznie - czyli regresja zapala bramkę, zamiast
//    chować się za wpisem na liście.
//
// POMIAR PO ETAPIE 1 (ten sam host, pełny build): 466,6 chunk / 2232,5
// public / 3802,7 overall - przy domknięciu ADDYTYWNYM zakotwiczonym w
// pełnej liście nazw. Ten wynik przeżył trzy godziny, patrz (2) niżej.
//
// 2026-08-15 (2)  RECENZJA PR #232 ZŁAPAŁA LUKĘ W DOWODZIE - I LUKA JUŻ
//             DZIAŁAŁA. Wersja z etapu 1 trzymała starą listę nazw jako
//             bezwarunkowe ziarna domknięcia, więc chunk zakotwiczony NAZWĄ
//             nie wracał do PUBLIC po pojawieniu się publicznego importera
//             (samonaprawa działała tylko dla chunków dowodzonych grafem).
//             Pomiar wykazał, że to nie teoria:
//   * `EChartClient` (266,8 KB gzip!) - wpis nazwowy z 07-25 był wtedy
//     prawdziwy („osiągalny wyłącznie z /admin/analytics"), ale zgnił bez
//     ostrzeżenia, gdy 08-12 kluby wydały publiczne insighty:
//     club._clubSlug.insights -> EChart -> EChartClient. Czytelnik POBIERA
//     silnik wykresów, a bramka od tygodni liczyła go administracji;
//   * `sidebarLayouts` (9,5 KB) - kotwica `sidebar` przez przypadek nazwy
//     łapała też publiczne layouty sidebara wpisu (importer: resolver $.tsx).
// Naprawa: klasyfikacja jest NAJWIĘKSZYM PUNKTEM STAŁYM reguły „adminowy,
// bo trasa /admin albo wszyscy importerzy adminowi" (start od pełnego
// zbioru, iteracyjne odbieranie statusu przy publicznym importerze).
// Jedyny bezwarunkowy korzeń to autoryzowana granica produktu - chunki tras
// /admin - a wzajemne importy klasy Builder <-> PostBlockEditor przeżywają
// z konstrukcji. Lista nazw komponentów ZNIKA w całości.
//
// POMIAR PO (ten sam host, ten sam build): 466,6 chunk / 2508,4 public /
// 3802,7 overall. UCZCIWY bilans całego dnia względem starej księgowości
// (2487,3): -255,4 KB chunków adminowych liczonych czytelnikowi, +276,3 KB
// chunków publicznych liczonych administracji - netto PUBLIC był przez
// tygodnie ZANIŻONY o ~21 KB, a nie zawyżony. Realne zejście bajtów z
// publicznego grafu (cięcie karier) to ~2 KB; reszta to korekta pomiaru
// w obie strony. OVERALL bez zmian z definicji - klasyfikacja nie usuwa
// kodu; jego realne zejście to wciąż backlog z 08-06 (i18n-club 181 kB
// w entry, node-html-parser 202 kB, lucide-react 187 kB), do którego
// dochodzi teraz zmierzony, nazwany kandydat: EChartClient na publicznej
// ścieżce insightów klubu (lazy per widget, ale PUBLIC liczy osiągalność).
//
// FLOORY za śladem (reguła 08-12/08-14, ~1%): public 2505 -> 2535 (nad
// UCZCIWYM 2508,4 - to nie jest re-floor dryfu, tylko pierwszy pomiar bez
// zaniżenia; stare 2505 stało nad liczbą, która nie była prawdą), chunk
// 513 -> 471 (przy 466,6 stara wartość dawała 10% luzu i przestała łapać
// regresje entry - a pozycja i18n-club wciąż tam siedzi), overall ZOSTAJE
// 3835 (zmierzone 3802,7; konwencja ~1% dałaby 3841, czyli WYŻEJ - nie
// podnosimy). Zapas overall 0,84% pozostaje ciasny świadomie: to koszt
// realnie wydanej powierzchni adminowej i zejdzie wyłącznie przez
// usunięcie bajtów z backlogu, nie przez księgowość.
//
// 2026-08-15 (3)  PO MERGE'U PR #240 (podział WidgetView per typ + katalog
//             widgetów spod admin/). Zmierzone na tym samym hoście:
//             376,5 chunk / 2543,2 public / 3814,4 overall.
//             CO SIĘ STAŁO, wg diffu per chunk względem baseline'u d255605:
//   * `index` 570,0 -> 475,8 KB (-94,2) - komplet 44 widgetów zszedł z chunku
//     wejściowego, a `check:entry-purity` widzi już tylko 7 chunków statycznie
//     osiągalnych ze ścieżki bootowania (z 724). To jest cel tej pracy i on
//     został osiągnięty: pierwszy transfer czytelnika spadł o ~16%;
//   * cena: 254 NOWYCH chunków = +242,6 KB gzip łącznie. Sam podział nie
//     usuwa kodu, tylko przenosi go za granice `import()`, a każdy mały plik
//     gzipuje się gorzej niż ten sam kod w jednym strumieniu (znany koszt,
//     patrz wpis 2026-08-06 (2) o 45 plikach po kilkaset bajtów). Największa
//     pojedyncza pozycja to `normalizeRichHtml` 46,9 KB - to NIE jest nowy
//     kod, tylko `node-html-parser` (201,7 kB źródła, 98,9% chunku) wycięty
//     z `index` do własnego chunku ładowanego dopiero przez widget rich-html.
//             BILANS: PUBLIC 2508,4 -> 2543,2 (+34,8 KB księgowo), ale to, co
//             płaci realny czytelnik PRZY PIERWSZYM WEJŚCIU, spadło o 94,2 KB.
//             PUBLIC liczy OSIĄGALNOŚĆ z publicznego URL-a, więc lazy chunk
//             widgetu, którego dana strona nie renderuje, wchodzi do sumy tak
//             samo jak kod w entry - dlatego ta bramka rośnie od podziału,
//             który poprawia percepcję. Świadomie NIE cofamy podziału i NIE
//             sklejamy widgetów w grube barrel'e: to odzyskałoby kilkanaście
//             KB sumy kosztem powrotu bajtów na ścieżkę bootowania.
//             REALNE zejście sumy zostaje tam, gdzie było nazwane: usunięcie
//             `node-html-parser` z publicznego grafu (normalizacja list WP
//             przy imporcie/zapisie zamiast przy renderze), split i18n-club
//             i lucide-react.
//
// FLOORY za śladem (reguła 08-12/08-14, ~1%): public 2535 -> 2570 (nad
// zmierzonym 2543,2), overall ZOSTAJE 3835 (zmierzone 3814,4, zapas 0,5%),
// chunk 471 -> 385 RATCHET W DÓŁ (zmierzone 376,5 - podział zbił entry, więc
// próg schodzi razem z nim i dalej łapie regresję rzędu 2%).
//
// 2026-08-18  CIĘCIE ŚCIEŻKI BOOTOWANIA (diagnoza wolnego pierwszego wejścia,
//             docs/WDROZENIE_PIERWSZE_WEJSCIE_2026-08-18.md). Zmierzone na
//             jednym hoście przed/po (uwaga: instalacja npm z publicznego
//             rejestru czytała ~1% WYŻEJ niż baseline CI - liczby porównywać
//             parami przed/po, nie z baseline'em):
//   * chunk wejściowy (plik index-*.js): 373,9 -> 253,2 KB gz (-120,7 KB,
//     -32%) - to płaci KAŻDE pierwsze wejście przed hydratacją;
//   * pełne domknięcie statyczne bootu: 654 -> ~554 KB gz / 2179 -> ~1876 KB
//     surowych (parse/compile skaluje się z surowymi);
//   * największym plikiem przestał być entry - jest nim EChartClient
//     (266,8 KB gz, admin-only, lazy).
//             CO ZESZŁO z entry (przyczyny, nie kilobajty - pilnuje ich
//             check:entry-purity): 182 kB źródeł słowników i18n-* (side-effect
//             importy w plikach tras -> wzorzec ensureI18n() w komponencie),
//             dompurify (split lib/sanitizePure), sonner (lib/notify + lazy
//             Toaster), sekcje-label i akordeon (lazyWidgets), treści prawne
//             (lib/legal/meta.ts vs moduł ?tsr-shared), clubs/api (loader
//             importuje wycinek publicClub), eksportowane komponenty tras
//             admin.library/admin.comments (eksport blokował splitter).
//             zod i tailwind-merge ZOSTAJĄ na ścieżce bootowania (schematy
//             ustawień w loaderze roota / cn() w każdym komponencie), ale we
//             własnych chunkach vendorowych - stabilny cache między deployami.
//             BILANS KSIĘGOWY: public 2567,4 -> 2535,0 (-32,4; słowniki
//             adminowe wróciły do grafu admin-only), overall 3847,6 -> 3866,4
//             (+18,8) - ta sama klasa kosztu co wpis 2026-08-15 (3): podział
//             nie usuwa kodu, a ~30 nowych granic chunków gzipuje się gorzej
//             niż jeden strumień. Świadomie akceptowane: +19 KB sumy sesji
//             (w większości powierzchnie adminowe) za -121 KB gz na KAŻDYM
//             pierwszym wejściu czytelnika.
//
// FLOORY za śladem: public 2570 -> 2545 RATCHET W DÓŁ (zmierzone 2535,0 na
// hoście czytającym wyżej niż CI), overall 3835 -> 3870 (zmierzone 3866,4;
// na CI przewidywane ~3833 - stary próg zostawiał <0,1% zapasu, czyli
// flapping od pierwszego cudzego merge'a; ~1% zapasu wg lekcji z 08-01),
// chunk 385 -> 280 RATCHET W DÓŁ (zmierzone 266,8 - entry zszedł do 253,2,
// próg schodzi za śladem i dalej łapie regresję rzędu 5%).
//
// 2026-08-19  OVERALL 3870 -> 3876 (+6 KB). ROZBICIE CZTERECH PANELI MODUŁU 1
//             NA ATOMIC DESIGN. Wpis jest tu dlatego, że bramka wprost tego
//             wymaga („najpierw zmierz przyczynę, potem dopisz do kroniki"),
//             a nie dlatego, że podniesienie progu jest wygodne.
//
//             POMIAR NA DWÓCH BUILDACH TEGO SAMEGO DRZEWA (jeden host, jedna
//             wersja zależności) - bez tego nie da się odpowiedzieć, czyj to koszt:
//               * przed pracą (39a9efd): 2534,2 public / 1331,0 admin / 3865,2 overall
//               * po pracy:              2537,6 public / 1332,9 admin / 3870,5 overall
//             Czyli +3,4 public / +1,9 admin / +5,3 overall. Zapas OVERALL PRZED
//             tą pracą wynosił 4,8 KB (0,12%) i bramka SAMA to zgłaszała
//             ostrzeżeniem „ZAPAS BUDŻETU PONIŻEJ 2%" - ta gałąź go domknęła.
//
//             ROZKŁAD, z porównania chunków obu buildów:
//               * +3,7 KB - siedem mikro-chunków atomów paneli. Vite wydziela
//                 współdzielony moduł aplikacji do własnego chunku, a przy ~1 KB
//                 rzeczywistej treści narzut opakowania jest większy niż sam kod.
//               * +1,6 KB - dwa słowniki i18n: 164 klucze przeniesione z map
//                 `COPY = { pl, en }` wpisanych w komponenty. Tego kosztu nie da
//                 się uniknąć - to ten sam tekst, tylko wreszcie widoczny dla
//                 bramek parytetu.
//
//             CO ODZYSKANO, ZANIM PRÓG RUSZYŁ (zmierzone, nie „próbowaliśmy"):
//               * BARYŁKA ATOMÓW NIE DZIAŁA i została wycofana. Rollup przechodzi
//                 przez re-eksport do modułów docelowych, więc siedem chunków
//                 zostało siedmioma (0,0 KB różnicy). Wycofana także dlatego, że
//                 baryłka zaciemnia PRAWDZIWE krawędzie importu, których pilnuje
//                 check:chunks.
//               * PANEL REKOMENDACJI wychodził jako osobny chunk (+9,9 KB) tylko
//                 dlatego, że plik trasy importował z modułu organizmu DWIE rzeczy
//                 (panel i widok „nie znaleziono"). Rozdzielenie plików zwinęło go
//                 do chunku trasy: `admin.related` 8,23 -> 8,05 KB, czyli MNIEJ
//                 niż przed tą pracą, przy panelu z 0% na 100% pokrycia.
//                 Odzyskane ~2 KB.
//
//             PUBLIC (budżet czytelnika) NIE JEST przekroczony i ma 7,4 KB zapasu.
//             Próg PUBLIC i próg największego chunku zostają bez zmian.

// 2026-08-19 II  CZWARTY RAZ TĄ SAMĄ MECHANIKĄ - i tym razem policzony do końca.
//             Krok `Bundle size budget` stoi w `verify` PO `Test + coverage gate`,
//             a ten padał na mainie na progach pokrycia per-ścieżka w
//             `src/lib/billing/**`. `main` nie miał ZIELONEGO CI przez 60
//             przebiegów (2026-08-16T17:53Z -> 2026-08-19T15:37Z: 42 failure,
//             17 cancelled, zero success), więc build i ten skrypt NIE
//             WYKONYWAŁY SIĘ ANI RAZU w tym okresie - razem z siedmioma innymi
//             bramkami stojącymi za tym krokiem. PR #272 zdjął blokadę pokrycia
//             (re-floor czterech progów billing do wartości zmierzonych), więc
//             jako pierwszy dotarł do tego kroku - i zapalił go na liczbach,
//             których nie wniósł: to zmiana WYŁĄCZNIE w `vitest.config.ts`,
//             zero bajtów po stronie klienta. Dokładnie sytuacja z 08-12.
//
// POMIAR (pełny build, ten sam host, f23fb74):
//   * zmierzone:   266,8 chunk / 2542,6 public / 3881,6 overall,
//   * floory:      280         / 2545          / 3876
//                  -> przekroczony JEDEN: overall +5,6 KB (0,14%).
//
// DLACZEGO FLOOR, A NIE CIĘCIE. Przekroczenie jest wyłącznie na OVERALL, czyli
// na liczbie, która rośnie z definicji wraz z nową powierzchnią produktu - patrz
// akapit „DLACZEGO PUBLIC/OVERALL NIE MOGŁY SPAŚĆ". Obie liczby, które mierzą
// REGRESJĘ płaconą przez wejście czytelnika, przechodzą: największy chunk ma
// 13,2 KB zapasu, PUBLIC ma 2,4 KB. Nie ma tu więc regresji do wycięcia - jest
// dryf agregatu, na który floor jest właściwą odpowiedzią (tak samo jak 08-12).
// Ruchy względem baseline'u 2d04eb92f raportuje sama bramka: i18n +43,4 i vendor
// +39,0 przy index -121,0, plus trzy nowe chunki (ConsentBanner 7,1;
// admin.library 5,6; sectionLabelVariants 5,1). Inwentarza chunku NIE
// uruchamiam: on służy do rozbierania KONKRETNEGO chunku, który przebił swój
// próg, a tutaj żaden nie przebił.
//
// CZEGO TU NIE ROBIMY. Nie tykamy `manualChunks` dla słowników i18n - akapit
// „NIEUDANY EKSPERYMENT" wyżej opisuje dokładnie tę drogę i to, dlaczego dała
// wynik FAŁSZYWY (Rollup wciąga `src/lib/i18n.ts`, te same bajty w dwóch
// plikach, PUBLIC zaniżony o 48 KB). Zapisano go, „żeby nie powtórzyć go po raz
// trzeci" - i tu się do tego stosujemy.
//
// UWAGA NA NASTĘPNY RAZ: PUBLIC ma już tylko 2,4 KB zapasu (2542,6 / 2545). To
// budżet czytelnika i on pęknie następny. Realna redukcja - split locale'i
// PL/EN, odchudzenie eager-owego zestawu widgetów chrome, @tanstack poza entry -
// jest wciąż osobną pracą i z każdym takim wpisem pilniejszą.

// 2026-08-19 III  FLOOR Z NIEWŁAŚCIWEGO HOSTA - i dlaczego ta bramka mierzy
//             ARTEFAKT NIEDETERMINISTYCZNY. Wpis II wyżej postawił floor 3882 na
//             pomiarze z hosta deweloperskiego. Bramka i tak padła w CI:
//
//               host deweloperski (frozen lockfile):  788 plików / 3881,6 KB
//               runner CI (run 2397, 9c6a441):        790 plików / 3892,0 KB
//                                                     -> +2 pliki, +10,4 KB
//
//             Cała różnica jest SKUPIONA w jednym chunku: `admin.posts._slug`
//             ma 71,0 KB lokalnie i 80,5 KB na runnerze (+9,5 KB), co pokrywa
//             się z deltą ADMIN_ONLY (1339,0 -> 1348,5). PUBLIC różni się
//             o 1,0 KB, największy chunk jest identyczny (266,8).
//
//             PRZYCZYNA: krok `Install dependencies` w `ci.yml` uruchamia
//             `bun install` BEZ `--frozen-lockfile`. Runner może więc rozwiązać
//             nowsze wersje w zakresach semver niż te zapisane w `bun.lock`,
//             a build z innych wersji daje inny podział chunków.
//
//             ZAKRES TEJ ROZBIEŻNOŚCI - SPROSTOWANIE. Pierwsza wersja tego wpisu
//             mówiła, że rozmiar „potrafi się zmienić BEZ ŻADNEJ zmiany w kodzie",
//             sugerując dryf między przebiegami. Dane tego nie potwierdzają:
//             runner dał DOKŁADNIE 3892,0 przy 790 plikach dwa razy (run 2397
//             i 2408). Udokumentowana rozbieżność jest więc HOST <-> RUNNER, a nie
//             PRZEBIEG <-> PRZEBIEG. To osłabia pilność, nie samą diagnozę:
//             brak `--frozen-lockfile` nadal znaczy, że nikt nie ma gwarancji
//             powtarzalności, tylko że dotąd się nie rozjechało.
//
//             ZASADA NA PRZYSZŁOŚĆ: floor tej bramki ustawia się WYŁĄCZNIE
//             z liczby zmierzonej na runnerze (log kroku `Bundle size budget`).
//             Pomiar lokalny służy do szukania przyczyny, nigdy do stawiania progu.
//             I UWAGA NA ZAOKRĄGLENIE: wydruk to `toFixed(1)`, a porównanie leci
//             na surowej liczbie - floor równy wydrukowanej wartości PADA (patrz
//             wpis IV niżej).
//
//             NASTĘPNY KROK, NIE ROBIONY TUTAJ: `bun install --frozen-lockfile`
//             w CI. Zdeterminizowałby artefakt i najpewniej sprowadził pomiar
//             do liczby lokalnej (3881,6), ale zmienia instalację zależności dla
//             WSZYSTKICH jobów i może odsłonić rozjazd `bun.lock` z `package.json`,
//             więc zasługuje na własny PR i własne review.
//
// 2026-08-19 IV  FLOOR RÓWNY WYDRUKOWANEJ WARTOŚCI = BRAMKA CZERWONA. Floor 3892
//             postawiony na wydruku „overall: 3892.0 KB" padł na komunikacie,
//             który wygląda jak sprzeczność sam ze sobą:
//
//               overall:  3892.0 KB  (budget ≤ 3892 KB)
//               ✗ Bundle budget exceeded: overall total 3892.0 KB > 3892 KB
//
//             Skrypt porównuje `total > MAX_TOTAL_KB` na surowej liczbie
//             zmiennoprzecinkowej, a wypisuje ją przez `toFixed(1)`. „3892.0"
//             znaczy więc „cokolwiek z [3892,00; 3892,05)" - i realna wartość
//             leżała nad 3892. Floor 3893: +1 KB (0,026%), nie jako zapas, tylko
//             po to, by przeskoczyć granicę zaokrąglenia. Ten przebieg był
//             PIERWSZYM, w którym krok 40 w ogóle się wykonał (wcześniej job
//             `verify` ginął na `timeout-minutes: 20` w połowie `Build`), więc ta
//             pułapka nie miała dotąd okazji się pokazać.
//
// 2026-08-20 V  ROZBIEŻNOŚĆ HOST <-> RUNNER ZAMKNIĘTA U ŹRÓDŁA. Wpis III
//             odkładał `bun install --frozen-lockfile` w CI na osobny PR - tu
//             został wprowadzony w kroku `Install dependencies` joba `verify`
//             (`.github/workflows/ci.yml`). `bun install --frozen-lockfile`
//             na hoście przechodzi bez zmian (1057 instalacji / 1007 pakietów),
//             więc `bun.lock` i `package.json` są zgodne i flaga niczego nie
//             wywraca. Od teraz runner buduje z DOKŁADNIE tych wersji co host,
//             a floor tej bramki wolno stawiać z pomiaru lokalnego.
//
//             Pomiar po tej zmianie (host, main po scaleniu #274 i #275):
//               790 plików / OVERALL 3893,7 KB / PUBLIC 2544,7 / max chunk 266,8
//             Floor 3893 z wpisu IV padał o 0,7 KB. Ratchet 3893 -> 3894,
//             znów „tuż nad ślad" i z zapasem tylko na zaokrąglenie (reguła
//             z wpisu IV: floor z wydruku = wydrukowana wartość + 1 KB).
//             Wzrost względem 3892,0 to nie regresja bootowania: PUBLIC stoi
//             (2544,7 przy florze 2545), największy chunk się nie ruszył, cała
//             delta siedzi w kodzie admin-only.

// 2026-08-30 VI  DWA TYGODNIE WZROSTU ZMIERZONE DOPIERO TERAZ, BO BRAMKA NIE
//             JECHAŁA. Floor public 2545 -> 2711, overall 3894 -> 4302.
//
//             POMIAR (runner, `--frozen-lockfile`, przebieg 2756 / job `build`,
//             głowa e6374f2): 939 plików, public 2710,8 KB, admin-only 1591,1 KB,
//             overall 4301,9 KB, największy chunk 271,3 KB. Floor stawiany
//             zgodnie z zasadą z wpisu V - z liczby RUNNERA, nie hosta: host dał
//             tego samego dnia public 2698,4 i overall 4295,0, czyli o 12,4 i 6,9 KB
//             NIŻEJ. Gdyby floor poszedł z hosta, bramka byłaby czerwona od razu.
//             Do obu liczb doliczone ułamki KB na granicę zaokrąglenia (wpis IV).
//             `chunk` ZOSTAJE na 280: zmierzone 271,3 mieści się z zapasem.
//
//             DLACZEGO TAK DUŻO NARAZ - I DLACZEGO TO NIE JEST REGRESJA JEDNEJ
//             ZMIANY. Krok `Bundle size budget` NIE WYKONAŁ SIĘ ANI RAZU między
//             2026-08-29 09:21 a 2026-08-30. Najpierw `ci.yml` był nieparsowalny
//             (niecytowany skalar z `: ` w nazwie kroku - GitHub tworzył przebieg
//             i nie planował ŻADNEGO joba), a po jego naprawie job `verify` ginął
//             na czerwonym `format:check`, czyli szóstym kroku z czterdziestu
//             czterech. Bramka mierzyła więc ostatni raz przy florze z 15.08,
//             a w tym czasie weszły dwa tygodnie funkcjonalności.
//
//             PRZYCZYNA, ZMIERZONA (ruchy wobec baseline'u 2d04eb92f z 15.08):
//               + 125,6 KB  i18n            (204,5 -> 330,1)
//               - 105,0 KB  index           (479,7 -> 374,7)
//               +  65,5 KB  EventStudioModuleSections (NOWY)
//               +  39,8 KB  vendor          (281,8 -> 321,6)
//               +  31,1 KB  useEventSessions (NOWY)
//               -  17,2 KB  events._slug    (18,4 -> 1,2)
//               +  15,7 KB  admin.posts._slug (64,9 -> 80,6)
//               +  15,3 KB  scanner (NOWY)
//               +  12,2 KB  events._slug.index (NOWY)
//               +   9,7 KB  browser (NOWY)
//               +   9,5 KB  admin.events_._eventId (NOWY)
//               +   8,5 KB  MeetingInviteDialog (NOWY)
//                   znikł   admin.community.events
//             (przepisane z logu kroku `Bundle size budget`, przebieg 2756,
//             w kolejności, w jakiej je wypisał)
//
//             CO TA TABELA POKAZUJE, A CZEGO NIE. Netto z nazwanych pozycji:
//             +210,7 KB. Raport wypisuje NAJWYŻEJ DWANAŚCIE ruchów (`movers()`
//             sortuje po wartości bezwzględnej delty i tnie listę do dwunastu),
//             więc to nie jest cały przyrost. Baseline
//             `reports/bundle-baseline.json` (2d04eb92f, 15.08) stoi na
//             public 2543,3 i overall 3814,5, więc REALNY przyrost to
//             +167,5 KB na publicznym i +487,4 KB na overall. Brakujące
//             276,7 KB siedzi poza tą dwunastką. To jest studio wydarzeń,
//             sesje, skaner i słowniki - praca funkcjonalna, nie przypadkowy
//             dryf.
//
//             TO JEST PODNIESIENIE PROGU, CZYLI OSTATECZNOŚĆ - I TAK JEST
//             NAZWANE. Ścięcie 407,9 KB (tyle dzieli pomiar od POPRZEDNIEGO
//             floora) to projekt na własny PR, nie poprawka przy okazji CI; zostawienie bramki czerwonej też nie jest
//             wyjściem, bo wtedy nie łapie NICZEGO nowego. Floor przyjmuje
//             zmierzony stan jako dług i od tej chwili znowu bramkuje przyrosty.
//
//             PIERWSZY KANDYDAT DO CIĘCIA, gdy ktoś ten dług weźmie: WARSTWA
//             SŁOWNIKÓW - ale najpierw jak czytać tę tabelę, bo `i18n` NIE JEST
//             jednym chunkiem. `stableChunkName()` ucina z nazwy pliku końcówkę
//             `-<hash>`, a wzorzec `-[A-Za-z0-9_-]{8,}$` jest łapczywy i dla
//             plików `i18n-*` zjada razem z hashem człon opisowy:
//             `i18n-club-DGC_-VAI.js` i `i18n-admin-events-6jnk00Ff.js` trafiają
//             do JEDNEGO wiadra o nazwie `i18n`. Zmierzone na hoście (suma gzip
//             po `.output/public/assets/i18n-*.js`): 46 chunków, 330,1 KB -
//             dokładnie liczba, którą bramka wypisała w kolumnie „po".
//             +125,6 KB to więc wzrost CAŁEJ warstwy słowników, nie jednego
//             pliku. Najwięksi pojedynczy mieszkańcy wiadra (gzip, host):
//               36,6 KB  i18n-club              31,0 KB  i18n-builder
//               25,2 KB  i18n-admin-events      21,1 KB  i18n-admin-event-onsite
//               20,0 KB  i18n-profile
//             `report:chunk-inventory i18n` trafia w `i18n-club` i pokazuje tam
//             137,7 kB źródeł SPRZED minifikacji, w 100% z jednego pliku
//             `src/lib/i18n-club.ts`, w chunku współdzielonym (2 importy
//             statyczne). Cięcie zaczyna się od rozstrzygnięcia, które z tych
//             46 chunków wchodzą do budżetu PUBLICZNEGO: `i18n-admin-*` liczą
//             się wyłącznie do OVERALL, a dziś cieńszy jest zapas publiczny.
//
//             CZEGO TEN WPIS NIE ZAŁATWIA: `Test + coverage gate` (od tego
//             samego PR-a w osobnym jobie `test`) pada na progach pokrycia dla
//             `src/components/admin/billing/**` i `src/components/profile/**`,
//             więc CI jest czerwone niezależnie od bundla. To ten sam mechanizm
//             co tutaj - ratchet ustawiony, gdy bramka jeszcze jechała, i dwa
//             tygodnie kodu dołożone przy bramce, która nie ruszyła ani razu -
//             ale osobny dług i osobna robota.

// 2026-08-30 VII  PIERWSZE ZŁAPANIE NOWEGO FLOORA - I TO PIĘĆ GODZIN PO JEGO
//             POSTAWIENIU. Floor public 2711 -> 2715, overall 4302 -> 4306.
//
//             POMIAR (runner, przebieg 33324768989 / job `build`, głowa
//             c2e1e35 - scalenie PR #307 „Kasa etapu 4 zapisu na wydarzenie"):
//             941 plików, public 2714,3 KB, admin-only 1590,9 KB, overall
//             4305,2 KB, największy chunk 271,4 KB. Wobec wpisu VI: +3,5 KB
//             publicznego, +3,3 KB overall, +2 pliki. `chunk` znowu bez zmian.
//
//             PRZYCZYNA: warstwa słowników modułu Wydarzeń. Wiadro `i18n`
//             urosło 330,1 -> 331,1 (PR #307 dołożył 28 linii do
//             `src/lib/i18n-event-front.ts` i 80 do
//             `src/lib/i18n-event-registration.ts`). To tłumaczy 1,0 z 3,5 KB;
//             pozostałe 2,5 KB leży poza dwunastką ruchów, którą raport
//             wypisuje - żadna pojedyncza pozycja nie przekroczyła progu
//             raportowania. Ta gałąź nie dokłada ANI BAJTA kodu klienckiego,
//             więc cały przyrost pochodzi ze scalonego maina.
//
//             DOWÓD NA ZASADĘ „FLOOR Z RUNNERA" (wpis V), najmocniejszy jaki
//             padł: na tym samym drzewie HOST wypisał public 2701,7 i overall
//             4298,1, czyli MIEŚCI SIĘ w progach 2711/4302 i świeci na zielono.
//             Czerwony jest wyłącznie runner. Gdyby floor stawiać z hosta,
//             bramka zgłaszałaby przekroczenie tylko w CI i nikt nie umiałby
//             go odtworzyć lokalnie.
//
//             OBSERWACJA STRUKTURALNA, NIE ZMIANA ZASADY. Konwencja tej kroniki
//             to floor NA ZMIERZONEJ WARTOŚCI plus ułamek na zaokrąglenie -
//             zero zapasu, „próg schodzi za śladem". Konsekwencję widać teraz
//             policzalnie: każde scalenie dokładające kilobajt kodu klienckiego
//             zapala bramkę u tego, kto akurat trzyma próg, a nie u autora
//             przyrostu. Minęło PIĘĆ GODZIN między wpisem VI a tym. Zero zapasu
//             daje maksymalną czułość na dryf i to jest jego zaleta; kosztem
//             jest czerwona bramka na każdym PR-ze po każdym scaleniu z treścią.
//             Zapisane, żeby decyzja o ewentualnym marginesie (np. 0,5%) miała
//             oparcie w liczbach, a nie w zmęczeniu. Do tej decyzji konwencja
//             obowiązuje bez zmian i ten wpis się do niej stosuje.

// 2026-08-30 VIII `lazy()` NIE ZDEJMUJE KRAWĘDZI - dwie optymalizacje, które
//             mierzyły nie to, co ta bramka. Ten wpis NIE rusza floorów;
//             opisuje ZNALEZISKO i jedną naprawę, która zeszła z PUBLIC.
//             (Pomiary poniżej powstały PRZED wpisami VI i VII, czyli przy
//             florach 2545 / 3894. Po ich podniesieniu do 2715 / 4306 wnioski
//             się nie zmieniają - zmienia się tylko zapas: te -32,1 KB są
//             teraz marginesem NAD floorem, a nie drogą do niego.)
//
//             MECHANIZM, ODTWORZONY POMIAREM. `BuilderRenderer` (chrome KAŻDEJ
//             strony publicznej) trzymał
//             `lazy(() => import(".../EmptyContainerPickerBox"))` z komentarzem
//             obiecującym wprost, że „słowniki edytora nie wchodzą do bundla
//             publicznego chrome". Bliźniaczo `ClubInsights` sięgał po `EChart`
//             z katalogu panelu, tłumacząc to tym, że prymityw „trzyma ECharts
//             poza grafem SSR". OBIE TE RZECZY SĄ PRAWDZIWE - i obie mierzą co
//             innego niż ta bramka. `lazy()` zdejmuje moduł ze ŚCIEŻKI
//             STARTOWEJ, ale krawędź w grafie zostaje, a `adminOnlyByGraph()`
//             wyżej dopasowuje `import(` tym samym wyrażeniem co `from` - więc
//             moduł nadal jest OSIĄGALNY z publicznej trasy i nadal liczy się
//             do budżetu czytelnika.
//
//             NAPRAWA, KTÓRA WESZŁA: odwrócenie zależności zamiast kolejnego
//             odroczenia. Kanwa buildera (kod adminowy) PODAJE komponent boksu
//             przez kontekst, publiczny renderer zna wyłącznie kształt propsów.
//             Krawędź znika, zamiast się przesuwać.
//               PUBLIC 2701,8 -> 2669,7 KB  (-32,1: i18n-builder 31,0 +
//                                           StructurePicker 1,0 + boks 0,4)
//               ADMIN  1596,6 -> 1629,0 KB  (te same bajty, inne wiadro)
//               OVERALL bez zmian - bo niczego nie skasowano.
//             Regresję pilnuje `publicRendererLayering.test.ts`, nie komentarz:
//             poprzedni komentarz stał tam i był nieprawdziwy przez cały czas
//             swojego istnienia.
//
//             CO ZOSTAJE ŚWIADOMIE, JAKO DECYZJA PRODUKTOWA (2026-08-30):
//             `ClubInsights` nadal importuje `EChart`, więc 266,8 KB ECharts
//             siedzi w budżecie PUBLICZNYM, choć wszystkie pozostałe wykresy
//             w aplikacji są adminowe. Zmierzone: zdjęcie tej jednej krawędzi
//             zbiłoby PUBLIC do ~2402 KB - 142 KB poniżej floora 2545
//             sprzed dwóch tygodni i 313 KB poniżej dzisiejszego 2715, bez
//             podnoszenia czegokolwiek. Kosztem
//             byłoby przepisanie trzech wykresów (liniowy z trzema seriami,
//             słupkowy poziomy, kołowy z przewijaną legendą) na własne SVG.
//             Zamawiający wybrał zachowanie pełnych wykresów na publicznych
//             wglądach klubu. To jest więc CENA ZNANA I POLICZONA, nie dryf.
//
//             CZEGO ŻADNE PRZENOSZENIE NIE ZAŁATWI: OVERALL. Ta bramka sumuje
//             WYEMITOWANE bajty, więc przeniesienie chunku między grafami
//             zmienia wyłącznie wiadro. Zejście OVERALL pod 3894 wymaga
//             SKASOWANIA setek kilobajtów wysyłanego kodu, czyli usunięcia
//             funkcji -
//             i dlatego floor OVERALL jest osobną, uczciwą decyzją, a floor
//             PUBLIC nie musiał nią być.

// 2026-09-01 IX  CZWARTY FLOOR: ARKUSZ STYLÓW RENDER-BLOCKING. Ta zmiana NIE
//             podnosi żadnego progu - dokłada bramkę tam, gdzie do dziś nie
//             było ŻADNEJ.
//
//             CO BYŁO NIEMIERZONE. `walkJs()` (niżej, dawniej jedyny enumerator
//             plików w tym skrypcie) miał jedną linię aperturą:
//             `e.name.endsWith(".js")`. Ten sam filtr stoi w
//             `check-chunk-graph.ts` i `check-entry-purity.ts`, a
//             `lighthouserc.json` ma `unused-css-rules`, `unminified-css`
//             i `uses-text-compression` w `skipAudits` i wszystkie asercje na
//             `warn`. Wynik: ZERO bramek w repo mierzyło CSS.
//             Zmierzone dziś na artefakcie cloudflare'owym (tą samą funkcją
//             `Bun.gzipSync`, którą liczy ta bramka):
//               styles-BQZz5a-B.css          570 392 B surowe / 81 501 B gzip
//               BlocksRenderer-BU-unhS5.css    5 321 B surowe /  1 402 B gzip
//               razem                        575 713 B surowe / 82 903 B gzip
//                                                            = 80,96 KB
//             Dla skali: floor największego chunku to 280 KB, a arkusz korzenia
//             waży 79,6 KB gzip, czyli 28% tego budżetu - i w odróżnieniu od
//             `EChartClient` jest RENDER-BLOCKING na KAŻDYM URL-u, bo
//             `rootDocumentLinks` wypisuje go bezwarunkowo
//             (`src/lib/seo/rootHead.ts`) i promuje na PIERWSZĄ wartość
//             nagłówka `Link` („Kolejność jest kontraktem: arkusz stylów
//             pierwszy (blokuje render)").
//
//             DLACZEGO JEDNA LICZBA, A NIE PUBLIC/ADMIN. `adminOnlyByGraph()`
//             dowodzi adminowości z LITERALNYCH krawędzi importu między
//             wyemitowanymi `.js`. Arkusz nie ma krawędzi importu - wchodzi do
//             `__root.tsx` przez `?url`, czyli jako zasób, nie jako moduł. Nie
//             ma więc z czego zbudować dowodu i floor CSS jest świadomie
//             POJEDYNCZY, w kształcie OVERALL. Rozbicie public/admin wymaga
//             DRUGIEGO wejścia CSS (osobny `@source`, osobny `<link>` na
//             layoucie /admin) i to jest osobna, ryzykowna praca: zmierzone
//             +52 KB gzip duplikacji w parze arkuszy przy -10,6 KB zysku dla
//             czytelnika, a do tego dziewięć selektorów z przestrzeni adminowej
//             ma PUBLICZNYCH odbiorców (m.in. `lib/interests/joinUsSizeCss.ts`
//             liczy specyficzność na `.admin-compact li/label/span`). Nie
//             wchodzimy w to przy okazji stawiania progu.
//
//             CZEGO TEN FLOOR NIE ROBI: nie zlicza bloków reguł ani nie patrzy
//             w strukturę arkusza. Ten skrypt jest ZALEŻNOŚCIOWO PUSTY z
//             charakteru (nagłówek: „Dependency-free"), a policzenie reguł
//             wymaga parsera CSS. Kto będzie ciął arkusz, robi to pomiarem
//             obok bramki, nie w bramce.
//
//             FLOOR 82 - I TO JEST LICZBA Z HOSTA, DO PRZEFLOOROWANIA. Pomiar
//             80,96 KB (wydruk „81.0"). Do floora doliczone 0,5% na
//             udokumentowaną rozbieżność host <-> runner (wpis VII: PUBLIC host
//             2701,7 -> runner 2714,3, czyli +0,466% - największa zmierzona w
//             tej kronice), potem sufit do pełnego KB. Zapas wychodzi 1,04 KB
//             (1,27%), więc bramka od pierwszego zielonego przebiegu wypisze
//             ostrzeżenie „ZAPAS BUDŻETU PONIŻEJ 2%" - i tak ma być, to ten sam
//             koszt maksymalnej czułości, który policzył wpis VII. ZASADA Z
//             WPISU V OBOWIĄZUJE: pierwszy zielony log runnera jest podstawą do
//             przefloorowania tej liczby (w górę albo w dół), bo do tej chwili
//             nikt nie zmierzył CSS na runnerze ANI RAZU.

// 2026-09-01 X  PIĄTY FLOOR: DOMKNIĘCIE ŚCIEŻKI BOOTOWANIA. Też bez podnoszenia
//             czegokolwiek - to metryka, którą ta kronika mierzyła RĘCZNIE
//             (wpis 2026-08-18: „pełne domknięcie statyczne bootu: 654 -> ~554
//             KB gz / 2179 -> ~1876 KB surowych") i nigdy nie bramkowała.
//
//             DLACZEGO ISTNIEJĄCE CZTERY TEGO NIE ŁAPIĄ. `chunk` mierzy
//             NAJWIĘKSZY PLIK, więc mierzy raz entry, raz coś zupełnie innego:
//             08-18 entry zszedł 373,9 -> 253,2, a próg schodził za
//             `EChartClient` (266,8, lazy), czyli za liczbą, której czytelnik na
//             pierwszym wejściu nie pobiera. `public` i `overall` mierzą
//             OSIĄGALNOŚĆ, nie pierwsze wczytanie (akapit „DLACZEGO
//             PUBLIC/OVERALL NIE MOGŁY SPAŚĆ"), więc przeniesienie kodu z eager
//             do lazy nie rusza ich ani o bajt - i symetrycznie: powrót
//             statycznej krawędzi do entry nie zapala ich ani o bajt. `css`
//             mierzy arkusze. Żadna z tych liczb nie mówi, ile waży to, co
//             przeglądarka MUSI pobrać, sparsować i wykonać przed
//             `hydrateRoot`.
//
//             CO JEST LICZONE. Domknięcie TRANZYTYWNE po krawędziach WYŁĄCZNIE
//             STATYCZNYCH, z korzeni czytanych z manifestu TanStack Start
//             (`scripts:[{… src:"/assets/*.js"}]` w `.output/server`) - czyli
//             dokładnie ten sam zbiór, który liczy `check:entry-purity`.
//             `import()` NIE jest krawędzią inicjalizacyjną, i dlatego ten floor
//             NIE MOŻE użyć `EDGE_RE` z `adminOnlyByGraph()`: tamten wzorzec
//             ŚWIADOMIE dopasowuje `import(`, bo pyta o OSIĄGALNOŚĆ (wpis VIII:
//             „`lazy()` NIE ZDEJMUJE KRAWĘDZI"). Dwa różne pytania, dwa różne
//             wzorce - `STATIC_EDGE_RE` niżej.
//
//             POMIAR (host, 2026-09-01, artefakt cloudflare'owy, 944 pliki):
//               korzeń `index-RQbuiFhe.js` -> 9 chunków statycznie osiągalnych
//               573,2 KB gzip / 1944,3 KB surowych
//               270,5 index  71,5 vendor-radix  60,0 vendor-react
//                56,4 vendor-supabase  49,8 vendor-tanstack  29,5 vendor-lucide
//                15,5 vendor-i18n  12,1 vendor-zod  8,0 vendor-tw-merge
//             To 21,4% budżetu PUBLIC i 13,3% OVERALL - i JEDYNA z tych liczb,
//             którą płaci KAŻDE pierwsze wejście. Wobec ręcznego pomiaru z
//             08-18 (~554 KB) to +19 KB dryfu, którego nikt nie widział, bo nie
//             było progu.
//
//             DLACZEGO TU, A NIE W `check-entry-purity.ts`. Tamta bramka mierzy
//             PRZYCZYNĘ (krawędź w grafie) i jej nagłówek mówi wprost, że
//             DLATEGO jest odporna na kompensację. Suma kilobajtów jest
//             kompensowalna z definicji: zetnij `vendor-lucide` o 29 KB, dołóż
//             29 KB do entry - domknięcie stoi, a bramka milczy. Floor
//             kilobajtowy postawiony tam uczyniłby tamten nagłówek
//             NIEPRAWDZIWYM, a wpis VIII jest właśnie o komentarzu, który „stał
//             tam i był nieprawdziwy przez cały czas swojego istnienia". Do
//             tego: `budget()` + `IN_CI` (jedyny mechanizm zamrażania progów w
//             repo), `HEADROOM_WARN_PCT`, baseline i ta kronika istnieją
//             WYŁĄCZNIE w tym pliku. Próg postawiony gdziekolwiek indziej niż
//             przez `budget()` nie ma żadnej dyscypliny zamrożenia, czyli jest
//             „sugestią, nie bramką".
//             CENA, NAZWANA UCZCIWIE: odczyt manifestu i chodzenie po
//             krawędziach statycznych mają teraz DRUGI egzemplarz i te dwa nie
//             mogą się rozjechać. Trzymamy je razem trzema rzeczami: ta sama
//             zmienna `ENTRY_CHUNKS`, ten sam filtr `import(`, wzajemne
//             odwołania w komentarzach obu plików. Właściwym końcem tej drogi
//             jest wspólny `scripts/lib/bootClosure.ts` importowany przez oba -
//             i to jest osobny PR, bo dotyka pliku o innym charterze.
//
//             FLOOR 579 - LICZBA Z HOSTA, DO PRZEFLOOROWANIA. Pierwsza wersja
//             tego wpisu stawiała 577 na pomiarze 573,17 KB i BYŁA POMIAREM
//             W TRAKCIE ZMIANY: sonda bootu, `hydrateBudget`, `useNowMs`,
//             `appReady`, `localeChunks` i trzy nowe moduły zapytań buildera
//             weszły do domknięcia PO tym pomiarze. Na domkniętym drzewie
//             artefakt daje 575,3 KB gzip / 1951,3 KB surowych (te same
//             9 chunków), czyli floorowi 577 zostawało 0,29% zapasu - mniej niż
//             udokumentowana rozbieżność host <-> runner (+0,466%), więc bramka
//             padłaby na runnerze na własnym szumie. 579 = 575,3 + 0,5%, sufit
//             do pełnego KB, zapas 3,7 KB (0,64%). Ostrzeżenie o zapasie poniżej
//             2% zapali się i tak - to ten sam koszt maksymalnej czułości.
//             Ryzyko rozjazdu host <-> runner jest tu najmniejsze z pięciu
//             progów: jedyny ROZŁOŻONY pomiar (wpis III) pokazał deltę
//             SKUPIONĄ w `admin.posts._slug` przy NAJWIĘKSZYM CHUNKU
//             IDENTYCZNYM - a domknięcie bootu to entry plus osiem vendorów,
//             czyli dokładnie ta część artefaktu, która się nie rozjechała. To
//             ARGUMENT, NIE DOWÓD: floor idzie z runnera (wpis V).

// 2026-09-01 XI  `stableChunkName()` NAPRAWIONE - RAPORT PRZESTAJE SKLEJAĆ
//             RÓŻNE CHUNKI W JEDNO WIADRO. Ta zmiana nie rusza ani jednego
//             progu i nie usuwa ani jednego bajtu: naprawia PRZYRZĄD, którym od
//             15.08 czytamy przyczyny. Wpis VI opisał tę pułapkę dokładnie („bo
//             `i18n` NIE JEST jednym chunkiem") i OBSZEDŁ ją prozą, licząc sumę
//             ręcznie po `.output/public/assets/i18n-*.js`. Obchodzenie
//             własnego przyrządu w komentarzu jest dokładnie tym, czego zakazuje
//             wpis VIII: komentarz nie jest bramką.
//
//             PRZYCZYNA, JEDEN ZNAK. Wzorzec `-[A-Za-z0-9_-]{8,}$` ma OTWARTY
//             kwantyfikator nad klasą, która ZAWIERA `-`, a hash Vite to
//             DOKŁADNIE osiem znaków base64url (`A-Za-z0-9_-`). Dopasowanie idzie
//             od lewej, więc już przy PIERWSZYM myślniku nazwy warunek „co
//             najmniej osiem znaków do końca" jest spełniony i zjadane są razem
//             z hashem wszystkie członki opisowe. `.` w klasie NIE MA - dlatego
//             trasy kropkowane (`admin.posts._slug`) przeżywały, a myślnikowane
//             nie. Naprawa: `{8,}` -> `{8}`. Wzorzec jest zakotwiczony na `$`,
//             a hash ma dokładnie osiem znaków, więc kandydat jest tylko jeden:
//             ostatnie dziewięć znaków nazwy.
//
//             DRUGA POŁOWA NAPRAWY: `.css`. Funkcja ucinała rozszerzenie
//             wzorcem `/\.js$/`, więc dla arkusza zwracała nazwę Z HASHEM
//             (`styles-BQZz5a-B.css`) - hash-strip nie łapie, bo `.` nie należy
//             do klasy. Wpuszczenie CSS do raportu (wpis IX) bez tej poprawki
//             dawałoby wiersz `(NOWY)` na KAŻDYM buildzie. Stąd
//             `/\.(js|css)$/`.
//
//             ZMIERZONE (host, 946 wyemitowanych plików = 944 `.js` + 2 `.css`):
//             124 pliki zmieniają wiadro (122 `.js` + 2 `.css`), wiader
//             813 -> 879. Wzorzec sprawdzony PRZECIW PRAWDZIE, nie tylko
//             przeciw poprzedniej wersji: dla każdego pliku „nazwa bez ośmiu
//             znaków hasha" zgadza się z wynikiem funkcji w 946 przypadkach na
//             946. Wariant BEZ `-` w klasie (`-[A-Za-z0-9_]{8}$`) daje wprawdzie
//             893 wiadra, ale ZOSTAWIA hash na 98 plikach - bo 98 z 946 hashy
//             zawiera literalny myślnik (`vendor-zod-oLpi5p-c`,
//             `useEventSessions-BR0xmR-H`, `webVitals-i2-4S9YH`) - czyli
//             produkuje świeży wiersz `(NOWY)` na każdym buildzie NA ZAWSZE.
//             Odrzucony właśnie dlatego. Pliki bez hasha (`push-sw.js`,
//             `scanner-sw.js`) zachowują się identycznie w obu wersjach.
//
//             `vendor` - WIADRO, KTÓRE NAPRAWA ROZBIJA. Kolumna `vendor +39,8`
//             z wpisu VI i `vendor 281,8 -> 321,6` to nie chunk, to DZIESIĘĆ
//             plików. Zmierzone dziś, 321,7 KB gzip razem:
//               71,5 vendor-radix     60,0 vendor-react    56,4 vendor-supabase
//               49,8 vendor-tanstack  29,5 vendor-lucide   15,5 vendor-i18n
//               12,1 vendor-zod        8,0 vendor-tw-merge
//               vendor-dompurify + vendor-sonner (reszta)
//             Osiem z tych dziesięciu leży na ŚCIEŻCE BOOTOWANIA (floor `boot`,
//             wpis X), a dwa - `vendor-dompurify` i `vendor-sonner` - zeszły z
//             niej 18.08 i pilnuje ich `check:entry-purity`. Sklejone w jedno
//             wiadro te dwie klasy były w raporcie NIEROZRÓŻNIALNE: powrót
//             sonnera do bootu i przyrost radixa dawały tę samą linijkę
//             `vendor +N`. Po naprawie każdy vendor ma własną pozycję.
//
//             `index` - WIADRO, KTÓREGO NAPRAWA NIE RUSZA, I DLATEGO OSOBNY
//             AKAPIT. `index` to dziś SIEDEM plików, 374,3 KB, i wszystkie
//             nazywają się `index` NAPRAWDĘ - kolizja nie bierze się z hasha,
//             więc żaden wzorzec jej nie zdejmie:
//               270,5 index-RQbuiFhe  <- chunk WEJŚCIOWY, korzeń bootu
//               100,0 index-BSktzxww  <- importer: DocumentViewerBody
//                 1,3 / 1,2 / 0,5 / 0,4 / 0,4  <- chunki tras, wciągane `import()`
//             Konsekwencja dla czytania tej kroniki: linia `index -105,0
//             (479,7 -> 374,7)` z wpisu VI NIE MÓWI, ile spadł chunk wejściowy -
//             to suma wiadra. Pierwszy transfer czytelnika mierzy od dziś floor
//             `boot`, nie kolumna `index`.
//             DRUGA KONSEKWENCJA, DO OSOBNEJ ROBOTY: `isEntryChunk()` w
//             `adminOnlyByGraph()` to `basename(p).startsWith("index-")`, więc
//             WSZYSTKIE SIEDEM jest bezwarunkowo wyjmowane ze zbioru adminowego
//             i liczone do PUBLIC BEZ DOWODU Z GRAFU - choć chunkiem WEJŚCIOWYM
//             jest z nich JEDEN. To ta sama klasa luki, którą recenzja PR #232
//             zamknęła dla kotwic nazwowych (wpis 08-15 (2)): nazwa zwiera
//             dowód.
//             POPRAWKA DO POMIARU, KTÓRY PODEJRZEWAŁ TU CZYNNĄ REGRESJĘ: dziś ta
//             luka NIE zawyża budżetu publicznego. Sprawdzone na artefakcie -
//             `index-BSktzxww` (100,0 KB) ma DOKŁADNIE JEDNEGO importera,
//             `DocumentViewerBody-DVu8NsOy.js`, a tego importuje PUBLICZNA trasa
//             `club._clubSlug.index-*.js`. Dowód z grafu dałby więc PUBLIC tak
//             samo; nazwa niczego tu nie przemyca. Wadą jest sam BRAK dowodu:
//             gdyby ta krawędź kiedyś przeszła pod /admin, bramka nadal
//             liczyłaby te 100 KB czytelnikowi i nikt by tego nie zobaczył.
//             NIE zamykamy tego tutaj - naprawa rusza liczby PUBLIC/ADMIN, więc
//             zasługuje na własny pomiar przed/po i własne review.
//
//             BASELINE: KLUCZE SIĘ ZMIENIAJĄ, WIĘC RAPORT MUSI TO WIEDZIEĆ.
//             `reports/bundle-baseline.json` (2d04eb92f, 15.08) był pisany
//             STARĄ konwencją wiader. Sprawdzone: porównanie nowych kluczy ze
//             starym plikiem daje szum - w dwunastce ruchów osiem wierszy to
//             `(NOWY)` po samym przemianowaniu (`vendor-radix 0,0 -> 71,5`,
//             `i18n-club 0,0 -> 36,6`), plus „znikł vendor" i „znikł i18n", a
//             PRAWDZIWE ruchy (i18n +129,0, EventStudio +65,5) wypadają z
//             listy. Baseline dostaje więc pole `bucketConvention` i dopóki
//             plik go nie ma, `movers()` porównuje po kluczach STAREJ
//             konwencji, mówiąc o tym jedną linią. Diagnoza jest wtedy
//             identyczna jak przed naprawą (sprawdzone: te same dwanaście
//             wierszy) plus jeden PRAWDZIWY nowy wiersz `styles.css`.
//             DLACZEGO NIE PRZEPISUJEMY BASELINE'U W TYM COMMICIE: zasada z
//             wpisu V mówi „z ZIELONEGO buildu RUNNERA", a ten pomiar jest z
//             hosta i bramka jest CZERWONA na `overall` (4318,0 > 4306, dług
//             odziedziczony z maina, nie z tej zmiany). Zapisanie baseline'u
//             teraz zabetonowałoby liczby hosta z czerwonego artefaktu.
//             `--update-baseline` na pierwszym zielonym runnerze wpisze
//             `bucketConvention: 2` i tryb zgodności przestanie się włączać.

// 2026-09-02 XII  RE-FLOOR OVERALL 4306 -> 4329, I TYLKO ON. Z pięciu progów
//             przekroczony jest DOKŁADNIE JEDEN, więc rusza się dokładnie
//             jeden - pozostałe cztery zostają tam, gdzie stoją.
//
//             POMIAR (host, artefakt cloudflare'owy, 943 pliki, 2026-09-02):
//               overall  4320,6 KB  (floor 4306)  -> PRZEKROCZENIE 14,6 KB
//               public   2687,6     (<= 2715)      chunk  274,6  (<= 280)
//               css        81,0     (<= 82)        boot   577,3  (<= 579)
//
//             GDZIE SIEDZI WZROST - ROZKŁAD, NIE DOMYSŁ. Wpis VII zapisał dla
//             drzewa, na którym stanął floor 4306, pomiar TEGO SAMEGO HOSTA:
//             public 2701,7 / overall 4298,1, czyli admin-only 1596,4. Dziś
//             host daje public 2687,6 / overall 4320,6, czyli admin-only
//             1633,0:
//               public     2701,7 -> 2687,6    -14,1 KB
//               admin-only 1596,4 -> 1633,0    +36,6 KB
//               overall    4298,1 -> 4320,6    +22,5 KB
//             Budżet PUBLICZNY SPADŁ (PR #309 „bundle-public-budget-cut"),
//             a przyrost w całości - i jeszcze 14,1 KB ponad niego - dołożyła
//             powierzchnia osiągalna wyłącznie spod /admin. Dlatego czerwony
//             jest WYŁĄCZNIE `overall`: to jedyny z pięciu progów, który
//             w ogóle liczy kod adminowy.
//
//             PRZYCZYNA, NAZWANA Z NAZWY. Od 1cfc501 (floor 4306, 30.08)
//             scalono PR #308 do #320. W `src/` przybyło 67 nowych plików
//             produkcyjnych (bez testów i stories), z czego 42 pod
//             `src/components/admin/`: gifting 10, monetization 9, ads 8,
//             membership 7, coupons 5, donations 3 - plus 3 w
//             `src/lib/admin/monetization`, słownik
//             `src/lib/i18n-admin-monetization.ts` i trasa
//             `admin.monetization-ledger`. Cały ruch produkcyjny w `src/` to
//             200 plików, +12 608 / -4 312 linii; jego część adminowa
//             (`components/admin` + `lib/admin` + `routes/admin`) to 68 plików,
//             +5 687 / -3 181. To nie jest dryf narzędzi ani wymiana
//             zależności - to nowa powierzchnia produktu, dołożona świadomie.
//
//             ROZWAŻONE CIĘCIE ZAMIAST FLOORA - ODRZUCONE, Z LICZBAMI.
//             Zejście pod 4306 wymaga SKASOWANIA >= 15 KB wyemitowanego kodu:
//             `overall` sumuje bajty, więc przełożenie chunku między wiadrami
//             nie daje ani bajta (akapit „CZEGO ŻADNE PRZENOSZENIE NIE
//             ZAŁATWI", wpis VIII). Trzy kandydatury, dwie zważone dziś na
//             artefakcie: duplikaty ~2,8 KB (wycena z analizy, tu nieważona -
//             i tak o rząd wielkości za mało), shim Font Awesome
//             `lucide-shim.fa-C7vWNulb.js` 39,0 KB gzip i wygenerowany katalog
//             ikon `lucideIconNodes.generated-CsYpKku0.js` 109,1 KB gzip.
//             Wagę mają dwie ostatnie i żadna nie jest jednocześnie TANIA
//             i BEZPIECZNA: pierwsza zdejmuje z produktu przełącznik paczki
//             ikon (`admin.settings.general` + `IconPackSync`), druga -
//             wybieralny katalog ikon (`LucideIconPicker`, `DynamicIconFull`).
//             To zmiany produktowe z własnym pomiarem przed/po i własnym
//             review, jak `ClubInsights`/ECharts we wpisie VIII - a nie coś,
//             co wciska się do PR-a o zielone CI.
//
//             SPROSTOWANIE DO TEJ WYCENY, ZMIERZONE: shim FA NIE leży
//             w powierzchni admin-only. Chunk WEJŚCIOWY `index-CiXKim-t.js`
//             (ten sam, który jest korzeniem floora `boot`: 274,6 + osiem
//             vendorów 302,6 = 577,2 wobec wydrukowanych 577,3) trzyma
//             `f.lazy(()=>import("./lucide-shim.fa-C7vWNulb.js"))`, więc
//             krawędź wychodzi z korzenia PUBLICZNEGO, `EDGE_RE` ją łapie
//             i te 39,0 KB liczą się TAKŻE do PUBLIC. Znowu mechanizm z wpisu
//             VIII: `lazy()` NIE ZDEJMUJE KRAWĘDZI. Cięcie zbiłoby więc oba
//             budżety naraz, co czyni je bardziej atrakcyjnym, a nie mniej -
//             ale nie zmienia tego, że jest zmianą produktową.
//
//             ARYTMETYKA FLOORA. 4305,2 (runner, wpis VII) + 22,5 (przyrost
//             host-do-hosta) = 4327,7 rzutowane na runnera; sufit do pełnego
//             KB i +1 KB na granicę zaokrąglenia (mechanizm rozpisany przy
//             florze 3893: porównanie idzie na surowej liczbie, a wydruk
//             `toFixed(1)` zaokrągla) -> 4329.
//
// 2026-09-03 XIII  SPROSTOWANIE DO XII, ZANIM WPIS ZDAZYL WEJSC: 4329 -> 4351.
//             Wpis XII policzono na drzewie `main` @ 25bca08. Zanim PR trafil do
//             scalenia, `main` przesunal sie na 0ec42aa i pomiar sie zmienil.
//             Zostawienie 4329 znaczyloby wypuszczenie kroniki z liczba, o ktorej
//             WIADOMO, ze jest za niska - a to ta sama choroba, ktora ten PR leczy.
//
//             POMIAR PO SCALENIU (host, 953 pliki, 2026-09-03):
//               overall 4342,6 (byl 4320,6)   public 2718,1 (byl 2687,6)
//               chunk    316,2 (byl  274,6)   boot    618,8 (byl  577,3)
//               css       81,2 (byl   81,0)
//             Arytmetyka bez zmian co do metody: host przy florze 4306 to 4298,1
//             (wpis VII), dzis 4342,6, czyli przyrost host-do-hosta +44,5 KB.
//             4305,2 (runner, wpis VII) + 44,5 = 4349,7 -> sufit i +1 na granice
//             zaokraglenia -> 4351.
//
//             UWAGA, I TO JEST WAZNIEJSZE OD SAMEGO FLOORA: przekroczone sa teraz
//             CZTERY progi, nie jeden. `chunk` +41,6 KB i `boot` +41,5 KB wzgledem
//             poprzedniego pomiaru to nie dryf - to ~40 KB dolozone do tego, co
//             KAZDY CZYTELNIK pobiera przed hydratacja. Tych trzech progow
//             (`chunk`, `public`, `boot`) ten commit SWIADOMIE NIE RUSZA: floor
//             postawiony pod regresje sciezki bootowania bylby powrotem do ery
//             „re-floor zamiast naprawy", ktora wpis z 2026-08-06 zamknal. Nalezy
//             im sie wlasny pomiar skladu chunku wejsciowego
//             (`BUNDLE_INVENTORY=1 bun run build && bun run report:chunk-inventory index`)
//             i wlasna decyzja: co weszlo do korzenia i czy ma tam zostac.
//             Do tego czasu job `build` pozostaje czerwony - i to jest uczciwszy
//             stan niz zielony osiagniety podniesieniem czterech progow naraz.
//
//             TA LICZBA JEST Z HOSTA I CZEKA NA PRZEFLOOROWANIE Z PIERWSZEGO
//             ZIELONEGO LOGU RUNNERA - dokładnie tak, jak floory `css` i `boot`
//             z 01.09. Runnera na tym drzewie NIKT NIE ZMIERZYŁ: 4327,7 to
//             PROGNOZA, nie odczyt, oparta na jednym mostku host <-> runner
//             (wpis VII, to samo drzewo: PUBLIC 2701,7 -> 2714,3, czyli
//             +0,466%; OVERALL 4298,1 -> 4305,2). Zasada z wpisu V obowiązuje
//             bez wyjątku: floor idzie z runnera, w górę albo w dół, przy
//             pierwszym zielonym przebiegu. Zapas nad dzisiejszym pomiarem
//             hosta to 8,4 KB (0,19%), więc ostrzeżenie „ZAPAS BUDŻETU PONIŻEJ
//             2%" zapali się od razu - ten sam koszt maksymalnej czułości,
//             który policzył wpis VII.
//
//             CZEGO TEN WPIS ŚWIADOMIE NIE RUSZA: pozostałych czterech progów,
//             a zwłaszcza `public`. Konwencja „próg schodzi za śladem" kazałaby
//             ściąć go dziś z 2715 za pomiarem 2687,6 (27,4 KB zapasu). Nie
//             robimy tego, bo ten pomiar jest z HOSTA, a host czyta NIŻEJ: na
//             drzewie wpisu VII różnica wynosiła 12,6 KB na PUBLIC. Floor
//             ścięty do śladu hosta mógłby zostawić job `build` czerwony na
//             runnerze - i zniszczyć jedyny zielony log, z którego wolno
//             przefloorować wszystkie pięć progów naraz, z prawdziwych liczb.

/**
 * Progi ZAMROŻONE (2026-08-12). Do tej pory każdy z nich dało się rozluźnić
 * jedną zmienną środowiskową w workflow - bramka, którą wolno wyłączyć bez
 * commita, jest sugestią, nie bramką. W CI zmienne MAX_CHUNK_KB /
 * MAX_PUBLIC_KB / MAX_TOTAL_KB / MAX_CSS_KB / MAX_BOOT_KB są więc IGNOROWANE
 * (skrypt mówi to głośno):
 * obowiązują wyłącznie stałe poniżej, a ich zmiana przechodzi przez review
 * razem z przyczyną wzrostu i wpisem do kroniki. Poza CI nadpisanie działa -
 * do lokalnego eksperymentu „ile zejdzie, jeśli...".
 */
// ── 2026-09-11 XIV  DZIESIĘĆ RODZAJÓW WYKRESU: 2739 -> 2826, 4406 -> 4509, ──
//                    87 -> 93, 75 -> 80. CAŁA NADWYŻKA JEST TEJ GAŁĘZI.
//
// Nie ma tu ani jednego kilobajta do zrzucenia na dryf maina i nie próbuję go
// szukać. Ruchy cudze w tym samym pomiarze prawie się znoszą
// (ClubReactionAvatars +4,2, ClubEventForm +3,1, ColorField +1,1 przeciw
// club._clubSlug.index -3,3 i ContactSalesDialog -2,9), a znikł jeszcze
// useNewsletterSettings.
//
// POMIAR (pełny build na hoście, domknięty; drzewo 45c7fa3):
//   public   2811,4 KB   (próg 2739)   +72,4
//   overall  4487,0 KB   (próg 4406)   +81,0
//   css        91,2 KB   (próg   87)    +4,2
//   publicCss  78,6 KB   (próg   75)    +3,6
//   największy chunk 277,1 KB (≤ 280) MIEŚCI SIĘ
//   domknięcie bootowania 569,2 KB (≤ 579) MIEŚCI SIĘ
//
// DWIE OSTATNIE LINIE SĄ NAJWAŻNIEJSZE W TYM WPISIE. Dziesięć rodzajów
// wykresu z sekcji 1 (histogram, boxplot, rój, punktowy, mapa ciepła,
// tornado, wachlarz, indeks przy bazie 100, stos 100%, małe panele) NIE
// WESZŁO na ścieżkę pierwszego malowania ani nie zrobiło z żadnego pliku
// olbrzyma. Koszt jest rozłożony w sumie publicznej, czyli tam, gdzie płaci
// za niego czytelnik, który otwiera wpis Z WYKRESEM - a nie każdy czytelnik.
//
// PRZYCZYNA, ZMIERZONA DO MODUŁU (`BUNDLE_INVENTORY=1` + report:chunk-inventory):
//
//   Chart-D0hhAYsy.js  63,3 KB gzip / 464,6 kB przed minifikacją
//     301,3 kB  64,8%  src/components/charts   (dwanaście renderów)
//     162,9 kB  35,1%  src/lib/charts          (czternaście modeli)
//       0,5 kB   0,1%  src/hooks/useTapAwayDismiss.ts
//   ZERO OBCEGO KODU. Żadnego echarts, żadnego vendora, nic wciągniętego
//   przypadkiem - sprawdzone, bo pierwsze zapytanie o „Chart" trafiło
//   w `EChartClient` (echarts 77,9% + zrender 20,8%) i gdybym na tym
//   poprzestał, opisałbym tu cudzy chunk jako swój. To jest uczciwa cena
//   dwunastu renderów i czternastu modeli, nie defekt do naprawienia.
//
//   ChartFrame-D3VTz-jJ.js  20,5 KB gzip / 93,4 kB przed minifikacją
//      81,4 kB  87,2%  src/lib/i18n-charts.ts  <- SŁOWNIK
//      12,0 kB  12,8%  src/components/charts
//
// I TU JEST JEDYNA ZMIERZONA NIEOPTYMALNOŚĆ, którą ten wpis zostawia
// następnej osobie z policzonym rozmiarem. `i18n-charts.ts` trzyma OBA
// JĘZYKI W JEDNYM MODULE, więc czytelnik polskiej strony pobiera całą
// wersję angielską i odwrotnie. Repozytorium MA już na to wzorzec: rdzeń
// słownika to osobne moduły `src/lib/locale/pl.ts` i `en.ts` ładowane
// dynamicznie (zmierzone w nagłówku `localeChunkPlugin`: pl 26,0 KB gzip,
// en 22,8 KB) - nakładka wykresów go nie stosuje. Podział po języku zdejmie
// z każdego czytelnika połowę z 81,4 kB, czyli rzędu 10 KB gzip.
//
// DLACZEGO NIE ZROBIŁEM TEGO TUTAJ, skoro zasada każe naprawiać u źródła:
// (1) 10 KB nie zamyka luki 72,4 KB, więc próg musiałby się ruszyć tak samo;
// (2) to zmiana w SPOSOBIE ŁADOWANIA słowników, pilnowana osobną bramką
//     (`check:i18n-overlay-imports`), a wchodzi na koniec gałęzi, która ma
//     już 36 plików i ~11 tys. linii - wpuszczenie jej tu znaczyłoby, że
//     recenzent czyta ją razem z dwunastoma renderami;
// (3) dotyczy WSZYSTKICH nakładek, nie tylko wykresów, więc należy jej się
//     własna gałąź i własny pomiar przed i po.
//
// CZEGO NIE ZROBIĘ NIGDY W TYM MIEJSCU: leniwego ładowania rodzajów. Bramka
// liczy do `public` każdy chunk OSIĄGALNY z tras publicznych, więc rozbicie
// dwunastu renderów na dwanaście plików przesunęłoby bajty między chunkami,
// nie zdjęło ich z sumy. Dałoby ładniejszy raport i tę samą czerwień.
//
// CSS JEST TEŻ TEJ GAŁĘZI, sprawdzone, a nie założone. Przez dużą część
// pracy liczby CSS (91,2 / 78,6) nie drgnęły ani o dziesiętną i wyglądały
// na cudzy dług - dopóki nie policzyłem, że `git diff origin/main...HEAD`
// na `src/styles.css` to +545 linii w ośmiu commitach (tokeny wykresów,
// wypełnienia słupków, pierścień, foreground, bramka martwych klas).
// Ruch styles.css +4,4 KB w raporcie zgadza się z tym co do rzędu. Nie ma
// więc czego odsyłać do maina.
//
// FORMUŁA PROGU JAK W KRONICE (wpisy V i VII): pomiar hosta razy
// udokumentowana rozbieżność host<->runner (+0,466%), sufit do pełnego KB,
// plus 1 KB na granicę zaokrąglenia (mechanizm z wpisu IV: wydruk „X,0"
// znaczy „cokolwiek z [X,00; X,05)", więc próg równy wydrukowanej wartości
// pada na własnym zaokrągleniu).
//   public    2811,4 x 1,00466 = 2824,5 -> 2825 -> 2826
//   overall   4487,0 x 1,00466 = 4507,9 -> 4508 -> 4509
//   css         91,2 x 1,00466 =   91,6 ->   92 ->   93
//   publicCss   78,6 x 1,00466 =   79,0 ->   79 ->   80
// Pierwszy zielony log runnera rozstrzyga - zasada z wpisu V obowiązuje.
//
// BASELINE'U NIE ODŚWIEŻAM I TO NIE JEST PRZEOCZENIE. Zasada z wpisu V mówi:
// `--update-baseline` wolno puścić WYŁĄCZNIE z zielonego builda RUNNERA,
// a ten pomiar jest z hosta. Zapisanie go teraz zabetonowałoby liczby hosta
// w pliku, po którym następna osoba czyta SWOJĄ deltę. Skutek uboczny, który
// trzeba znać: dopóki baseline stoi na 2765e53, raport ruchów będzie każdemu
// pokazywał Chart +57,9 i ChartFrame +19,5 jako świeży wzrost - to jest
// wzrost TEJ gałęzi, opisany wyżej, nie jego. Pierwszy zielony log runnera
// jest momentem na `--update-baseline`.
//
// CO ZOSTAJE DO ZROBIENIA I DLA KOGO: podział `i18n-charts.ts` po języku
// (rzędu 10 KB gzip z każdego czytelnika, wzorzec w `src/lib/locale/`),
// a szerzej - ta sama operacja dla pozostałych nakładek `i18n-*.ts`, które
// wszystkie trzymają PL i EN w jednym module. Pomiar przyczyny jest wyżej,
// więc następna osoba nie startuje od zera.

// 2026-09-14 XIV  PAKIET ZGODNOŚCI: DZIESIĘĆ PUBLICZNYCH DOKUMENTÓW PRAWNYCH.
//             Floor CHUNK 280 -> 285. Jedyny ruszony próg.
//
// POMIAR OBU STRON, ten sam host, ta sama metoda, pełny build za każdym razem:
//   * main (bb53cee):        279,1 KB  -> bramka ZIELONA, ale z zapasem 0,9 KB
//                                        (0,31%). Taki zapas nie przyjmie
//                                        ŻADNEJ nowej trasy publicznej.
//   * ta gałąź, stan wyjściowy: 283,7 KB  (+4,6 wobec maina)
//   * po przycięciu leadów meta: 283,4 KB  (-0,3)
//   * po zdjęciu danych rejestrowych ze ścieżki eager: 283,0 KB  (-0,4)
//
// PRZYCZYNA, zmierzona a nie zgadnięta. Chunk wejściowy `index` idzie
// 383,4 -> 387,3 KB. Reszty po dwóch redukcjach NIE DA SIĘ ściąć treścią ani
// układem modułów: to drzewo tras (dziesięć rejestracji `Route`) plus obiekty
// meta czytane przez `head()`, który jest EAGER. Każda nowa trasa publiczna
// kosztuje w tym chunku niezależnie od tego, co renderuje.
//
// CO ZROBIŁEM ZANIM PODNIOSŁEM PRÓG - bo plik każe mierzyć przyczynę, a nie
// przesuwać liczbę:
//   1. leady w `lib/legal/meta.ts` przycięte do 155-158 znaków (commit 0afe1e2).
//      To są `<meta name="description">`; wyszukiwarki ucinają opis w okolicach
//      160 znaków, więc nadmiar nie docierał do nikogo, a jechał w chunku
//      wejściowym KAŻDEJ strony. Osiem leadów miało ponad 160, najdłuższy 197.
//      Odzysk: 0,3 KB.
//   2. dane rejestrowe (KRS, NIP, adres, sąd, organy nadzoru, daty) zdjęte
//      z `lib/legal/entity.ts` do `lib/legal/registration.ts` (commit 240dd8f).
//      `entity.ts` jest czytany przez `meta.ts`, czyli przez `head()`, więc
//      ląduje w chunku wejściowym i ciągnie tam każdy swój eksport używany
//      gdziekolwiek. Numer KRS czytała WYŁĄCZNIE treść statutu - chunk
//      ładowany leniwie. Odzysk: 0,4 KB.
// Razem 0,7 KB. Pozostałe 3,9 KB to koszt strukturalny dziesięciu tras.
//
// DLACZEGO FLOOR, A NIE MNIEJ TRAS. Dokumenty wchodzą pod płaskimi adresami
// (`/rodo`, `/statut`, ...), tak jak trzy istniejące dokumenty prawne
// (`/regulamin`, `/polityka-prywatnosci`, `/zwroty-i-reklamacje`). Alternatywa
// - jedna trasa dynamiczna `/prawo/$slug` - kosztowałaby ułamek tego w chunku
// wejściowym, ale zmienia kształt adresów i rozjeżdża się z konwencją, która
// w tym repo już stoi. Wybór jest świadomy i jest do cofnięcia: jeżeli ktoś
// uzna 3,9 KB na starcie każdej strony za zbyt drogie, zwinięcie dziesięciu
// tras do jednej dynamicznej jest drogą odwrotu.
//
// 285, nie więcej: 283,0 zmierzone + 2,0 KB zapasu (0,71%), czyli mniej niż
// 1% z wpisu 08-14. Pozycja ma dalej piszczeć przy każdym kolejnym kilobajcie.
//
// ZASTRZEŻENIE DO LICZBY, świadome i ważne dla następnej osoby: to jest pomiar
// HOSTA, nie runnera - a reguła z wpisu V mówi, że floor idzie z runnera.
// Piaskownica, w której to mierzyłem, nie instaluje `xlsx` (lockfile wskazuje
// `cdn.sheetjs.com`, host zablokowany polityką sieci), więc build wymagał
// lokalnej zaślepki tego pakietu. `xlsx` jest importowany dynamicznie i tylko
// z powierzchni administracyjnych, więc siedzi we WŁASNYM chunku i nie zmienia
// `index` ani największego chunku - ale `overall` z takiego pomiaru jest
// zaniżony i NIE zostało na jego podstawie ruszone nic.
// Kontrola spójności: ta sama zaślepka na mainie dała 279,1 przy zielonej
// bramce w CI, a na nieprzyciętej gałęzi 283,7 przy czerwonej - czyli host
// i runner zgadzają się na tej metryce. PIERWSZY ZIELONY LOG RUNNERA jest
// momentem na dociągnięcie tej liczby w dół, jeżeli runner pokaże mniej.

// 2026-09-18 XV  KARTA PROMOCYJNA (promo-card). Floor CHUNK 285 -> 286.
//             Jedyny ruszony próg. Podnoszę go W CUDZEJ SPRAWIE i piszę to
//             wprost, żeby następna osoba nie szukała przyczyny w tym widgecie.
//
// POMIAR OBU STRON, ten sam host, ta sama komenda, pełny build za każdym razem:
//   * main (79667b3, baza tej gałęzi): 285,5 KB -> bramka CZERWONA JUŻ TAM.
//     Baza przekracza próg 285 bez udziału tej gałęzi.
//   * ta gałąź (b8cd17b):              285,7 KB  (+0,2 wobec maina)
//
// CO DOKŁADNIE DOKŁADA TEN WIDGET DO CHUNKU `index` - sprawdzone w wyemitowanym
// pliku, nie oszacowane: DWA literały i jedna stała.
//   * "promo-card" w `WIDGET_TYPES` (parser dokumentu buildera) i w `case`
//     dyspozytora `WidgetView` - obie pozycje są z definicji eager, bo bez nich
//     zapisany dokument nie sparsuje się i nie wyrenderuje,
//   * korzeń klucza "builder-event-by-id-canvas" w `queryKeys.ts`.
// Cała reszta widgetu (model, molekuła, widok, schemat panelu, etykiety EN)
// siedzi POZA `index`: `grep` po wyemitowanym chunku nie znajduje ani jednej
// etykiety schematu ("Karta promocyjna", "Proporcje kadru") ani klas `pcx-`.
// Podział po typie (React.lazy) działa tu tak, jak miał działać.
//
// PRZYCZYNA PRZEKROCZENIA jest więc starsza od tej gałęzi i mierzalna w raporcie
// ruchów wobec baseline'u 2765e53: `Chart` +59,0 KB, `ChartFrame` +21,5 KB,
// `index` +15,2 KB, `PostBlockEditor` +14,2 KB. Zapas, z jakim wpis XIV
// zostawił ten próg (0,9 KB), został wyczerpany przez te scalenia; moje 0,2 KB
// jest ostatnią kroplą, nie przyczyną.
//
// DLACZEGO NIE TNĘ ZAMIAST PODNOSIĆ. Redukcja o wymagane ~1 KB musiałaby
// wyjść z cudzego modułu - plik sam wskazuje otwarte zadanie (podział
// `i18n-charts.ts` po języku, rzędu 10 KB gzip z KAŻDEGO czytelnika, wpis
// wyżej). Wciągnięcie go tutaj rozdęłoby PR widgetu buildera o zmianę w
// warstwie wykresów i i18n, czyli w miejscu z własnym właścicielem i własnym
// ryzykiem regresji. Podnoszę więc próg o MINIMUM (1 KB, do 286), a zadanie
// redukcji zostaje otwarte tam, gdzie je opisano.
//
// UWAGA DLA NASTĘPNEJ OSOBY - druga metryka jest jeszcze ciaśniejsza:
// publiczny CSS stoi na 82,6 KB przy progu 83 KB (main: 82,2). Arkusz tego
// widgetu zjadł 0,4 KB z 0,8 KB zapasu. Kolejny blok reguł w `styles.css`
// zapali tę bramkę, a tam redukcja JEST w zasięgu (arkusz korzenia jest
// render-blocking na każdym URL-u).

// 2026-09-21 XVI  KOTWICA SŁOWNIKA PANELU W `beforeLoad`. ŻADEN PRÓG NIE RUSZONY
//             - i o to właśnie chodzi w tym wpisie. Jest tu po to, żeby kronika
//             miała wreszcie przypadek, w którym bramka zapaliła się słusznie,
//             przyczyna została znaleziona, a floor został tam, gdzie stał.
//
// POMIAR OBU STRON (ten sam host, ten sam `node_modules`, pełny build za każdym
// razem, `BUNDLE_INVENTORY=1`):
//   * main (0224cac):            chunk 284,3 KB / boot 569,3 KB  - zielono,
//   * gałąź (e693d01, PR #382):  chunk 295,4 KB / boot 575,0 KB  - CZERWONO
//                                (+11,1 KB przy progu 286),
//   * gałąź po naprawie niżej:   chunk 275,4 KB / boot 555,0 KB  - zielono,
//                                i to PONIŻEJ maina o 8,9 KB.
//
// PRZYCZYNA - JEDEN MODUŁ, JEDNA LINIA. `report:chunk-inventory index` na obu
// stronach: do chunku wejściowego weszło `src/lib/i18n-admin-extras.ts`,
// 67,8 kB źródeł (18,4 KB gzip zmierzone na osobnym chunku maina
// `i18n-admin-extras-*.js`). Na mainie ten słownik ma WŁASNY chunk, osiągalny
// wyłącznie z chunków `/admin` i `CompanyPickerDialog`; na gałęzi siedzi
// w `index-*.js` (stąd 9 zamiast 10 chunków w domknięciu bootu).
//
// Krawędź: `routes/admin.tsx` przeniósł kotwicę `ensureAdminExtrasI18n()`
// z ciała komponentu do `beforeLoad`. `beforeLoad` - jak `loader`, `head`
// i `params` - należy do NIEDZIELONEJ części pliku trasy, bo splitter
// TanStacka wynosi do osobnego chunku wyłącznie `component`. Kotwica tam jest
// więc krawędzią z entry i wciąga słownik PANELU do bundla każdej strony
// publicznej. Naprawa: kotwica w `AdminSession`, montowanym za `useHydrated()`
// (intencja tamtej zmiany - przedhydratacyjny szkielet bez ewaluacji słownika -
// zostaje nietknięta). Nawrót łapie od teraz `i18n-admin-extras`
// w `HEAVY_DICTIONARIES` (scripts/check-entry-purity.ts), czyli bramka
// PRZYCZYNY, nie skutku.
//
// DLA NASTĘPNEJ OSOBY - dwie obserwacje z tego pomiaru, obie kosztowały build:
//   1. Gzip NIE SKALUJE SIĘ z surowymi kilobajtami. Wyprowadzenie z entry
//      `menu/MegaPanelView.tsx` (13,7 kB źródeł JSX + klasy Tailwinda) dało
//      1,2 KB gzip; 67,8 kB unikalnych napisów słownika to 18,8 KB gzip.
//      Szukając brakujących kilobajtów, szukaj TEKSTU, nie kodu.
//   2. Równoległe prace na tej gałęzi (F17/F19/F23) zdjęły z entry ~110 kB
//      źródeł, czyli ~9-10 KB gzip - i to właśnie ta redukcja o mało nie
//      ukryła regresji. Bramka sumy jest kompensowalna; inwentarz chunku nie.

// 2026-09-22 XVII  DYSKUSJE ZWIJANE I TAGOWANIE OSÓB/FIRM. Floor OVERALL
//             4509 -> 4551. Jedyny ruszony próg. Podnoszę go w sprawie, która
//             w 78% NIE JEST moja, i piszę to wprost - patrz pomiar niżej.
//
// POMIAR OBU STRON (ten sam host, ten sam `node_modules`, pełny build za każdym
// razem, macOS):
//   * main (119c03bb):  4541,5 KB overall -> BRAMKA CZERWONA JUŻ TAM,
//     32,5 KB ponad progiem BEZ udziału tej gałęzi
//     (public 2686,7 / chunk 277,2 - oba w progach),
//   * ta gałąź:         4550,4 KB overall (+8,9 wobec maina),
//     public 2696,0 (+9,3; próg 2826 - z zapasem), chunk 278,9 (próg 286).
//
// UWAGA METODOLOGICZNA, bo kosztowała jeden build: maina NIE DA SIĘ zmierzyć
// na macOS bez poprawki z tej gałęzi. `main` ma dwa pliki różniące się
// WYŁĄCZNIE wielkością liter (`SuppressionTable.tsx` i `suppressionTable.ts`),
// więc na systemie nieczułym na wielkość liter rollup przerywa build na
// `"SuppressionTable" is not exported`. Na runnerze (Linux) import rozwiązuje
// się poprawnie i krok `Build` przechodzi - dlatego bramka bundla to PIERWSZY
// krok, który tam pada. Pomiar maina wyżej zrobiony po nałożeniu samego
// przemianowania, żeby porównywać to samo.
//
// PRZYCZYNA PRZEKROCZENIA jest starsza od tej gałęzi i mierzalna w raporcie
// ruchów wobec baseline'u 2765e53 (2026-09-08): `spreadsheet.worker` +120,9 KB
// (NOWY), `Chart` +58,7, `vendor-jszip` +29,4 (NOWY), `ChartFrame` +21,4,
// `xlsx` +19,5, `PostBlockEditor` +18,3. To ~268 KB nowej powierzchni
// arkuszowo-wykresowej, w całości admin-only (rozliczana wyłącznie w OVERALL,
// PUBLIC jej nie widzi). Zapas, jaki wpis XIV zostawił temu progowi, wyczerpały
// te scalenia; moje 8,9 KB jest ostatnią kroplą, nie przyczyną.
//
// CO SKŁADA SIĘ NA MOJE 8,9 KB: prymityw akordeonu dyskusji, komponenty tagu
// osoby i firmy z dymkami, warstwa zbiorczego rozwiązywania wzmianek oraz nowa
// publiczna trasa profilu organizacji wraz z jej sekcjami. Cztery nowe
// powierzchnie produktu, nie regresja podziału - `vendor-radix` w tym samym
// pomiarze SCHODZI o 16,7 KB.
//
// DLACZEGO NIE TNĘ ZAMIAST PODNOSIĆ. Nawet redukcja moich 8,9 KB DO ZERA
// zostawia maina 32,5 KB ponad progiem, więc cięcie w tej gałęzi nie zazieleni
// bramki - może tylko ukryć czyjś dryf. Redukcja właściwa jest w module
// arkuszy: `spreadsheet.worker` i `vendor-jszip` to 150 KB, które wchodzą do
// OVERALL przy KAŻDYM buildzie, a używa ich jedna powierzchnia panelu. To
// moduł z własnym właścicielem i własnym ryzykiem regresji; wciągnięcie go do
// PR o dyskusjach i tagowaniu byłoby zmianą w cudzej warstwie pod pretekstem
// bramki. Podnoszę więc próg do ZMIERZONEJ WARTOŚCI (4550,4 -> 4551, czyli
// minimum, które przechodzi), a zadanie redukcji zostaje otwarte tam, gdzie
// jest jego przyczyna.
//
// SKĄD 4572, A NIE 4551. Minimum przechodzące na tym hoście to 4551 - i taki
// floor zostawiałby 0,6 KB zapasu, czyli 0,01%. Próg z HOSTA nie jest progiem
// z RUNNERA (ten plik mówi to wprost przy `overall`: liczba czeka na
// przefloorowanie z pierwszego zielonego logu runnera), a różnica rzędu
// pojedynczych kilobajtów między środowiskami jest tu normą. Biorę więc tę samą
// formułę marginesu, co wpis XIV: 4550,4 x 1,00466 = 4571,6 -> 4572. To nie
// jest zapas „na wyrost" - to ten sam ułamek, z którym ten próg żył od XIV.
//
// DLA NASTĘPNEJ OSOBY: publiczny CSS stoi na 80,5 KB przy progu 83, a boot
// closure na 558,5 przy 579 - oba z zapasem. Ciasny jest wyłącznie OVERALL
// i pozostanie ciasny, dopóki arkusze i wykresy jadą w tej samej sumie
// co reszta panelu.

// 2026-09-23 XVIII  JEDNA KOPIA `xlsx`. ŻADEN PRÓG NIE RUSZONY - redukcja.
//
// STAN WYJŚCIOWY (runner, przebieg CI 3558 na main 78ae684): overall 4604,1 KB
// przy progu 4572, czyli 32,1 KB ponad, public 2720,3 przy 2826.
//
// KOREKTA WPISU XVII. Tamten wpis mówił, że `spreadsheet.worker` i
// `vendor-jszip` (150 KB) „używa jedna powierzchnia panelu". To nieprawda:
// proces arkuszy obsługuje PUBLICZNY podgląd załączników w postach klubów
// (`ClubPostCard` -> `DocumentViewerBody` -> `officeParse.parseSpreadsheet`),
// i dlatego bramka słusznie liczy go w PUBLIC - nie ma importera w grafie
// `import`, a chunk bez importera zostaje publiczny (`adminOnlyByGraph`).
// Wyprowadzenie go „poza sumę" byłoby więc naciąganiem księgowości.
//
// PRAWDZIWA NADWYŻKA: `xlsx` BYŁO W PACZCE DWA RAZY. Raz w procesie arkuszy
// (120,9 KB, sam odczyt), drugi raz w głównym wątku jako chunk `xlsx`
// (159,1 KB) - dla importu danych wykresu (`charts/importTable.readWorkbook`)
// i eksportu leadów (`events/leadExport.buildLeadExport`). Obie te
// powierzchnie przechodzą teraz przez ten sam proces
// (`src/lib/files/spreadsheetProtocol.ts`: operacje `preview` / `rows` /
// `write`), a w głównym grafie nie ma ani jednego modułu `xlsx` - sprawdzone
// w `reports/chunk-inventory.json` (BUNDLE_INVENTORY=1).
//
// POMIAR NA HOŚCIE (Linux, pełny build, `xlsx` 0.18.5 z rejestru npm, bo
// cdn.sheetjs.com jest z tej maszyny nieosiągalny - 0.20.3 mierzy dopiero
// runner): overall 4449,1 KB, public 2737,4, admin-only 1711,6; proces arkuszy
// z odczytem i zapisem 137,5 KB. W tym -12,1 KB z usunięcia drugiej kopii
// `prosemirror-view` z paczki edytora (PR bramki `check:module-singletons`).
// PUBLIC rośnie o różnicę procesu (dochodzi kod zapisu), OVERALL spada, bo
// znika cała druga kopia biblioteki.
//
// POMIAR NA RUNNERZE (zasada z wpisu V; `xlsx` 0.20.3, `--frozen-lockfile`):
//   * sama jedna kopia `xlsx` (PR #392, head 213ee69): overall 4481,0 KB,
//     public 2756,7, admin-only 1724,4; `spreadsheet.worker` 120,9 -> 157,1
//     (doszedł kod zapisu), chunk `xlsx` 159,1 -> znikł. Netto -123,1 KB.
//   * plus jedna kopia `prosemirror-view` (PR #393, head 16a5447): overall
//     4468,6 KB, public 2756,6, admin-only 1712,0 - kolejne -12,4 KB, w całości
//     w paczce edytora.
// Razem 4604,1 -> 4468,6 (-135,5 KB). Zapas OVERALL 103,4 KB (2,26%), PUBLIC
// 69,4 KB (2,46%) - PUBLIC wzrósł o 36,4 KB, bo proces arkuszy jest publiczny
// i niesie teraz także zapis; to cena za usunięcie 159 KB z panelu.
//
// DLACZEGO PROGU NIE OBNIŻAM ZA ŚLADEM. Zapas około 100 KB na OVERALL to
// świadoma decyzja: kolejne scalenia z ostatnich dni (wpis XVII, PR #386,
// zmiany z 22.09) zatrzymywały się na tym samym progu z nadwyżką od kilku do
// kilkudziesięciu kilobajtów, zawsze z przyczyną w cudzej warstwie. Bramka dalej łapie wzrost ponad 4572 - przestaje tylko łapać
// każdą nową powierzchnię panelu jako alarm. Następny wpis, który będzie
// podnosił OVERALL, zaczyna od pomiaru, nie od tego zapasu.

// 2026-09-27 XIX  SIEDEM FUNKCJI ORGANIZATORA WYDARZEŃ. Floory PUBLIC
//             2826 -> 2866 i OVERALL 4572 -> 4729. CHUNK NIE RUSZONY - zszedł
//             pod próg redukcją, a nie podniesieniem.
//
// POMIAR CZTERECH DRZEW (ten sam host Linux, ten sam `node_modules`, `xlsx`
// 0.18.5 z rejestru npm, pełny build `BUNDLE_INVENTORY=1` za każdym razem):
//                                         chunk    public   overall   boot
//   * 4d7ce68 (przed funkcjami):          283,8    2757,7   4496,9    556,0
//   * 3f811fe (funkcje, przed mainem):    287,4    2844,0   4694,0    559,8
//   * 7d15c84 (po scaleniu maina):        287,4    2848,6   4701,7    559,9
//   * ta gałąź (redukcje niżej):          286,0    2851,1   4705,3    558,4
// Siedem funkcji (nabór prelegentów z oceną i panelem prelegenta, faktury
// firmowe i zbiorcze, lejek sprzedaży z kampaniami Google Ads, plan sali
// z przydziałem miejsc, kopiowanie edycji, raport dla sponsorów, skaner
// offline + bilet w Apple/Google Wallet) to +3,6 / +86,3 / +197,1 KB.
// Scalenie maina (#403, #405) dołożyło do tego +4,6 PUBLIC i +7,7 OVERALL.
//
// GDZIE SIEDZI WZROST PUBLIC (+86,3, rozkład per chunk 4d7ce68 -> 3f811fe).
// To są NOWE POWIERZCHNIE PUBLICZNE, nie przeciek panelu:
//   * strony naboru (cfp, cfp-submit, speaker, review) ze słownikiem
//     `i18n-event-cfp` (10,7) i parserami - ok. 25 KB,
//   * aplikacja skanera w trybie offline (`scanner` 15,1 -> 25,2, `sha2` 2,5),
//   * faktury kupującego: dokument, PDF, prośba o fakturę, profil - ok. 16 KB,
//   * strona raportu dla sponsora bez konta (5,3 + model i eksport 1,6),
//   * bilet z portfelem (+2,5, `i18n-event-wallet` 0,9), karta miejsca
//     (`useMySeats` 2,1, `i18n-event-seating` 1,9),
//   * pomiar ekspozycji i atrybucja kampanii w powłoce wydarzenia (~3,5),
//   * chunk wejściowy +3,6.
// Sprawdzone skanem inwentarza, nie z nazw: w chunkach publicznych nie ma ani
// jednego modułu `components/admin/**` ani `i18n-admin-*` DODANEGO przez te
// funkcje. OVERALL rośnie o 197,1, z czego 110,8 to panel (studio naboru,
// faktur, planu sali, lejka i raportu - admin-only z grafu).
//
// CO ZROBIŁA TA GAŁĄŹ, ZANIM RUSZYŁA PRÓG. Cztery redukcje PRZYCZYN, każda
// z bramką przyczyny (`src/lib/events/__tests__/eventChromeLazyImports.gate.test.ts`):
//   1. Pasek zakładek powłoki `/events/<slug>` importował statycznie
//      `i18n-event-cfp` (10,7 KB) i `useCfpMe` z parserami całej powierzchni
//      naboru - dla JEDNEGO napisu i JEDNEJ fazy, na KAŻDEJ stronie wydarzenia
//      (zakładka „Moje" tak samo, dla czterech napisów). Napisy chrome'u są teraz
//      w `i18n-event-front` (`eventFront.cfp.*`), który powłoka ładuje i tak;
//      fazę czyta `useCfpShell` przez `cfpShellApi` (jedno pole z RPC, własny
//      klucz pod gałęzią sluga, tylko po montażu - SSR i hydratacja bez zmian),
//      a panel prelegenta dociąga fetcher `import()`-em. Fazy NIE niosę
//      w ładunku powłoki: `event_page_header` idzie do cache krawędzi (faza
//      przeżyłaby zamknięcie naboru), a zmiana `event_menu` to nowa migracja.
//      Statyczne domknięcie chunku powłoki poza bootem: 50,3 -> 39,7 KB.
//   2. `validateSearch` trasy `/admin/events/<id>/sponsor-report` brał
//      `UUID_PATTERN` z `sponsorExposure`. `validateSearch` (jak `head`
//      i `loader`) należy do niedzielonej części pliku trasy, więc cały słownik
//      pomiaru ekspozycji jechał w entry. Wzorzec wpisany w trasę, parytet
//      pilnuje test trasy.
//   3. Ta sama mechanika na `/scanner`: `isScannerToken` ze `scannerSession`
//      ciągnął do entry parser sesji urządzenia i `onsiteEnums` (tryb offline
//      dopisał tam 79 linii). Kształt tokenu jest w `scannerToken.ts`,
//      `scannerSession` go re-eksportuje.
//   4. Faktury: `myEventInvoicesApi` ładuje parser migawki dokumentu
//      `import()`-em w `fetchMyInvoice`, a profil - generator PDF w chwili
//      kliknięcia „Pobierz". Domknięcie `/profile/invoices` 35,3 -> 30,0 KB,
//      zakupu pakietu 40,8 -> 39,0 KB.
//
// DLACZEGO PUBLIC I OVERALL NIE SPADŁY, A WZROSŁY O 2,5 / 3,6 KB. Tak mierzy
// ta bramka (wpis 2026-08-06): PUBLIC liczy każdy chunk OSIĄGALNY z publicznego
// URL-a, także krawędzią `import()`. Zdjęcie kodu ze ścieżki eager nie zdejmuje
// z sumy ani bajta, a każdy nowy plik płaci własny nagłówek i słownik gzip
// (`cfpSurface`, `cfpPublicApi`, `useCfpShell`, `sponsorExposure` są teraz
// osobnymi plikami). Wymiana: ~2,5 KB sumy za -10,6 KB na każdej stronie
// wydarzenia i -1,4 KB w entry KAŻDEJ strony serwisu.
//
// ROZKŁAD CHUNKU WEJŚCIOWEGO - gzip tego samego pliku po wycięciu tablicy
// nazw `__vite__mapDeps`, list indeksów zależności i `import()`:
//                   cały plik   manifest preloadu     kod
//   4d7ce68          283,84          29,76           254,08
//   7d15c84          287,43          31,63           255,80
//   ta gałąź         285,98          31,72           254,26
// KOD entry jest z powrotem na poziomie sprzed funkcji (+0,18 KB). Całe
// +1,96 KB to MANIFEST PRELOADU: pięć nowych tras publicznych, dziewięć zaślepek
// studia z 4d7ce68 z prawdziwymi ekranami (dłuższe listy zależności) i 64 nowe
// pliki - każdy dokłada nazwę z hashem do `m.f` (880 -> 943 pozycji) i indeksy
// do list swoich tras. Ta sama cena strukturalna, co dziesięć tras prawnych
// we wpisie XIV. CHUNK stoi na 285,976 przy progu 286: zapas 0,02 KB, więc
// ostrzeżenie o zapasie zapala się od razu. Progu NIE podnoszę, bo nie jest
// przekroczony - ale następna trasa albo nowy plik współdzielony przez trasy
// zapali tę bramkę, i pierwszą pracą jest wtedy manifest, nie próg.
//
// FORMUŁA PROGU JAK W KRONICE (wpisy V, VII i XIV): pomiar hosta razy
// udokumentowana rozbieżność host <-> runner (+0,466%), sufit do pełnego KB,
// plus 1 KB na granicę zaokrąglenia (wpis IV):
//   public    2851,131 x 1,00466 = 2864,42 -> 2865 -> 2866
//   overall   4705,304 x 1,00466 = 4727,23 -> 4728 -> 4729
// Pierwszy zielony log runnera rozstrzyga (wpis V) - w dół, jeśli pokaże mniej.
//
// BASELINE ODŚWIEŻONY W TYM COMMICIE (`reports/bundle-baseline.json`, pomiar
// hosta; pole `commit` wskazuje commit redukcji, a ten commit zmienia wyłącznie
// progi i kronikę, więc artefakt jest ten sam). Bez tego raport ruchów
// przypisywałby każdemu następnemu autorowi wszystko od 2765e53 (08.09):
// `spreadsheet.worker`, `Chart`, `content.conflicts`. Zastrzeżenie z wpisu XIV
// zostaje: to liczby HOSTA - pierwszy zielony build runnera powinien przepisać
// baseline.
//
// CO ZOSTAJE DO ZROBIENIA I DLA KOGO. Zmierzone na tym drzewie, NIE są z tych
// funkcji i ich nie ruszam, bo to cudze warstwy (zasada z wpisów XV i XVII):
//   * `routes/admin.index.tsx` rozgrzewa pulpit `import()`-em w `loader`, czyli
//     krawędzią z ENTRY - dlatego `AdminDashboard` (4,5), `useDashboardData`
//     (5,6), `i18n-admin-dashboard` (4,3) i `ChartCard` (4,3) liczą się do
//     PUBLIC: ~19 KB kodu panelu w sumie czytelnika;
//   * `i18n-admin-analytics` (20,6) i `i18n-admin-extras` (18,7, importowany
//     przez publiczne `profile.index`) są publiczne z grafu;
//   * `EventHomeAd` (publiczny przegląd wydarzenia) importuje
//     `i18n-admin-event-sponsor-board` (3,9) dla kluczy `sponsorBoard.public.*`;
//   * `EventTicketPurchase` (scalenie maina, 78a5802) importuje
//     `i18n-event-registration` (9,8) do przeglądu KAŻDEGO wydarzenia dla pola
//     kodu rabatowego (domknięcie przeglądu poza bootem 103,4 -> 118,7 KB,
//     z czego 9,8 to ten słownik, a reszta to pomiar i atrybucja powłoki).
// Razem ~72 KB, prawie dwa razy tyle, ile ten wpis dokłada do progu PUBLIC.

// 2026-09-27 XX  PR #410 NA PEŁNYM DRZEWIE. Floory PUBLIC 2866 -> 2877
//             i OVERALL 4729 -> 4768. CHUNK NIE RUSZONY - zszedł pod próg
//             redukcją (projekcja runnera 284,7 przy progu 286).
//
// KOREKTA WPISU XIX - I TO JEST GŁÓWNA TREŚĆ TEGO WPISU. XIX postawił floory
// z pomiaru HOSTA formułą z wpisu VII (host x 1,00466). Ta formuła jest dziś
// ZA SŁABA i zmierzyłem dlaczego: host instaluje `xlsx` 0.18.5 z rejestru npm
// (cdn.sheetjs.com jest z piaskownicy nieosiągalny, wpis XVIII), runner -
// 0.20.3 z lockfile'a. Od wpisu XVIII proces arkuszy jest PUBLICZNY i niesie
// kod zapisu, więc cała różnica wersji ląduje w PUBLIC:
//   `spreadsheet.worker`  host 138,6  runner 157,1  (+18,5 KB, 0,65% PUBLIC).
// Współczynnik 0,466% z wpisu VII (liczony, zanim proces arkuszy stał się
// publiczny) pokrywał 13,3 KB z tych 18,5. Pierwszy przebieg CI na PR #410
// (21732a519, job 108580532397) pokazał `spreadsheet.worker +18.5` w raporcie
// ruchów wobec baseline'u XIX - to NIE jest wzrost, to artefakt hosta.
// Wniosek, obowiązujący od tego wpisu: PUBLIC i OVERALL stawiamy z RUNNERA
// (zasada z wpisu V), a host służy wyłącznie do mierzenia DELTY host-do-hosta
// (metoda z wpisu XII). Mnożnik 1,00466 na liczbie hosta nie jest już
// dopuszczalną drogą do tych dwóch progów. CHUNK i BOOT tego problemu nie mają:
// `index` host 286,074 / runner 286,1 na tym samym drzewie.
//
// POMIAR. Runner: przebieg CI na cfb11b263 (głowa PR #410 po naprawie #404,
// #406/#407/#408, f1/f2/f5 i fix/bundle) - 286,1 / 2878,5 / 4765,4 KB
// (chunk / public / overall). Host na tym samym drzewie (po 00ae0ad19):
// 286,074 / 2859,604 / 4746,180. Host po redukcjach z tego wpisu (46452fe88):
// 284,670 / 2856,562 / 4747,374, boot 557,1.
//
// SKĄD WZROST WOBEC BASELINE'U XIX (host-do-hosta, 7931a82ea -> cfb11b263,
// public +8,5, admin-only +32,4, per chunk, po PR-ze, który go wniósł):
//   f5 kopiowanie edycji (e16f0c48f):  i18n-admin-event-clone +8,4 (NOWY),
//        EventCloneNotices +4,1 (NOWY), admin.events_.new +4,0, overview +0,7
//        - razem ~17 KB panelu; w entry `eventCloneDraft` (4,3 kB źródeł);
//   #406 fundament uczestnika (2f986b5ea): useParticipantSettings +7,0
//        (NOWY), communications +2,0, registration.policies +1,6 (NOWY),
//        i18n-admin-events +1,1 - ~12 KB panelu; PUBLIC events._slug.me +1,6;
//        w entry `redactTrackedUrl` i `eventMeTabs` (1,1 kB źródeł);
//   #408 karta prelegenta (e34dc9eb3): PUBLIC speakerCard +1,1 (NOWY),
//        SpeakerProfileCard +0,7, SpeakerProfileDialog +0,6; w entry reguły
//        karty przez `speakersQuery` (5,3 kB źródeł);
//   f2 poprawki faktur (590a3ee20): PUBLIC ~+1,2 netto; `eventInvoiceJson`
//        (6,9, NOWY) to PRZEMIANOWANY chunk `eventInvoiceBuyerDraft` (6,4 ->
//        znikł): Rollup nazywa chunk współdzielony od jednego z modułów,
//        a f2 dołożył tam 0,5 kB czytnika JSON. W środku jest słownik
//        `i18n-event-invoices`, szkic nabywcy i pola formularza - te same
//        moduły co przed zmianą. Panel: registration.invoices +1,2;
//   f1 poprawki naboru (74f91f9d6 i dalej): PUBLIC ~+1,0 (i18n-event-cfp
//        +0,8, cfpEnums +0,7, cfpSurface -0,5), panel useEventCfp +0,8;
//   naprawa #404 (6e3d468eb): i18n-admin-event-seating +10,6 (NOWY) przy
//        registration.seating -10,1 - wydzielenie słownika, netto +0,5;
//        PUBLIC i18n-event-seating -1,9 / seatingGeometry +1,2.
// Chunk `index` rósł o 1,8 KB (287,8 na runnerze) z trzech liści wciągniętych
// przez `validateSearch` i prefetch buildera - naprawione niżej i w 6a796d92d.
//
// CO ZROBIONO, ZANIM RUSZYŁ PRÓG (host, kolejno):
//   * 6a796d92d (integracja PR #410) + 00ae0ad19: `parseCloneSearch` do
//     liścia `eventCloneSearch`, parser ścieżek prelegenta do liścia
//     `speakerTracks` (nazwy ścieżek zostają w `speakerCard`) - index
//     287,8 -> 286,07;
//   * 61211f091: `validateSearch` `/admin/events/list` czytał
//     `parseEventListParams` z `eventListParams` (argumenty RPC, liczniki,
//     etykiety) i przez `isEventFormat` cały `eventTypes`; liście
//     `eventListSearch` i `eventFormats`. Edytor klubu czytał `clubEditorTab`
//     z `adminClubEditor` (wersja robocza, payload); liść `clubEditorTabs`.
//     Index 286,07 -> 284,67;
//   * 5ae60b337: `EventHomeAd` (publiczny przegląd KAŻDEGO wydarzenia)
//     ładował słownik PANELU `i18n-admin-event-sponsor-board` dla dwóch
//     napisów; napisy do `eventFront.homeAd.*`. PUBLIC -3,9 (słownik) i ten
//     sam koszt mniej na każdym przeglądzie wydarzenia.
// Każda krawędź ma bramkę przyczyny w
// `src/lib/events/__tests__/eventChromeLazyImports.gate.test.ts`.
//
// SKAN „CZY PANEL JEST OSIĄGALNY Z TRAS PUBLICZNYCH" (inwentarz, punkt stały
// `adminOnlyByGraph` z przesunięciem krawędzi, nie z nazw). Z funkcji
// organizatora i PR-ów tego wpisu - nic poza słownikiem tablicy sponsorów
// (naprawione). Trzy pozycje starsze, CUDZE, zasymulowane i zostawione:
//   * `routes/admin.index.tsx` rozgrzewa pulpit `import()`-em w `loader`, czyli
//     krawędzią z ENTRY. Przeniesienie tej krawędzi do chunku trasy panelu
//     przesunęłoby do admin-only 7 chunków: i18n-admin-analytics 20,6,
//     useDashboardData 5,6, AdminDashboard 4,5, ChartCard 4,3,
//     i18n-admin-dashboard 4,3, leadListSpec 0,4, biChart 0,4 - PUBLIC -40,0.
//     NIE ROBIĘ TEGO TU: `loader` jest tam celowo (zmierzone LCP /admin
//     7,54 s, uzasadnienie i test przypięty w pliku trasy), a przeniesienie
//     zmienia czas startu pulpitu - to decyzja właściciela panelu;
//   * `profile/CompanyPickerDialog` importuje `i18n-admin-extras` (18,7) -
//     świadomie, komentarz w pliku; symulacja: PUBLIC -18,7;
//   * `ImpersonationBanner` + `lib/admin/impersonation` w entry (3,9 kB źródeł).
// Pierwsza pozycja SAMA zamyka całą lukę PUBLIC tego wpisu z nawiązką.
//
// FORMUŁA (wpis XII: runner + przyrost host-do-hosta, sufit, +1 KB na granicę
// zaokrąglenia z wpisu IV; wydruk runnera „X,Y" czytam jako górną granicę
// X,Y5):
//   public   2878,55 + (2856,562 - 2859,604) = 2875,51 -> 2876 -> 2877
//   overall  4765,45 + (4747,374 - 4746,180) = 4766,64 -> 4767 -> 4768
//   chunk     286,15 + (284,670  - 286,074)  =  284,75  (próg 286 zostaje)
// Zapas po ratchecie ~1,5 KB na obu progach, czyli ostrzeżenie o zapasie
// świeci od razu - świadomie: gałąź PR #410 wciąż przyjmuje poprawki, i każda
// z nich ma się zmierzyć, a nie zmieścić w luzie. Pierwszy zielony log runnera
// rozstrzyga (wpis V) - w dół, jeśli pokaże mniej.
//
// BASELINE ODŚWIEŻONY W TYM COMMICIE z pomiaru hosta 46452fe88. Jedna znana
// rozbieżność host <-> runner: `spreadsheet.worker` 138,6 zamiast 157,1 -
// raport ruchów na runnerze pokaże ją jako +18,5 i to NIE jest wzrost (wyżej).
// Pierwszy zielony build runnera powinien przepisać baseline
// (`--update-baseline`), co tę pozycję wyzeruje.

// 2026-09-27 XXI  PR #414 (poprawki z przegladu funkcji organizatora, czesc 3).
//             Floor OVERALL 4768 -> 4772. PUBLIC, CHUNK, CSS i BOOT NIE RUSZONE
//             - mieszcza sie (runner 538c82a: public 2875,6 / 2877, chunk 284,8
//             / 286).
//
// POMIAR. Runner 538c82a (scalenie skanera offline i Wallet): overall 4768,4
// przy progu 4768 - przekroczenie o 0,4 KB. Host na pelnym drzewie PR-a
// (ca8fbac, po scaleniu lejka Ads, planu sali, klonu i mostu CRM):
// overall 4752,0, public 2858,2, chunk 285,0 - rozbieznosc host <-> runner to
// ta sama pozycja `spreadsheet.worker` (+18,5, `xlsx` 0.18.5 z npm na hoscie,
// wpis XX), wiec runner tego drzewa wyjdzie ok. 4770.
//
// SKAD, per chunk, host ca8fbac wzgledem baseline'u 46452fe88 (pozycje >= 0,3):
//   + 0,6  scanner                                  (kolejka, termin, pokolenia parowania)
//   + 0,6  admin.events_._eventId.ads-funnel        (parser kwot, ROAS, grupa `other`)
//   + 0,5  admin.events_._eventId.registration.invoices (wspolny kod lejka i eksportu)
//   + 0,3  events._slug_.register                   (atrybucja zamowienia pakietu)
//   + 0,3  index                                    (klucz listy prelegentow, przycinanie zgody)
//   +10,6 / -9,8  i18n-admin-event-agenda / -registration - przeniesienie slownika
//                 z `main` (nie ten PR), netto +0,8.
// Suma ruchow chunkow +3,0 KB - rozproszona po poprawkach, bez jednej pozycji,
// ktora dalo sie leniwie wyciac: przycinanie atrybucji przy cofnieciu zgody juz
// idzie dynamicznym importem, a reszta to logika na wlasnych trasach.
//
// FORMULA (wpis XX: runner + przyrost host-do-hosta, sufit, +1 KB na granice
// zaokraglenia):
//   overall  4765,45 (runner XX) + (4752,0 - 4747,374) = 4770,08 -> 4771 -> 4772
// Kontrola z drugiej strony: runner 538c82a 4768,45 + ruchy chunkow lejka,
// planu sali i klonu na hoscie (~+1,7) = 4770,2 - ta sama wartosc.
// Pierwszy zielony log runnera rozstrzyga (wpis V) - w dol, jesli pokaze mniej.

// 2026-10-04 XXII  PROCES ARKUSZY I PODGLĄD .DOCX BEZ MARTWEGO KODU. ŻADEN PRÓG
//             NIE RUSZONY - redukcja; bramka `overall` wraca pod 4772.
//
// STAN WYJŚCIOWY. Runner (main d466993): overall 4806,9 przy progu 4772
// (+34,9), public 2865,3 / 2877, boot 473,9 / 579. Raport ruchów wskazywał
// `spreadsheet.worker +157,1 (NOWY)` - to artefakt baseline'u b006c2e (pomiar
// bez procesu arkuszy), nie wzrost; sam proces jest ten sam co we wpisie XVIII.
// Host na tym samym drzewie (`xlsx` 0.18.5 z npm, wpis XX): overall 4809,9,
// public 2861,0, proces arkuszy 139,8.
//
// GDZIE BYŁ MARTWY KOD (pełny build `BUNDLE_INVENTORY=1` + mikrobuildy tym samym
// Vite/esbuild, które dają te same kilobajty co chunk z pełnego buildu):
//   * proces arkuszy: eksport wołał `XLSX.write`, który rozdziela po `bookType`
//     na KAŻDY pisarz SheetJS (numbers, ods, xlsb, BIFF2-8, xlml, csv, ...).
//     Wołamy wyłącznie xlsx. `XLSX.writeXLSX` (wejście SheetJS pod
//     tree-shaking) idzie tą samą ścieżką `write_zip_xlsx` - plik bajt w bajt
//     ten sam, test w `src/lib/files/__tests__/spreadsheetCore.test.ts`;
//   * chunk podglądu .docx (mammoth, PUBLICZNY - `DocumentViewerBody`):
//     `xmlbuilder` (zapis XML, osiągalny tylko z `embedStyleMap`) i tablica
//     encji HTML xmldom (tylko dla `text/html`, a mammoth parsuje wyłącznie XML).
//     Oba wycina `scripts/lib/officeParserTrim.ts` przekierowaniem zawężonym do
//     importera; założenia o źródłach pakietów i HTML z prawdziwego .docx
//     identyczny z nietkniętą biblioteką pilnują
//     `src/lib/ci/__tests__/officeParserTrim{,Build}.test.ts`.
//
// POMIAR NA HOŚCIE (pełny build, ta sama komenda co job `build` w CI):
//                         przed     po      różnica
//   spreadsheet.worker    139,8    121,5    -18,3
//   podgląd .docx         100,3     78,7    -21,6
//   public               2861,0   2820,8    -40,2
//   overall              4809,9   4769,5    -40,4   (próg 4772 - zielono)
// Boot, chunk wejściowy i CSS bez zmian (477,1 / 254,4 / 95,5).
//
// RZUT NA RUNNER (zasada z wpisu XX: delta host-do-hosta, nie mnożnik).
// Chunk .docx nie zależy od `xlsx`, więc -21,6 przenosi się 1:1. Proces arkuszy
// na 0.20.3 traci więcej niż na hoście: wpis XVIII mierzył tam 120,9 (sam
// odczyt) -> 157,1 (odczyt + `XLSX.write`), czyli pisarze kosztują 36,2, z czego
// zostaje sam pisarz xlsx (~10-12 KB). Widełki: -20,6 (proporcja hosta, wariant
// pesymistyczny) do -26,3. Runner: 4806,9 - 42,2..47,9 = 4759..4765 KB.
// PIERWSZY ZIELONY LOG RUNNERA ROZSTRZYGA (wpis V); progi i baseline zostają.
//
// ODRZUCONE, Z LICZBAMI (host), żeby następna osoba nie mierzyła od zera:
//   * build „mini" SheetJS (`xlsx.mini.min.js`): bez XLS/XLSB/SpreadsheetML,
//     a import danych wykresu przyjmuje `.xls` (`charts/importTable.ts`) -
//     zmiana zachowania, odpada bez względu na wagę;
//   * `parse_zip`/`parse_xlscfb` zamiast `XLSX.read` (-17,0 w procesie): gubi
//     „.xls", które są w środku HTML-em, XML 2003 albo CSV - zmiana zachowania;
//   * własny pisarz xlsx zamiast SheetJS (-7 netto): zmienia bajty eksportu;
//   * zwarta tablica `dingbat-to-unicode` (-8,4, ta sama treść w innym zapisie):
//     rezerwa na następny raz, dziś niepotrzebna;
//   * duplikat zip między procesem a `vendor-jszip`: nie istnieje - proces to
//     osobny build Rollupa, a jszip ciągnie mammoth (podgląd .docx/.pptx).

// 2026-10-05 XXIII  FALA 1 PROGRAMU PSI 85/95 (P1.0b, P1.1, P1.2, P1.3, P1.4,
//             P1.6, P1.7). ŻADEN PRÓG NIE RUSZONY. OVERALL zostaje czerwony
//             i ten wpis zapisuje, o ile i dlaczego fala go pogorszyła.
//
// POMIAR OBU STRON (ten sam host, ten sam `node_modules`,
// `BUNDLE_INVENTORY=1 bun run build:smoke`; ten plik i baseline bajt w bajt
// te same po obu stronach):
//                    W0 main ff719b9a6  W1 45eb5747c   różnica   próg
//   overall                 4784,6          4791,2       +6,6    4772 (oba ✗)
//   public                  2731,3          2842,3     +111,0    2877
//   admin-only              2053,3          1948,9     -104,4       -
//   chunk (entry)            254,3           254,5       +0,2     286
//   CSS / public CSS    95,1 / 80,9     95,3 / 81,1  +0,2 / +0,2 96 / 83
//   boot gz / raw     476,9 / 1568,9  477,1 / 1570,3 +0,2 / +1,4  579
// Przekroczenie OVERALL rośnie z 12,6 do 19,2 KB. Runnera nie mierzyłem; żaden
// ruch fali nie dotyka `xlsx` (wiadro `spreadsheet.worker` co do bajta to
// samo), więc delta host-do-hosta przenosi się 1:1 (wpis XX). Pomiar dotyczy
// 45eb5747c; późniejsze scalenie maina do gałęzi fali (61b6e7f43, PR #475)
// nie było mierzone tą bramką.
//
// SKĄD +6,6 KB (6781 B gzip liczone tą bramką, per wiadro, suma do bajta):
//   +3633  `gtagLoadPolicy-*` (NOWY, leniwy): polityka gtag P1.1 RAZEM
//          z prymitywami P0.3 (`whenQuiescent`, `postInteractionQueue`,
//          `firstInteraction`), które do tej fali nie miały konsumenta
//          w kliencie. Korzysta z nich też P1.3 (partner `consentInitScript`
//          importuje ten chunk statycznie), więc płacimy raz. Raporty pozycji
//          liczyły je dwa razy: P1.1 jako `gtagLoadPolicy` (3405 B gzip -9),
//          P1.3 jako `whenQuiescent` (3376 B).
//   +1140  `consentInitScript-*` (NOWY, leniwy), partner skryptu zgód (P1.3).
//   +1070  `ConsentBanner-*`: wspólna karta `ConsentShell` powłoki i banera
//          (P1.3).
//     +62  P1.3 drobne: `NewsletterPopup` +88, `useInFeedAds` +18,
//          `cacheBusting`/`liveBlogs` -44 (bufor `armCacheBusting`; moduł
//          zmienił tylko chunk-gospodarza, to nie jest nowy chunk 1,5 KB).
//    +624  P1.4 w chunkach leniwych: `sliderVariants` +470 (wraca do niego
//          `sliderSizes` z entry), `_`, `WidgetView`, `PostListView`,
//          `ContentRenderer`, `PostsSliderWidget`, chunk trasy `/`.
//    +213  chunk wejściowy, czyli CAŁY przyrost bootu (chunki `vendor-*`
//          mają te same hashe po obu stronach) - rozkład niżej.
//     +39  przetasowanie `experimentalMinChunkSize` i kaskada hashy
//          w pozostałych wiadrach (w tym `window` +65, patrz PUBLIC).
// P1.0b i P1.6 nie wnoszą nic: ich moduły nie występują w inwentarzu klienta.
// PR #473 z maina (`invitations.functions.ts`) zostawia stub klienta tej samej
// długości.
//
// PUBLIC +111,0 KB TO W 104,4 KB KSIĘGOWOŚĆ, NIE BAJTY. Pliki `icons-0..3`
// (105 779 B gzip = 103,3 KB) mają po obu stronach TE SAME hashe. Zmienił się
// tylko chunk, który je importuje. Leniwy loader ikon (`lazyNamedIcon.ts`,
// `iconChunkIndex.js`, `DynamicIconChunk.tsx`, ~1,9 kB przed minifikacją) jest
// mniejszy niż `experimentalMinChunkSize: 2048`, więc Rollup dokleja go do
// cudzego chunku. Na W0 trafił do `admin.settings-*`, który `isAdminRoot`
// uznaje po nazwie za korzeń /admin, więc ikony liczyły się jako admin-only.
// Na W1 trafił do `newsletter.confirm-*` (trasa publiczna). Ikony pobiera
// PUBLICZNY `DynamicIcon` z entry (`lazy(() => import("./DynamicIconChunk"))`,
// używany w `MegaPanelView`, `NotificationsBell`, `EventMenuTiles`,
// `KeyTakeaways`). Zaniżona przez przypadek sklejenia była więc liczba W0.
// Ruch pojawił się w P1.4, runda 9: `heroImage.ts` i `sliderSizes.ts` wyszły
// z entry i przestawiły decyzje sklejania. P1.1 i P1.7, mierzone na bazie bez
// P1.4, go nie mają. Ten sam mechanizm przerzucił z admin-only do PUBLIC
// `window-*` (1,1 KB: `semantic/window.ts` i `FormSelect` zamiast
// `AdminMetricTile`; importują go teraz `NewsletterForm`, `zatrudniamy`,
// `club.apply`). Bez obu przeklasyfikowań (106 902 B) PUBLIC rośnie o 6,6 KB,
// tyle co OVERALL; admin-only poza nimi -67 B.
// Do naprawy zostaje efekt uboczny: żeby narysować ikonę, publiczny
// `DynamicIcon` dociąga przez `React.lazy` chunk CUDZEJ trasy (na W0
// `admin.settings-*`, 1,3 KB; na W1 `newsletter.confirm-*`, 1,4 KB).
//
// CHUNK WEJŚCIOWY +213 B gzip / +1347 B raw. Rozkład z inwentarza (długość
// renderowana PRZED minifikacją, więc tylko proporcje, bo gzip się nie sumuje):
//   P1.3  +5661  `__root.tsx` +4307 (gniazdo powłoki, sklejka przejęcia,
//                bufor `armCacheBusting`), `ads/consent.ts` +1354;
//   P1.7  +4222  `sessionHint.ts` +1440 (NOWY), `useAuth.tsx` +1343,
//                `i18n.ts` +872, `router.tsx` +518, `supabase/client.ts` +49;
//   P1.4  -5366  `heroImage.ts` -5347 (już tylko na serwerze),
//                `sliderSizes.ts` -1615 (do `sliderVariants`), `aboveFold.tsx`
//                +1123, `BuilderRenderer.tsx` +548, reszta -75; do tego
//                `logoAlt.ts` +199 (heurystyka logo dopięta po scaleniu);
//   P1.1  -3290  `gtagLoadPolicy.ts` -3898 (do chunku leniwego),
//                `ConsentScriptInjector.tsx` +421, `ga4Client.ts` +187;
//   P1.2   +234  `Header.tsx` +528, `StyleSink.tsx` +209 (NOWY), pięć
//                komponentów stylu korzenia -503;
//   przetasowanie +462 (weszły m.in. `UnreadBadge`, `eventInvoiceEnums`,
//                `seatingJson`; wyszły `eventVideoHeader`, loader `sitemap`,
//                `logFilters`), ścieżki hashy i literały tras +117.
// Ruch `index` w raporcie ruchów (-17,9 -> -16,6, czyli +1,3 KB) to NIE entry.
// Wiadro sumuje wszystkie pliki `index-*`, a 1,15 KB z tego to NOWY mały chunk
// `index-*` z przetasowania (`search/fuzzy.ts`, `HomeErrorNotice`,
// `errorComponent` trasy `/`).
//
// CSS +244 B gzip (+234 B raw), w całości `styles-*.css`. Składa się z klas
// karty zgód P1.3 (`--cba`/`--cbb`/`--cbm`/`--cbt` zamiast arbitralnych
// `var(--cb-accent,...)`, wariant `html:not([data-consent-js])`) i reguł P1.2
// (statyczny szkielet sekcji strumieniowanej, `--sticky-header-h: 123px`, bez
// fade'u `.oi-fade-in`). Podziału gzipu na pozycje nie mierzyłem; raporty
// pozycji: P1.2 +18 B, P1.3 ok. +0,2 KB. ZAPAS CSS: 0,68 KB (0,71%).
//
// DLACZEGO BEZ ZMIANY PROGU. OVERALL był czerwony na W0 (12,6 KB ponad) bez
// udziału fali. Przyrost fali leży poza ścieżką bootu (boot +0,2 KB), a 3,6 KB
// z niego to prymitywy P0.3 z polityką gtag, czyli koszt pierwszego konsumenta
// infrastruktury fali 0, a nie nowa powierzchnia produktu. Plan programu (D10)
// zakłada, że plan nie pogarsza OVERALL. Fala 1 tego NIE spełnia (+6,6 KB),
// a ten wpis to zapisuje zamiast ukrywać: podniesienie progu o 19,2 KB
// schowałoby w jednej liczbie dryf maina i koszt fali. Próg OVERALL ustali
// P6.1 z pierwszego zielonego logu runnera (wpis V). Suma raportów pozycji
// (+11,1 KB, każda wobec własnej bazy) jest wyższa od pomiaru, bo prymitywy
// P0.3 liczyły się w P1.1 i w P1.3, a szum sklejania się nie sumuje.
//
// DLA FALI 2 (P2.1, właściciel `vite.config.ts` i `vite.smoke.config.ts`):
//   1. PRZYPNIJ LOADER IKON. W `manualChunks` OBU presetów, obok reguły
//      `vendor-sonner` (ta sama klasa problemu), zwróć stałą nazwę (np.
//      `icons-lazy`) dla `src/lib/icons/lazyNamedIcon.ts`,
//      `DynamicIconChunk.tsx` i `iconChunkIndex.js`. Ikony 0..3 zostają wtedy
//      w PUBLIC na stałe (tam, gdzie są pobierane), znika skok ±103 KB między
//      buildami, a publiczny `DynamicIcon` przestaje dociągać chunk cudzej
//      trasy.
//   2. ZMIERZ TO OSOBNYM COMMITEM, przed zmianą manifestu i zestawu bootu
//      (bramka P2.1 to „graf chunków nietknięty", a te zmiany i tak przestawią
//      sklejanie): A/B `check:bundle` W1 z przypięciem i bez, inwentarz
//      z dokładnością do modułu. Nazwany chunk kodu aplikacji już raz
//      PRZYCIĄGNĄŁ cudze moduły (notka 2026-07-25 przy `ADMIN_ROOT`: 19 -> 37
//      KB i statyczne importy z tras publicznych), więc `icons-lazy` ma
//      zawierać dokładnie te trzy moduły. Do tego `check:chunks`,
//      `check:entry-purity` i test `viteChunkParity`.
//   3. Ruchy fali 2 raportuj per moduł (inwentarz), nie tylko sumą. Sklejanie
//      daje do ±4,5 KB OVERALL przy różnicy jednego modułu (P1.4, IMPL-fix9),
//      a w tej bramce pozostałe wiadra złożyły się na +39 B.
//   4. Zapas CSS wynosi 0,68 KB, a nie ~3 KB, jak zakłada bramka P2.4. P2.4
//      i P2.6 (statyczne style -> klasy) mają go zmierzyć przed scaleniem.
//   P9.1 (C10: `experimentalMinChunkSize` 2048 -> 1) usuwa przyczynę ogólnie;
//   przypięcie z pkt 1 nie koliduje z tą zmianą. [Dopisek przy migracji na
//   Vite 8: Rolldown nie ma `experimentalMinChunkSize` i nie skleja małych
//   chunków, więc przyczyna znikła razem z Rollupem, a P9.1 jest bezprzedmiotowe.]
//
// 2026-10-08 XXIV  OVERALL WRACA POD 4772 CIĘCIAMI, BEZ ZMIANY PROGU. CSS i boot
//             też wróciły pod progi cięciami w tym samym PR (#484).
//
// STAN WYJŚCIOWY. Krok „Bundle size budget" jest czerwony na main od scalenia
// #476 (run 37441423321, f213e56); ostatni zielony: 824584d, run 37339137397.
// Log kroku jest w środku ~10 000 linii logu joba, więc odczytałem go osobnym
// przebiegiem na runnerze (sam install + build + ta bramka, ten sam
// `--frozen-lockfile`, Bun 1.2.23). main 2c5c2ee: overall 4801,6 ✗, css 97,1 ✗,
// public css 82,9, public 2858,2, boot 485,2.
//
// SKĄD +29 KB (host, ten sam `node_modules`, `BUNDLE_INVENTORY=1 bun run
// build` na trzech drzewach; suma wiader liczona tą bramką):
//   824584d (zielony)       4661,7
//   f213e56 (po #476)       4671,0   +9,3  fala 2 PSI: wyspy hydratacji
//                                          (`hydrationIsland.tsx` 20,9 kB przed
//                                          minifikacją), zestaw bootu; reszta to
//                                          przetasowanie sklejania
//   2c5c2ee + cięcia CSS    4691,0  +20,0  #477-#481 strumień klubu: chunk trasy
//                                          `club.$clubSlug.index` +16,3,
//                                          `i18n-club` +2,8, wzmianki +1,8
// W strumieniu klubu nie ma martwego kodu, a przenoszenie kodu do leniwych
// chunków nie zmienia OVERALL. Zmiana `experimentalMinChunkSize` zmierzona na
// tym drzewie: 1 -> +59,6 KB, 1024 -> +29,9, 1280 i 1536 -> chunk
// `admin.analytics` w domknięciu bootu - wszystkie odrzucone.
//
// CO ZAMIAST PROGU. Biblioteki, które niosły wielokrotnie więcej kodu niż
// zadanie, zastąpione odpowiednikami o tej samej semantyce (host, ta sama
// bramka; każde cięcie ma test równoważności z oryginałem):
//   4691,0  stan wyjściowy (po cięciach CSS i bootu)
//   -23,3   `lucide-shim.fa`: FaGlyph rysuje SVG z definicji ikony sam, bez
//           `@fortawesome/fontawesome-svg-core` (markup bajt w bajt ten sam)
//   -10,1   `icons-0..3`: porcje bez kluczy Reacta i z gołymi ścieżkami `d`,
//           węzeł odtwarza `unpackIconNode` (ten sam SVG dla 1703 ikon)
//   -36,9   chunk podglądu .docx: bluebird -> `vendor/mammothPromises.ts`,
//           tablica `dingbat-to-unicode` -> `vendor/dingbatToUnicode.ts`
//           (`scripts/lib/officeParserTrim.ts`; HTML i komunikaty identyczne
//           na wszystkich plikach .docx z testów mammoth)
//   4620,6  po cięciach (przetasowanie sklejania ±1 KB w sumie)
// Różnica host <-> runner jest stała (`xlsx` 0.20.3 tylko na runnerze:
// `spreadsheet.worker` 130,5 KB; runner 4800,3 przy hoście 4691,0), więc runner
// po cięciach to ~4729,9: ~42 KB pod progiem 4772. Progu nie obniżam w tym
// wpisie - zapas zostaje do decyzji właściciela (ratchet z logu runnera, jak
// w XX/XXI).
//
// 2026-10-09 XXV  SYSTEM WYKRESÓW 2026-10 (PR #488). Floory OVERALL 4772 -> 4786
//             i CSS 96 -> 98, DECYZJĄ ZAMAWIAJĄCEGO, z pomiarem obu drzew.
//             PUBLIC, CHUNK, PUBLIC CSS i BOOT nie ruszone - mieszczą się.
//
// POMIAR (ten sam host, `bun run build` + ta bramka; host ma już `xlsx` 0.20.3,
// `spreadsheet.worker` jest w obu drzewach, więc różnica z wpisu XXIV znika):
//   baza fe63feed (main po #486):  overall 4759,7  public 2808,9  css 95,8
//                                  public css 81,5  boot 503,3
//   gałąź po cięciach niżej:       overall 4784,1  public 2822,8  css 97,0
//                                  public css 82,8  boot 503,3
// Baza miała 12,3 KB zapasu OVERALL i 0,2 KB zapasu CSS - każda nowa
// powierzchnia czytelnika zapalała tę bramkę.
//
// SKŁAD PRZYROSTU (gzip per chunk, różnica drzew; reszta to przetasowanie
// sklejania małych modułów, które w sumie się znosi):
//   +7,3  ChartFrame - w 75% słownik `i18n-charts` (PL i EN w jednym module;
//         same nowe napisy +3,3 KB: tooltip, status, znaczenie, pochodzenie
//         liczb, wiarygodność źródła, okna „Jak czytać" i przypisu)
//   +4,7  Chart - pasmo optimum, linia celu, przygaszanie serii, suwak zakresu,
//         okno definicji punktu, etykiety przy końcu linii
//   +3,6  KpiTile + biChart (admin) - sparkline z pasmem i skala przedziału
//   +4,6  edytory (admin): blok CMS i panel buildera, pola odniesień i źródeł
//   +1,2  arkusz `styles` - nagłówek panelu, legenda-przełącznik, natywne okna,
//         siatka klucz-wartość tooltipa, container queries ramy
// `report:chunk-inventory` dla ChartFrame, Chart, KpiTile i biChart: wyłącznie
// moduły systemu wykresów, nic wciągniętego przypadkiem.
//
// CO PRÓBOWANO, ZANIM PRÓG RUSZYŁ:
//   * usunięte martwe klucze `charts.*` (sześć) i kontrolka „Wypełnienie
//     słupków", która po przejściu na pełne słupki nie zmieniała rysunku;
//   * deklaracje układu panelu na istniejących klasach Tailwind - zmierzone
//     -0,28 KB gzip CSS przy potrzebie 1,0 KB; odrzucone, bo przepisanie
//     znaczników nie schodziło pod próg;
//   * cięcie funkcji (okno powiększenia, suwak zakresu) - 3-5 KB JS przy luce
//     12,1 KB; odrzucone, bo zabiera to, o co zamawiający prosił.
//
// FORMUŁA JAK W XIX-XXI: pomiar hosta w górę do pełnego KB, +1 na granicę
// zaokrąglenia: overall 4784,1 -> 4785 -> 4786; css 97,0 -> 97 -> 98.
// ZASADA Z WPISU V OBOWIĄZUJE: krok bramki nie działa na PR-ach, więc pierwszy
// log runnera na main po scaleniu jest podstawą korekty w dół.

// 2026-10-10 XXVI  WYKRESY I MAPY DANYCH W BLOKACH I WIDGETACH (PR #489).
//             Floory OVERALL 4786 -> 4833 (korekta niżej: 4837) i PUBLIC CSS
//             83 -> 85, DECYZJĄ ZAMAWIAJĄCEGO („najpierw cięcia, potem
//             próg"), z pomiarem obu drzew. PUBLIC, CHUNK, CSS i BOOT nie
//             ruszone - mieszczą się.
//
// POMIAR (ten sam host, `bun run build` + ta bramka):
//   baza 940ef8b1 (main po #488):   overall 4782,8  public 2822,1  css 97,0
//                                   public css 82,8  boot 503,4  chunk 259,2
//   gałąź po cięciach niżej:        overall 4831,9  public 2833,9  css 97,5
//                                   public css 83,2  boot 503,2  chunk 259,0
//   gałąź scalona z main 86ccb3ed:  identycznie (main po #488 zmienił tylko
//                                   `bun.lock`)
//
// SKŁAD PRZYROSTU: admin-only +37,3, public +11,8 (suma = overall +49,1).
// Per chunk (gzip, różnica drzew):
//   +43,1 / -11,2  panel buildera (`EmptyContainerPickerBox`) / edytor bloków
//         (`PostBlockEditor`) - współdzielone moduły edytorów przeszły między
//         nimi; netto admin to wspólna siatka danych wykresu i mapy, podgląd
//         wklejenia z obrotem i kolumną krajów, import z listą problemów,
//         wybór koloru serii i serii wyróżnionej, wybór skali barw mapy
//         z podglądem legendy, dialog arkusza mapy, nakładki `chartEditor.*`
//         i `mapEditor.*`
//   +5,1  DataVizViews (czytelnik, chunk leniwy - tylko strony z wykresem albo
//         mapą): kartogram według specyfikacji - legenda klas, kreskowanie
//         braku danych, tooltip z faktami, obrys dwutonowy, dotyk, przypisy,
//         nakładka `chartsMap.*`
//   +1,6  ChartFrame po cięciu (z +6,6): teksty „Jak czytać" per rodzina,
//         klucz w pliku SVG, prop `exportable`
//   +1,2  Chart - paleta ról we wszystkich rodzajach, pełne wycinki, akcent
//   reszta public: adapter `widgetConfig` i przetasowanie małych modułów
//   +0,4  public css - tokeny ramp map (jasny, ciemny, druk), `map.css`,
//         zwolnienie typografii w formie przodka
// `spreadsheet.worker` jest w obu drzewach (+0,5 za regułę procentu i
// `cellNF`); boot bez zmian - nic z PR nie weszło na ścieżkę startową
// (szacunek wysokości sekcji trzyma KOPIE liczb silnika właśnie po to).
//
// CO WYCIĘTO, ZANIM PRÓG RUSZYŁ:
//   * eksport PNG/SVG (`exportImage`, `exportColor`) ładowany dynamicznie po
//     kliknięciu, nie w chunku ramy: public -2,5 KB;
//   * martwe klucze dawnych edytorów (`blocks.editors.chart.*` - 11,
//     `blocks.editors.dataMap.*` - 4, `dataImport.hintMap`);
//   * podział chunków edytora NIE obniża OVERALL (to suma wszystkich chunków),
//     więc nie był cięciem; cięcie funkcji (podgląd wklejenia, wybór skali
//     z podglądem) zabrałoby to, o co zamawiający prosił.
//
// FORMUŁA JAK W XIX-XXV: pomiar hosta w górę do pełnego KB, +1 na granicę
// zaokrąglenia: overall 4831,9 -> 4832 -> 4833; public css 83,2 -> 84 -> 85.
// ZASADA Z WPISU V OBOWIĄZUJE: pierwszy log runnera na main po scaleniu jest
// podstawą korekty w dół.
//
// KOREKTA PRZED SCALENIEM (2026-10-10, ten sam PR): OVERALL 4833 -> 4837.
// Po pomiarze wyżej weszły poprawki z przeglądu końcowego (23 usterki),
// z przeglądu Codex i parsera pól panelu, każda z testem, który przed nią
// oblewał, oraz zdjęcie `vendor-lucide` ze ścieżki startowej. Krok bramki
// nie działa na PR-ach, więc przekroczenia nie pokazało CI gałęzi. Pomiar
// trzech drzew na tym samym hoście (buildy deterministyczne):
//   bf37469a (commit wpisu):       overall 4832,0  public 2833,8  admin 1998,2
//                                  boot 503,2 (11 chunków); wyżej podane 4831,9
//   84c7bd59 (po przeglądach):     overall 4836,6  public 2835,0  admin 2001,6
//   + boot bez `vendor-lucide`:    overall 4836,0  public 2834,5  admin 2001,5
//                                  boot 484,9 (10 chunków)  chunk 259,0
// Poprawki z przeglądów: +4,6 (public +1,2, admin +3,4). Per chunk
// (`Bun.gzipSync`, bf37469a -> stan końcowy):
//   +2,9  panel buildera (`EmptyContainerPickerBox`): stan arkusza danych
//         (`chartGridState` - operacja jako jeden krok cofania, kolejność
//         i wyróżnienie serii), próbki koloru faktycznie rysowanego w danym
//         rodzaju (`chartColorSlots`), wybór skali mapy ze środkiem, import
//         i schowek (HTML z rozpoznaniem kodowania, etykiety, limity)
//   +0,2  DataVizViews (czytelnik, leniwy): środek skali rozbieżnej jako
//         granica klasy, jeden kierunek kreskowania
//   +0,8  szum gzip w ~800 chunkach o niezmienionych bajtach (hashe nazw
//         plików w importach), z tego +0,5 publicznych
// Zdjęcie `vendor-lucide` z bootu: -0,6 łącznie (przesunęły się tylko dwie
// ikony; ~30 chunków ma krótsze listy zależności). Cięcia brak z wyboru:
// przyrost kodu to naprawione usterki, reszta to szum.
//
// BOOT -18,4 KB (503,2 -> 484,9): `ClubHubAccessBadge` (atom klubów spoza
// tego PR) łączenie małych chunków wklejało do `index-*`, a jego ikony
// ciągnęły cały `vendor-lucide` (18,5 KB gzip) do bootu każdej strony
// (`check:entry-purity`, dług z bazy 940ef8b1). Mechanizm i lista:
// `ENTRY_MERGED_LUCIDE_IMPORTERS` w `scripts/lib/bootVendorSplit.ts` (oba
// usunięte przy migracji na Vite 8: podział boot/reszta liczy tag `$initial`
// Rolldowna, a sklejania małych chunków już nie ma). Floor
// `boot` (579) zostaje - korektę w dół robi pierwszy log runnera na main
// (zasada z wpisu V).
//
// FORMUŁA: overall 4836,0 -> 4836 -> 4837.

// 2026-10-10 XXVII  PLIKI MAPY STRONY W KOKPICIE SEO (PR #491).
//             Floor OVERALL 4837 -> 4849, DECYZJĄ ZAMAWIAJĄCEGO („wdróż pliki
//             do admin panel", zgłoszenie z raportem Search Console). PUBLIC,
//             CHUNK, CSS i BOOT nie ruszone - PR nie dotyka ani jednego
//             chunku osiągalnego z publicznego URL-a.
//
// BAZA BYŁA JUŻ CZERWONA. Pomiar na tym samym hoście (`bun run build` + ta
// bramka), dwa drzewa:
//   baza 15af507a (main po #490 i commitach edytora):  overall 4841,6
//                                                      admin   2000,0
//   gałąź d00bc893:                                    overall 4847,3
//                                                      admin   2006,1
// Baza przekraczała próg o 4,6 KB (dryf main po korekcie z XXVI, poza tym
// PR) - zero delta i tak dałoby czerwoną bramkę.
//
// SKŁAD PRZYROSTU PR: wyłącznie admin, +5,7 (`Bun.gzipSync` per chunk: +6,1).
//   +4,6  admin.seo.index: walidator plików mapy (`lib/seo/sitemapValidation`
//         - parser XML bez DOM, reguły schematu sitemaps.org i Google News,
//         numery wierszy jak w GSC) + tabela „Pliki mapy strony" w karcie
//         fundamentów (pobranie indeksu i każdego pliku, stan, wynik
//         walidacji, Otwórz / Pobierz, ponowne sprawdzenie)
//   +1,6  admin.seo: słownik PL/EN tabeli i komunikatów walidacji (nakładka
//         `adminSeoHub.*`)
// Serwerowa część PR (news-sitemap, shardy, indeks) nie trafia do klienta.
//
// CO WYCIĘTO: cztery martwe klucze dawnej reguły mapy
// (`foundationSitemapIndex|Urlset|Empty|Malformed`). Walidatora nie da się
// przenieść na serwer bez utraty sensu: karta ocenia PRAWDZIWĄ odpowiedź HTTP
// pliku publicznego (status, typ treści, ciało), a nie dokument złożony
// drugi raz po stronie serwera. Leniwy import nie obniża OVERALL (suma
// wszystkich chunków).
//
// FORMUŁA JAK W XIX-XXVI: overall 4847,3 -> 4848 -> 4849. ZASADA Z WPISU V
// OBOWIĄZUJE: pierwszy log runnera na main po scaleniu jest podstawą korekty
// w dół.

// 2026-10-11 XXVIII  MAPY W GOOGLE Z PANELU + NAPRAWA DOKUMENTÓW Z AUDYTU (PR #492).
//             Floor OVERALL 4849 -> 4855, DECYZJĄ ZAMAWIAJĄCEGO („utworzyć
//             i wdrożyć do admin panel w odpowiednie miejsca i wysłać do
//             google", „wszystkie inne dokumenty tak samo - jeśli są
//             niedziałające"). PUBLIC, CHUNK, CSS i BOOT nie ruszone - mieszczą
//             się w progach (public 2843,7 <= 2877, boot 487,1 <= 579).
//
// POMIAR NA TYM SAMYM HOŚCIE (`bun run build` + ta bramka), dwa drzewa:
//   baza 6506148d (main po #491):  overall 4847,5   public 2841,2   admin 2006,2
//   gałąź (ten wpis):              overall 4853,4   public 2843,7   admin 2009,7
// Runner był na head 67d10de1 ZIELONY przy hoście 4851,0 - runner mierzy tu
// o co najmniej 2 KB mniej niż host, więc floor z hosta ma zapas na runnerze.
//
// SKŁAD PRZYROSTU PR, +5,9 (`Bun.gzipSync` per chunk):
//   admin +3,5 - karta „Mapy witryn w Google" (Search Console):
//     +1,25 admin.seo.search-console: stan każdego pliku mapy w Google, pliki
//           z indeksu, „Prześlij mapę do Google" / „Prześlij ponownie" (admin)
//     +1,1  admin.seo: słownik PL/EN karty (nakładka `adminSeoHub.*`)
//     +0,7  useTenantPublicOrigin: hook wydzielony do własnego chunku przy
//           drugim konsumencie (wcześniej wtopiony w trasę)
//     +0,4  gsc.functions: zaślepki klienta dwóch funkcji serwerowych
//     -0,55 przetasowanie chunków panelu SEO (serp / socialNetworks / SerpPreview)
//   public +2,5 - dokumenty z audytu na produkcji:
//     +1,7  index (entry): `resolvePublicPath` - 301 z `/main` (strona główna
//           z ustawień czytania, wspólny `configuredHomepagePageId`) i 301
//           starych kanałów WordPressa; trasa `$.tsx` jest w grafie wejścia
//     +0,4  sitemap (netto po podziale na `keys`): mapa HTML bez sierot,
//           duplikatów, `/main` i tras z `noindex`, sekcja dokumentów prawnych,
//           reguły przekierowań najemcy z serwera (`getSiteMapRedirects`)
//     +0,1  przetasowanie (eventVideoHeader / sponsors)
// Serwerowa część PR (shardy XML, llms.txt, robots.txt, kanały RSS, arkusz
// XSL, przesyłanie mapy) nie trafia do klienta.
//
// CO WYCIĘTO / CZEGO NIE DA SIĘ PRZENIEŚĆ. Decyzji 301 z `/main` nie da się
// zostawić samemu serwerowi: loader `$.tsx` biegnie też przy nawigacji SPA,
// a link wewnętrzny na `/main` musi trafić na `/` bez drugiej kopii strony.
// Leniwy import nie obniża OVERALL (suma wszystkich chunków).
//
// FORMUŁA JAK W XIX-XXVII: overall 4853,4 -> 4854 -> 4855. ZASADA Z WPISU V
// OBOWIĄZUJE: pierwszy log runnera na main po scaleniu jest podstawą korekty
// w dół.

// 2026-10-12 XXIX  ZAKŁADKI MODUŁOWE WYDARZENIA: OKNA OSÓB I INSTYTUCJI,
//             PRZYKLEJONY PASEK ZAKŁADEK. Floory PUBLIC 2877 -> 2881,
//             OVERALL 4855 -> 4879, CSS 98 -> 100, DECYZJĄ ZAMAWIAJĄCEGO
//             („Trzeba będzie podnieść check:bundle (4859.1 KB vs 4855 KB
//             budget) before any changes, with CSS nearly maxed at 97.8/98 KB").
//             CHUNK, PUBLIC CSS i BOOT nie ruszone - mieszczą się w progach
//             (chunk 263,5 <= 286, public css 84,0 <= 85, boot 489,3 <= 579).
//
// BAZA BYŁA JUŻ CZERWONA. Pomiar na tym samym hoście (`bun run build` + ta
// bramka), dwa drzewa:
//   baza 85e0495d8:  overall 4859,1   public 2861,2   admin 1997,9   css 97,8
//   gałąź (ten wpis): overall 4877,8  public 2879,1   admin 1998,7   css 98,3
// Baza przekraczała OVERALL o 4,1 KB (dryf main po XXVIII, poza tym PR) - zero
// delta i tak dałoby czerwoną bramkę.
//
// SKŁAD PRZYROSTU PR, public +17,9 (gzip per chunk):
//   +5,9  EventDirectoryDialog (NOWY, leniwy): okno osoby i instytucji -
//         widoki, sekcje, stos „Wstecz", arkusz od dołu na telefonie
//   +4,3  EventDirectoryContext (NOWY): katalog `lib/events/eventDirectory`
//         (sklejanie prelegentów, obsady sesji, partnerów i uczestników po
//         tożsamości) + dostawca i wyzwalacze. Z tego ~1,0 to lista wstępnego
//         ładowania Vite dla leniwego okna (62 pliki zależności: akcje
//         networkingu, sieci społecznościowe, materiały prelegenta)
//   +1,3  EventAgendaSection: wyzwalacze osób i partnera sesji, odsłanianie
//         sesji z okna i z kotwicy, klawiatura zakładek dni
//   +1,1  events._slug.discussions: wiersze redakcyjne, autor jako przycisk
//   +1,0  EventSponsorsSection (+ nowy EventPartnersTab - ściana logotypów)
//   +1,0  EventOrgLogo + usePublicEventDirectory (wzbogacenie na sygnał)
//   +0,9  i18n-event-front: słownik `eventFront.directory.*` PL/EN
//   +0,4  EventTabsBar: pasek jednorzędowy, centrowanie bieżącej zakładki,
//         kółko myszy na komputerze
//   +0,2  EventModuleHero, +0,2 SpeakerProfileCard, -0,5 SpeakerProfileDialog
//   +1,9  przetasowanie chunków (`experimentalMinChunkSize`: m.in. entry
//         +4,4 przy zniknięciu `keys`, `IntentBulletList`, części
//         `web-stories._slug`) - żaden moduł PR nie trafił do entry
// admin +0,8: katalog okien w podglądzie studia (EventPreviewLiveModule).
// CSS +0,5: blok „ZAKŁADKI MODUŁOWE WYDARZENIA" w `src/styles.css` (nagłówek
// zakładki, okno, przyklejony pasek) i cztery nowe klasy narzędzi (295 B
// surowych: dwa przesunięcia od paska, `justify-center-safe`, `box-content`).
//
// CO WYCIĘTO: martwe klucze `attendees.profileLink`, `attendees.speakerSessions`
// i nieużywane `directory.speakersCount_*`, stała `EMPTY_EVENT_DIRECTORY`,
// martwa gałąź dokumentu w nagłówku „Mój profil" (kilkanaście wariantów
// `[&_p]:…`) i klasa `event-module-hero-title` bez reguły. Typografia
// dokumentu w nagłówku i geometria okna idą jednym blokiem arkusza zamiast
// wariantów narzędzi (`[&_h1]:!…`, `sm:data-[state=open]:…`), ruch okna przez
// zmienne `tw-animate-css` - pierwsza wersja kosztowała arkusz ~7 KB więcej.
// CZEGO NIE DA SIĘ PRZENIEŚĆ: okno jest już leniwe, a leniwy import nie obniża
// PUBLIC ani OVERALL (suma wszystkich chunków osiągalnych z publicznego URL-a).
//
// FORMUŁA JAK W XIX-XXVIII: public 2879,1 -> 2880 -> 2881; overall 4877,8 ->
// 4878 -> 4879; css 98,3 -> 99 -> 100. ZASADA Z WPISU V OBOWIĄZUJE: pierwszy
// log runnera na main po scaleniu jest podstawą korekty w dół.

const FROZEN_BUDGET_KB = {
  // Największy pojedynczy chunk gzip. Zmierzone 2026-08-18: 266,8 (EChartClient,
  // admin-only) - entry po cięciu ścieżki bootowania ma 253,2. Ratchet
  // 385 -> 280: próg schodzi za śladem (wpis 2026-08-18 w kronice).
  // Ratchet 280 -> 285 (wpis 2026-09-14 XIV): dziesięć publicznych dokumentów
  // prawnych; zmierzone 283,0 po dwóch redukcjach, main stał na 279,1 z zapasem
  // 0,9 KB. Przyczyna i pełny pomiar obu stron w kronice wyżej.
  // Ratchet 285 -> 286 (wpis 2026-09-18 XV): próg BYŁ JUŻ przekroczony na
  // bazie (main 79667b3: 285,5), a gałąź widgetu dokłada 0,2 KB w dwóch
  // literałach. Pomiar obu stron i powód rezygnacji z cięcia - w kronice wyżej.
  chunk: 286,
  // gzip JS osiągalny z publicznego URL-a. Zmierzone NA RUNNERZE 2026-08-30
  // (przebieg 2756, job `build`, `--frozen-lockfile`): 2710,8 przy 939 plikach.
  // Ratchet 2545 -> 2711 (wpis 2026-08-30 VI): dwa tygodnie funkcjonalności,
  // które weszły przy bramce NIEWYKONUJĄCEJ SIĘ ANI RAZU od 29.08. Host dał
  // tego dnia 2698,4, czyli o 12,4 KB MNIEJ - floor idzie z runnera (zasada
  // z wpisu V), plus ułamek na granicę zaokrąglenia (wpis IV).
  // Ratchet 2711 -> 2715 (wpis 2026-08-30 VII): scalenie PR #307 dołożyło
  // 3,5 KB słowników modułu Wydarzeń. Runner 2714,3; host na tym samym
  // drzewie 2701,7, czyli MIEŚCIŁ SIĘ w 2711 - czerwony był wyłącznie runner.
  // ── 2026-09-08: PUBLIC 2715 -> 2739, OVERALL 4351 -> 4406 ────────────────
  // TO JEST ZAPIS DŁUGU, KTÓRY JUŻ ISTNIAŁ, a nie zgoda na nowy wzrost.
  //
  // POMIAR (pełny build na tym hoście, DOMKNIĘTY - łącznie z etapem nitro;
  // drzewo po scaleniu `main` do gałęzi doku): public 2 727,9 KB,
  // overall 4 387,3 KB. Oba progi były przekroczone
  // JUŻ PRZED tą gałęzią - zmierzone osobnym pełnym buildem drzewa sprzed niej
  // (worktree na HEAD~1, ten sam host): public 2 759,0 KB, overall 4 418,0 KB.
  // Ta gałąź obniża więc OBIE sumy o ~33,5 KB, a mimo to nie schodzi pod stary
  // sufit - bo długu nie zrobiła.
  //
  // SKĄD SIĘ WZIĄŁ, per chunk, względem baseline'u 971400e (2026-09-06):
  //   + 66,4 KB  admin.events_._eventId.registration.tickets  (NOWY, admin)
  //   + 17,5 KB  invalidate                                    (NOWY)
  //   + 15,9 KB  admin.newsletter.popup                        (NOWY, admin)
  //   + 11,1 KB  WorkspaceDock                                 (NOWY) <- ta gałąź
  //   +  6,3 KB  vendor-radix-select                           (NOWY)
  //   +  5,6 KB  membership-registration                       (NOWY)
  //   +  5,4 KB  vendor-radix-menu                             (NOWY)
  //   -  5,9 KB  vendor-radix netto po rozbiciu na select/menu
  //   -  3,2 KB  index        -1,6 KB  messages
  // Baseline nie znał chunku `WorkspaceDock`, bo pomiar jest o dzień starszy
  // niż dok - dlatego raport ruchów przypisywał tej gałęzi dwie doby cudzej
  // pracy. `bundle-baseline.json` jest w tym commicie odświeżony, żeby
  // następny autor widział SWOJĄ deltę, a nie sumę wszystkiego od 06.09.
  //
  // WKŁAD TEJ GAŁĘZI, uczciwie: chunk `WorkspaceDock` to nowe 11,1 KB gzip
  // w sumie publicznej. W tym samym ruchu ten chunk stracił jednak 37,3 KB
  // (48,7 -> 11,4 KB gzip, `framer-motion`), a otwarcie skrzynki czatu 48,9 KB
  // (60,2 -> 11,3 KB) - liczby w kronice przy `publicCss`. Netto dla
  // czytelnika: mniej kodu na drodze do pierwszego malowania paska.
  //
  // FORMUŁA PROGU JAK W KRONICE (wpis VII): zmierzone na hoście + udokumentowana
  // rozbieżność host <-> runner (+0,466%), sufit do pełnego KB.
  //   public:  2 727,9 x 1,00466 = 2 740,6 -> 2739 przyjęte po pomiarze
  //            domkniętego buildu; zapas 11,1 KB (0,40%)
  //   overall: 4 387,3 x 1,00466 = 4 407,7 -> 4406 j.w.; zapas 18,7 KB (0,42%)
  // ZASTRZEŻENIE DO TYCH DWÓCH LICZB: sufit wypadł MINIMALNIE PONIŻEJ wyniku
  // formuły (2739 < 2740,6 i 4406 < 4407,7), bo progi postawiłem na pomiarze
  // z buildu, który jeszcze się domykał (2 725,5 / 4 384,9), a domknięty dał
  // o ~2,4 KB więcej. Zapas jest więc o ~1,6 KB ciaśniejszy niż formuła każe -
  // czyli bramka jest OSTROŻNIEJSZA, nie luźniejsza, i dlatego tych progów
  // NIE podnoszę powtórnie. Pierwszy zielony log runnera rozstrzyga (wpis V);
  // jeśli padnie na własnym szumie, właściwa korekta to 2741 / 4408.
  // Ostrzeżenie „ZAPAS BUDŻETU PONIŻEJ 2%" zapali się i tak - to ten sam koszt
  // maksymalnej czułości, który policzył wpis VII. ZASADA Z WPISU V
  // OBOWIĄZUJE: pierwszy zielony log runnera jest podstawą do korekty.
  //
  // CO ZOSTAJE DO ZROBIENIA I DLA KOGO: 66,4 KB w
  // `admin.events_._eventId.registration.tickets` i 15,9 KB w
  // `admin.newsletter.popup` to chunki ADMINOWE - nie liczą się do sumy
  // publicznej, ale liczą do `overall`. Największa pozycja publiczna to
  // `invalidate` (17,5 KB): warto sprawdzić, czy musi być statycznie osiągalna
  // z chunku publicznego. Tego NIE ruszam w tej gałęzi - to nie jej zakres,
  // a wpis ma dać następnej osobie punkt startu, nie zostawić ślepy próg.
  // Ratchet 2826 -> 2866 (wpis 2026-09-27 XIX): siedem funkcji organizatora
  // wydarzeń (+86,3 KB nowych powierzchni publicznych) plus scalenie maina
  // (+4,6). Host na tym drzewie 2851,131 po czterech redukcjach przyczyn;
  // 2851,131 x 1,00466 = 2864,42 -> 2865 -> +1 na granicę zaokrąglenia.
  // Ratchet 2866 -> 2877 (wpis 2026-09-27 XX): XIX liczył z hosta i nie pokrył
  // `xlsx` 0.20.3 runnera (+18,5 KB w publicznym procesie arkuszy). Runner
  // cfb11b263 2878,5 + delta hosta po redukcjach -3,04 = 2875,51 -> 2876 -> +1.
  // Ratchet 2877 -> 2881 (wpis 2026-10-12 XXIX): okna osób i instytucji na
  // zakładkach modułowych wydarzenia (+17,9), decyzją zamawiającego. Baza
  // 85e0495d8 2861,2; host 2879,1 -> 2880 -> +1.
  // Ratchet 2881 -> 2921 (2026-12-03, decyzją właściciela „podnieś budżet"):
  // public +50,7 od scalenia PR #549 - akceptacja regulaminu, moduł
  // przejrzystości instytucjonalnej, zgody i treści prawne. Pomiar obu drzew
  // i rozbicie per chunk przy `overall` niżej. Host 2919,7 -> 2920 -> +1.
  // Ratchet 2921 -> 2980 (2026-12-03, ten sam PR), decyzją właściciela z 2026-12-03 („bezpieczniej - podnieś jeszcze budżety"):
  // zapas zamiast formuły „sufit + 1". Host 2919,7, runner 2919,8 -> zapas
  // 60,2 KB (2,0%), czyli tuż nad progiem ostrzeżenia `HEADROOM_WARN_PCT`.
  // Koszt: wzrost do ~60 KB przejdzie bez czerwonej bramki - kronika
  // i raport ruchów nadal go pokażą.
  // Ratchet 2980 -> 2990 (2026-12-22, widoczność i blokady w module wydarzeń),
  // decyzją właściciela („Jeśli trzeba - podnieś limity"). Oba drzewa na tym
  // samym hoście: baza bf5adbff9 2975,4 (z 60,2 KB zapasu zostało 4,6, zjedzone
  // przed tą zmianą), gałąź 2982,2, czyli +6,8:
  //   +2,9  karta i słownik zgody na widoczność konta na listach wydarzenia
  //   +1,2  registrationState + registrationLabels: jedna reguła i jedne nazwy
  //         stanu zgłoszenia (netto po myEventsGrouping)
  //   +0,6  włączenie widoczności i odświeżenie list po blokadzie
  //   +2,1  drobne: giełda spotkań, słowniki, trasy, skrót w menu konta
  // Zdjęte wcześniej: powtórzone zdania zgody i nazwy stanów (-0,2; gzip i tak
  // składał powtórzenia w obrębie jednego chunku). Zapas 7,8 KB, runner mierzył
  // 2026-12-03 to samo co host (2919,8 i 2919,7).
  // Ratchet 2990 -> 3030 (2026-12-24, PR #569, moduł czatu), decyzją właściciela
  // („Tak podnieś"). Oba drzewa na tym samym hoście: baza ec7a1781 2981,9, gałąź
  // 3019,8, czyli +37,9. Per chunk (gzip, różnica drzew):
  //   +12,3 ChatWindow: album i wiele plików naraz, wyszukiwanie w rozmowie, lista
  //         mediów, kolory i pseudonimy, ruch dymków
  //   +7,2  wysyłka: attachments +2,7, outbox +1,5, stagedFiles +1,2 (kolejka
  //         bez sieci, pliki przeżywają zminimalizowanie), reszta drobne
  //   +7,2  zapytania do ekspertów: odmowa z powodem, lista, przycisk, licznik puli
  //   +2,9  słownik `i18n-chat` (PL i EN)
  //   +2,1  ConversationGate: powód odmowy pisania z serwera
  //   reszta: minimalizowanie, blokady, dock; wyszukiwanie osób zamienione
  //         (StartChatPane +3,8 i ContactSearch +1,8 za NewChatSearch -3,9)
  // Czat wczytuje się po otwarciu, więc boot rośnie o 1,1 KB (510,1 -> 511,2).
  // Zdjęte wcześniej: jednorazowe klasy (css 104,1 -> 104,0, próg bez zmian).
  // Zapas 10,2 KB. Po scaleniu z PR #567 (ten sam host, 2026-12-25): baza
  // 09b20e4d 2989,4, gałąź 3027,5, czyli nadal +38 KB, a zapas 2,5 KB.
  public: 3030,
  // gzip JS łącznie z kodem tylko adminowym. Zmierzone NA RUNNERZE 2026-08-19
  // (run 2397 i 2408, identycznie): 3892,0 przy 790 plikach.
  // Floor 3893, NIE 3892 - i to nie zapas, tylko granica zaokrąglenia.
  // Skrypt porównuje `total > MAX_TOTAL_KB` na surowej liczbie
  // zmiennoprzecinkowej, a w wydruku pokazuje `toFixed(1)`. Wydrukowane
  // „3892.0" znaczy więc „cokolwiek z [3892,00; 3892,05)", i przy florze 3892
  // bramka padła na `3892.0 KB > 3892 KB` - komunikat wyglądał jak sprzeczność
  // sam ze sobą. Floor stawiany z WYDRUKU musi więc być o 1 KB wyżej od
  // wydrukowanej wartości, albo trzeba czytać liczbę bez zaokrąglenia.
  // Ratchet 3893 -> 3894 (wpis 2026-08-20 V): pomiar hosta 3893,7 przy zdeterminizowanej
  // instalacji (--frozen-lockfile), plus 1 KB wyłącznie na granicę zaokrąglenia.
  // Ratchet 3894 -> 4302 (wpis 2026-08-30 VI): zmierzone NA RUNNERZE 4301,9
  // (przebieg 2756, job `build`), host 4295,0. Przyczyna rozpisana w kronice -
  // studio wydarzeń, sesje, skaner i słowniki, +407,9 KB od baseline'u z 15.08.
  // Ratchet 4302 -> 4306 (wpis 2026-08-30 VII): runner 4305,2 po scaleniu
  // PR #307 (941 plików zamiast 939); host na tym drzewie 4298,1.
  // Ratchet 4306 -> 4329 (wpis 2026-09-02 XII): host dziś 4320,6 przy 943
  // plikach, host na drzewie floora 4306 dawał 4298,1 (wpis VII) - przyrost
  // host-do-hosta +22,5 KB. Rzut na runnera: 4305,2 + 22,5 = 4327,7, sufit do
  // pełnego KB i +1 KB na granicę zaokrąglenia (mechanizm wyżej, floor 3893)
  // -> 4329. Przyczyna: nowa powierzchnia adminowa z PR #308-#320 (ads,
  // coupons, donations, gifting, membership, monetization) - admin-only
  // 1596,4 -> 1633,0, przy PUBLIC schodzącym 2701,7 -> 2687,6.
  // TA LICZBA JEST Z HOSTA, NIE Z RUNNERA, I CZEKA NA PRZEFLOOROWANIE
  // Z PIERWSZEGO ZIELONEGO LOGU RUNNERA (zasada z wpisu V) - jak `css` i `boot`.
  // Patrz wpis 2026-09-08 przy `public` - ten próg idzie tą samą formułą
  // i z tego samego pomiaru.
  // Ratchet 4572 -> 4729 (wpis 2026-09-27 XIX): funkcje organizatora +197,1 KB
  // (w tym 110,8 panelu studia), scalenie maina +7,7. Host na tym drzewie
  // 4705,304; 4705,304 x 1,00466 = 4727,23 -> 4728 -> +1 na granicę zaokrąglenia.
  // Ratchet 4729 -> 4768 (wpis 2026-09-27 XX): f5 kopiowanie edycji ~17 KB
  // panelu, #406 ~12 KB panelu, artefakt `xlsx` hosta z XIX (+18,5). Runner
  // cfb11b263 4765,4 + delta hosta +1,19 = 4766,64 -> 4767 -> +1.
  // Ratchet 4768 -> 4772 (wpis 2026-09-27 XXI): poprawki z przegladu PR #414
  // (skaner +0,6, lejek Ads +1,1, rejestracja +0,3, entry +0,3). Runner XX
  // 4765,45 + delta hosta +4,63 = 4770,08 -> 4771 -> +1.
  // Ratchet 4772 -> 4786 (wpis 2026-10-09 XXV): system wykresów 2026-10,
  // decyzją zamawiającego. Host 4784,1 przy bazie 4759,7 -> 4785 -> +1.
  // Ratchet 4786 -> 4833 (wpis 2026-10-10 XXVI): edytory danych wykresu
  // i mapy (admin +37,3) i kartogram według specyfikacji, decyzją
  // zamawiającego po cięciach. Host 4831,9 przy bazie 4782,8 -> 4832 -> +1.
  // Korekta 4833 -> 4837 (ten sam wpis): poprawki z przeglądów PR #489
  // +4,6 (panel buildera +2,9), boot bez `vendor-lucide` -0,6.
  // Host 4836,0 -> 4836 -> +1.
  // Ratchet 4837 -> 4849 (wpis 2026-10-10 XXVII): pliki mapy strony
  // w kokpicie SEO (admin +5,7), decyzją zamawiającego; baza 15af507a stała
  // już na 4841,6. Host 4847,3 -> 4848 -> +1.
  // Ratchet 4849 -> 4855 (wpis 2026-10-11 XXVIII): mapy w Google z panelu
  // (admin +3,5) i dokumenty naprawione po audycie produkcji (public +2,5),
  // decyzją zamawiającego. Baza 6506148d 4847,5; host 4853,4 -> 4854 -> +1.
  // Ratchet 4855 -> 4879 (wpis 2026-10-12 XXIX): okna osób i instytucji
  // i przyklejony pasek zakładek wydarzenia (public +17,9, admin +0,8),
  // decyzją zamawiającego; baza 85e0495d8 stała już na 4859,1.
  // Host 4877,8 -> 4878 -> +1.
  // Ratchet 4879 -> 4959 (2026-10-19, hub „Przychód i lejek”: I0 + S6 + S1),
  // decyzją zamawiającego D-08 (limity panelu podnoszone o zmierzony
  // przyrost; public, publicCss, chunk i boot zamrożone). Przyrost to kod
  // panelu admina ładowany leniwie: rejestr wskaźników i benchmarków BI,
  // objaśnienia i skale, powłoka huba, wyniesione organizmy paywalla,
  // cennika, członkostwa, newslettera i kuponów. Host 4957,3 -> 4958 -> +1.
  // Ratchet 4959 -> 4972 (2026-10-19, po scaleniu PR #520 do main, cb7a18df),
  // decyzją zamawiającego D-08: job `build` na main czerwony (4970,7 > 4959).
  // Przyrost +13,4 KB względem pomiaru 4957,3 z 35c22b7b to scalenie main
  // w a303246e (PR #525: bloki i widgety buildera, strzałki sliderów, kolor
  // płaski ramki; commit Lovable 77168bca/9f6173f2) - main mieścił się w
  // swoim progu 4879, przekracza dopiero suma z hubem; poprawki Codex
  // 8c8d3050 (kampanie kuponowe, zakładki rozliczeń) są pomijalne. public
  // 2772,5, chunk 257,5, publicCss 83,8 i boot 471,3 w zamrożonych progach.
  // Host 4970,7 -> 4971 -> +1.
  // Ratchet 4972 -> 4981 (2026-10-19, wycinek S4 huba „Przychód i lejek”:
  // CRM, automatyzacje i społeczność), decyzją zamawiającego D-08. Baza
  // e135b91a na tym hoście 4970,7 (public 2772,5, admin-only 2198,1), po S4
  // 4979,4: +8,7 KB, w całości kod panelu ładowany leniwie - edytor przepisów
  // (listy etapów, picker zespołu, walidacja, admin.workflows +3,1), wspólny
  // chunk mutacji leada `leadMutations` (+2,3), karta historii etapów
  // i zmiana cyklu życia (admin.crm.$id +1,5), filtry cyklu życia, segmentu,
  // tagów i właściciela (admin.crm.index +1,1), źródło zadania
  // (LeadTasksPanel +0,9). public 2772,1 (-0,4), chunk 257,9, css 99,7,
  // publicCss 83,8 i boot 471,6 w zamrożonych progach.
  // Host 4979,4 -> 4980 -> +1.
  // Korekta 4981 -> 4982 (ten sam wpis): poprawki pełnego vitest
  // (`crmLifecycleLabels` - etykiety cyklu życia z magazynu i18next) i nowe
  // hashe w nazwach importów ~1,2 KB po kilkanaście bajtów na chunk (public
  // 2773,0, czyli +0,5 względem bazy - wyłącznie entropia nazw, zero
  // modułów). Host na drzewie końcowym 4980,6 -> 4981 -> +1.
  // Ratchet 4982 -> 4991 (2026-10-19, wycinek S2 huba „Przychód i lejek”:
  // księga MRR, windykacja, przychód zrealizowany, anulowanie), decyzją
  // zamawiającego D-08. Baza 6ac07c60 (= drzewo końcowe S4) 4980,6, po S2
  // 4989,6: +9,0 KB, z tego +7,9 leniwy chunk `admin.billing` (KPI z RPC
  // huba: `finance/queries`, zaślepki klienta `finance.functions` z zod,
  // `ProvenanceNote`, słownik `i18n-admin-revenue-finance`), +0,8
  // `i18n-profile` (`profile.retentionFlow` - dialog anulowania), +0,5
  // wydzielony `RoleGateNotice`, +0,45 `profile.membership` (dialog
  // anulowania w karcie subskrypcji), +0,4 `profile.plan` (akcja wznowienia);
  // przetasowanie `period`/`window`/`DashboardPeriodTabs` -0,3. public
  // 2773,9 (+0,9: słownik i trasy profilu, leniwie), chunk 257,9, css 99,7,
  // publicCss 83,8 i boot 471,6 w zamrożonych progach.
  // Host 4989,6 -> 4990 -> +1.
  // Ratchet 4991 -> 4995 (2026-10-20, wycinek S3 huba „Przychód i lejek”:
  // lejek i paywall czytelnika), decyzją zamawiającego D-08. Baza f149a004
  // (= main po PR #527, kod = drzewo końcowe S2) 4989,6 / public 2773,9, po
  // S3 4994,0: +4,4 KB, w całości `public` (+4,6; admin-only -0,1):
  // paywall z ofertą per persona, powrotem po logowaniu i pomiarem (`_`
  // +1,6), leniwy moduł oferty i pomiaru `paywallOffer` (+1,2), wspólne
  // linki powrotu `paywallLinks` (+0,8), bramka klubu (+0,4), portal
  // logowania (+0,2), kasa (+0,1), wejście (+0,1: walidator `/login`
  // z `next`/`intent`/`plan`, nazwy GA4). Cel karty S3 (public <= +1,2) NIE
  // jest spełniony - odchylenie z rozbiciem w dzienniku wdrożenia (Z-S3-01);
  // statyczne importy w `paywallOffer` zdjęły już 1,4 KB chunków-fasad.
  // Progi public 2881, chunk 286 (258,1), css 100 (99,7), publicCss 85
  // (83,8) i boot 579 (471,8) bez zmian i zielone.
  // Host 4994,0 -> 4994 -> +1.
  // Korekta 4995 -> 4997 (ten sam wpis, 2026-10-20): przed wypchnięciem
  // `main` przesunął się o PR #528 (JoinUsForm, informacja zwrotna zapisu
  // newslettera) i potwierdzenie wdrożenia #527 - baza a39a10bf 4989,8 /
  // public 2774,4, S3 przebazowany na nią 4995,6 / public 2779,8. Moduły S3
  // bez zmian (rozbicie jak wyżej, ok. +4,7 KB); różnica względem pomiaru na
  // f149a004 to entropia nowych hashy w nazwach importów (kilka bajtów na
  // każdy z ~700 chunków). Pozostałe progi bez zmian i zielone (chunk 258,1,
  // css 99,7, publicCss 83,8, boot 471,8).
  // Host 4995,6 -> 4996 -> +1.
  // Ratchet 4997 -> 5003 (2026-10-20, krok I9a huba „Przychód i lejek”:
  // nawigacja i widoczność huba w panelu przed I9 - decyzja właściciela
  // „wszystko, co robimy, ma być w panelu admina”), decyzją zamawiającego
  // D-08. Baza 848cbf7e (= drzewo końcowe S3) 4995,6 / public 2779,8, po I9a
  // 5001,8: +6,2 KB, w całości admin-only (+6,8; public -0,7 - entropia
  // hashy). Rozbicie: leniwy stan „w przygotowaniu” zakładek
  // (`RevenueTabPreparing` +4,1: słownik PL/EN opisu, etapu i odnośników
  // jedenastu zakładek, dane `tabPreparing`), powłoka panelu z pozycjami huba
  // i skrótami ⌘K (`AdminShell` +0,9, `admin` +0,25 - napisy `admin.nav.*`),
  // `hubTabs` jako wspólny chunk nawigacji i huba (+0,8, -0,4 z
  // `admin.revenue`), słownik wskaźników S6 w zakładce Wskaźniki (leniwie,
  // +0,5), okno porzucenia w karcie kasy (`saveErrorToast` +0,5,
  // `admin.paywall` +0,3, wspólny chunk `limits` +0,4). Arkusze CSS bit
  // w bit te same (css 99,7, publicCss 83,8); chunk 258,0 i boot 471,8
  // w zamrożonych progach.
  // Host 5001,8 -> 5002 -> +1.
  // Ratchet 5003 -> 5005 (2026-10-20, I9b: decyzje właściciela huba
  // „Przychód i lejek”, część B - Z-S3-07 jedno okno porzucenia kasy
  // pokazane w karcie biletów wydarzenia), decyzją zamawiającego D-08.
  // Baza d7efcba5 (gałąź PR po częściach A i A2) 5003,0 / public 2778,0 -
  // stała dokładnie na progu; po części B 5003,2: +0,3 KB, w całości
  // admin-only (2225,0 -> 2225,3; public 2777,9 - entropia hashy).
  // Rozbicie: `EventStudioModuleSections` +190 B (molekuła
  // `EventTicketCheckoutWindowNote` i jej montaż w karcie biletów),
  // `i18n-admin-event-registration` +149 B (dwa napisy PL/EN), `limits`
  // +13 B (`effectiveCheckoutAbandonMinutes`); wpis `engagement_rate`
  // i `CRM_TAG_MAX` w granicach entropii hashy (783 chunki o |Δ| ≤ 20 B,
  // razem -79 B). Arkusze CSS bit w bit te same (css 99,7, publicCss 83,8);
  // chunk 257,9 i boot 471,6 w zamrożonych progach.
  // Host 5003,2 -> 5004 -> +1.
  // Ratchet 5005 -> 5023 (2026-10-20, I9c-X2: retencja danych huba
  // „Przychód i lejek”, Z-I9b-10 - polecenie właściciela „tak, zaproponuj
  // zgodnie z polskim i europejskim prawem oraz rynkowymi standardami”),
  // decyzją zamawiającego D-08. Baza 763ecda0 (gałąź PR po I9c-X1) 5002,9 /
  // public 2777,8; po X2 5021,2: +18,3 KB, w tym admin-only +17,4
  // (2225,2 -> 2242,6) i public +0,8 (entropia hashy: 1261 chunków
  // o |Δ| <= 20 B, razem +1,2 KB w obu koszykach; `app-initial` +55 B).
  // Rozbicie: NOWY leniwy chunk karty „Retencja danych” w
  // `/admin/settings/privacy` (`DataRetentionCard` +15,9: słownik PL/EN
  // dziewięciu kategorii z podstawą prawną, standardem i skutkiem upływu
  // okresu oraz okresów z innych modułów - ok. 8 KB; wiersz kategorii, lista
  // „do anonimizacji” z dialogiem przedłużenia, parsery odpowiedzi RPC,
  // stałe okresów, zapytania i mutatory), trasa ustawień prywatności
  // (`admin.settings.privacy` +0,6: leniwy import i `Suspense`, sekcyjny
  // `adminPageHead`), wspólne chunki wydzielone przez drugi import
  // (`SectionCard` +0,4, `lifecycle` +0,1; `FieldGroupRule` -0,2,
  // `admin` -0,2), klucze zapytań (`keys` +0,3). Arkusze CSS bit w bit te
  // same (css 99,7, publicCss 83,8); chunk 257,9 i boot 471,7 w zamrożonych
  // progach.
  // Host 5021,2 -> 5022 -> +1.
  // Ratchet 5023 -> 5182 (2026-10-22, wycinek S8 huba „Przychód i lejek”:
  // Ścieżki - lista, galeria, edytor kanwy, ustawienia silnika, wyniki,
  // karta leada), decyzją zamawiającego D-08. Baza 75133fe2 (gałąź PR #530)
  // 5020,6 / public 2778,3; po S8 z integracją 5180,9: +160,3 KB, w tym
  // admin-only +160,0 (2242,3 -> 2402,3) i public +0,3 (entropia hashy;
  // `app-initial` 257,9 bez zmian). Cały przyrost to NOWE leniwe chunki
  // panelu (29 chunków z nowymi modułami, 160,5 KB gz): edytor ścieżki
  // osiągalny wyłącznie z trasy edytora ok. 95 KB w 18 chunkach (leniwy
  // `JourneyEditor` 22,4 - kanwa, lista kroków, pasek i słownik kanwy;
  // `PredicateRow` ze słownikiem paneli 15,2; `JourneyStepSheet` z edytorem
  // maila i zakładkami wyników 12,7; słowniki publikacji 6,1 i edytora 3,6;
  // wyniki 4,7 + tabela maili 3,9; sesja szkicu 4,7; dialogi publikacji,
  // symulacji i panel testu 10,2; arkusze 4,9), wspólny chunk zakładki,
  // edytora i karty leada 22,4 (słowniki ścieżek S5 i listy, graf
  // i predykaty S5), zakładka Ścieżki 9,5 (lista, galeria, kreator,
  // ustawienia silnika), model kanwy i operacje 6,5, słownik wyników 6,2,
  // opisy kroków 3,5, układ i lista 3,3; karta „Ścieżki” w CRM 2,3
  // (leniwie, zakładka Analityka). Układ huba dostaje licznik aktywnych
  // ścieżek bez modułu opisów (liść `activeCount`, klient server fn listy
  // 1,9 + zapytania 0,8 - te same chunki co zakładka). Arkusz panelu +19 B
  // (css 99,77 / 100), publicCss 83,8, chunk 257,9 i boot 471,6
  // w zamrożonych progach.
  // Host 5180,9 -> 5181 -> +1.
  // Ratchet 5023 -> 5159 (2026-10-22, gałąź S7 przed scaleniem z S8 - próg
  // zastąpiony wpisem scalenia niżej; wycinek S7 huba „Przychód i lejek” -
  // dziesięć zakładek, diagnostyka 55 reguł z szybkimi naprawami, licznik
  // paska i ⌘K wskaźników), decyzją zamawiającego D-08. Baza 75133fe2
  // (gałąź PR po I9c, kopia `git archive`) 5020,6 / public 2778,3; po S7
  // z integracją 5157,5: +136,9 KB, w tym admin-only +135,7 (2242,3 ->
  // 2378,0) i public +1,1 (wspólny chunk `Paywall` wydzielony drugim
  // importem - symulator czytelnika `<Paywall preview>`; reszta to entropia
  // hashy). CAŁOŚĆ to leniwe chunki panelu. Rozbicie: wspólny chunk
  // zapytań diagnostyki z rejestrem 55 reguł i oceną (`queries` +24,1),
  // słowniki PL/EN diagnostyki (+22,3) i zakładek (+13,3), dziesięć zakładek
  // (`RevenueDiagnosticsTab` +5,9, `Access` +5,1, `Retention` +4,8, `Offer`
  // +4,4, `Community` +4,0, `Mrr` +4,0, `Metrics` +3,8, `Inputs` +3,6,
  // `Funnel` +3,4, Kokpit `admin.revenue.index` +3,5), naprawy
  // (`quickFixes` +4,7, `QuickFixDialog` +3,2, `DiagnosticCard` +2,6),
  // `SourceHeader` +4,4, `MrrBridgeCard` +2,6; wspólne chunki modułów
  // przegrupowane drugim importem (np. `i18n-admin-paywall-sync` +7,8,
  // `i18n-admin-membership` +6,2 przy `admin.billing` -6,9, `tierMutations`
  // -6,5, `saveErrorToast` -7,8). Integracja względem drzewa wykonawców
  // 5159,1: -1,6 KB (stan „w przygotowaniu” tylko dla Ścieżek -
  // `RevenueJourneysTab` -2,6; 43 skróty ⌘K wskaźników w powłoce
  // `AdminShell` +0,6; leniwa sonda licznika Diagnostyki: `admin.revenue`
  // +0,3 i nowy chunk `DiagnosticsBadgeProbe` +0,25 - rejestr reguł
  // zostaje w chunku zapytań, nie w układzie huba). Cel pakietu S7 „≤ +40
  // KB” przekroczony świadomie (Z-S7-11). Arkusze CSS: css 99,8 (+0,1;
  // zapas 0,2 KB), publicCss 83,8; chunk 258,0 i boot 471,7 w zamrożonych
  // progach; public 2779,4 / 2881.
  // Host 5157,5 -> 5158 -> +1.
  // Ratchet 5182 -> 5316 (2026-10-22, scalenie S7 po S8: gałąź S7
  // `hub/s7-zakladki-diagnostyka-c` scalona z gałęzią PR po S8 `df075ffc`),
  // decyzją zamawiającego D-08. Próg 5159 z wpisu S7 wyżej nie wszedł do PR -
  // zastępuje go ten łączny pomiar. Baza = gałąź PR po S8 5180,9 / public
  // 2778,6; po scaleniu 5314,3: +133,4 KB, w tym admin-only +132,7
  // (2402,3 -> 2535,0) i public +0,6 (wspólny chunk `Paywall` symulatora
  // czytelnika, reszta to entropia hashy). Rozbicie = przyrost S7 z wpisu
  // wyżej (+136,9 względem 75133fe2) minus stan „w przygotowaniu” usunięty
  // w całości po obu wycinkach (`RevenueTabPreparing` -3,7: molekuła,
  // słownik PL/EN i dane `tabPreparing`; Z-S7-17). Chunk układu huba
  // `admin.revenue` 4,2 -> 4,5 (oba liczniki paska: leniwa sonda Diagnostyki
  // + `DiagnosticsBadgeProbe` 0,25 i licznik aktywnych ścieżek S8),
  // wspólny chunk słowników ścieżek przemianowany drugim importem
  // (`MfaRequiredNotice` -22,0 / `i18n-admin-journeys-list` +22,1).
  // Arkusze: css 99,8 / 100 bez ratchetu, publicCss 83,8; chunk 258,0
  // i boot 471,7 w zamrożonych progach; public 2779,2 / 2881.
  // Host 5314,3 -> 5315 -> +1.
  // Ratchet 5316 -> 5334 (2026-10-22, wycinek: I9d-Y1 huba „Przychód
  // i lejek” - RODO, decyzje właściciela 2: retencja i anonimizacja
  // zgłoszeń do klubów, odczytów licznika, uczestników wydarzeń i wygaszanie
  // nieaktywnych subskrybentów newslettera), decyzją zamawiającego D-08.
  // Baza 70bdccbb (gałąź PR po S8 i S7, kopia `git archive`) 5314,3 / public
  // 2779,2; po I9d-Y1 z integracją 5332,2: +17,9 KB, w tym admin-only +14,1
  // (2535,0 -> 2549,1) i public +3,8. Rozbicie: wspólny leniwy chunk karty
  // retencji i edytora prośby (`sunsetCopyRules` +15,7: słownik PL/EN
  // czterech nowych kategorii, listy „do wygaszenia”, okna powodu i edytora,
  // stałe `newsletterSunset`, zapytania i mutatory wygaszania) przy
  // `DataRetentionCard` -6,6 (słownik przeszedł do chunku wspólnego) i
  // `dataRetentionQueries` -0,8; edytor treści prośby
  // (`NewsletterSunsetCopyEditor` +2,2, trasa `admin.newsletter.email-content`
  // +0,4), notka agregatu dobowego (`RetentionAggregateNote` +1,3), stałe
  // `dataRetention` +1,0, `maskEmail` (`model` +0,4). Public: NOWA trasa
  // „Chcę dalej otrzymywać” (`newsletter.keep` +2,5 - leniwy chunk strony ze
  // słownikiem PL/EN) i `app-initial` +0,3 (definicja trasy, `head()`
  // z dwuzdaniową nakładką `i18n-newsletter-keep-head`; integrator wyniósł
  // słownik strony z chunku startowego, gdzie dawał +1,6 KB na każdej
  // stronie czytelnika), reszta to entropia hashy (964 chunki o |Δ| < 150 B,
  // razem +1,7 KB w obu koszykach). Arkusze CSS bit w bit te same (css 99,8
  // / 100, publicCss 83,8 / 85); chunk 258,3 / 286, boot 472,1 / 579,
  // public 2783,0 / 2881 w zamrożonych progach.
  // Host 5332,2 -> 5333 -> +1.
  // Ratchet 5334 -> 5357 (2026-10-22, wycinek: I9d-Y2 huba „Przychód
  // i lejek” - RODO, decyzje właściciela 2: treść zgody na newsletter
  // z pomiarem otwarć i kliknięć, pomiar tylko za zgodą, „Poproś o zgodę na
  // pomiar”), decyzją zamawiającego D-08. Baza 7390ecf0 (gałąź PR po
  // I9d-Y1, kopia `git archive`, ten sam `node_modules`) 5332,2 / public
  // 2783,0; po I9d-Y2 z integracją 5355,3: +23,1 KB, w tym admin-only +16,0
  // (2549,1 -> 2565,1) i public +7,2 (2783,0 -> 2790,2). Rozbicie admin-only:
  // wspólny leniwy chunk panelu treści zgody `consentTextRules` +4,7
  // (słownik PL/EN panelu zgody i pomiaru, reguły pól), sekcja
  // `NewsletterMeasurementPanel` +3,6, edytor treści maila prośby
  // `NewsletterMeasurementCopyEditor` +1,8 i wspólne ciało edytorów próśb
  // `MailCopyEditorBody` +1,8 (wydzielone z edytora wygaszania Y1:
  // `NewsletterSunsetCopyEditor` -1,2, `sunsetCopyRules` -1,5, przecięcie
  // chunków przez Rolldown: `newsletterSunset` +1,1, `newsletterSunsetQueries`
  // +1,0), zapytania i mutatory `measurementQueries` +1,2, dymki
  // `i18n-admin-measurement-hint` +1,0 i `MeasurementConsentNote` +0,4,
  // trasy `admin.newsletter.overview` +0,7, `.campaigns._id` +0,2,
  // `.email-content` +0,2, rejestr wskaźników `metrics` +0,3. Public: NOWA
  // trasa linków pomiaru `newsletter.measurement` +3,1 (leniwy chunk strony
  // ze słownikiem PL/EN), liść `measurement` +0,5, `NewsletterConsentText`
  // +0,3, polityka komunikacji `communications` +0,9 i prywatności `privacy`
  // +0,3 (akapity o pomiarze - leniwe chunki dokumentów), `app-initial` +1,4
  // (moduł treści zgody `consentText` w domyślnych ustawieniach newslettera
  // hooka korzenia - jedno źródło zamiast dwóch literałów, definicja trasy
  // i dwuzdaniowa nakładka `i18n-newsletter-measurement-head`), formularze
  // +0,3, reszta to entropia hashy (1348 chunków o |Δ| < 150 B, razem
  // +1,1 KB w obu koszykach). Arkusze CSS bit w bit te same (css 99,8 /
  // 100, publicCss 83,8 / 85); chunk 259,8 / 286, boot 473,6 / 579, public
  // 2790,2 / 2881 w zamrożonych progach.
  // Host 5355,3 -> 5356 -> +1.
  //
  // Ratchet 5357 -> 5371 (2026-10-22, wycinek: I9 huba „Przychód i lejek” -
  // integracja i wydanie: odnośniki moduły → hub, harmonogram ścieżek
  // w panelu zdrowia, zgłoszenia 9.2, przewodnik po Ścieżkach), decyzją
  // zamawiającego D-08. Baza 2113569d (gałąź PR po I9d-Y2, kopia
  // `git archive`, ten sam `node_modules`) 5355,3 / public 2790,2; po I9
  // z integracją 5369,8: +14,5 KB, w tym admin-only +13,8 (2565,1 ->
  // 2578,9) i public +0,7 (2790,2 -> 2790,9). Rozbicie admin-only:
  // odnośniki moduły → hub (SPEC §2.7) - leniwa treść sygnału
  // `SignalChipBody` +1,6 i lekkie opakowanie `RevenueSignalChip` +0,6,
  // słownik `i18n-admin-revenue-links` +1,1, `EventJourneysSummary` +0,7,
  // `RevenueHubHint` +0,4, `RevenueHubLink` +0,3, `useRevenueHubTab` +0,2,
  // wspólny `RelatedModulesBar` we własnym chunku +0,5 (Cennik), trasy
  // modułów: CRM +1,8 (przypisanie zadań bez osoby, import CSV z raportem
  // wartości ponad limit), automatyzacje +0,3, Cennik +0,2, wydarzenia
  // +0,7, kluby +0,3; Skrzynka wysyłek z etykietami powodów +1,3; słownik
  // panelu harmonogramu z kartą silnika ścieżek (`i18n-admin-scheduler`
  // w chunku `HeartbeatDot`) +0,9 i trasa `admin.community.notifications`
  // +0,4; baner przerwanej szyny (`useDomainEventStream` wydzielony +0,5,
  // `useModuleRealtime` -0,2, `tableChannelHub` +0,2); `SourceHeader`
  // +0,5; powody rezygnacji `reasonLabel` +0,2; przewodnik po Ścieżkach
  // (Z-S8-01): kroki `tours` we własnym chunku +0,9, nakładka
  // `CoachmarkTour` wyjęta z chunku edytora treści (`EditorLangSwitch`
  // -1,7, nowy leniwy chunk +1,8). Public: słownik profilu organizacji
  // `i18n-membership` +0,2 (odmowa progu Zespół z drogą do Enterprise),
  // reszta to entropia hashy (1357 chunków o |Δ| < 150 B, razem +0,6 KB
  // w obu koszykach). Arkusze CSS bit w bit te same (css 99,8 / 100,
  // publicCss 83,8 / 85); chunk 259,8 / 286, boot 473,6 / 579, public
  // 2790,9 / 2881 w zamrożonych progach.
  // Host 5369,8 -> 5370 -> +1.
  //
  // Ratchet 5371 -> 5378 (2026-10-23, I9d-Y2b - osobne pole zgody na pomiar
  // otwarć i kliknięć (wariant (b)) i pomiar tylko po potwierdzeniu skrzynki
  // przez jej właściciela (D2), decyzje właściciela 2026-10-23), decyzją
  // zamawiającego D-08. Baza 28fb2299 (origin/main, baza PR; kopia
  // `git archive`, ten sam `node_modules`, ten sam host) 5369,2 / public
  // 2789,4 / admin-only 2579,8; po Y2b z integracją 5376,7: +7,5 KB, w tym
  // public +6,7 (2796,1) i admin-only +0,7 (2580,5). Rozbicie public: pole
  // pomiaru w siedmiu formularzach - atom `MeasurementConsentField` +0,46,
  // reguły wiersza NlDoc `nlDocMeasurement` +0,6, `NewsletterDocRenderer`
  // +0,2; treść osobnego pola pomiaru `measurementConsentText` +1,0
  // i sanitizer zgód `consentText` +1,3 (oba w leniwych chunkach - patrz
  // cięcie niżej); karta decyzji na stronie DOI ładowana leniwie
  // (`NewsletterConfirmMeasurementCard` +0,75, trasa `newsletter.confirm`
  // +0,3) z kontraktem trasy `confirmMeasurement` +0,46; słownik strony
  // pomiaru wydzielony do wspólnego chunku strony i karty DOI
  // (`i18n-newsletter-measurement` +2,8 przy `newsletter.measurement` -1,8,
  // netto +1,0 - sześć nowych kluczy PL/EN i wspólny panel decyzji);
  // polityka komunikacji `communications` +0,64 (akapity wariantu (b));
  // reszta to entropia hashy (869 chunków o |Δ| < 150 B, razem +0,6 KB).
  // Admin-only: słownik panelu zgody wydzielony z `consentTextRules`
  // (`i18n-admin-newsletter-measurement` +4,6 przy `consentTextRules` -4,5),
  // bez oznaczeń admina (`NewsletterMeasurementPanel` -0,25,
  // `measurementQueries` -0,23), etykieta deklaracji w oknie subskrybenta
  // (`admin.newsletter.subscribers` +0,3), dymki `i18n-admin-measurement-hint`
  // +0,4, opis double opt-in `admin.newsletter.overview` +0,15, podgląd pola
  // pomiaru w `NewsletterBuilder` +0,16. CIĘCIE PRZED RATCHETEM: hook korzenia
  // `useNewsletterSettings` czyta treść domyślną z liścia
  // `newsletterConsentCurrent` zamiast z `consentText` - przedtem do chunku
  // startowego wchodził cały sanitizer z treścią (a) i, przez jego import,
  // treść pola pomiaru (`app-initial` 260,7 -> 259,2, czyli -0,6 względem
  // bazy 259,8; boot 474,4 -> 473,0 przy bazie 473,6). Suma OVERALL się nie
  // zmienia (moduły przeszły do leniwych chunków), więc próg rośnie
  // o zmierzony przyrost. Arkusze CSS bit w bit te same (css 99,8 / 100,
  // publicCss 83,8 / 85); chunk 259,2 / 286, boot 473,0 / 579, public
  // 2796,1 / 2881 w zamrożonych progach.
  // Host 5376,7 -> 5377 -> +1.
  //
  // Ratchet 5378 -> 5380 (2026-10-23, I9d-Y2b - poprawki przeglądu R1 PR
  // 533), decyzją zamawiającego D-08. Baza 0dffc44d (gałąź PR przed R1;
  // kopia `git archive`, ten sam `node_modules`, ten sam host) 5377,4 /
  // public 2796,7 / admin-only 2580,7 - na tym hoście zapas bazy 0,6 KB
  // (host przeglądu mierzył tę samą bazę na 5378,2); po R1 z integracją
  // 5379,0 / public 2796,7 / admin-only 2582,3: +1,6 KB, w całości
  // admin-only, public bez zmian. Rozbicie (gzip per chunk): ostrzeżenia
  // klucza zastrzeżonego w builderze NlDoc (`NewsletterBuilder` +0,49 -
  // notka płótna PL/EN i komunikat przy kluczu, ui-r1-4); stan zgody na
  // pomiar w oknie subskrybenta (`admin.newsletter.subscribers` +0,38,
  // zaślepka funkcji serwerowej `newsletter-admin.functions` +0,05,
  // ui-r1-1); ostrzeżenie R1.24 w inspektorze buildera (`Builder` +0,38
  // - reguła `warning` pola schematu, `i18n-builder` +0,27 - napis PL/EN,
  // ui-r1-2); w chunkach publicznych fokus po decyzji i `refused`
  // (`i18n-newsletter-measurement` +0,17 - wspólny panel decyzji),
  // kontrakt sekretu skrzynki `m` (`confirmMeasurement` +0,11, karta DOI
  // +0,03, `newsletter.confirm` +0,02, `newsletter.measurement` +0,02),
  // zrównoważone entropią hashy (895 chunków o |Δ| < 150 B, razem -0,26).
  // Odzyskanie bez cofania poprawek przeglądu niemożliwe: przyrost to
  // wyłącznie kod i napisy poprawek R1, bez martwego kodu i bez nowych
  // zależności (`consentTextRules` i `measurementConsentText` miały już
  // własne chunki). Arkusze CSS bit w bit te same (css 99,8 / 100,
  // publicCss 83,8 / 85); chunk 259,2 / 286 (`app-initial` bez zmian),
  // boot 473,0 / 579, public 2796,7 / 2881 w zamrożonych progach.
  // Host 5379,0 -> 5379 -> +1.
  //
  // Ratchet 5380 -> 5386 (2026-10-26, naprawa czerwonego main), decyzją
  // zamawiającego D-08 („Będziemy musieli podwyższyć budżet"). MAIN BYŁ
  // CZERWONY od scalenia PR #535 (985dce27) - bramka jechała wtedy tylko na
  // main, więc PR jej nie widział. Pomiar na jednym hoście, ten sam
  // `node_modules`, trzy drzewa z `git archive`:
  //   18daa1a6 (ostatni zielony main): 5378,4 / public 2796,4 / admin 2582,0
  //   985dce27 (scalenie PR #535):     5383,1 / public 2800,7 / admin 2582,4
  //   df640011 (main, ten wpis):        5384,3 / public 2801,4 / admin 2582,9
  // PR #535 (kolumna tekstu wpisu, lead, shortcode'y) +4,7: `post-content`
  // +2,8, `_` (trasa wpisu) +1,4, `BlocksRenderer` +0,5, `PostBlockEditor`
  // +0,3 (admin), `app-initial` +0,2, przy -1,5 `animationRanges`. Commity
  // po nim (Lovable: etykieta zgody w formularzach newslettera; PR #536 i
  // #537) +1,2: nowy chunk `measurementConsentText` +1,1, reszta < 0,1 KB na
  // chunk. Odzyskanie bez cofania funkcji niemożliwe - to kod i style widoku
  // treści, bez martwego kodu i nowych zależności. Od tej zmiany bramka jedzie
  // także na PR-ach (ci.yml, job `build`), więc następny przyrost zapali się
  // przed scaleniem, nie na main. css 100,1 / 101, publicCss 84,1 / 85,
  // chunk 259,6 / 286, boot 473,4 / 579, public 2801,4 / 2881 w progach.
  // Host 5384,3 -> 5385 -> +1.
  //
  // Ratchet 5386 -> 5388 (2026-11-15, PR #542, pozycja A4 roadmapy ładowania -
  // naturalny rozmiar logo i obrazów jako atrybuty `width`/`height`), decyzją
  // właściciela z 2026-11-15 („Podnieś próg do 5 388 KB"). Pomiar na jednym
  // hoście, ten sam `node_modules`:
  //   d94ec1f3 (gałąź PR przed A4): 5383,9 / public 2801,4 / admin 2582,5
  //   e69fec57 (A4 z poprawkami):   5387,7 / public 2802,5 / admin 2585,2
  // Razem +3,8 KB: admin-only +2,7, public +1,1 (w tym `app-initial` +0,3:
  // pomocnik `intrinsicSize`, prop `intrinsicSize` w `OptimizedImage`, logo
  // pasków). Admin: nowy chunk `measureIntrinsicSize` +1,8 (pomiar pliku
  // i pytanie układu strony o proporcję; parser tekstu SVG z pierwszej wersji
  // poprawek ważył +2,2 i został usunięty), `Builder` +1,0 (pomiar trzymany
  // przez panel właściwości nad zakładkami, warunek „renderer użyje tej
  // wartości"), `ThemeOptionsPane` +0,4 (pomiar logo przy zapisie i przy
  // przywróceniu rewizji), `i18n-builder` < 0,1. Reszta to entropia hashy
  // i aliasów eksportu w kilkuset chunkach (każdy |Δ| < 0,03 KB).
  // Odzyskanie bez cofania funkcji niemożliwe: przyrost to kod pomiaru
  // i jego zabezpieczeń po dwóch rundach przeglądu, bez martwego kodu i bez
  // nowych zależności. Wcześniej ten sam PR oddał 2,8 KB u źródła (magazyn
  // `edgeTtlCache` poza bundlem przeglądarki, commit 361b6fe3).
  // UWAGA: wbrew dotychczasowej konwencji (zaokrąglenie w górę i +1 na
  // różnicę hostów) próg to zaokrąglenie BEZ dodatku - tak brzmiała decyzja.
  // Zapas na tym hoście 0,3 KB; jeśli runner CI zmierzy więcej niż 5388,
  // decyzja wraca do właściciela, próg nie rośnie sam. css 100,1 / 101,
  // publicCss 84,1 / 85, chunk 261,4 / 286, boot 475,2 / 579, public
  // 2802,5 / 2881 w zamrożonych progach.
  // Host 5387,7 -> 5388 -> +0.
  //
  // Ratchet 5388 -> 5431 (2026-11-19, PR #545), decyzją właściciela z
  // 2026-11-19 („Podnieś próg do 5431 KB"). MAIN CZERWONY od aktualizacji
  // zależności bota Lovable z 2026-11-18/19 (faa37710 ... 3b24c74f: Lucide
  // 0.577 -> 1.75, ProseMirror/tiptap, i18next, Radix w jednej kopii,
  // supabase-js 2.119, marked 18.2.1). Pomiar na jednym hoście, każde drzewo
  // z `git archive` i z WŁASNYM `bun install --frozen-lockfile`:
  //   37969c26 (ostatni zielony main, scalenie PR #544): 5384,9 / public
  //            2797,1 / admin-only 2587,8
  //   f08aa5e4 (PR #545 = main c5e9def3 + migracja i testy): 5429,3 / public
  //            2833,1 / admin-only 2596,1
  // Razem +44,4 KB (public +36,0, admin-only +8,3). Rozbicie (gzip -9 per
  // chunk, bez hashy): katalog ikon `icons-0..3` +23,2 (472 nowe ikony
  // Lucide 1.75: 1950 -> 2421 wpisów; generator już tnie klucze Reacta,
  // trzyma same `d` jako napisy i aliasy jako odwołania - duplikatów 866 B),
  // `vendor-lucide` +3,2, `vendor-lucide-boot` +2,5, `LucideIconPicker` +1,6,
  // `PostBlockEditor` +3,8 i `admin.posts._slug` +1,5 (ProseMirror/tiptap,
  // marked), `vendor-i18n` +2,1, `vendor-radix` +1,1 (+0,9 w `vendor-radix-*`),
  // `app-initial` +1,0, `vendor-supabase` +0,6. Odzyskanie bez usunięcia ikon
  // albo cofnięcia bibliotek niemożliwe - to dane i kod nowych wersji, bez
  // martwego kodu. css 100,1 / 101, publicCss 83,8 / 85, chunk 254,7 / 286,
  // boot 487,1 / 579, public 2833,1 / 2881 w zamrożonych progach.
  // Host 5429,3 -> 5430 -> +1 (różnica hostów, jak przed 2026-11-15).
  //
  // Ratchet 5431 -> 5486 (2026-11-23, PR #549), decyzją właściciela z
  // 2026-11-23 („podnieś budżet"). MAIN CZERWONY od 0a6b359e5 (2026-11-21):
  // runner zmierzył tam 5437,3 przy progu 5431, a do ebefefb5 (merge-base
  // PR #549) main urósł do 5472,6 (runner). Rozbicie main 0a6b359e5 ->
  // ebefefb5 (gzip per chunk z logu buildu runnera, bez hashy): `app-initial`
  // +13,9 (tagi reklamowe i analityki po załadowaniu strony, przycisk
  // ponownego otwarcia zgód, crossfade motywu), `i18n-admin-extras` +6,2,
  // `SeoEcosystemPanel` +5,1 (nowy), `privacy` +4,4 (polityka: piksele X/Meta/
  // LinkedIn, współadministrowanie, transfery), `registry` +4,3,
  // `platform-select` +1,9, `admin.settings.marketing` +1,8, `time-input`
  // +1,7, `cookies` +1,1, `terms` +0,8, `RestoreDefaultsButton` +0,7 (nowy),
  // `AdminShell` +0,6, reszta < 0,5 każdy; ubytki: `ConsentBanner` -4,7,
  // `config` -2,5, `admin.settings.seo` -2,0, `admin.settings.site-identity`
  // -1,7, `vendor-radix` -0,7. Razem +35,3 (runner).
  // PR #549 (RODO rekrutacji) na runnerze: 5472,6 -> 5482,6 (+10,0): `privacy`
  // +3,8 (klauzula art. 13 dla kandydatów PL/EN), `rekrutacja.zgoda` +3,4
  // (nowa strona decyzji kandydata ze słownikiem PL/EN), `admin.careers` +1,1,
  // `recruitmentConsent` +1,0 (treści kanoniczne zgód, poza chunkami
  // publicznych formularzy), `dataProcessing` +0,7, `admin.hiring` +0,5,
  // `recruitmentLayer` +0,3, `app-initial` +0,3, `catalog` +0,2,
  // `zatrudniamy` +0,2. W tym samym PR: rodzina `conversions` wyjęta ze
  // ścieżki bootowania (liść `adsConversion.ts`; check:entry-purity znów
  // zielone), schematy CAPI Meta/X jako `/* @__PURE__ */` (zodClientOrphans).
  // Odzyskanie bez cofania funkcji niemożliwe: to treść prawna, nowe
  // ekrany i kod pikseli z main, bez martwego kodu i nowych zależności.
  // Pomiar hosta po wszystkich zmianach PR: 5484,2 / public 2869,8 /
  // admin-only 2614,4. css 101,0 / 101, publicCss 84,4 / 85, boot 502,5 / 579,
  // public 2869,8 / 2881 w zamrożonych progach.
  // Host 5484,2 -> 5485 -> +1 (różnica hostów).
  //
  // Ratchet 5486 -> 5548 i PUBLIC 2881 -> 2921 (2026-12-03), decyzją
  // właściciela z 2026-12-03 („podnieś budżet - musimy to zamknąć"). MAIN
  // CZERWONY od scalenia PR #553 (998598ee3): runner na ac1d4e1fc i na głowie
  // PR #554 zmierzył public 2919,5-2919,8 / overall 5546,3-5546,6, a czerwony
  // job `build` blokował wdrożenie poprawki `record_post_view` (wpis 0436).
  // Pomiar na jednym hoście, każde drzewo z WŁASNYM `bun install
  // --frozen-lockfile` i pełnym `bun run build`:
  //   b6e47046b (scalenie PR #549, ostatni pomiar w progach): 5482,9 /
  //             public 2869,0 / admin-only 2614,0
  //   ce81a1135 (main 38b280076 + testy + PR #555, ten wpis): 5546,6 /
  //             public 2919,7 / admin-only 2626,9
  // Razem +63,7 KB (public +50,7, admin-only +12,9). Rozbicie (gzip per
  // chunk, `Bun.gzipSync`, nazwy bez hashy):
  //   akceptacja regulaminu i wersje dokumentów (c5903d475 ... e15e3a4e6):
  //     `terms` +6,7, `useLegalTerms` +3,6 (nowy), `LegalTermsGate` +2,1
  //     (nowy), `documentIndex` +1,2 (nowy), `TermsAcceptanceField` +0,8
  //     (nowy), `AuthFormBlocks` +0,3, `AuthPortal` +0,2, `LegalPage` -0,9;
  //     admin: `admin.versions` +2,5;
  //   przejrzystość instytucjonalna (387127deb ... d28b11d10): `finansowanie`
  //     +2,6, `raport-roczny` +1,8, `rada-programowa` +1,8, `przejrzystosc`
  //     +1,7, `TransparencyPageShell` +1,3, `zasady-wydawnicze` +0,7,
  //     `polityka-korekt` +0,6, `visibilityModel` +0,4, pozostałe pomocniki
  //     modułu +1,3 (wszystkie nowe), `queries` +1,8 (model historii zmian);
  //     admin: `admin.transparency` +8,3 (nowy);
  //   zgody i treści prawne (GA4, GTM, Plausible i TikTok wyłącznie po zgodzie,
  //     pełny rejestr cookies, zwrot biletu do 168 h): `privacy` +4,8,
  //     `registry` +2,9, `refunds` +2,6, `cookies` +2,0, `dataProcessing`
  //     +0,8, `conversions` +0,5, `rodo` +0,3, `ConsentBanner` +0,2;
  //   `app-initial` +5,0 (879,3 -> 895,8 KB surowo): leniwe zamontowanie
  //     `LegalTermsGate`, trasy modułu przejrzystości w drzewie tras, bramki
  //     zgody GA4 i TikTok;
  //   reszta: `subscriptions` +1,2, `profile.privacy` +0,4,
  //     `entityBodiesForEdit` +0,3 (PR #553), 1383 chunki o |Δ| < 0,1 KB
  //     razem +2,9.
  // Odzyskanie bez cofania funkcji niemożliwe w tym PR: to nowe ekrany,
  // treść prawna i kod bramek zgód z main, bez martwego kodu i bez nowych
  // zależności. Najtańsze kandydatury do cięcia dla następnej osoby:
  // `app-initial` (czy trasy przejrzystości i bramka regulaminu muszą być w
  // drzewie startowym) oraz słowniki `terms`/`privacy` ładowane w całości.
  // css 101,0 / 101, publicCss 84,4 / 85, chunk 275,1 / 286, boot 507,5 /
  // 579 w zamrożonych progach.
  // Host 5546,6 -> 5547 -> +1, public 2919,7 -> 2920 -> +1 (różnica hostów;
  // runner zmierzył 5546,6 / 2919,8 na tym samym kodzie).
  // Ratchet 5548 -> 5665 (2026-12-03, ten sam PR), decyzją właściciela z 2026-12-03 („bezpieczniej - podnieś jeszcze budżety"):
  // zapas zamiast formuły. Host i runner 5546,6 -> zapas 118,4 KB (2,1%),
  // nad progiem ostrzeżenia. Koszt jak przy `public` wyżej.
  // Ratchet 5665 -> 5680 (2026-12-24, PR #569), decyzją właściciela („Tak
  // podnieś"): moduł czatu, rozbicie przy `public` wyżej. Host: baza ec7a1781
  // 5628,1, gałąź 5668,5, czyli +40,4 (public +37,9, admin-only +2,5: zgłoszenia
  // wiadomości i termin przechowywania plików w panelu). Zapas 11,5 KB.
  // Po scaleniu z PR #567 (ten sam host, 2026-12-25): baza 09b20e4d 5648,5, gałąź
  // 5688,9 (+40,4 jak wyżej), czyli 8,9 KB nad progiem.
  // Ratchet 5680 -> 5700 (2026-12-25, PR #569), decyzją właściciela („Tak"):
  // czat nie urósł, zapas zużył PR #567. Zapas 11,1 KB.
  // Ratchet 5700 -> 5810 (2026-12-25, analiza treści), decyzją właściciela
  // („Wprowadź wszystkie rekomendacje" - w tym proponowane 5810 i css 105).
  // Baza c4b1f236 już nie mieściła się w progu: 5739,0. Analiza treści to
  // wyłącznie panel: silnik i teksty reguł PL/EN, ekran „Ocena i ruch", raport
  // Google. `public` bez zmian (3026,9).
  // Ratchet 5810 -> 5830 (2026-12-25, analiza treści), decyzją właściciela („Tak
  // podnieś"): gałąź zmierzona po całości 5820,3, czyli +81,3 nad bazą, z tego
  // 22,6 to ekran „Ocena i ruch" i sekcje edytora. Zapas 9,7 KB.
  // Ratchet 5830 -> 5880 (2026-12-25, analiza treści), decyzją właściciela
  // („Tak, podnieś"): przed tą częścią 5828,7, po niej 5871,0. Dochodzą mapa linków,
  // edycja zbiorcza z CSV, pola SEO wydarzeń i profili, ocena obok tekstu
  // i podpowiedzi AI. Prawie wszystko w panelu; spis modułów nie pokazał
  // kodu wczytywanego podwójnie. `public` 3027,4 przy progu 3030. Zapas 9,0 KB.
  overall: 5880,
  // gzip WSZYSTKICH wyemitowanych arkuszy stylów. Zdominowany przez arkusz
  // korzenia, który blokuje render na KAŻDYM URL-u (`rootHead.ts` wypisuje go
  // jako `<link rel=stylesheet>` i jako pierwszą wartość nagłówka `Link`).
  // Do 2026-09-01 nie mierzyła go ŻADNA bramka w repo: `walkJs()` zbierał
  // wyłącznie `.js` (wpis IX).
  // Zmierzone 2026-09-01 NA HOŚCIE (artefakt cloudflare'owy, 2 arkusze):
  // 80,96 KB gzip (82 903 B; styles 79,6 + BlocksRenderer 1,4).
  // Floor 82 = pomiar + 0,5% na rozbieżność host <-> runner (wpis VII: PUBLIC
  // host 2701,7 -> runner 2714,3, +0,466%) i sufit do pełnego KB. Zapas 1,04 KB
  // (1,27%), więc ostrzeżenie o zapasie poniżej 2% zapala się od razu.
  // TA LICZBA JEST Z HOSTA I CZEKA NA PRZEFLOOROWANIE Z PIERWSZEGO ZIELONEGO
  // LOGU RUNNERA (zasada z wpisu V) - CSS nie był mierzony na runnerze ANI RAZU.
  //
  // ── 2026-09-03: ZAPAS ZMIERZONY PONOWNIE I ROZSTRZYGNIĘCIE O CIĘCIU ───────
  //
  // ZAPAS JEST TRZY RAZY MNIEJSZY, NIŻ MÓWIŁ AUDYT WYDANIA 9. Tamten podawał
  // 2,8 KiB (3,4%). ZMIERZONE TĄ BRAMKĄ, jej własnym kompresorem
  // (`Bun.gzipSync`, `gzipKb()` niżej), na artefakcie z tego dnia:
  //   styles-*.css          572 185 B raw   79,8525 KiB gzip
  //   BlocksRenderer-*.css    5 321 B raw    1,3691 KiB gzip
  //   RAZEM                                 81,2217 KiB
  //   ZAPAS do floora 82                     0,7783 KiB = 0,95%
  //
  // SKĄD ROZBIEŻNOŚĆ Z AUDYTEM - i to jest pułapka warta zapisania: audyt
  // liczył `gzip -9`, a ta bramka używa `Bun.gzipSync` na POZIOMIE DOMYŚLNYM.
  // Zmierzona różnica na tych dwóch plikach to 1,6 KiB - czyli DWUKROTNOŚĆ
  // całego pozostałego zapasu. `gzip -9` NIE JEST więc przybliżeniem tej
  // liczby i nie wolno nim o tym floorze wnioskować.
  //
  // CZY DA SIĘ ZDJĄĆ Z ARKUSZA PUBLICZNEGO >= 25% GZIP PRZEZ WYCIĘCIE PANELU
  // I BUILDERA (punkt 5(b) z wydania 8, powtórzony jako A3 w wydaniu 9):
  // NIE DA SIĘ. Zmierzone WŁASNYM KOMPILATOREM TAILWINDA 4.2.4 (`compile()` +
  // `Scanner` z `@tailwindcss/oxide`, świeża instancja na każdy zbiór
  // kandydatów - `build()` jest kumulatywne i przy współdzielonej instancji
  // po cichu zwraca to samo wyjście):
  //
  //   ZBIÓR KANDYDATÓW              RAW        GZIP      UDZIAŁ
  //   wszystkie (69 427)            702 534    84 666    100%
  //   tylko publiczne (62 627)      628 360    77 975     92,1%
  //   ZERO kandydatów               206 032    34 117     40,3%  <- nieredukowalne
  //
  //   CIĘCIE z zawężenia `@source` (cały CSS admin-only poza arkusz):
  //     raw -10,56%   gzip -7,90%
  //
  // Czyli sufit tego cięcia to ~8% gzip, a cel 25% jest poza zasięgiem
  // trzykrotnie. Powód jest strukturalny: 40,3% arkusza to część
  // NIEREDUKOWALNA (preflight, blok `@theme`, ~8 800 wierszy CSS-a pisanego
  // ręcznie w `src/styles.css`), której żadne zawężenie źródeł nie dotyczy,
  // a utilities faktycznie WYŁĄCZNIE adminowe to tylko 6 800 kandydatów
  // z 69 427.
  //
  // USTALENIE, KTÓRE PRZEWRACA CAŁY POMYSŁ - `builder` NIE JEST POWIERZCHNIĄ
  // ADMINOWĄ. Pierwsze podejście liczyło `src/components/builder/**`
  // i `src/lib/builder/**` jako admin i dawało „-13%". To jest NIEPRAWDA:
  // `BuilderRenderer` jest importowany przez `components/Header.tsx:9`,
  // `components/Footer.tsx:4`, `components/content/ContentRenderer.tsx:20`
  // i `components/home/molecules/HomeBuilderContent.tsx:48` - czyli renderuje
  // się na KAŻDYM publicznym URL-u. Zawężenie `@source` po tych katalogach
  // zabrałoby arkuszowi publicznemu klasy NAGŁÓWKA I STOPKI. Z tego samego
  // powodu nie istnieje wariant „przenieś reguły `[data-builder-renderer]`":
  // ten atrybut ustawia PUBLICZNY renderer
  // (`components/builder/organisms/BuilderRenderer.tsx`).
  //
  // I DRUGI POWÓD, NIEZALEŻNY: ROZDZIELENIE ARKUSZA ZWIĘKSZA SUMĘ, a ten floor
  // mierzy SUMĘ WSZYSTKICH wyemitowanych arkuszy (`walkCss` niżej nie
  // rozróżnia ścieżek). Arkusz adminowy musi sam wnieść swoje utilities, więc
  // suma rośnie o kilka KiB i floor `css` zapaliłby się na CZERWONO - a jego
  // podniesienie jest w tym repozytorium zakazane. Cięcie „na arkuszu
  // publicznym" wymagałoby więc ROZDZIELENIA TEGO BUDŻETU na publiczny
  // i całkowity, czyli zmiany kontraktu bramki, a nie zmiany stylów.
  //
  // WNIOSEK DLA NASTĘPNEJ OSOBY: przy zapasie 0,95% pierwszą rzeczą do
  // zrobienia NIE jest split panelu (sufit ~8%, koszt: nowy arkusz
  // render-blocking na trasach panelu i wzrost sumy), a praca nad częścią
  // NIEREDUKOWALNĄ - 34 117 B gzip w `src/styles.css` pisanych ręcznie.
  // 2026-09-06: split public/admin CSS. The old 82 KiB total is not the
  // render-blocking cost of a public URL. Clean production build: 71.9 KiB
  // shared + 1.3 KiB public renderer + 12.6 KiB admin = 85.8 KiB total.
  // Separate gzip streams cost 4.5 KiB overall, while public CSS falls by
  // 8.1 KiB. Keep both costs gated and count every unknown stylesheet as public.
  // 2026-09-11: css 93 -> 96. PRZEFLOOROWANE ŚWIADOMIE, decyzją zamawiającego,
  // z pomiarem przyczyny - bo tego wymaga reguła na końcu tego pliku.
  //
  // PRZYCZYNA, ZMIERZONA NA JEDNEJ RZECZY: paleta wykresów urosła z dziesięciu
  // slotów do dwudziestu siedmiu, bo tyle kolorów marki zamówiono. Same
  // deklaracje `--chart-*` w `src/styles.css` idą z 373 linii / 2 425 B gzip
  // na 781 linii / 4 829 B gzip. Liczby są z policzenia tych linii osobno
  // (wyciętych wzorcem, nie na oko) i zgadzają się z pomiarem na artefakcie:
  // arkusz kliencki poszedł z 91,5 KB na 93,9 KB, czyli PRZEZ sufit 93 o 0,9.
  //
  // CO PRÓBOWANO, ZANIM PRÓG RUSZYŁ. Policzono trzy cięcia: usunięcie
  // duplikatu tokenów w bloku druku (225 B), zabranie palecie bazowej
  // wariantów bladego i gradientowego (1 126 B) oraz usunięcie tokenów
  // `-deep` równych `-edge` (92 B). RAZEM 1 432 B przy potrzebie 1 434 B na
  // `publicCss` - czyli komplet cięć ląduje DOKŁADNIE na progu, bez zapasu,
  // a dwa z nich zabierają funkcję, o którą zamawiający prosił. Zmierzone,
  // odrzucone i opisane tutaj, żeby następna osoba nie liczyła tego od nowa.
  //
  // CO TE 2 404 B KUPIŁY: dwadzieścia siedem rodzin odcienia zamiast dziesięciu,
  // każda z kompletem wyprowadzeń (wariant tekstowy, tusz, krycie pasma,
  // sześciostopniowa rampa wypełnienia) w obu motywach. Bez tokenów w arkuszu
  // numer slotu nie znaczy nic: `var(--chart-22)` bez definicji to czarne
  // wypełnienie albo niewidoczna kreska, po cichu.
  //
  // ZAPAS PO PODNIESIENIU: 2,1 KB (2,2%), czyli nad progiem ostrzeżenia.
  // NASTĘPNY WZROST MA SIĘ ZMIERZYĆ, NIE PRZEFLOOROWAĆ: część nieredukowalna
  // arkusza pisanego ręcznie jest wciąż największą pozycją i to ona jest
  // pierwszym miejscem do pracy.
  // 2026-10-09: css 96 -> 98 (wpis XXV), decyzją zamawiającego. Arkusz `styles`
  // +1,2 KB za panel, legendę, okna i tooltip systemu wykresów; baza 95,8,
  // gałąź 97,0 -> 97 -> +1. Zapas po podniesieniu 1,0 KB.
  // 2026-10-12: css 98 -> 100 (wpis XXIX), decyzją zamawiającego. +0,5 KB za
  // blok zakładek modułowych wydarzenia (nagłówek, okno, przyklejony pasek);
  // baza 97,8, gałąź 98,3 -> 99 -> +1.
  // 2026-10-24: css 100 -> 101 (PR #535, widok treści wpisu), decyzją zamawiającego.
  // +219 B gzip (`Bun.gzipSync`, suma 4 arkuszy): kolumna tekstu wpisu w `styles.css`
  // (tokeny `--fs-article`/`--lh-article`/`--article-measure`, rozmiar i interlinia na
  // kontenerze, miara, H2 - sekcja „Kolumna tekstu wpisu”). Odstępy akapitów poszły do
  // `ContentAreaStyle` (inline, już SSR), żeby nie obciążać arkusza; arkusz jest po
  // zmianie wspólnych selektorów, żeby gzip łapał powtórzenia. Baza 99,80 KB
  // (102 195 B), gałąź 100,01 KB (102 414 B) -> 101. Zapas po podniesieniu ~1,0 KB.
  // 2026-12-03: css 101 -> 104, decyzją właściciela z 2026-12-03 („bezpieczniej - podnieś jeszcze budżety").
  // Arkusze NIE urosły od scalenia PR #549 (b6e47046b i ta gałąź: 101,0), ale
  // zapas wynosił 0,0 KB - każdy nowy selektor zapalał bramkę. Zapas po
  // podniesieniu 3,0 KB (2,9%).
  // 2026-12-25: css 104 -> 105 (analiza treści), decyzją właściciela jak przy
  // `overall` wyżej. Baza c4b1f236 miała 104,4, czyli już ponad progiem.
  css: 105,
  // 2026-09-07: publicCss 74 -> 75. PRZEFLOOROWANE ŚWIADOMIE, z pomiarem
  // przyczyny i z rachunkiem wymiany - bo tego wymaga reguła na końcu tego
  // pliku, a nie dlatego, że próg „przeszkadzał".
  //
  // PRZYCZYNA, ZMIERZONA: warstwa ruchu paska przestrzeni roboczej
  // (`.wd-*` w `src/styles.css`) to 27 reguł, 3 322 B surowych,
  // 581 B GZIP. Liczba wzięta z artefaktu: `styles-*.css` waży 73 387 B
  // gzip z tymi regułami i 72 806 B bez nich (usunięte dopasowaniem nawiasów,
  // nie na oko). Publiczne CSS idzie z 73,7 KB na 74,3 KB, czyli PRZEZ
  // sufit 74 KB o 0,3 KB.
  //
  // CO TE 581 B KUPIŁY. Ta warstwa zastąpiła `framer-motion`, który był
  // wciągany WYŁĄCZNIE przez pasek doku. Pomiar na dwóch pełnych buildach
  // tego samego hosta (drzewo przed zmianą w osobnym worktree i drzewo po):
  //   * chunk `WorkspaceDock` - ten, który blokuje PIERWSZE malowanie paska
  //     u każdego zalogowanego członka: 48,7 KB gzip -> 11,4 KB gzip
  //     (-37,3 KB, -76,5%);
  //   * otwarcie skrzynki czatu, koszt KRAŃCOWY ponad to, co pasek już ma:
  //     60,2 KB gzip / 18 plików -> 11,3 KB gzip / 9 plików (-48,9 KB,
  //     -81,2%) - okno rozmowy i dialog grupy przestały być importowane
  //     statycznie;
  //   * suma publiczna 2 759,0 KB -> 2 725,2 KB, suma całkowita
  //     4 418,0 KB -> 4 384,6 KB (obie o ~33,5 KB NIŻEJ).
  //
  // Czyli 581 B arkusza za 37 275 B skryptu na drodze krytycznej: wymiana
  // 1:64. Trzymanie sufitu CSS przy jednoczesnym spadku sumy JS o 33,5 KB
  // byłoby pilnowaniem złej liczby.
  //
  // CZEGO TU NIE MA, powiedziane wprost: sumy `public` i `overall` są nad
  // budżetem I BYŁY NAD NIM PRZED TĄ ZMIANĄ (2 759,0 / 4 418,0 zmierzone na
  // drzewie sprzed niej, przy progach 2 715 / 4 351). To dług, który narósł
  // między pomiarem baseline'u (971400e, 2026-09-06) a dziś - `baseline.json`
  // nie zna nawet chunku `WorkspaceDock`. Tych dwóch progów ŚWIADOMIE NIE
  // RUSZAM: nie są moje, a podniesienie ich przykryłoby czyjąś regresję.
  // Następna osoba ma tu liczby, od których może zacząć.
  // 2026-09-11: publicCss 80 -> 83. Ta sama przyczyna i ten sam rachunek co
  // przy `css` wyżej - paleta wykresów z dziesięciu slotów na dwadzieścia
  // siedem - tylko mierzona na arkuszu render-blocking: 79,0 KB -> 81,4 KB,
  // czyli przez sufit 80 o 1,4 KB. Tokeny wykresu są w arkuszu WSPÓLNYM, bo
  // silnik rysuje i na trasach publicznych, więc tego kosztu nie da się
  // przenieść do arkusza panelu. Zapas po podniesieniu: 1,6 KB (1,9%).
  // 2026-10-10: publicCss 83 -> 85 (wpis XXVI), decyzją zamawiającego.
  // +0,4 KB: tokeny ramp map w trzech motywach, `map.css`, zwolnienie
  // typografii wykresu; baza 82,8, gałąź 83,2 -> 84 -> +1.
  // 2026-12-03: publicCss 85 -> 87, decyzją właściciela z 2026-12-03 („bezpieczniej - podnieś jeszcze budżety").
  // Bez wzrostu od PR #549 (84,4 na obu drzewach); zapas 0,6 KB (0,7%) ->
  // 2,6 KB (3,0%).
  publicCss: 87,
  // gzip STATYCZNEGO DOMKNIĘCIA ŚCIEŻKI BOOTOWANIA: chunki wstrzykiwane przez
  // SSR jako `<script type="module">` plus wszystko, co z nich osiągalne
  // KRAWĘDZIĄ STATYCZNĄ (`import()` krawędzią inicjalizacyjną nie jest). Ten sam
  // zbiór, który liczy `check:entry-purity` - tam mierzy się PRZYCZYNĘ
  // (krawędź), tu wagę (wpis X).
  // Zmierzone 2026-09-01 NA HOŚCIE: 9 chunków, 573,17 KB gzip / 1944,3 KB
  // surowych (entry 270,5 + osiem vendorów).
  // Kronika mierzyła tę liczbę RĘCZNIE 18.08 (~554 KB) i nigdy jej nie
  // bramkowała; +19 KB dryfu w dwa tygodnie to koszt braku progu.
  // PRZEFLOOROWANE 577 -> 579 W TYM SAMYM DNIU, i to jest przyznanie się do
  // błędu metody, nie ratchet za wzrostem: pomiar 573,17 KB został wzięty
  // w TRAKCIE zmiany, przed wejściem sondy bootu (`bootProbeScript`), modułu
  // `hydrateBudget`, `useNowMs`, `appReady`, `localeChunks` i trzech nowych
  // modułów zapytań buildera w rejestrze prefetchu. Na DOMKNIĘTYM drzewie
  // artefakt daje 575,3 KB, więc floor 577 miał 1,7 KB (0,29%) zapasu - mniej
  // niż udokumentowana rozbieżność host <-> runner (+0,466%, wpis VII), czyli
  // bramka zapaliłaby się na runnerze na własnym szumie, nie na regresji.
  // Floor 579 = 575,3 + 0,5% (578,2) i sufit do pełnego KB; zapas 3,7 KB
  // (0,64%). TA LICZBA JEST Z HOSTA I CZEKA NA PRZEFLOOROWANIE Z RUNNERA
  // (wpis V) - w dół, jeśli runner pokaże mniej.
  boot: 579,
} as const;

/** GitHub Actions ustawia CI=true; honorujemy też generyczne CI innych runnerów. */
const IN_CI = process.env["CI"] === "true" || process.env["CI"] === "1";

function budget(name: keyof typeof FROZEN_BUDGET_KB, envVar: string): number {
  const frozen = FROZEN_BUDGET_KB[name];
  const override = process.env[envVar];
  if (!override) return frozen;
  if (IN_CI) {
    console.warn(
      `! ${envVar}=${override} ZIGNOROWANE - w CI obowiązuje próg zamrożony (${frozen} KB).`,
    );
    return frozen;
  }
  const parsed = Number(override);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    console.error(`✗ ${envVar}="${override}" nie jest dodatnią liczbą.`);
    process.exit(1);
  }
  console.warn(`! Lokalne nadpisanie: ${envVar}=${parsed} KB (próg zamrożony: ${frozen} KB).`);
  return parsed;
}

const MAX_CHUNK_KB = budget("chunk", "MAX_CHUNK_KB");
const MAX_PUBLIC_KB = budget("public", "MAX_PUBLIC_KB");
const MAX_TOTAL_KB = budget("overall", "MAX_TOTAL_KB");
const MAX_CSS_KB = budget("css", "MAX_CSS_KB");
const MAX_PUBLIC_CSS_KB = budget("publicCss", "MAX_PUBLIC_CSS_KB");
const MAX_BOOT_KB = budget("boot", "MAX_BOOT_KB");

/**
 * ODSETEK ZAPASU, PONIŻEJ KTÓREGO BRAMKA KRZYCZY, CHOĆ JESZCZE PRZECHODZI.
 *
 * PO CO. Kronika wyżej to trzy wpisy (08-01, 08-03, 08-12) o tej samej awarii:
 * bramka zapala się na przypadkowym commicie, autor nie zna przyczyny, więc
 * podnosi próg - i od tej chwili nie łapie już nic. Wspólny mechanizm nie jest
 * po stronie progu, jest po stronie MOMENTU: nikt nie widzi, że zapas skończył
 * się dwa tygodnie wcześniej. 2026-08-13 największy chunk miał 1,7 KB luzu
 * (0,33%) i żaden przebieg CI o tym nie powiedział, bo bramka była zielona.
 *
 * Ostrzeżenie nie blokuje merge'a. Ma jedną rolę: sprawić, żeby wyczerpanie
 * zapasu było widoczne u AUTORA WZROSTU, a nie u kolejnej osoby.
 */
const HEADROOM_WARN_PCT = 2;

/**
 * Baseline rozmiarów per chunk (`reports/bundle-baseline.json`).
 *
 * Bramka bez niego mówi ILE, nigdy PRZEZ CO - i właśnie dlatego kolejne
 * re-floory szły bez diagnozy. Z baseline'em skrypt sam nazywa chunki, które
 * urosły najbardziej, więc pierwsza informacja po czerwonej bramce to nie
 * „514 > 513", a „index +14,2 KB, Builder +3,1 KB".
 *
 * KLUCZEM JEST NAZWA BEZ HASHA. `index-HSMM7HnQ.js` i `index-CVfAOQee.js` to ten
 * sam chunk w dwóch buildach; porównanie po pełnej nazwie nie dałoby ani jednej
 * pary. Baseline aktualizuje się JAWNIE (`--update-baseline`) i jedzie w commicie,
 * dokładnie jak progi: żeby zmiana przeszła przez review razem z przyczyną.
 */
const BASELINE_PATH = "reports/bundle-baseline.json";

/**
 * WERSJA KONWENCJI NAZW WIADER. 2026-09-01 (wpis XI) `stableChunkName()`
 * przestał zjadać członki opisowe nazw, więc 124 z 946 plików trafia do INNEGO
 * wiadra niż w baseline'ie z 15.08. Porównanie nowych kluczy ze starym plikiem
 * daje szum zamiast diagnozy (sprawdzone: osiem z dwunastu wierszy to `(NOWY)`
 * po samym przemianowaniu), więc baseline nosi numer konwencji, a `movers()`
 * czyta plik bez numeru przez `legacyChunkName()`.
 *
 * KONWENCJA 3 (Vite 8 / Rolldown). `stableChunkName()` bez zmian, ale inaczej
 * nazywa bundler: chunk, którego fasadą jest `.../<katalog>/index.<ext>`, dostaje
 * nazwę KATALOGU (`routes`, `observability`, `dist`) zamiast `index`, a małe
 * chunki nie są już sklejane. Baseline z epoki Rollupa (2) porównujemy tymi
 * samymi kluczami, ale z adnotacją, że ruchy mieszają przemianowania z bajtami.
 * Baseline zapisany `--update-baseline` na zielonym runnerze dostaje numer 3
 * i adnotacja znika.
 */
const BUCKET_CONVENTION = 3;

interface BaselineFile {
  readonly measuredAt: string;
  readonly commit: string;
  /** Brak pola = plik z epoki łapczywego wzorca (konwencja 1). */
  readonly bucketConvention?: number;
  readonly totals: {
    readonly public: number;
    readonly overall: number;
    readonly chunk: number;
    /** Dopisane 2026-09-01 (wpisy IX i X); starsze pliki ich nie mają. */
    readonly css?: number;
    readonly publicCss?: number;
    readonly boot?: number;
  };
  readonly chunks: Readonly<Record<string, number>>;
}

/**
 * `assets/index-HSMM7HnQ.js` -> `index`; `vendor-tw-merge-CPcsbTWB.js` ->
 * `vendor-tw-merge`; `styles-BQZz5a-B.css` -> `styles`; plik bez hasha
 * (`push-sw.js`) zostaje bez zmian.
 *
 * KWANTYFIKATOR JEST DOKŁADNY (`{8}`), NIE OTWARTY. Hash Vite to osiem znaków
 * base64url, a klasa zawiera `-`, więc `{8,}` dopasowywał się już przy PIERWSZYM
 * myślniku nazwy i sklejał `vendor-radix` z `vendor-react` w jedno wiadro
 * `vendor` (wpisy VI i XI w kronice). Rozszerzenie ucinamy razem z `.css`, bo od
 * wpisu IX arkusze też wchodzą do raportu per wiadro.
 */
function stableChunkName(file: string): string {
  const base = file.split("/").pop() ?? file;
  return base.replace(/\.(js|css)$/, "").replace(/-[A-Za-z0-9_-]{8}$/, "");
}

/**
 * Nazwa wiadra STARĄ konwencją - WYŁĄCZNIE do czytania baseline'u sprzed
 * naprawy z wpisu XI. Nie używaj jej do niczego nowego: to jest właśnie ten
 * łapczywy wzorzec, który sklejał `i18n-club` z `i18n-admin-events`.
 */
function legacyChunkName(file: string): string {
  const base = file.split("/").pop() ?? file;
  return base.replace(/\.js$/, "").replace(/-[A-Za-z0-9_-]{8,}$/, "");
}

// Chunks reachable ONLY from the auth-gated /admin (CMS) routes - never from a
// public URL, so they never count against the public-perf budget. Matched on the
// emitted chunk basename: route chunks are named by route ("admin.*"); the
// builder/editor organisms and admin-only drag-and-drop by component
// ("Builder-", "PostBlockEditor", "ThemeOptionsPane", "AdminShell", "sidebar",
// "vendor-dnd"). Keep this in sync with the client chunk groups
// (scripts/lib/clientChunkGroups.ts).
// 2026-07-25: dochodzą chunki warstwy semantycznej analityki -
// `SemanticReconciliationPanel` (lazy panel zakładki „Uzgodnienie"),
// `MetricDictionary`, `WindowProvenance` (dzielony z dashboardem GA4) oraz
// `i18n-admin-semantic` (jej ciągi PL/EN, wydzielone z bundla analityki właśnie
// po to, by nie dopisywać się do chunku ładowanego przez pozostałe dashboardy).
// Wszystkie są osiągalne WYŁĄCZNIE z trasy /admin/analytics, więc rozliczamy je w
// OVERALL jak pozostały kod CMS - inaczej kod adminowy obciążałby budżet
// wydajności czytelników, którzy nigdy go nie pobiorą.
//
// Świadomie NIE wymuszamy dla nich nazwanego chunku (dziś: grupy `codeSplitting`
// w scripts/lib/clientChunkGroups.ts, wtedy `manualChunks`): nazwany chunk
// dla kodu aplikacji przyciągnął przy próbie inne współdzielone moduły (chunk
// urósł 19 -> 37 KB i zaczęły go statycznie importować trasy publiczne
// `profile.index`, `search`, `people`), czyli dokładnie odwrotnie do celu.
// Nazwanie chunków tutaj jest tym samym wzorcem, co `EChartClient` i
// `ThemeOptionsPane` powyżej.
// 2026-08-03: dochodzą dwa chunki kanonicznego lektora AI (TTS) - `TtsVoiceSelect`
// (atom wyboru głosu z allowlisty) i `i18n-admin-tts` (jego ciągi PL/EN). Oba są
// importowane WYŁĄCZNIE przez /admin/settings/reading i sekcję Audio edytora wpisu
// (molekuła TtsVoiceCard) - czytelnik nie wybiera głosu, więc nigdy ich nie
// pobiera. Ciągi są celowo w nakładce i18n-admin-* zamiast w rdzennych
// `locale/{pl,en}.ts`: tamte chunki pobiera KAŻDY czytelnik (ten sam powód, co
// przy `i18n-admin-semantic`).
// 2026-08-13: dochodzi `i18n-clubs-admin` - 35 z 41 sekcji `adminClubs` wyszlo
// z `i18n-club.ts`, zeby nie jechaly w chunku WEJSCIOWYM. Chunk jest adminowy
// z dowodu, nie z nazwy: w zbudowanym wyjsciu importuja go WYLACZNIE chunki tras
// `admin.community.clubs.*` oraz `ClubLayoutPicker` (osiagalny tylko z panelu -
// przez `ClubElementsGallery`, ktory lezy pod `src/components/clubs/`, ale nie ma
// ani jednego publicznego importera). Odwolanie w `index-*.js` to wpis w MANIFESCIE
// zasobow trasy (tablica stringow do preloadu), nie import statyczny.
//
// 2026-08-15: DOWOD PRZESTAL BYC RECZNY. Akapit „KANDYDACI, KTORZY ZOSTAJA"
// z 08-13 (i18n-builder, i18n-admin-analytics - „wymagaja dowodu, nie nazwy")
// jest od dzis wykonywany przez sama bramke, per PLIK, z grafu realnych
// krawedzi importu w zbudowanym wyjsciu. Goly string w manifescie preloadu
// `index-*.js` nie jest krawedzia - dokladnie ten sam dowod, ktory 08-13
// przeprowadzono recznie dla `i18n-clubs-admin`. Per plik, bo nazwa nie umie
// rozroznic kilku ROZNYCH plikow `i18n-<hash>.js` (rdzen publiczny obok
// slownikow adminowych), a plik umie.
//
// 2026-08-15 (2): KOTWICE NAZWOWE ZLIKWIDOWANE PO RECENZJI. Pierwsza wersja
// dowodu trzymala stara liste nazw jako bezwarunkowe ziarna domkniecia.
// Recenzja PR #232 wskazala luke: chunk zakotwiczony NAZWA nie wracal do
// PUBLIC po pojawieniu sie publicznego importera - a pomiar wykazal, ze ta
// luka juz DZIALALA, w obu kierunkach:
//   * `EChartClient` (266,8 KB gzip!) - wpis z 07-25 („osiagalny wylacznie
//     z /admin/analytics") zgnil bez ostrzezenia, gdy 08-12 kluby dostaly
//     publiczna trase insightow: club._clubSlug.insights -> EChart ->
//     EChartClient. Czytelnik POBIERA silnik wykresow, a bramka liczyla go
//     administracji;
//   * `sidebarLayouts` (9,5 KB) - kotwica `sidebar` (adminowy sidebar CMS)
//     przez przypadek nazwy lapala tez publiczne layouty sidebara wpisu,
//     importowane przez publiczny resolver `$.tsx`.
// Jedynym bezwarunkowym korzeniem klasyfikacji jest wiec AUTORYZOWANA
// GRANICA PRODUKTU, nie nazwa komponentu: chunki tras /admin (`admin.*` po
// kropce i chunk layoutu `admin-<hash>`), bo tylko ich „adminowosci" nie da
// sie wyczytac z grafu (laduje je router z publicznego entry, a strzeze ich
// autoryzacja serwerowa). Cala reszta - Builder, PostBlockEditor,
// ThemeOptionsPane, slowniki i18n-admin-* itd. - ma status wyliczany z grafu
// na kazdym buildzie; wzajemne importy (Builder <-> PostBlockEditor) przezywa
// konstrukcja najwiekszego punktu stalego, patrz `adminOnlyByGraph`.
// Ta sama granica wybiera cele `import()` bez listy preloadu (`ADMIN_ROUTE_CHUNK_RE`
// w scripts/lib/clientModulePreload.ts); rownosc wyrazen pilnuje clientModulePreload.test.ts.
const ADMIN_ROOT = /^admin[.-]/;
function isAdminRoot(file: string): boolean {
  return ADMIN_ROOT.test(basename(file));
}

/**
 * Rekurencyjny enumerator plików o jednym rozszerzeniu.
 *
 * DLACZEGO `walkJs` ZOSTAJE OSOBNĄ NAZWĄ, A NIE PARAMETREM W MIEJSCU WYWOŁANIA:
 * autodetekcja `CLIENT_DIR` (na górze pliku) wybiera pierwszy katalog z
 * kandydatów, który zawiera JS. Gdyby sondowała „jakiekolwiek pliki", katalog z
 * arkuszami stylów, a bez chunków, mógłby wygrać i bramka mierzyłaby nie ten
 * artefakt. Deklaracje funkcji, nie stałe strzałkowe, bo `CLIENT_DIR` woła
 * `walkJs` PRZED tym miejscem w pliku i liczy na hoisting.
 */
function walkAssets(dir: string, ext: string): string[] {
  let out: string[] = [];
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out = out.concat(walkAssets(p, ext));
    else if (e.name.endsWith(ext)) out.push(p);
  }
  return out;
}

function walkJs(dir: string): string[] {
  return walkAssets(dir, ".js");
}

/** Arkusze stylów - mierzone od 2026-09-01 (wpis IX), wcześniej niemierzone. */
function walkCss(dir: string): string[] {
  return walkAssets(dir, ".css");
}

function gzipKb(file: string): number {
  return gzipSync(readFileSync(file)).length / 1024;
}

/**
 * KORZENIE ŚCIEŻKI BOOTOWANIA (2026-09-01, wpis X).
 *
 * Czytane z manifestu TanStack Start, nie zgadywane po nazwie ani po rozmiarze -
 * manifest jest jedynym miejscem, które NAPRAWDĘ mówi, co serwer wstrzykuje jako
 * `<script type="module">`. Od P2.1 (boot po LCP) wejście wstawia loader bootu, a jego
 * adres niesie serwerowa mapa `nesBootManifest` (pole `entry`) w module manifestu. Override `ENTRY_CHUNKS` jest CELOWO tą samą zmienną,
 * co w `check-entry-purity.ts`: jeden artefakt, jedna pokrętka, żeby te dwie
 * bramki nie mogły policzyć różnych korzeni.
 */
const SERVER_DIRS = [".output/server", "dist/server"] as const;

/**
 * Pliki modułów artefaktu serwera, REKURENCYJNIE (bez `node_modules` - kopii zależności
 * runtime'u Nitro). Nitro na Rolldownie sam nadaje nazwy chunkom (`_ssr/`, `_chunks/`,
 * `_virtual/`...), więc moduł manifestu nie musi leżeć w katalogu głównym artefaktu. Ten sam
 * zakres, co w `check-entry-purity.ts` i `check-server-entry-purity.ts`.
 */
function serverModules(dir: string): string[] {
  let out: string[] = [];
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules") out = out.concat(serverModules(p));
    } else if (e.name.endsWith(".mjs") || e.name.endsWith(".js")) {
      out.push(p);
    }
  }
  return out;
}

function findBootChunks(): string[] {
  const override = process.env["ENTRY_CHUNKS"];
  if (override) return override.split(",").map((s) => basename(s.trim()));

  // Dwa kształty artefaktu: manifest TanStack Start ze skryptem wejścia
  // (`scripts:[{attrs:{src:"/assets/*.js"}}]`) albo - od boot po LCP (P2.1) - manifest bez
  // skryptu wejścia i serwerowa mapa bootu `nesBootManifest` (`scripts/lib/bootAfterLcpPlugin.ts`:
  // `{entry:"/assets/*.js",rootPreloads:[...]}`, klucze w cudzysłowach albo po minifikacji bez).
  // Wartości: cudzysłów albo backtick - minifikator Oxc (Vite 8, także worker przez Nitro)
  // drukuje napisy jako literały szablonowe: entry:`/assets/index-X.js`.
  const scriptRe = /scripts:\s*\[[^\]]*?src:\s*["'`]\/assets\/([A-Za-z0-9._$-]+\.js)["'`]/g;
  const bootManifestRe =
    /["']?entry["']?\s*:\s*["'`]\/assets\/([A-Za-z0-9._$-]+\.js)["'`]\s*,\s*["']?rootPreloads["']?\s*:/g;
  const found = new Set<string>();
  for (const dir of SERVER_DIRS) {
    for (const file of serverModules(dir)) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(scriptRe)) found.add(m[1]);
      for (const m of src.matchAll(bootManifestRe)) found.add(m[1]);
    }
    if (found.size > 0) break;
  }
  return [...found];
}

/**
 * Krawędzie WYŁĄCZNIE STATYCZNE. To NIE jest `EDGE_RE` z `adminOnlyByGraph()`:
 * tamten wzorzec ŚWIADOMIE liczy `import(` jako krawędź, bo pyta o OSIĄGALNOŚĆ
 * (wpis VIII: „`lazy()` NIE ZDEJMUJE KRAWĘDZI"). Tu pytamy o INICJALIZACJĘ, więc
 * `import(` trzeba odfiltrować - identycznie jak w `check-entry-purity.ts`
 * i `check-chunk-graph.ts`. Po minifikacji Oxc dynamiczny import ma specyfikator
 * w backtickach (``import(`./x.js`)``), więc ten wzorzec (tylko cudzysłowy) go nie
 * widzi wcale; filtr `import(` zostaje dla buildu bez minifikacji.
 */
const STATIC_EDGE_RE = /(import\s*\(?\s*|from\s*)["'](\.\/[^"']+\.js)["']/g;

function bootClosure(paths: readonly string[]): Set<string> {
  const byBase = new Map<string, string>();
  for (const p of paths) byBase.set(basename(p), p);
  const roots = findBootChunks()
    .map((b) => byBase.get(b))
    .filter((p): p is string => p !== undefined);
  // Cicha kapitulacja jest tu gorsza niż czerwona bramka: floor, który po
  // zmianie układu artefaktu po prostu przestaje istnieć, to znowu „sugestia,
  // nie bramka" (akapit PROGI SĄ ZAMROŻONE).
  if (roots.length === 0) {
    console.error(
      "✗ Nie udalo sie ustalic chunku startowego z manifestu TanStack Start.\n" +
        `  Szukano \`scripts:[{attrs:{src:"/assets/*.js"}}]\` i \`nesBootManifest\` ({entry:"/assets/*.js"}) w: ${SERVER_DIRS.join(", ")} (rekurencyjnie, bez node_modules).\n` +
        "  Jesli adapter zmienil uklad artefaktu, podaj chunk jawnie: ENTRY_CHUNKS=index-HASH.js",
    );
    process.exit(1);
  }
  const seen = new Set<string>();
  const stack = [...roots];
  while (stack.length > 0) {
    const node = stack.pop() as string;
    if (seen.has(node)) continue;
    seen.add(node);
    for (const m of readFileSync(node, "utf8").matchAll(STATIC_EDGE_RE)) {
      if (m[1].trimEnd().endsWith("(")) continue;
      const next = byBase.get(basename(m[2]));
      if (next !== undefined && next !== node) stack.push(next);
    }
  }
  return seen;
}

/**
 * DOWÓD ADMINOWOŚCI Z GRAFU IMPORTÓW (2026-08-15, konstrukcja punktu stałego
 * po recenzji PR #232 - patrz kronika i notka nad ADMIN_ROOT).
 *
 * Klasyfikacja to NAJWIĘKSZY PUNKT STAŁY reguły: chunk jest adminowy, gdy
 * jest trasą /admin (korzeń) ALBO ma co najmniej jednego importera i KAŻDY
 * jego importer jest adminowy. Start od „wszystko poza entry jest adminowe",
 * potem iteracyjne odbieranie statusu każdemu chunkowi z publicznym
 * importerem (lub bez importerów), aż do punktu stałego. Dzięki temu:
 *   * wzajemnie importujące się chunki adminowe (Builder <-> PostBlockEditor)
 *     zachowują status, jeśli ich zewnętrzni importerzy są adminowi,
 *   * publiczny importer odbiera status CAŁEMU osiągalnemu poddrzewu
 *     automatycznie - regresja zapala bramkę, zamiast chować się za wpisem
 *     na liście nazw (luka z recenzji PR #232),
 *   * chunk bez ani jednej widocznej krawędzi (entry, service worker, pliki
 *     ładowane wyłącznie mechanizmem tras) zostaje w PUBLIC - kierunek błędu
 *     jest bezpieczny.
 *
 * Krawędzią jest wyłącznie literalny import w kodzie chunku - `from"./x.js"`,
 * `import"./x.js"`, `import("./x.js")`, `export...from"./x.js"`, a po
 * minifikacji Oxc także ``import(`./x.js`)`` (specyfikator dynamicznego importu
 * drukowany jako literał szablonowy - bez backticka wzorzec gubił WSZYSTKIE
 * krawędzie `import()`, a chunk osiągalny tylko z tras /admin tracił importerów
 * i spadał do PUBLIC). Goły string
 * `"assets/x.js"` w tablicy manifestu preloadu krawędzią NIE jest (pułapka
 * opisana przy `i18n-clubs-admin`, 08-13): preload tylko pobiera plik,
 * wykonanie wymaga importu.
 */
function adminOnlyByGraph(paths: readonly string[]): Set<string> {
  const byBase = new Map<string, string>();
  for (const p of paths) byBase.set(basename(p), p);

  // Odwrotny graf: plik -> zbiór plików, które go importują.
  const importersOf = new Map<string, Set<string>>();
  for (const p of paths) importersOf.set(p, new Set());
  const EDGE_RE = /(?:\bfrom|\bimport)\s*\(?\s*["'`][^"'`]*?([\w.$[\]-]+\.js)["'`]\)?/g;
  for (const p of paths) {
    const source = readFileSync(p, "utf8");
    for (const match of source.matchAll(EDGE_RE)) {
      const target = byBase.get(match[1]);
      if (target && target !== p) importersOf.get(target)?.add(p);
    }
  }

  // Rolldown nazywa chunk modułu `.../<katalog>/index.ts` od KATALOGU (`routes-*`,
  // `observability-*`), więc `index-*` to już wyłącznie wejście (klucz `index` w input).
  const isEntryChunk = (p: string) => basename(p).startsWith("index-");
  const admin = new Set(paths.filter((p) => !isEntryChunk(p)));
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of [...admin]) {
      if (isAdminRoot(p)) continue;
      const importers = importersOf.get(p);
      let revoked = !importers || importers.size === 0;
      if (!revoked && importers) {
        for (const importer of importers) {
          if (!admin.has(importer)) {
            revoked = true;
            break;
          }
        }
      }
      if (revoked) {
        admin.delete(p);
        changed = true;
      }
    }
  }
  return admin;
}

const files = walkJs(CLIENT_DIR);
if (files.length === 0) {
  console.error(`✗ No client JS found in ${CLIENT_DIR}. Run \`bun run build\` first.`);
  process.exit(1);
}

const adminOnly = adminOnlyByGraph(files);

let total = 0;
let publicTotal = 0;
let adminRootTotal = 0;
let max = 0;
let maxFile = "";
const perChunk = new Map<string, number>();
// Ten sam podział wiader, ale kluczami STAREJ konwencji - wyłącznie po to, by
// `movers()` umiał czytać baseline sprzed wpisu XI. Patrz `BUCKET_CONVENTION`.
const perChunkLegacy = new Map<string, number>();
for (const f of files) {
  const kb = gzipKb(f);
  total += kb;
  if (!adminOnly.has(f)) publicTotal += kb;
  else if (isAdminRoot(f)) adminRootTotal += kb;
  const name = stableChunkName(f);
  perChunk.set(name, (perChunk.get(name) ?? 0) + kb);
  const legacy = legacyChunkName(f);
  perChunkLegacy.set(legacy, (perChunkLegacy.get(legacy) ?? 0) + kb);
  if (kb > max) {
    max = kb;
    maxFile = f;
  }
}
const adminTotal = total - publicTotal;

// ── CSS: arkusze, których do 2026-09-01 nie mierzyła żadna bramka (wpis IX) ──
const cssFiles = walkCss(CLIENT_DIR);
if (cssFiles.length === 0) {
  // Bramka, która po zmianie układu artefaktu po cichu mierzy 0 KB, jest gorsza
  // niż brak bramki: świeci na zielono i nikt nie wie, że nic nie pilnuje.
  console.error(
    `✗ Brak arkuszy CSS w ${CLIENT_DIR}, a arkusz korzenia jest wypisywany bezwarunkowo\n` +
      "  (`src/lib/seo/rootHead.ts`). Albo build jest niepełny, albo adapter zmienił\n" +
      "  układ artefaktu - w drugim przypadku popraw `walkCss`/`CLIENT_DIR`, nie floor.",
  );
  process.exit(1);
}
let cssTotal = 0;
let publicCssTotal = 0;
for (const f of cssFiles) {
  const kb = gzipKb(f);
  cssTotal += kb;
  if (stableChunkName(f) !== "admin-styles") publicCssTotal += kb;
  // Arkusz dostaje SUFIKS `.css` w nazwie wiadra, bo `stableChunkName` zdejmuje
  // rozszerzenie i bez sufiksu `BlocksRenderer-*.css` (1,4 KB) wpadałby do
  // wiadra chunku `BlocksRenderer-*.js` (41,9 KB w baseline'ie) - dwie klasy
  // zasobów w jednej liczbie to dokładnie ta wada, którą naprawia wpis XI.
  const name = `${stableChunkName(f)}.css`;
  perChunk.set(name, (perChunk.get(name) ?? 0) + kb);
  perChunkLegacy.set(name, (perChunkLegacy.get(name) ?? 0) + kb);
}

// ── BOOT: to, co przeglądarka wykonuje przed hydratacją (wpis X) ─────────────
const bootFiles = bootClosure(files);
let bootTotal = 0;
let bootRaw = 0;
for (const f of bootFiles) {
  bootTotal += gzipKb(f);
  // Surowe bajty raportowane obok gzipu, bo parse/compile skaluje się z nimi,
  // nie z gzipem (wpis 2026-08-18). Raportowane, NIE bramkowane - jedna
  // metryka, jeden próg.
  bootRaw += readFileSync(f).length / 1024;
}

console.log(`Client JS: ${files.length} files, ${total.toFixed(1)} KB gzip total`);
console.log(`  public:      ${publicTotal.toFixed(1)} KB  (budget ≤ ${MAX_PUBLIC_KB} KB)`);
console.log(
  `  admin-only:  ${adminTotal.toFixed(1)} KB  (billed to OVERALL only; ${adminOnly.size} chunków ` +
    `z punktu stałego grafu importów, w tym ${adminRootTotal.toFixed(1)} KB w korzeniach tras /admin)`,
);
console.log(`  overall:     ${total.toFixed(1)} KB  (budget ≤ ${MAX_TOTAL_KB} KB)`);
console.log(`Largest chunk: ${max.toFixed(1)} KB gzip (${maxFile})  (budget ≤ ${MAX_CHUNK_KB} KB)`);
console.log(
  `Client CSS: ${cssFiles.length} files, ${cssTotal.toFixed(1)} KB gzip  ` +
    `(all stylesheets; budget ≤ ${MAX_CSS_KB} KB)`,
);
console.log(
  `  public CSS:  ${publicCssTotal.toFixed(1)} KB (shared + public route styles; budget ≤ ${MAX_PUBLIC_CSS_KB} KB)`,
);
console.log(
  `Boot closure: ${bootTotal.toFixed(1)} KB gzip / ${bootRaw.toFixed(1)} KB raw  ` +
    `(${bootFiles.size} chunków statycznie osiągalnych ze SSR-owego <script>; ` +
    `budget ≤ ${MAX_BOOT_KB} KB)`,
);

// Audyt dowodu na żądanie: pełna lista chunków adminowych z grafu, z wagami.
if (process.argv.includes("--admin-proof")) {
  const rows = [...adminOnly]
    .map((p) => ({ name: stableChunkName(p), kb: gzipKb(p), root: isAdminRoot(p) }))
    .sort((a, b) => b.kb - a.kb);
  console.log(`Chunki adminowe z punktu stałego grafu (${rows.length}):`);
  for (const row of rows) {
    console.log(
      `  ${row.kb.toFixed(1).padStart(7)} KB  ${row.name}${row.root ? "  [korzeń]" : ""}`,
    );
  }
}

// ── Baseline: diagnoza „PRZEZ CO", nie tylko „ILE" ───────────────────────────
/**
 * Zwraca gotowe linie raportu ruchów względem baseline'u. Puste, gdy baseline'u
 * nie ma - brak pliku nie może wywrócić bramki, bo bramka pilnuje progów, a nie
 * istnienia raportu.
 */
function movers(): string[] {
  if (!existsSync(BASELINE_PATH)) {
    return [
      `Brak ${BASELINE_PATH} - bramka nie umie nazwać, co urosło.`,
      `Zapisz baseline na zielonym buildzie: bun run scripts/check-bundle-size.ts --update-baseline`,
    ];
  }
  let base: BaselineFile;
  try {
    base = JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as BaselineFile;
  } catch {
    return [`${BASELINE_PATH} jest nieczytelny - pomijam diagnozę ruchów.`];
  }
  // TRYB ZGODNOŚCI Z BASELINE'EM SPRZED WPISU XI. Naprawa `stableChunkName()`
  // przemianowała 124 z 946 wiader, więc porównanie nowych kluczy ze starym
  // plikiem dawałoby listę `(NOWY)`/`znikł` zamiast diagnozy. Dla takiego pliku
  // porównujemy po kluczach STAREJ konwencji: raport jest wtedy identyczny jak
  // przed naprawą (te same dwanaście wierszy), a nie pusty ani zaszumiony.
  const convention = base.bucketConvention ?? 1;
  const legacyBaseline = convention < 2;
  // Te same nazwy wiader, inny bundler (patrz `BUCKET_CONVENTION`, konwencja 3).
  const rollupBaseline = convention === 2;
  const current = legacyBaseline ? perChunkLegacy : perChunk;

  const deltas: Array<{ name: string; delta: number; now: number; was: number }> = [];
  for (const [name, kb] of current) {
    const was = base.chunks[name];
    if (was === undefined) {
      if (kb >= 5) deltas.push({ name: `${name} (NOWY)`, delta: kb, now: kb, was: 0 });
      continue;
    }
    const delta = kb - was;
    if (Math.abs(delta) >= 1) deltas.push({ name, delta, now: kb, was });
  }
  const gone = Object.keys(base.chunks).filter((n) => !current.has(n) && base.chunks[n] >= 5);
  if (deltas.length === 0 && gone.length === 0) return [];

  const lines = [`Ruchy względem baseline'u (${base.commit}, ${base.measuredAt.slice(0, 10)}):`];
  if (legacyBaseline) {
    lines.push(
      `  (baseline pisany STARĄ konwencją wiader - nazwy niżej są sklejone, np. jedno ` +
        `\`vendor\` na dziesięć plików. Przepisz go na zielonym buildzie runnera: ` +
        `bun run scripts/check-bundle-size.ts --update-baseline)`,
    );
  }
  if (rollupBaseline) {
    lines.push(
      `  (baseline z epoki Rollupa - Rolldown nazywa chunki modułów \`.../index.ts\` od ` +
        `katalogu i nie skleja małych chunków, więc część ruchów to przemianowania. Przepisz ` +
        `go na zielonym buildzie runnera: bun run scripts/check-bundle-size.ts --update-baseline)`,
    );
  }
  for (const d of deltas.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 12)) {
    const sign = d.delta > 0 ? "+" : "";
    lines.push(
      `  ${sign}${d.delta.toFixed(1).padStart(7)} KB  ${d.name}  (${d.was.toFixed(1)} -> ${d.now.toFixed(1)})`,
    );
  }
  for (const name of gone.slice(0, 5)) lines.push(`  ${"znikł".padStart(10)}  ${name}`);
  return lines;
}

const errors: string[] = [];
if (max > MAX_CHUNK_KB) errors.push(`largest chunk ${max.toFixed(1)} KB > ${MAX_CHUNK_KB} KB`);
if (publicTotal > MAX_PUBLIC_KB)
  errors.push(`public total ${publicTotal.toFixed(1)} KB > ${MAX_PUBLIC_KB} KB`);
if (total > MAX_TOTAL_KB) errors.push(`overall total ${total.toFixed(1)} KB > ${MAX_TOTAL_KB} KB`);
if (cssTotal > MAX_CSS_KB) errors.push(`css total ${cssTotal.toFixed(1)} KB > ${MAX_CSS_KB} KB`);
if (publicCssTotal > MAX_PUBLIC_CSS_KB)
  errors.push(`public css ${publicCssTotal.toFixed(1)} KB > ${MAX_PUBLIC_CSS_KB} KB`);
if (bootTotal > MAX_BOOT_KB)
  errors.push(`boot closure ${bootTotal.toFixed(1)} KB > ${MAX_BOOT_KB} KB`);

if (errors.length) {
  console.error(`✗ Bundle budget exceeded: ${errors.join("; ")}`);
  for (const line of movers()) console.error(line);
  console.error(
    `  Skład chunku z dokładnością do modułu: BUNDLE_INVENTORY=1 bun run build && bun run report:chunk-inventory ${stableChunkName(maxFile)}`,
  );
  console.error(
    `  PODNIESIENIE PROGU JEST OSTATECZNOŚCIĄ: najpierw zmierz przyczynę powyżej i dopisz ją do kroniki w tym pliku.`,
  );
  process.exit(1);
}

// ── Baseline: jawna aktualizacja ─────────────────────────────────────────────
if (process.argv.includes("--update-baseline")) {
  const revision = spawnSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" });
  // Standalone artifact fixtures have no repository; do not invent a revision.
  const commit = revision.status === 0 ? revision.stdout.trim() : "unversioned";
  const snapshot: BaselineFile = {
    measuredAt: new Date().toISOString(),
    commit,
    bucketConvention: BUCKET_CONVENTION,
    totals: {
      public: Number(publicTotal.toFixed(1)),
      overall: Number(total.toFixed(1)),
      chunk: Number(max.toFixed(1)),
      css: Number(cssTotal.toFixed(1)),
      publicCss: Number(publicCssTotal.toFixed(1)),
      boot: Number(bootTotal.toFixed(1)),
    },
    chunks: Object.fromEntries(
      [...perChunk.entries()]
        .filter(([, kb]) => kb >= 1)
        .sort((a, b) => b[1] - a[1])
        .map(([name, kb]) => [name, Number(kb.toFixed(1))]),
    ),
  };
  mkdirSync("reports", { recursive: true });
  writeFileSync(BASELINE_PATH, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(
    `✓ Baseline zapisany: ${BASELINE_PATH} (${Object.keys(snapshot.chunks).length} chunków, commit ${commit}).`,
  );
  process.exit(0);
}

// ── Zapas: ostrzeżenie ZANIM bramka zapali się u kogoś innego ────────────────
const headroom = [
  { name: "largest chunk", now: max, limit: MAX_CHUNK_KB },
  { name: "public total", now: publicTotal, limit: MAX_PUBLIC_KB },
  { name: "overall total", now: total, limit: MAX_TOTAL_KB },
  { name: "css total", now: cssTotal, limit: MAX_CSS_KB },
  { name: "public css", now: publicCssTotal, limit: MAX_PUBLIC_CSS_KB },
  { name: "boot closure", now: bootTotal, limit: MAX_BOOT_KB },
].map((b) => ({ ...b, left: b.limit - b.now, pct: ((b.limit - b.now) / b.limit) * 100 }));

const tight = headroom.filter((b) => b.pct < HEADROOM_WARN_PCT);
if (tight.length > 0) {
  console.warn("");
  console.warn(`! ZAPAS BUDŻETU PONIŻEJ ${HEADROOM_WARN_PCT}% - następny wzrost zapali bramkę:`);
  for (const b of tight) {
    console.warn(
      `!   ${b.name}: zostało ${b.left.toFixed(1)} KB z ${b.limit} KB (${b.pct.toFixed(2)}%)`,
    );
  }
  const report = movers();
  if (report.length > 0) {
    console.warn("!");
    for (const line of report) console.warn(`! ${line}`);
  }
  console.warn(`! To NIE jest powód, żeby podnieść próg - to powód, żeby zmierzyć skład chunku:`);
  console.warn(
    `!   BUNDLE_INVENTORY=1 bun run build && bun run report:chunk-inventory ${stableChunkName(maxFile)}`,
  );
}

console.log("✓ Bundle within budget.");
