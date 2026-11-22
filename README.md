# New European Strategies

**Strategiczne myślenie, nowe perspektywy · Strategic thinking, new perspectives**

Platforma analiz, danych i doradztwa strategicznego.
A platform for analysis, data and strategic advisory.

[Wersja polska](#wersja-polska) · [English version](#english-version)

---

<a id="wersja-polska"></a>

# Wersja polska

## O New European Strategies

New European Strategies to **niezależny think-tank zajmujący się bezpieczeństwem Europy
i geopolityką**: analizy, raporty, wywiady i policy papers na temat gry mocarstw. Obok pracy
analitycznej organizacja prowadzi format zamkniętych spotkań eksperckich oraz doradztwo
strategiczne dla instytucji publicznych i sektora prywatnego w Europie Środkowo-Wschodniej.

## Czym jest ta platforma

To **własna platforma wydawnicza i operacyjna** NES - nie serwis oparty na gotowym CMS-ie.
W jednym repozytorium mieszczą się warstwy, które na rynku zwykle kupuje się jako pięć albo sześć
osobnych produktów: system zarządzania treścią z dwoma silnikami redakcyjnymi, własny page builder,
silnik wydarzeń z obsługą na miejscu, członkostwo i monetyzacja, newsletter ze ścieżkami
komunikacji, CRM, hub przychodu i lejka, kluby dyskusyjne, komunikator, wyszukiwarka, analityka
oraz warstwa wielonajemcy.

Platforma jest zbudowana jako aplikacja renderowana na serwerze, działająca na brzegu sieci,
z dwujęzycznym interfejsem (polski i angielski) i pełną izolacją danych między obszarami roboczymi.

| Wymiar                                 | Stan                                   |
| -------------------------------------- | -------------------------------------- |
| Moduły domenowe                        | **23** oraz 3 powierzchnie przekrojowe |
| Udokumentowane funkcjonalności         | **428**                                |
| Pliki kodu produkcyjnego               | **4 892** (1 127 008 linii)            |
| Pliki testowe                          | **4 035**                              |
| Testy warstwy danych (pgTAP)           | 277 plików, 6 380 asercji              |
| Testy ścieżek użytkownika (Playwright) | 41 plików, 420 testów (6 konfiguracji) |
| Bramki jakości w CI (`check:*`)        | **29**                                 |
| Migracje bazy danych                   | 1 333 (+ generowane lustro `drizzle/`) |
| Polityki RLS w stanie końcowym         | 690 na 312 tabelach                    |

Liczniki odzwierciedlają stan repozytorium na 2026-11-22 (HEAD `31931ec75`) i są liczone tymi
samymi definicjami co w wydaniu 14 audytu (`bun scripts/audit/verify-edition-14.mjs --zywe`):
pliki i linie z drzewa plików, asercje pgTAP i polityki RLS bibliotekami repozytorium, testy
Playwright z `playwright test --list` dla każdej konfiguracji (plus test integracyjny liczony ze
źródła), bramki CI jako skrypty `check:*` uruchamiane w `.github/workflows/ci.yml`. `drizzle/` to
od 2026-10-25 lustro `supabase/migrations/` generowane `bun run migrations:mirror`, nie osobny pas.
Liczba funkcjonalności pochodzi z rejestru wydania 14 audytu, a wskaźniki pokrycia - z jego
pomiaru z 2026-10-18 (drzewo `346012635`); od tamtej pory nie były mierzone ponownie.

## Moduły

### Treść i doświadczenie czytelnika

| #   | Moduł                                | Zakres                                                                                                                                                                        |
| --- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Wpisy: doświadczenie czytelnika      | paywall i metering, audio wpisu (TTS) z globalnym paskiem odtwarzacza i udostępnianiem, układy wpisu, spis treści i przypisy, kluczowe wnioski, wpisy powiązane, lista lektur |
| 2   | Edytor wpisów i workflow redakcyjny  | panele edytora, obieg szkic → recenzja → publikacja, rewizje i przywracanie, autozapis, obecność edytorska                                                                    |
| 3   | Silniki treści: bloki + page builder | silnik bloków typu Gutenberg dla wpisów, page builder typu Elementor dla stron, panele właściwości widgetów, tokeny projektowe, sanityzacja HTML, import z WordPressa         |
| 4   | Strony, wygląd, motyw, media, import | szablony stron i archiwów, motyw i kolory globalne, biblioteka mediów z przycinaniem, ikony i marka                                                                           |
| 5   | Strona główna, archiwa, chrome       | sekcje strony głównej, archiwa kategorii i tagów, nagłówek, stopka, mega menu, chrome mobilny                                                                                 |
| 7   | Typy treści specjalne                | podcast jako sieć programów, tracker legislacyjny, huby ekspertów, programy badawcze, web stories, biblioteka plików, quizy i mapy                                            |
| 8   | SEO, feedy, dane strukturalne        | meta i JSON-LD z tożsamością organizacji, hreflang, mapy witryny, kanały RSS, udostępnianie i Open Graph, monitor linków                                                      |

### Społeczność, komunikacja i relacje

| #   | Moduł                                     | Zakres                                                                                                                                                                                                                                                                                |
| --- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 6   | Wyszukiwarka                              | indeks i zapytania, nakładka wyszukiwania z podpowiedziami składni zapytań, wyszukiwanie głosowe, filtry fasetowe, zapisane wyszukiwania                                                                                                                                              |
| 9   | Czat / komunikator                        | rozmowy i wiadomości, kompozytor ze wzmiankami, załączniki, obecność, motywy rozmowy                                                                                                                                                                                                  |
| 10  | Sieć / networking                         | zaproszenia, obserwowanie, katalog osób i organizacji                                                                                                                                                                                                                                 |
| 11  | Newsletter i e-mail                       | zapis z podwójnym potwierdzeniem, osobna zgoda na pomiar otwarć i klików (pomiar dopiero po potwierdzeniu skrzynki), kampanie i wysyłka, ścieżki komunikacji, kreator treści maila, dostarczalność (SPF/DKIM, odbicia), wypis cofający zgodę w CRM, popup zapisu, poczta transakcyjna |
| 12  | Realtime / powiadomienia / web-push       | kanały czasu rzeczywistego, centrum powiadomień, web-push, zgody komunikacyjne, dzienny skrót                                                                                                                                                                                         |
| 16  | Społeczność: kluby, komentarze, moderacja | kluby dyskusyjne z macierzą dostępu, wątki, zgłoszenia członkowskie, odznaki, ankiety, Q&A, komentarze i kolejka moderacji                                                                                                                                                            |
| 18  | CRM                                       | kontakty, firmy, lejek, zadania, import i eksport CSV, behawioralny scoring leadów, oś leada ze ścieżkami komunikacji                                                                                                                                                                 |

### Monetyzacja i konta

| #   | Moduł                                                | Zakres                                                                                                                                                                |
| --- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 13  | Monetyzacja: checkout / subskrypcje / billing        | checkout Stripe, plany i cennik z limitem miejsc w planie zespołowym, dołączenie do członkostwa, uzgadnianie płatności, panel rozliczeń                               |
| 14  | Monetyzacja: kupony / darowizny / prezenty / reklamy | kupony (także B2B), darowizny, podarowane wpisy w modelu „udostępnij pełny artykuł", reklamy i sponsoring z ramką w piaskownicy                                       |
| 15  | Profil i konto                                       | profil publiczny, portal logowania z magic link, MFA, reset hasła, ochrona przed brute force, dane konta i eksport RODO, zainteresowania i personalizacja, onboarding |
| 21  | Rekrutacja / kariera                                 | ogłoszenia, formularz zgłoszenia z załącznikiem CV, retencja dokumentów, panel rekrutacyjny                                                                           |

### Wydarzenia

| #   | Moduł                                          | Zakres                                                                                                                                                                                                                                                                                       |
| --- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 22  | Wydarzenia: event builder, rejestracja, onsite | katalog i typy wydarzeń, studio wydarzenia, agenda z sesjami i ścieżkami, rejestracja z polami i zgodami, bilety i pakiety, sponsorzy i partnerzy, giełda spotkań 1-1, odprawa na miejscu ze skanowaniem i identyfikatorami, publiczny portal wydarzenia, widgety wydarzeń w builderze stron |

### Platforma i operacje

| #   | Moduł                                                 | Zakres                                                                                                                                                                                                                                                                   |
| --- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 17  | Analityka i BI                                        | zbieranie zdarzeń, warstwa semantyczna metryk, panele BI z wykresami, integracje GA4 i Search Console, panel pikseli reklamowych (Meta, Google Ads, LinkedIn, X) uruchamianych po zgodzie marketingowej, Core Web Vitals, błędy klienta                                  |
| 19  | Ustawienia / integracje / users / multi-tenant / RODO | ustawienia serwisu, użytkownicy i role, macierz uprawnień, izolacja najemcy, feature flags, zgody i banner cookie, retencja danych z karencją, integracje zewnętrzne                                                                                                     |
| 20  | Platforma: rdzeń (backend, infrastruktura, SSR)       | warstwa funkcji serwerowych, klient bazy danych, SSR i cache brzegowy, obsługa błędów, bramki CI; jądro współdzielone przez domeny (sesja `useAuth`, ustawienia serwisu, meta SEO, zakres najemcy, zgody CMP - lista `PLATFORM_CORE` w `scripts/taxonomy/moduleMap.mjs`) |
| 23  | Warstwa aplikacji: trasy, router, start               | trasy publiczne i panelu spoza domen, router, wejścia klienta i serwera - kompozycja, której wolno znać domeny; nic jej nie importuje                                                                                                                                    |

### Hub „Przychód i lejek”

Panel `/admin/revenue` zbiera w jednym miejscu przychód, retencję, lejek, dostęp i ofertę.
Składa się z kokpitu wskaźników, diagnostyki 55 reguł z wyciszeniami i mapą systemu (chipy sygnału
w ekranach modułów), ścieżek komunikacji z edytorem kanwy i silnikiem uruchamianym
w harmonogramie zadań oraz z osobnej zgody na pomiar w newsletterze. Reguły diagnostyki czytają
dane monetyzacji, newslettera, CRM, wydarzeń i klubów. Taksonomia nie wydziela huba jako
osobnego modułu: jego kod należy głównie do rdzenia platformy (20) i powłoki panelu. Obsługa
i wycofanie: `docs/RUNBOOK_HUB_PRZYCHOD_LEJEK.md`.

### Powierzchnie przekrojowe

| Powierzchnia                     | Zakres                                                             |
| -------------------------------- | ------------------------------------------------------------------ |
| Powłoka panelu administracyjnego | wspólna rama panelu, atomy i molekuły interfejsu administracyjnego |
| Design system                    | 50 komponentów bazowych w `components/ui`                          |
| Słowniki i18n                    | 199 plików słownikowych, parytet polskiego i angielskiego          |

## Architektura

**Dwa silniki treści, jeden model danych.** Wpisy redakcyjne powstają w silniku bloków
(model zbliżony do Gutenberga), strony w page builderze (model zbliżony do Elementora). Wybór
silnika jest rozstrzygany w jednym punkcie dyspozycji, a warstwa content-model utrzymuje rozdział
między nimi. Konwencja i uzasadnienie tej hybrydy są opisane w `docs/ARCHITECTURE.md`.

**Wielonajemca od strony hosta.** Adres hosta jest rozwiązywany na najemcę przed routerem, w oparciu
o kontrakt zaufanego hosta na granicy brzegowej. Izolacja danych jest wymuszana w bazie politykami
RLS wiążącymi `tenant_id`, a nie wyłącznie w kodzie aplikacji, więc obszar roboczy jednej
organizacji nie może odczytać danych innej.

**Szyna zdarzeń domenowych.** Moduły komunikują się przez tabelę `domain_events`, co daje spójność
między modułami, korelację zmian, optymistyczne mutacje w interfejsie i unieważnianie cache
w oparciu o mapę zdarzeń.

**SSR z dwupoziomowym cache dokumentów.** Pierwszy poziom to pamięć izolatu, drugi to cache brzegowy
z kluczem wersjonowanym przy czyszczeniu. Odświeżanie biegnie za odpowiedzią, więc czytelnik nie
czeka na ponowny render. Klucz cache jest prefiksowany hostem najemcy, a nagłówki serwowane
z trafienia są budowane od zera z białej listy. Przeglądarki - także Lighthouse i PageSpeed
Insights - dostają dokument strumieniem, a automaty indeksujące wariant wyrenderowany w całości.

**Jedno źródło migracji.** Migracje powstają wyłącznie w `supabase/migrations/`; `drizzle/` to
generowana kopia dla kanału wdrożeń Lovable (`bun run migrations:mirror`). Bramka
`check:migration-immutability` pilnuje, że migracja obecna w bazie porównania nie znika ani nie
zmienia treści, a rejestr drizzle rośnie wyłącznie przez dopisanie. Procedura wdrożenia:
`docs/RUNBOOK_MIGRACJE_LOVABLE.md`.

**Wydanie przez ruleset gałęzi `main`.** Wymagane statusy (`Required release checks` z potoku CI
oraz zadania E2E) deklaruje `governance/release/main-ruleset.json`. `check:main-ruleset` sprawdza
zgodność tego pliku z workflowami i CODEOWNERS, a codzienny przebieg `release-governance.yml` -
czy GitHub naprawdę go stosuje.

**Organizacja komponentów.** Komponenty mieszkają w katalogach nazwanych od funkcji lub roli
i są importowane bezpośrednio ze pliku. Katalogi `atoms/` i `molecules/` na najwyższym poziomie są
grupami tematycznymi wspólnych primitywów; panel buildera utrzymuje własny, konsekwentny podział
`ui/{atoms,molecules,organisms}`.

## Stos technologiczny

| Warstwa                 | Technologia                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------- |
| Framework               | TanStack Start 1.169, TanStack Router 1.170                                         |
| Interfejs               | React 19.2, TypeScript 5.9 i 7.0 (`tsgo`), Tailwind CSS 4.3                         |
| Dane po stronie klienta | TanStack Query 5.104 (726 plików na jednej dyscyplinie danych)                      |
| Granica serwera         | funkcje serwerowe (`createServerFn`) w 138 plikach                                  |
| Baza danych             | PostgreSQL przez Supabase (`@supabase/supabase-js` 2.119), RLS jako granica najemcy |
| Płatności               | Stripe 23                                                                           |
| Internacjonalizacja     | i18next 26, react-i18next 17                                                        |
| Walidacja               | Zod 4                                                                               |
| Wykresy                 | Własny silnik SVG (`src/components/charts` + `src/lib/charts`), bez zależności      |
| Build                   | Vite 8.3 (Rolldown, Oxc)                                                            |
| Testy                   | Vitest 5.1, Playwright 1.65, pgTAP                                                  |

Liczby plików w tabeli to pliki produkcyjne `src/` (bez testów) importujące `@tanstack/react-query`
i wywołujące `createServerFn(`, stan na 2026-11-22.

## Jakość jako infrastruktura

Repozytorium traktuje kontrakty jakości jako kod wykonywalny, nie jako zalecenia w dokumentacji.

- **29 bramek `check:*` w potoku CI** pilnuje reguł domenowych, nie stylu: zakresu najemcy
  w politykach RLS, kontraktu RPC z migracjami, bezpiecznego odtwarzania migracji i ich
  niezmienności, sanitizacji HTML, zgodności rulesetu `main` z kanałem wdrożeń, budżetów rozmiaru
  paczek, czystości wejść i grafu chunków.
- **PR blokuje status `Required release checks`** (zadania `verify`, `test-shards`, `build`,
  `pgtap`, `pg-harness`) oraz zadania E2E. Budżety wydajności (`check:bundle`,
  `check:entry-purity`, `check:server-entry-purity`) jadą tylko na `main` i w przebiegach ręcznych.
- **Pokrycie nie jest bramką CI**: `bun run test:coverage` liczy je lokalnie z jednym progiem
  globalnym; progi per ścieżka usunięto 2026-10-05.
- **277 plików pgTAP z 6 380 asercjami** dowodzą zachowania warstwy danych: izolacji najemcy,
  polityk RLS, kontraktów RPC i triggerów.
- **Cztery uprzęże odtwarzające migracje** sprawdzają, że pełna historia 1 333 migracji wykonuje
  się na czystej bazie i że schemat po nich zachowuje się tak, jak deklaruje.
- **Zgodność HTML dokumentów SSR** sprawdza Nu Html Checker (`check:html-conformance`, tryb
  raportu): każdy komunikat jest świadomie zaakceptowanym odstępstwem, znanym długiem albo nowym
  problemem.
- **Parytet polskiego i angielskiego jest bramką**, nie konwencją: kompletność obu słowników jest
  warunkiem przejścia potoku CI.
- Pokrycie testami mierzone providerem `istanbul` (`coverage` w `vitest.config.ts`) na całym `src/`, z plikami
  bez testów w mianowniku: **95,69% linii i 94,05% funkcji** w ostatnim pełnym pomiarze z 2026-10-18
  (drzewo `346012635`, po ograniczeniu suity 2026-10-05), w którym wykonano 86 026 przypadków
  testowych na 3 421 plikach.

Pełna metodologia i wyniki kolejnych pomiarów: `docs/AUDYT_POKRYCIA_TESTAMI_MODULY_FUNKCJE_2026-08-18.md`.

## Struktura repozytorium

```
src/
  routes/          trasy publiczne i panelu (routing plikowy)
  components/      komponenty w katalogach funkcjonalnych
  lib/             logika domenowa, silniki treści, klienci, i18n
  integrations/    klient bazy danych i typy generowane
  test/            fixture'y i harnessy współdzielone przez testy
supabase/
  migrations/      1 333 migracje SQL (jedyne źródło)
  tests/           277 plików pgTAP
drizzle/           generowane lustro migracji dla kanału wdrożeń Lovable
e2e/               ścieżki użytkownika (Playwright); e2e-ab/ i e2e-performance/ - testy A/B i wydajności
integration/       test integracyjny płatnego cyklu wydarzenia
governance/        ruleset gałęzi main i właściciele kodu
scripts/           bramki CI, uprzęże, taksonomia modułów
tools/             shim `tsgo` (natywny TypeScript 7)
docs/              architektura, audyty, runbooki, zapisy wdrożeń
```

## Uruchomienie lokalne

```bash
bun install                  # instalacja zależności
cp .env.example .env         # konfiguracja środowiska
bun run dev                  # serwer deweloperski
```

Praca z jakością:

```bash
bun run verify:blocking      # bramki PR lokalnie: verify:static, typecheck, lint, test
bun run test                 # suita jednostkowa i komponentowa (Vitest)
bun run test:coverage        # pomiar pokrycia z jednym progiem globalnym
bun run test:e2e             # ścieżki użytkownika (Playwright)
bun run typecheck            # kontrola typów
bun run lint                 # ESLint
bun run format               # Prettier
```

Build produkcyjny: `bun run build`, podgląd artefaktu: `bun run preview`. Pełna lista poleceń
odpowiadających zadaniom CI: `docs/ARCHITECTURE.md`, rozdział 3.

### Wersje narzędzi

- **Node i Bun** mają jedno źródło w korzeniu repozytorium: `.node-version` (Node 24.22.0)
  i `.bun-version` (Bun 1.4.3). Czyta je każdy krok `setup-node` i `setup-bun` w workflowach CI
  (`node-version-file`, `bun-version-file`), więc podbicie to zmiana jednego pliku. `bun.lock`
  zostaje przy `lockfileVersion: 1`: Bun 1.4 zapisuje v2 tylko dla świeżego lockfile'a, dlatego
  lockfile'a się nie usuwa ani nie generuje od zera.
- **TypeScript występuje w dwóch wersjach, celowo.** `typescript` 5.9 to wydanie z JS API,
  którego potrzebują typescript-eslint (peer `<6.1`), bramki `src/lib/ci/*`
  (`import ts from "typescript"`) i `typecheck:scripts`. Polecenie `tsgo` (`typecheck:tsc`,
  `typecheck:e2e`) to natywny TypeScript 7.0.2 przez shim `tools/tsgo` (`@nes-tools/tsgo`).
  Stabilny TS 7 wystawia wyłącznie bin `tsc`, a dwa pakiety z binem `tsc` bun linkuje zależnie
  od kolejności nazw - dlatego TS 7 siedzi zagnieżdżony pod shimem, który wystawia tylko `tsgo`.
  Shim zastąpił `@typescript/native-preview`, którego ostatni build wyczerpywał ponad 14 GB
  pamięci na typach TanStack.
- **Vitest 5** działa z `clearMocks: false`, czyli z semantyką Vitesta 4 (uzasadnienie
  w `vitest.config.ts`); raporty i załączniki trafiają do `.vitest/`, pokrycie do `coverage/`.
- **Supabase CLI** w CI jest przypięte do 2.111.0 (`ci.yml`, `e2e.yml`), bo jego wersja wybiera
  obrazy lokalnego Postgresa.

## Dokumentacja

| Dokument                                                   | Zawartość                                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `docs/ARCHITECTURE.md`                                     | konwencje, silniki treści, warstwa wielonajemcy, szyna zdarzeń, bramki jakości |
| `docs/AUDYT_POKRYCIA_TESTAMI_MODULY_FUNKCJE_2026-08-18.md` | pomiar pokrycia moduł po module i funkcja po funkcji                           |
| `docs/OCENA_ARCHITEKTURA_BEZPIECZENSTWO.md`                | ocena architektury i bezpieczeństwa                                            |
| `docs/OCENA_FUNKCJI_TABELE_2026-08-14.md`                  | taksonomia modułów i funkcji                                                   |
| `docs/RUNBOOK_HUB_PRZYCHOD_LEJEK.md`                       | obsługa huba „Przychód i lejek”: mapa panelu, harmonogram, wycofanie           |
| `docs/RUNBOOK_MIGRACJE_LOVABLE.md`                         | wdrażanie migracji i lustra `drizzle/` przez kanał Lovable                     |
| `governance/release/README.md`                             | ruleset gałęzi `main` i wymagane statusy wydania                               |
| `docs/performance/`                                        | pomiary i decyzje wydajnościowe: Speed Index, zimny start Workera, CLS         |

---

<a id="english-version"></a>

# English version

## About New European Strategies

New European Strategies is an **independent think-tank on European security and geopolitics**:
analyses, reports, interviews and policy papers on great-power rivalry. Alongside its analytical
work, the organisation runs a closed-format expert convening programme and provides strategic
advisory services to public institutions and the private sector across Central and Eastern Europe.

## What this platform is

This is the **in-house publishing and operations platform** of NES, not a site built on an
off-the-shelf CMS. A single repository carries layers that the market usually sells as five or six
separate products: a content management system with two editorial engines, an in-house page builder,
an events engine with onsite operations, membership and monetisation, a newsletter suite with
communication journeys, a CRM, a revenue and funnel hub, discussion clubs, messaging, search,
analytics and a multi-tenant layer.

The platform is a server-rendered application running at the network edge, with a fully bilingual
interface (Polish and English) and data isolation enforced between workspaces.

| Dimension                       | State                                  |
| ------------------------------- | -------------------------------------- |
| Domain modules                  | **23** plus 3 cross-cutting surfaces   |
| Documented functionalities      | **428**                                |
| Production source files         | **4,892** (1,127,008 lines)            |
| Test files                      | **4,035**                              |
| Data-layer tests (pgTAP)        | 277 files, 6,380 assertions            |
| User-journey tests (Playwright) | 41 files, 420 tests (6 configurations) |
| Quality gates in CI (`check:*`) | **29**                                 |
| Database migrations             | 1,333 (+ generated `drizzle/` mirror)  |
| RLS policies in final state     | 690 across 312 tables                  |

Counts reflect the state of the repository as of 2026-11-22 (HEAD `31931ec75`) and use the same
definitions as edition 14 of the audit (`bun scripts/audit/verify-edition-14.mjs --zywe`): files
and lines from the file tree, pgTAP assertions and RLS policies counted with the repository's own
libraries, Playwright tests from `playwright test --list` for every configuration (plus the
integration test counted from source), and CI gates as the `check:*` scripts run in
`.github/workflows/ci.yml`. Since 2026-10-25 `drizzle/` is a mirror of `supabase/migrations/`
generated by `bun run migrations:mirror`, not a separate lane. The functionality count comes from
the edition 14 audit register, and the coverage figures from its measurement of 2026-10-18 (tree
`346012635`); they have not been re-measured since.

## Modules

### Content and reader experience

| #   | Module                                  | Scope                                                                                                                                                                     |
| --- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Posts: reader experience                | paywall and metering, article audio (TTS) with a global player bar and sharing, post layouts, table of contents and footnotes, key takeaways, related posts, reading list |
| 2   | Post editor and editorial workflow      | editor panels, draft → review → published flow, revisions and restore, autosave, editorial presence                                                                       |
| 3   | Content engines: blocks + page builder  | Gutenberg-style block engine for posts, Elementor-style page builder for pages, widget property panels, design tokens, HTML sanitisation, WordPress import                |
| 4   | Pages, appearance, theme, media, import | page and archive templates, theme and global colours, media library with cropping, icons and brand                                                                        |
| 5   | Homepage, archives, site chrome         | homepage sections, category and tag archives, header, footer, mega menu, mobile chrome                                                                                    |
| 7   | Special content types                   | podcast as a network of shows, legislative tracker, expert hubs, research programmes, web stories, file library, quizzes and maps                                         |
| 8   | SEO, feeds, structured data             | meta and JSON-LD with organisation identity, hreflang, sitemaps, RSS feeds, sharing and Open Graph, link monitor                                                          |

### Community, communication and relationships

| #   | Module                                 | Scope                                                                                                                                                                                                                                                                                                           |
| --- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 6   | Search                                 | index and queries, search overlay with query-syntax hints, voice search, faceted filters, saved searches                                                                                                                                                                                                        |
| 9   | Chat / messaging                       | conversations and messages, composer with mentions, attachments, presence, conversation themes                                                                                                                                                                                                                  |
| 10  | Network / networking                   | invitations, following, directory of people and organisations                                                                                                                                                                                                                                                   |
| 11  | Newsletter and email                   | double opt-in signup, separate consent to open and click measurement (measured only after the mailbox is confirmed), campaigns and delivery, communication journeys, email content builder, deliverability (SPF/DKIM, bounces), unsubscribe that withdraws consent in the CRM, signup popup, transactional mail |
| 12  | Realtime / notifications / web push    | realtime channels, notification centre, web push, communication consents, daily digest                                                                                                                                                                                                                          |
| 16  | Community: clubs, comments, moderation | discussion clubs with an access matrix, threads, membership applications, badges, polls, Q&A, comments and moderation queue                                                                                                                                                                                     |
| 18  | CRM                                    | contacts, companies, funnel, tasks, CSV import and export, behavioural lead scoring, lead timeline with communication journeys                                                                                                                                                                                  |

### Monetisation and accounts

| #   | Module                                            | Scope                                                                                                                                                              |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 13  | Monetisation: checkout / subscriptions / billing  | Stripe checkout, plans and pricing with a seat limit on the team plan, membership join, payment reconciliation, billing panel                                      |
| 14  | Monetisation: coupons / donations / gifting / ads | coupons (including B2B), donations, gifted articles in the „share full article" model, advertising and sponsorship with a sandboxed creative frame                 |
| 15  | Profile and account                               | public profile, login portal with magic link, MFA, password reset, brute-force protection, account data and GDPR export, interests and personalisation, onboarding |
| 21  | Recruitment / careers                             | job postings, application form with CV upload, document retention, recruitment panel                                                                               |

### Events

| #   | Module                                      | Scope                                                                                                                                                                                                                                                                                           |
| --- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 22  | Events: event builder, registration, onsite | event catalogue and types, event studio, agenda with sessions and tracks, registration with custom fields and consents, tickets and packages, sponsors and partners, 1-1 meeting exchange, onsite check-in with scanning and badges, public event portal, event widgets inside the page builder |

### Platform and operations

| #   | Module                                                | Scope                                                                                                                                                                                                                                                      |
| --- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 17  | Analytics and BI                                      | event collection, semantic metrics layer, BI dashboards with charts, GA4 and Search Console integrations, ad-pixel panel (Meta, Google Ads, LinkedIn, X) loaded only after marketing consent, Core Web Vitals, client errors                               |
| 19  | Settings / integrations / users / multi-tenant / GDPR | site settings, users and roles, permission matrix, tenant isolation, feature flags, consents and cookie banner, data retention with a grace period, external integrations                                                                                  |
| 20  | Platform: core (backend, infrastructure, SSR)         | server function layer, database client, SSR and edge cache, error handling, CI gates; the kernel shared by domains (`useAuth` session, site settings, SEO meta, tenant scope, CMP consents - the `PLATFORM_CORE` list in `scripts/taxonomy/moduleMap.mjs`) |
| 23  | Application layer: routes, router, start              | public and admin routes outside the domains, router, client and server entries - the composition that may know the domains; nothing imports it                                                                                                             |

### The „Revenue and funnel" hub

The `/admin/revenue` panel brings revenue, retention, funnel, access and offer into one place.
It consists of a metrics cockpit, a diagnostics layer of 55 rules with snoozing and a system map
(signal chips on module screens), communication journeys with a canvas editor and an engine run by
the job scheduler, and a separate measurement consent in the newsletter. The diagnostic rules read
monetisation, newsletter, CRM, events and clubs data. The taxonomy does not carve the hub out as
a module of its own: its code belongs mainly to the platform core (20) and the admin shell.
Operations and rollback: `docs/RUNBOOK_HUB_PRZYCHOD_LEJEK.md`.

### Cross-cutting surfaces

| Surface           | Scope                                                            |
| ----------------- | ---------------------------------------------------------------- |
| Admin shell       | shared admin frame, administrative interface atoms and molecules |
| Design system     | 50 base components in `components/ui`                            |
| i18n dictionaries | 199 dictionary files, parity between Polish and English          |

## Architecture

**Two content engines, one data model.** Editorial posts are authored in the block engine
(a Gutenberg-like model), pages in the page builder (an Elementor-like model). The engine choice is
resolved at a single dispatch point, and a content-model layer maintains the separation between them.
The convention and its rationale are documented in `docs/ARCHITECTURE.md`.

**Host-driven multi-tenancy.** The request host is resolved to a tenant ahead of the router, based on
a trusted-host contract at the edge boundary. Data isolation is enforced in the database by RLS
policies bound to `tenant_id` rather than in application code alone, so one organisation's workspace
cannot read another's data.

**Domain event bus.** Modules communicate through a `domain_events` table, which provides
cross-module consistency, change correlation, optimistic UI mutations and cache invalidation driven
by an event map.

**SSR with a two-level document cache.** The first level lives in isolate memory, the second at the
edge with a key versioned on purge. Revalidation runs behind the response, so the reader never waits
for a re-render. The cache key is prefixed with the tenant host, and headers served from a hit are
rebuilt from an allow-list. Browsers - Lighthouse and PageSpeed Insights included - receive the
document as a stream, while indexing bots get the fully rendered variant.

**A single source of migrations.** Migrations are written only in `supabase/migrations/`;
`drizzle/` is a generated copy for the Lovable deployment channel (`bun run migrations:mirror`).
The `check:migration-immutability` gate ensures that a migration present in the comparison base is
neither removed nor edited, and that the drizzle journal grows only by appending. Deployment
procedure: `docs/RUNBOOK_MIGRACJE_LOVABLE.md`.

**Releases through the `main` ruleset.** The required statuses (`Required release checks` from the
CI pipeline plus the E2E jobs) are declared in `governance/release/main-ruleset.json`.
`check:main-ruleset` verifies that file against the workflows and CODEOWNERS, and the daily
`release-governance.yml` run checks that GitHub actually enforces it.

**Component organisation.** Components live in folders named after their feature or role and are
imported directly from the file. The top-level `atoms/` and `molecules/` folders are topical
groupings of shared primitives; the builder admin UI maintains its own consistent
`ui/{atoms,molecules,organisms}` split.

## Technology stack

| Layer                | Technology                                                                          |
| -------------------- | ----------------------------------------------------------------------------------- |
| Framework            | TanStack Start 1.169, TanStack Router 1.170                                         |
| Interface            | React 19.2, TypeScript 5.9 and 7.0 (`tsgo`), Tailwind CSS 4.3                       |
| Client-side data     | TanStack Query 5.104 (726 files on a single data discipline)                        |
| Server boundary      | server functions (`createServerFn`) across 138 files                                |
| Database             | PostgreSQL via Supabase (`@supabase/supabase-js` 2.119), RLS as the tenant boundary |
| Payments             | Stripe 23                                                                           |
| Internationalisation | i18next 26, react-i18next 17                                                        |
| Validation           | Zod 4                                                                               |
| Charts               | In-house SVG engine (`src/components/charts` + `src/lib/charts`), no dependency     |
| Build                | Vite 8.3 (Rolldown, Oxc)                                                            |
| Testing              | Vitest 5.1, Playwright 1.65, pgTAP                                                  |

File counts in the table are production files in `src/` (tests excluded) that import
`@tanstack/react-query` or call `createServerFn(`, as of 2026-11-22.

## Quality as infrastructure

The repository treats quality contracts as executable code rather than documented recommendations.

- **29 `check:*` gates in the CI pipeline** enforce domain rules rather than style: tenant scope in
  RLS policies, the RPC contract against migrations, safe migration replay and migration
  immutability, HTML sanitisation, consistency of the `main` ruleset with the deployment channel,
  bundle size budgets, entry purity and the chunk graph.
- **A PR is blocked by the `Required release checks` status** (jobs `verify`, `test-shards`,
  `build`, `pgtap`, `pg-harness`) and by the E2E jobs. The performance budgets (`check:bundle`,
  `check:entry-purity`, `check:server-entry-purity`) run only on `main` and on manual runs.
- **Coverage is not a CI gate**: `bun run test:coverage` measures it locally against a single
  global threshold; the per-path thresholds were removed on 2026-10-05.
- **277 pgTAP files with 6,380 assertions** prove data-layer behaviour: tenant isolation, RLS
  policies, RPC contracts and triggers.
- **Four migration-replay harnesses** verify that the full history of 1,333 migrations executes on
  a clean database and that the resulting schema behaves as declared.
- **HTML conformance of SSR documents** is checked with the Nu Html Checker
  (`check:html-conformance`, report mode): every message is either a deliberately accepted
  deviation, known debt or a new problem.
- **Polish and English parity is a gate**, not a convention: completeness of both dictionaries is
  a condition for the pipeline to pass.
- Test coverage is measured with the `istanbul` provider (`coverage` in `vitest.config.ts`) across all of `src/`,
  with untested files included in the denominator: **95.69% of lines and 94.05% of functions**
  in the latest full measurement of 2026-10-18 (tree `346012635`, after the suite was trimmed on
  2026-10-05), which ran 86,026 test cases across 3,421 files.

Full methodology and the results of successive measurements:
`docs/AUDYT_POKRYCIA_TESTAMI_MODULY_FUNKCJE_2026-08-18.md`.

## Repository layout

```
src/
  routes/          public and admin routes (file-based routing)
  components/      components grouped in feature folders
  lib/             domain logic, content engines, clients, i18n
  integrations/    database client and generated types
  test/            fixtures and harnesses shared across tests
supabase/
  migrations/      1,333 SQL migrations (the single source)
  tests/           277 pgTAP files
drizzle/           generated migration mirror for the Lovable deployment channel
e2e/               user journeys (Playwright); e2e-ab/ and e2e-performance/ - A/B and performance tests
integration/       integration test of the paid event lifecycle
governance/        main branch ruleset and code owners
scripts/           CI gates, harnesses, module taxonomy
tools/             `tsgo` shim (native TypeScript 7)
docs/              architecture, audits, runbooks, implementation records
```

## Running locally

```bash
bun install                  # install dependencies
cp .env.example .env         # configure the environment
bun run dev                  # development server
```

Working with quality:

```bash
bun run verify:blocking      # PR gates locally: verify:static, typecheck, lint, test
bun run test                 # unit and component suite (Vitest)
bun run test:coverage        # coverage measurement against a single global threshold
bun run test:e2e             # user journeys (Playwright)
bun run typecheck            # type checking
bun run lint                 # ESLint
bun run format               # Prettier
```

Production build: `bun run build`, artefact preview: `bun run preview`. The full list of commands
mirroring the CI jobs: `docs/ARCHITECTURE.md`, section 3.

### Toolchain versions

- **Node and Bun** have a single source at the repository root: `.node-version` (Node 24.22.0)
  and `.bun-version` (Bun 1.4.3). Every `setup-node` and `setup-bun` step in the CI workflows
  reads them (`node-version-file`, `bun-version-file`), so a bump is a one-file change.
  `bun.lock` stays at `lockfileVersion: 1`: Bun 1.4 writes v2 only for a fresh lockfile, so the
  lockfile is never deleted or regenerated from scratch.
- **TypeScript ships in two versions, on purpose.** `typescript` 5.9 is the release with a JS
  API, which typescript-eslint (peer `<6.1`), the `src/lib/ci/*` gates
  (`import ts from "typescript"`) and `typecheck:scripts` need. The `tsgo` command
  (`typecheck:tsc`, `typecheck:e2e`) is native TypeScript 7.0.2 through the `tools/tsgo` shim
  (`@nes-tools/tsgo`). Stable TS 7 exposes only a `tsc` bin, and bun links one of two `tsc` bins
  depending on package-name order, so TS 7 is nested under the shim, which exposes only `tsgo`.
  The shim replaced `@typescript/native-preview`, whose last build ran out of memory (over 14 GB)
  on the TanStack types.
- **Vitest 5** runs with `clearMocks: false`, i.e. Vitest 4 semantics (rationale in
  `vitest.config.ts`); reports and attachments go to `.vitest/`, coverage to `coverage/`.
- **Supabase CLI** is pinned to 2.111.0 in CI (`ci.yml`, `e2e.yml`) because its version selects
  the local Postgres images.

## Documentation

| Document                                                   | Contents                                                                    |
| ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| `docs/ARCHITECTURE.md`                                     | conventions, content engines, multi-tenant layer, event bus, quality gates  |
| `docs/AUDYT_POKRYCIA_TESTAMI_MODULY_FUNKCJE_2026-08-18.md` | coverage measured module by module and function by function                 |
| `docs/OCENA_ARCHITEKTURA_BEZPIECZENSTWO.md`                | architecture and security assessment                                        |
| `docs/OCENA_FUNKCJI_TABELE_2026-08-14.md`                  | module and function taxonomy                                                |
| `docs/RUNBOOK_HUB_PRZYCHOD_LEJEK.md`                       | operating the „Revenue and funnel" hub: panel map, scheduler, rollback      |
| `docs/RUNBOOK_MIGRACJE_LOVABLE.md`                         | deploying migrations and the `drizzle/` mirror through the Lovable channel  |
| `governance/release/README.md`                             | the `main` branch ruleset and required release statuses                     |
| `docs/performance/`                                        | performance measurements and decisions: Speed Index, Worker cold start, CLS |

---

© New European Strategies. Repozytorium prywatne. · Private repository.
