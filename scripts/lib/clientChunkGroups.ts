// Podział chunków bundla PRZEGLĄDARKI: grupy `output.codeSplitting` Rolldowna (Vite 8).
//
// JEDNO ŹRÓDŁO dla vite.config.ts i vite.smoke.config.ts - oba presety biorą grupy z tego
// modułu, więc boot-test smoke bada dokładnie ten podział, który jedzie na produkcję (parytet:
// src/lib/ci/__tests__/viteChunkParity.test.ts; inwarianty grup na zainstalowanych pakietach
// i na prawdziwym buildzie: clientChunkGroups.test.ts). Grupy WYŁĄCZNIE w środowisku `client`:
// worker zostaje jednym samodzielnym wejściem (komentarz w vite.config.ts - incydent h3-500).
//
// DLACZEGO NIE `manualChunks`. Rolldown przyjmuje go już tylko dla zgodności z Rollupem i robi
// z niego JEDNĄ grupę z funkcją `name`: każda zwrócona nazwa staje się osobną grupą o RÓWNYM
// priorytecie, przetwarzaną w kolejności nazw, a grupa (domyślnie
// `includeDependenciesRecursively: true`) zabiera statyczne zależności swoich modułów - także
// te, które funkcja przypisała do nazwy dalszej w alfabecie. Zmierzone na syntetycznym buildzie
// przy migracji: `vendor-lucide` połykał React przypisany do `vendor-react`, a `legal-links` -
// bibliotekę bootową, przez co wejście importowało `legal-links` statycznie. Do tego `meta`
// `manualChunks` nie ma już `getModuleIds()`, więc dawny klasyfikator `bootVendorSplit.ts`
// wywracał build klienta na pierwszym module radixa albo lucide.
//
// ZASADA PRIORYTETÓW (następczyni zasady domknięcia z incydentu 2026-07-20 - martwa hydratacja
// na KAŻDEJ stronie). Grupa o wyższym `priority` wybiera moduły pierwsza, a moduły, które już
// zabrała, wypadają z pozostałych grup. Grupa musi więc mieć priorytet WYŻSZY niż każda grupa,
// której moduły ją statycznie importują: wtedy żadna grupa nie zabierze cudzego pakietu jako
// swojej zależności, krawędzie między nazwanymi chunkami biegną wyłącznie od niższego priorytetu
// do wyższego, a cykl chunków (przy CJS-interop wywracał kolejność inicjalizacji: "Cannot set
// properties of undefined (setting 'useSyncExternalStore')" i boot padał przed `hydrateRoot`,
// strona zostawała statycznym SSR-em bez żadnego błędu) jest niemożliwy z konstrukcji. Równy
// priorytet = grupy NIEZALEŻNE (remis rozstrzyga kolejność w tablicy). Zależność spoza
// wszystkich grup (tslib, iceberg-js, detect-node-es...) trafia do pierwszej grupy, której moduł
// jej potrzebuje - jak w Rollupie. Test pilnuje zasady na zainstalowanych `package.json`, nie na
// ręcznej liście. Dev i testy jednostkowe tej klasy awarii NIE ŁAPIĄ (w dev nie ma chunków);
// bramki po buildzie: check:chunks (cykle) + boot-test przeglądarkowy na vite.smoke.config.ts.
//
// MAŁE CHUNKI. Rolldown nie ma odpowiednika `experimentalMinChunkSize` Rollupa (opcja jest
// ignorowana z ostrzeżeniem), więc nic nie wkleja już małych modułów leniwych do `index-*` -
// znika cała klasa awarii, przy której przypinaliśmy LegalLinks, sonner, ClubThreadKindIcon
// i listę `ENTRY_MERGED_LUCIDE_IMPORTERS`. Ceną jest więcej drobnych plików (zmierzone na
// Rollupie dla progu 1 B: +59,6 KB gzip OVERALL - scripts/check-bundle-size.ts). Granice, na
// których stoją bramki, wyznaczają nazwane grupy, a nie heurystyka.
//
// DOMKNIĘCIE BOOTU W JEDNYM CHUNKU (`app-initial`, 2026-10-16). Rollup kładł każdy moduł
// statycznie osiągalny z wejścia do chunku wejściowego, także gdy importował go też chunk leniwy
// (ten i tak ładuje się po wejściu). Rolldown tego nie robi: moduł osiągalny z wejścia I z chunku
// leniwego dostaje chunk wspólny, a jego `chunkOptimization` (domyślnie włączone) nie wkleił ich
// z powrotem. Ofiarą był każdy moduł opcji trasy (`src/routes/*.tsx` bez `?tsr-split`): drzewo
// tras importuje go z wejścia, a chunk komponentu trasy - po `Route`. Zmierzone na artefakcie bez
// tej grupy: 337 chunków w domknięciu bootu (Rollup: 10), 772,9 KB gzip (Rollup: 494,1 KB;
// budżet 579 KB). Treści przybyło mało - narzut to ~330 plików kompresowanych osobno, każdy
// z własną listą `__vite__mapDeps` (opcje trasy 0,6 KB, lista preloadu jej komponentu 6 KB),
// a seria `modulepreload` trybu `now` przepełniała nagłówek `Link` (Node: 16 KB na nagłówki,
// „Header overflow" w boot-teście artefaktu). Grupa z tagiem `$initial` i NAJNIŻSZYM priorytetem
// wśród modułów bootu zbiera to, czego nie zabrały grupy vendorowe, w jeden chunk: domknięcie
// 12 chunków, 480,7 KB gzip. Wejście zostaje w `index-*` (wyjątek w `group()`), który importuje
// `app-initial`; to on niesie leniwe `import()` aplikacji, w tym listwy stopki.
//
// GRUPY LENIWE PONIŻEJ `app-initial` (2026-10-17, seria bootu). Bez grup każdy współdzielony
// moduł leniwy dostaje własny plik, a moduł ładowany przez `import()` z kodu bootu - fasadę
// (`export{…}from"./app-initial-*.js"`): cały graf ma trzy `await` na najwyższym poziomie
// (`lib/i18n.ts`, `router.tsx`), a jeden taki `await` gdziekolwiek wyłącza w Rolldownie
// `chunkOptimization` (scalanie chunków wspólnych i sprzątanie pustych fasad) dla CAŁEGO bundla
// - zmierzone na sondach Rolldowna 1.2. Seria `/` liczyła 43 pliki (Rollup: 26 w zestawie, 32
// pobrane przed gotowością). Rodziny modułów, które trasy publiczne ładują zawsze razem (karta
// wpisu, siatka archiwum, treść wpisu, sanityzacja, koordynator nakładek), dostają po jednym
// chunku. Ich priorytet jest NIŻSZY niż `app-initial`: grupa leniwa zabiera statyczne zależności
// swoich modułów, a kod bootu (`$initial`) musi już wtedy siedzieć w `app-initial` - inaczej
// grupa wzięłaby go jako zależność i wejście importowałoby chunk leniwy. Zasada priorytetów
// działa dalej: chunk leniwy importuje `app-initial` i vendorów (wyżej), a zależna rodzina
// leniwa (siatka -> karta) ma priorytet niższy od tej, którą importuje. Żaden moduł tych grup
// nie jest dziś `$initial`, nie jest dynamicznym wejściem i nie importuje CSS. Gdyby stał się
// `$initial`, wybierze go `app-initial` (do bootu) razem z zależnościami - chunk rodziny nigdy nie
// trafi do domknięcia wejścia, tylko zniknie albo schudnie. `check:entry-purity` zapala się na
// BRAKU chunku rodziny w artefakcie; wciągnięcie pojedynczego modułu łapie floor `boot`
// w check:bundle.
//
// PUŁAPKA `$initial` (przed tree-shakingiem). Moduł statycznie importowany przez moduł bootu
// jest `$initial`, także gdy ten import jest martwy w kliencie albo dotyczy jednej stałej -
// a wtedy `app-initial` zabiera go RAZEM z kodem, z którego korzystają tylko leniwe chunki
// (importują go potem z bootu). Rollup taki kod wycinał. Typowe źródła: eksport komponentu
// z pliku trasy (zostaje w module opcji trasy - `EventCatalogueCard.tsx`), stała z modułu
// z ciężkimi zależnościami czytana w `head()` (`lib/tracker/feedPath.ts`), gałąź serwerowa
// zamknięta w funkcji (`lib/builder/aboveFold.tsx`). Diagnoza: moduły `app-initial` spoza
// chunku wejściowego bazy w `reports/chunk-inventory.json` (`BUNDLE_INVENTORY=1`).
import type { Rolldown } from "vite";

import { isAdminOnlyIcon } from "./adminIcons.ts";

type Group = Rolldown.CodeSplittingGroup;
type Test = (id: string) => boolean;

/**
 * Priorytety grup w porządku topologicznym grafu pakietów (wyżej = wybiera wcześniej). Kolejność
 * kluczy jest kolejnością zależności: każdy poziom importuje wyłącznie poziomy nad sobą.
 */
export const CHUNK_PRIORITY = {
  /** react, react-dom, scheduler, use-sync-external-store - zależność wszystkich. */
  react: 100,
  /** Biblioteki zależne co najwyżej od vendor-react; wzajemnie niezależne. */
  leaf: 90,
  /** Część bootowa rodzin lucide i radix (`$initial`) - przed resztą swojej rodziny. */
  boot: 80,
  /** Reszta rodzin lucide i radix - importuje część bootową, nigdy odwrotnie. */
  family: 70,
  /** Ciężkie kontrolki radixa - zależą od vendor-radix(-boot). */
  heavyRadix: 60,
  /** Leniwe moduły aplikacji zależne wyłącznie od vendorów (`$initial` przez martwy import SSR). */
  app: 40,
  /**
   * `app-initial`: reszta statycznego domknięcia wejścia (`$initial`) - importuje poziomy bootowe
   * wyżej, z grup importują go wyłącznie rodziny leniwe niżej. NAJNIŻSZY z poziomów bootu, bo
   * `$initial` liczy Rolldown przed
   * tree-shakingiem: `Footer.tsx` importuje `LegalLinks` statycznie dla gałęzi SSR, martwej
   * w kliencie, więc listwa też jest `$initial` - grupa `legal-links` musi wybrać pierwsza.
   */
  initial: 20,
  /**
   * Rodziny LENIWE: poniżej `app-initial`, który musi wcześniej zabrać kod bootu (nagłówek pliku,
   * „GRUPY LENIWE PONIŻEJ `app-initial`"). Bazowe - importują je rodziny niżej (sanityzacja,
   * konwersje).
   */
  lazyBase: 15,
  /** Rodziny leniwe niezależne od siebie (treść wpisu, karta wpisu, nakładki, ikony wątku). */
  lazy: 10,
  /** Rodzina leniwa importująca inną (siatka archiwum -> karta wpisu). */
  lazyDependent: 5,
} as const;

/**
 * Grupa z nazwą-funkcją, która POMIJA moduł wejściowy.
 *
 * PUŁAPKA (2026-08-06, nadal prawdziwa na Rolldownie - test na buildzie): moduł WEJŚCIOWY
 * przypisany do grupy zapada CAŁĄ grupę z powrotem w chunk wejściowy, bez ostrzeżenia. Dokładnie
 * tak umarł kiedyś `vendor-tanstack`: wejściem klienta jest
 * `@tanstack/react-start/dist/plugin/default-entry/client.tsx`, plik POD /node_modules/@tanstack/,
 * więc szersza reguła przypisywała entry do grupy i ~320 KB (surowo) routera, react-query
 * i start-client-core jechało w `index-*.js` mimo pozornie poprawnej konfiguracji. `test` nie zna
 * grafu, a `name` dostaje kontekst z `getModuleInfo` i jest wołane wyłącznie dla modułów, które
 * przeszły `test` - zwrócone `null` wyjmuje moduł z grupy. `debugName` podpisuje grupę
 * w raporcie czasów bundlera (nazwa jest funkcją).
 */
function group(
  name: string,
  priority: number,
  test: RegExp | Test,
  tags?: Rolldown.BuiltinModuleTag[],
): Group {
  return {
    debugName: name,
    name: (id, ctx) => (ctx.getModuleInfo(id)?.isEntry ? null : name),
    test,
    priority,
    ...(tags ? { tags } : {}),
  };
}

const BOOT_GROUPS = new WeakSet<Group>();

/**
 * Oznacza grupę DOMKNIĘCIA BOOTU: jej chunk wejście importuje statycznie (samo albo przez inny
 * chunk bootu), więc przeglądarka ma go pobranego i zlinkowanego, zanim wykona się JAKIKOLWIEK
 * `import()` aplikacji. Z tego oznaczenia (nie z ręcznej listy) bierze nazwy
 * `BOOT_CHUNK_NAMES`, a z nich polityka list preloadu (scripts/lib/clientModulePreload.ts), która
 * te chunki z `__vite__mapDeps` zdejmuje. Prawdziwość oznaczenia sprawdza check:entry-purity na
 * artefakcie: chunk oznaczonej grupy POZA domknięciem wejścia zapala bramkę - wtedy zdejmij
 * oznaczenie, a leniwe chunki zależne od tej grupy odzyskają ją na swoich listach.
 */
function boot(definition: Group): Group {
  BOOT_GROUPS.add(definition);
  return definition;
}

/** Ścieżka od OSTATNIEGO `/node_modules/` (pakiet, który naprawdę dostarcza moduł). */
const lastPackagePath = (id: string): string => id.split("/node_modules/").at(-1) ?? "";

const HEAVY_RADIX_RE =
  /^@radix-ui\/react-(select|slider|scroll-area|menu|context-menu|dropdown-menu)\//;

/**
 * Grupa ciężkiej kontrolki radixa (`select`, `slider`, `scroll-area`, `menu` - z nią
 * `context-menu`/`dropdown-menu`, które importują `react-menu`) albo `undefined`. Po OSTATNIM
 * segmencie node_modules - zagnieżdżona kopia prymitywu pod pakietem kontrolki zostaje w rodzinie.
 */
function heavyRadix(id: string): string | undefined {
  if (!id.includes("/node_modules/")) return undefined;
  const pkg = HEAVY_RADIX_RE.exec(lastPackagePath(id))?.[1];
  return pkg?.includes("menu") ? "menu" : pkg;
}

const RADIX_FAMILY_RE =
  /\/node_modules\/(@radix-ui|@floating-ui|aria-hidden|react-remove-scroll|react-remove-scroll-bar|react-style-singleton|use-callback-ref|use-sidecar|get-nonce)\//;

/** Radix i jego sidecary (scroll-lock, aria-hidden, floating-ui) bez ciężkich kontrolek. */
const isRadixFamily: Test = (id) => RADIX_FAMILY_RE.test(id) && heavyRadix(id) === undefined;

const LUCIDE_RE = /\/node_modules\/lucide-react\//;

/** Tylko zod TOP-LEVEL (patrz grupa `vendor-zod`). */
const isTopLevelZod: Test = (id) =>
  /\/node_modules\/zod\//.test(id) && !/\/node_modules\/[^]*?\/node_modules\/zod\//.test(id);

const endsWith =
  (suffix: string): Test =>
  (id) =>
    id.endsWith(suffix);

const anyOf =
  (...suffixes: readonly string[]): Test =>
  (id) =>
    suffixes.some((suffix) => id.endsWith(suffix));

/** Grupy w kolejności priorytetów; przy równym priorytecie kolejność w tablicy jest remisem. */
export const CLIENT_CHUNK_GROUPS: readonly Group[] = [
  // React + `use-sync-external-store`: ten ostatni TUTAJ, nie przy radixie, tanstacku czy
  // react-i18next - rozdzielenie pakietu od jego zależności dało cykl z 2026-07-20. Moduł
  // pomocniczy Rolldowna (`\0rolldown/runtime.js`, interop CJS) nie trafia do żadnej grupy:
  // Rolldown 1.2 wydziela go do własnego chunku `rolldown-runtime` (zmierzone na artefakcie i na
  // fiksturze `clientChunkGroups.test.ts`), który importują wejście i chunki z interopem.
  boot(
    group(
      "vendor-react",
      CHUNK_PRIORITY.react,
      /\/node_modules\/(react|react-dom|scheduler|use-sync-external-store)\//,
    ),
  ),
  // Router + react-query + ich domknięcie spoza vendor-react: seroval / seroval-plugins
  // (serializacja SSR w router-core), cookie-es (router-core), isbot (react-router).
  //
  // ŚWIADOMIE POZA GRUPĄ: rodzina `@tanstack/*start*` (react-start, react-start-client,
  // start-client-core, start-fn-stubs). To RUNTIME BOOTSTRAPU, przez który biegnie droga od modułu
  // wejściowego do `src/router.tsx`. Grupa zabiera statyczne zależności swoich modułów, więc
  // objęłaby cały osiągalny stąd graf APLIKACJI (zmierzone na Rollupie, który robi to samo: entry
  // spadał do 0,2 KB, a vendor-tanstack puchł do 1,59 MB). Bootstrap zostaje w entry, wydzielamy
  // tylko biblioteki liściowe.
  boot(
    group(
      "vendor-tanstack",
      CHUNK_PRIORITY.leaf,
      /\/node_modules\/(@tanstack\/(react-router|router-core|history|store|react-store|query-core|react-query|router-ssr-query-core|react-router-ssr-query)|seroval|seroval-plugins|cookie-es|isbot)\//,
    ),
  ),
  // tslib i iceberg-js (zależności supabase) zostają tu jak w Rollupie; vendor-radix importuje
  // stąd tslib (react-remove-scroll) - krawędź do wyższego priorytetu.
  boot(group("vendor-supabase", CHUNK_PRIORITY.leaf, /\/node_modules\/@supabase\//)),
  boot(
    group(
      "vendor-i18n",
      CHUNK_PRIORITY.leaf,
      /\/node_modules\/(i18next|react-i18next|html-parse-stringify|void-elements)\//,
    ),
  ),
  // Silnik archiwów odizolowany od drobnych modułów publicznych: Rollup łączył małe chunki
  // i spakował kiedyś 312-bajtowy stub funkcji serwerowej auth z JSZip, wciągając cały silnik
  // w statyczny graf artykułu. Własna grupa trzyma tę granicę niezależnie od heurystyk.
  //
  // Od 2026-10-17 jszip w przeglądarce NIE WYSTĘPUJE: podgląd .docx/.pptx czyta archiwa
  // `src/lib/files/vendor/officeZip.ts` (fflate; przekierowanie mammoth w
  // scripts/lib/officeParserTrim.ts), a jszip zostaje tylko serwerowi (mammoth) i testom. Grupa
  // jest bezpiecznikiem na wypadek nowego klienckiego importera. fflate ŚWIADOMIE poza nią:
  // dzieliłaby chunk `officeZip` na dwa żądania; granicę bootu dla niego trzyma `LAZY_CHUNKS`
  // w scripts/check-entry-purity.ts.
  group("vendor-jszip", CHUNK_PRIORITY.leaf, /\/node_modules\/jszip\//),
  // Biblioteki bez zależności - własne chunki zamiast zapadania się w chunk wejściowy. zod
  // i tailwind-merge są nadal statycznie osiągalne z entry: bajtów pierwszej wizyty to nie
  // zmniejsza, ale zdejmuje ~230 kB źródeł z NAJWIĘKSZEGO pliku (budżet largest-chunk) i daje
  // trwały cache między deployami. Tylko zod TOP-LEVEL: @tanstack/react-start wozi ZAGNIEŻDŻONĄ
  // kopię zod 4 - mieszanie dwóch wersji w jednym cache-stabilnym chunku sprzęgałoby jego
  // unieważnianie z bumpami frameworka. dompurify jedzie z modułem sanityzacji (grupa `sanitize`
  // niżej).
  boot(group("vendor-zod", CHUNK_PRIORITY.leaf, isTopLevelZod)),
  boot(group("vendor-tw-merge", CHUNK_PRIORITY.leaf, /\/node_modules\/tailwind-merge\//)),
  // Ikony w DWÓCH chunkach vendorowych, nie w dziesiątkach plików: bez grupy bundler rozsypuje
  // je na 300-400-bajtowe odpryski (każda ikona współdzielona przez >=2 leniwe chunki dostaje
  // własny) - 45 takich plików kosztowało ~22 KB gzip samego narzutu, bo pliki tej wielkości
  // praktycznie się nie kompresują. Radix + sidecary: entry potrzebuje z tej rodziny TYLKO
  // `react-slot` (components/ui/button.tsx) i react-compose-refs, a płacił 38 KB gzip za dialogi,
  // tooltipy i floating-ui na każdej stronie publicznej.
  //
  // Podział boot/reszta wg osiągalności STATYCZNEJ z wejścia: tag `$initial` liczy Rolldown
  // ("statycznie importowany przez wejście albo należy do jego statycznego łańcucha zależności"),
  // a dla barrela `lucide-react` (pakiet bez efektów ubocznych, re-eksportuje ~1700 ikon)
  // rozwiązuje re-eksporty do faktycznie użytych ikon - ikona tylko re-eksportowana nie jest
  // `$initial` (test na buildzie). To zastępuje ręczne parsowanie nazw importów i listę
  // `ENTRY_MERGED_LUCIDE_IMPORTERS` z dawnego `bootVendorSplit.ts`. Domknięcie: zależności modułu
  // `$initial` też są `$initial`, a grupa bootowa wybiera przed resztą, więc krawędzie biegną
  // wyłącznie reszta -> boot (ikony niebootowe importują `createLucideIcon` z `-boot`).
  boot(group("vendor-lucide-boot", CHUNK_PRIORITY.boot, LUCIDE_RE, ["$initial"])),
  boot(group("vendor-radix-boot", CHUNK_PRIORITY.boot, isRadixFamily, ["$initial"])),
  // Ikony, po które nie sięga żaden moduł czytelnika (biblioteka widgetów, trasy /admin), w osobnym
  // pliku - wybiera przed resztą rodziny (remis priorytetów rozstrzyga kolejność). Obie części
  // importują wyłącznie `-boot`, więc są od siebie niezależne. Reguła: scripts/lib/adminIcons.ts.
  {
    debugName: "vendor-lucide-admin",
    name: (id, ctx) => (isAdminOnlyIcon(id, ctx) ? "vendor-lucide-admin" : null),
    test: LUCIDE_RE,
    priority: CHUNK_PRIORITY.family,
  },
  group("vendor-lucide", CHUNK_PRIORITY.family, LUCIDE_RE),
  group("vendor-radix", CHUNK_PRIORITY.family, isRadixFamily),
  // Ciężkie kontrolki nie są potrzebne nagłówkowi publicznemu - poza wspólnym chunkiem
  // prymitywów. Priorytet NIŻSZY od rodziny, więc ich zależności (popper, floating-ui, prymitywy)
  // zostają w vendor-radix(-boot). Jedyna zależność między nimi: context-menu -> menu, w tej samej
  // grupie (sprawdzone na zainstalowanych `package.json` - test).
  group("vendor-radix-select", CHUNK_PRIORITY.heavyRadix, (id) => heavyRadix(id) === "select"),
  group("vendor-radix-slider", CHUNK_PRIORITY.heavyRadix, (id) => heavyRadix(id) === "slider"),
  group(
    "vendor-radix-scroll-area",
    CHUNK_PRIORITY.heavyRadix,
    (id) => heavyRadix(id) === "scroll-area",
  ),
  group("vendor-radix-menu", CHUNK_PRIORITY.heavyRadix, (id) => heavyRadix(id) === "menu"),
  // Listwa prawna stopki (~1 KB): leniwy chunk wyspy stopki, serwer renderuje ją statycznie.
  // Importuje wyłącznie z vendor-react, vendor-tanstack i vendor-i18n. NAZWĘ sprawdza graf
  // artefaktu w e2e/legal-links.boot-home.spec.ts. `import()` dostaje pustą fasadę
  // `LegalLinks-*.js` (dynamiczne wejście w chunku grupy), która reeksportuje ten chunk. Statyczny
  // import z `Footer.tsx` dla gałęzi SSR robi z listwy moduł `$initial`, więc ta grupa MUSI
  // wybierać przed `app-initial` - inaczej kod listwy trafiłby do bootu (test na fiksturze).
  group("legal-links", CHUNK_PRIORITY.app, endsWith("/src/components/footer/LegalLinks.tsx")),
  // Leniwy toaster razem ze swoim SDK (biblioteka sonner importuje wyłącznie react/react-dom).
  // Opakowanie `ui/sonner.tsx` dokłada krawędź do vendor-i18n (etykieta regionu toastów) - też
  // do wyższego priorytetu.
  group(
    "vendor-sonner",
    CHUNK_PRIORITY.app,
    (id) => id.endsWith("/src/components/ui/sonner.tsx") || id.includes("/node_modules/sonner/"),
  ),
  // Rdzenie słownika (`lib/locale/pl.ts`, `lib/locale/en.ts`): `lib/i18n.ts` ładuje AKTYWNY
  // język przez `import()` pod top-level await. Słownik nie może nigdy trafić do `app-initial` -
  // fasada `export{…}from"./app-initial-*.js"` za `await` w tym samym chunku to cykl TLA, w którym
  // chunk czeka na fasadę, a fasada na niego: hydratacja nie rusza (zmierzone na podglądzie, który
  // nie liczy tagu `$initial` i brał słowniki do bootu). Własna grupa PRZED `app-initial` robi z
  // granicy kontrakt, a nie skutek uboczny tagu. Moduły nie mają importów, więc grupa niczego
  // nie zabiera; nazwy `pl`/`en` zostawiają pliki `pl-*.js`/`en-*.js` (hint słownika w
  // `localeChunkPlugin`, asercja `/assets/pl-` w e2e/boot-timing.spec.ts).
  group("pl", CHUNK_PRIORITY.app, endsWith("/src/lib/locale/pl.ts")),
  group("en", CHUNK_PRIORITY.app, endsWith("/src/lib/locale/en.ts")),
  // Statyczne domknięcie wejścia poza grupami wyżej (kod aplikacji, moduły opcji tras, runtime
  // bootstrapu Start, drobne pakiety bez grupy) - w JEDEN chunk zamiast setek chunków wspólnych
  // (nagłówek pliku, „DOMKNIĘCIE BOOTU W JEDNYM CHUNKU"). Test łapie każdy moduł, zawęża go tag
  // `$initial`, a wyjątek `group()` zostawia moduł wejściowy w `index-*`. Wybiera po grupach
  // bootowych i vendorowych, a PRZED rodzinami leniwymi niżej. Tu trafia też `DynamicIcon`
  // (chrome nagłówka) razem z helperem preloadu Vite.
  boot(group("app-initial", CHUNK_PRIORITY.initial, () => true, ["$initial"])),
  // ── RODZINY LENIWE (nagłówek pliku, „GRUPY LENIWE PONIŻEJ `app-initial`") ──
  // Sanityzacja HTML-u: dompurify + `sanitize.ts` + strażnik silnika - zawsze razem (treść
  // wpisu, karty z zajawką). Importuje ją rodzina treści wpisu, więc priorytet wyższy od niej.
  group(
    "sanitize",
    CHUNK_PRIORITY.lazyBase,
    (id) =>
      id.includes("/node_modules/dompurify/") ||
      anyOf("/src/lib/sanitize.ts", "/src/lib/sanitizeEngineGuard.ts")(id),
  ),
  // Konwersje analityki: importuje je karta wpisu ORAZ formularze kontaktowe. Osobno, bo jako
  // zależność karty wciągnęłyby formularzom kod karty (+2,7 KB gzip na stronach z formularzem).
  group("conversions", CHUNK_PRIORITY.lazyBase, endsWith("/src/lib/analytics/conversions.ts")),
  // Paleta wykresów (~14 KB): importuje ją rdzeń wykresów niżej (`parse.ts`), ale też moduły
  // spoza wykresów - bilet w portfelu (`contrastRatio`), plan sali, rejestr bloków. Osobno, bo
  // jako zależność `dataviz-core` dawałaby tamtym stronom cały model wykresów (+~23 KB surowo).
  // Priorytet wyższy od `dataviz-core`, który ją importuje (zasada priorytetów).
  group("chart-palette", CHUNK_PRIORITY.lazyBase, endsWith("/src/lib/charts/palette.ts")),
  // Treść wpisu i strony: przypisy, przygotowanie treści, ręczny spis treści, nagłówki,
  // shortcode'y WordPressa i parser osadzeń. `shortcodes.ts` importują renderer bloków,
  // `ContentRenderer`, widget tekstu buildera i import WordPressa - bez grupy Rolldown
  // odrywał go (z `embed.ts`) w osobny chunk, a seria bootu wpisu rosła o plik
  // (`bootBurstCount`, 2026-10-24).
  group(
    "post-content",
    CHUNK_PRIORITY.lazy,
    anyOf(
      "/src/components/Footnotes.tsx",
      "/src/lib/footnotes/navigation.ts",
      "/src/lib/content/prepareContent.ts",
      "/src/lib/manualToc.ts",
      "/src/lib/content/contentEngine.ts",
      "/src/lib/builder/headings.ts",
      "/src/lib/content/shortcodes.ts",
      "/src/lib/content-model/richTextHtml.ts",
      "/src/lib/blocks/embed.ts",
    ),
  ),
  // Karta wpisu archiwów i strony głównej z odznaką sponsorowaną.
  group(
    "post-card",
    CHUNK_PRIORITY.lazy,
    anyOf(
      "/src/components/molecules/PostListCard.tsx",
      "/src/components/post/SponsoredBadge.tsx",
      "/src/lib/i18n-sponsored.ts",
    ),
  ),
  // Koordynator nakładek (baner zgód, popupy, slide-up stopki), jego zegar od nawigacji i sam
  // slide-up: strona główna, archiwa i wpis pobierają je zawsze razem.
  group(
    "overlay",
    CHUNK_PRIORITY.lazy,
    anyOf(
      "/src/lib/overlayCoordinator.ts",
      "/src/components/popups/sinceNavigationStart.ts",
      "/src/components/ads/FooterSlideup.tsx",
    ),
  ),
  // Formularz kontaktowy i lista oczekujących (strona główna, wpis, kontakt): funkcja serwerowa,
  // limity pól, pole z etykietą i hook wywołania. Cztery pliki po 0,3-0,7 KB.
  group(
    "contact-form",
    CHUNK_PRIORITY.lazy,
    anyOf(
      "/src/lib/contact.functions.ts",
      "/src/lib/forms/contactLimits.ts",
      "/src/components/ui/floating-input.tsx",
      "/@tanstack/react-start/dist/esm/useServerFn.js",
    ),
  ),
  // Pole tekstowe i odczyt nazwy pola z etykiety, wspólny dla kontrolek formularza.
  group(
    "form-input",
    CHUNK_PRIORITY.lazy,
    anyOf("/src/components/ui/input.tsx", "/src/components/ui/fieldLabel.ts"),
  ),
  // Włączone moduły społeczności: ustawienie, hook i jego wersja dla klubów (razem 0,4 KB).
  group(
    "community-modules",
    CHUNK_PRIORITY.lazy,
    anyOf(
      "/src/lib/community/modulesSettings.ts",
      "/src/lib/community/useCommunityModules.ts",
      "/src/lib/clubs/useClubsModule.ts",
    ),
  ),
  // Atom ikon rodzaju wątku klubu (~1,5 KB, fala 2, 2026-10-05): na Rollupie łączenie małych
  // chunków wkleiło go do wejścia razem z całym `vendor-lucide` (+18 KB gzip w domknięciu bootu
  // każdej strony). Leniwy - poza `$initial`, więc jego ikony spoza zestawu bootowego idą do
  // `vendor-lucide`, który ładuje dopiero ten chunk; `DynamicIcon` importuje z `app-initial`.
  group(
    "club-thread-kind-icon",
    CHUNK_PRIORITY.lazy,
    endsWith("/src/components/clubs/atoms/ClubThreadKindIcon.tsx"),
  ),
  // RODZINY SERII BOOTU WPISU (`/$`, bramka `bootBurstCount` w
  // scripts/performance/document-weight-budgets.post.json, 2026-10-19). Bez grup Rolldown dzieli
  // rodzinę modułów według ZBIORU IMPORTERÓW każdego modułu, więc nowy importer jednego pliku
  // gdziekolwiek w aplikacji odrywa ten plik od reszty rodziny w osobny chunk - a wpis, który
  // ładuje całą rodzinę, dostaje o jedno żądanie więcej. Seria wpisu urosła tak ze 115 do 121
  // plików (artefakt origin/main e6620f60 wobec ba84bcc4): panel analityki huba
  // (`BenchmarkTierBadge`, `biChart`) oderwał `charts/roles` i `charts/status`, dymek
  // udostępniania odsłuchu (`AudioSharePopover`) - słownik `i18n-share`; doszły też nowe moduły
  // (`access/keys`, `billing/enquiryPlans`, `sectionLabelVariants` przez `BlockSliderArrow`).
  // Dwie grupy niżej trzymają rodziny ładowane na wpisie zawsze razem w JEDNYM pliku każda.
  //
  // Rdzeń wykresów: model (typy, role kolorów, statusy, wygładzanie, źródła, styl serii,
  // parser konfiguracji) i hook odsłaniania wykresu przy przewijaniu. Czyste moduły bez efektów
  // ubocznych, importujące wyłącznie siebie nawzajem, paletę (`chart-palette`, wyżej) i kod
  // bootu. Treść wpisu potrzebuje parsera zawsze (bibliografia źródeł w przypisach bloków), więc
  // wpis pobierał sześć plików (`types`, `sources`, `roles`, `status`, `palette`,
  // `useRevealOnScroll`) - teraz dwa.
  group(
    "dataviz-core",
    CHUNK_PRIORITY.lazy,
    anyOf(
      "/src/lib/charts/types.ts",
      "/src/lib/charts/roles.ts",
      "/src/lib/charts/status.ts",
      "/src/lib/charts/smooth.ts",
      "/src/lib/charts/sources.ts",
      "/src/lib/charts/seriesStyle.ts",
      "/src/lib/charts/parse.ts",
      "/src/hooks/useRevealOnScroll.ts",
    ),
  ),
  // Powierzchnie udostępniania i zapisu wpisu (`FloatingShareBar` w pasku bocznym,
  // `ReadingHeader`, dymek udostępniania odsłuchu): słownik `i18n-share`, przycisk zapisu z hookami
  // zapisu i zakładek, `rafThrottle`. Ten sam skład co chunk bazy sprzed dymka (`rafThrottle-*`)
  // plus `useBookmarks`, którego grupa i tak zabiera jako zależność `useSaveArticle`: wpis pobiera
  // jeden plik zamiast trzech. Pasek odsłuchu (leniwy, po starcie odtwarzania) i lista zapisanych
  // pobierają ~8 KB surowo więcej - na wpisie, skąd zwykle startuje odsłuch, plik już jest.
  group(
    "share-surface",
    CHUNK_PRIORITY.lazy,
    anyOf(
      "/src/lib/i18n-share.ts",
      "/src/components/atoms/SaveArticleButton.tsx",
      "/src/hooks/useSaveArticle.ts",
      "/src/hooks/useBookmarks.ts",
      "/src/lib/rafThrottle.ts",
    ),
  ),
  // Oprawa wpisu poza treścią: styl, dane wpisu dla widgetów, pola własne, adnotacja sponsora
  // (słownik z grupy karty wpisu) i szablony stron. Poza wpisem i jego podglądem sięga po nie
  // tylko panel.
  group(
    "post-view",
    CHUNK_PRIORITY.lazyDependent,
    anyOf(
      "/src/components/PostContentStyle.tsx",
      "/src/lib/content/currentPostContext.ts",
      "/src/lib/profile/canonicalBio.ts",
      "/src/components/post/CustomMetaList.tsx",
      "/src/components/post/atoms/MetaValueItem.tsx",
      "/src/lib/customMeta.ts",
      "/src/components/post/SponsoredDisclosure.tsx",
      "/src/lib/pageTemplates.ts",
    ),
  ),
  // Siatka archiwum ze stronicowaniem i reklamą w strumieniu - importuje kartę wpisu.
  group(
    "archive-grid",
    CHUNK_PRIORITY.lazyDependent,
    anyOf(
      "/src/components/archive/PaginatedPostGrid.tsx",
      "/src/components/archive/layouts/ArchivePagination.tsx",
      "/src/components/archive/ArchivePostList.tsx",
      "/src/components/ads/useInFeedAds.tsx",
    ),
  ),
];

/**
 * Chunk modułu pomocniczego Rolldowna (`\0rolldown/runtime.js`, interop CJS). Nie jest grupą -
 * Rolldown wydziela go sam (komentarz grupy vendor-react) - a importuje go `app-initial`, więc
 * należy do domknięcia bootu na tych samych warunkach co grupy `boot(...)` (sprawdza
 * check:entry-purity).
 */
export const ROLLDOWN_RUNTIME_CHUNK = "rolldown-runtime";

/**
 * Nazwy chunków (`[name]` bez hasha) STATYCZNEGO DOMKNIĘCIA WEJŚCIA: grupy oznaczone `boot(...)`
 * i runtime Rolldowna. Wejście (`index-*`) pomijamy - żaden chunk go nie importuje, więc nie
 * pojawia się w żadnej liście preloadu.
 */
export const BOOT_CHUNK_NAMES: readonly string[] = [
  ...CLIENT_CHUNK_GROUPS.flatMap((definition) =>
    BOOT_GROUPS.has(definition) && definition.debugName ? [definition.debugName] : [],
  ),
  ROLLDOWN_RUNTIME_CHUNK,
];

/**
 * `output.codeSplitting` środowiska `client` obu presetów. Świeża tablica przy każdym wywołaniu,
 * więc żaden config ani wtyczka nie dostaje referencji do stałej modułu.
 */
export function clientCodeSplitting(): Rolldown.CodeSplittingOptions {
  return { groups: [...CLIENT_CHUNK_GROUPS] };
}
