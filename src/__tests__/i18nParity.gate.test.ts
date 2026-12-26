// Bramka CI: parytet kluczy i tłumaczeń PL/EN dla nowych bloków, widgetów
// buildera i raportu porównawczego.
//
// Ładuje rdzenne słowniki (src/lib/locale/{pl,en}.ts) ORAZ wszystkie nakładki
// `src/lib/i18n-*.ts` (rejestrują własne fragmenty w instancji i18next), po
// czym porównuje pełne drzewa zasobów. Bramkowane są prefiksy powierzchni,
// które realnie mają dwie wersje językowe w UI - reszta różnic trafia do logu
// jako ostrzeżenie, żeby bramka nie stała się nieużywalnym szumem.
//
// Zapisuje reports/i18n-parity.json, który konsumuje raport zgodności wdrożenia.
import { describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import i18n from "@/lib/i18n";
import { loadAnalysisCopy } from "@/lib/seo/contentAnalysis/loadCopy";
import { pl as corePl } from "@/lib/locale/pl";
import { en as coreEn } from "@/lib/locale/en";
import {
  diffParity,
  parityFailed,
  renderParityReport,
  type ResourceTree,
} from "@/lib/ci/i18nParity";

// Powierzchnie objęte twardą bramką (brak klucza = czerwone CI).
const GATED_PREFIXES = [
  "blocks",
  "builder",
  "comparison",
  "countryCompare",
  "adminBlocks",
  "adminThemeDesign",
  // Kokpit (/admin) jest pierwszym ekranem panelu i ma dwie pełne wersje
  // językowe od pierwszego commita, więc wchodzi pod twardą bramkę od razu -
  // zanim zdąży narosnąć dług, który potem trzeba by odrabiać ratchetem.
  // Brakujący klucz wypisałby na kafelku surowe `adminDashboard.traffic.sessions`
  // zamiast liczby z etykietą.
  "adminDashboard",
  // Macierz uprawnień renderuje etykiety z kluczy technicznych (wiersze bramek,
  // flagi warstw), więc brak tłumaczenia oznaczałby surowy klucz na ekranie
  // audytu - to musi być bramkowane, nie tylko raportowane.
  "adminPermissions",
  // Panel cookie bannera (`/admin/settings/cookie-banner`) był do 2026-10-02
  // w całości po polsku (47 napisów zamrożonych w ratchecie jednojęzycznym).
  // Po przeniesieniu do nakładki `i18n-admin-cookie-banner.ts` wchodzi pod
  // twardą bramkę od razu, żeby dług nie narósł z powrotem.
  "adminCookieBanner",
  // Karta „Retencja danych" (I9c-X2): podstawy prawne, okresy i ostrzeżenia
  // o skutkach (usunięcie, anonimizacja) - surowy klucz zamiast zdania
  // zostawiłby admina bez informacji, co dzieje się z danymi.
  "adminDataRetention",
  // Strona „Chcę dalej otrzymywać" (I9d-Y1, wygaszanie nieaktywnych
  // subskrybentów): odbiorca bez tej strony w swoim języku nie potwierdzi
  // subskrypcji i zostanie usunięty z listy.
  "newsletterKeep",
  // Strona decyzji kandydata o zgodzie na przyszłe rekrutacje (RODO
  // rekrutacji, 2026-11-23): kandydat bez tej strony w swoim języku nie
  // wycofa ani świadomie nie udzieli zgody na pozostanie w bazie kandydatów.
  "careerConsent",
  // Strona linków pomiaru (I9d-Y2): odbiorca bez tej strony w swoim języku
  // nie wyłączy pomiaru otwarć i kliknięć ani świadomie nie udzieli na niego
  // zgody.
  "newsletterMeasurement",
  // Treść zgody i dymki pomiaru w panelu (I9d-Y2): surowy klucz zamiast
  // zdania zostawiłby admina bez informacji, czy zapis z formularza daje
  // zgodę na pomiar i kogo obejmują otwarcia i kliknięcia w statystykach.
  "adminNewsletterMeasurement",
  "adminMeasurementHint",
  // Sieć kontaktów: cała powierzchnia ma dwie wersje językowe w UI, a jej
  // komunikaty (ciche odmowy, limity zaproszeń, zgłoszenia do moderacji)
  // decydują o tym, co użytkownik rozumie ze swojej prywatności. Rozjazd
  // PL/EN już się tu raz zdarzył, więc od 08.2026 jest bramkowany, a nie
  // tylko logowany jako ostrzeżenie. Komplement po stronie kodu:
  // src/components/network/__tests__/networkI18nKeys.gate.test.ts.
  "network",
  "directMessage",
  // Discussion Club: komunikaty odmowy dostępu (kody z club_capabilities)
  // mówią użytkownikowi, CO ZROBIĆ - poprosić o dostęp, wykupić plan, poczekać
  // na otwarcie grupy. Surowy klucz zamiast zdania zostawiłby go bez następnego
  // kroku, więc powierzchnia jest bramkowana od pierwszego dnia, a nie po tym,
  // jak rozjazd PL/EN raz się zdarzy (lekcja z prefiksu "network").
  "club",
  "adminClubs",
  // Trzeci slownik modulu (katalog elementow, /admin/community/clubs/elements).
  // isGated() dopasowuje po prefiksie z kropka, wiec "club" NIE obejmuje
  // "clubElements.*" - bez tego wpisu 95 kluczy stalo poza bramka.
  "clubElements",
  // Blok „Dyskusja w klubie" pod artykułem ma własny słownik i prefiks, którego
  // "club" nie obejmuje (dopasowanie po prefiksie z kropką).
  "postClub",
  // Ujawnienie komercyjne: te napisy NIE są interfejsem, są treścią
  // OŚWIADCZENIA PRAWNEGO przy artykule. Brak polskiego brzmienia nie daje
  // „surowego klucza" do zauważenia w code review - daje polską stronę
  // z angielską etykietą „ADVERTISEMENT", czyli oznaczenie w języku, którego
  // odbiorca nie musi znać. Rekomendacje UOKiK (2022) wymagają oznaczenia
  // w języku odbiorcy, a UPNPR art. 7 pkt 11 nie zna wymówki „tłumaczenie
  // przyjdzie w następnym PR". Dlatego bramka od pierwszego dnia, nie po
  // pierwszym incydencie (lekcja z prefiksów „network" i „club").
  "sponsored",
  "postOrganization",
  // MODUŁ 2 (edytor wpisów i workflow redakcyjny). Do 08.2026 obie powierzchnie
  // stały poza bramką i rozjazd PL/EN był tu wyłącznie OSTRZEŻENIEM, mimo że
  // panel administracyjny ma dwie wersje językowe, a redakcja bywa dwujęzyczna.
  // Skutek braku klucza jest inny niż na powierzchni publicznej i dlatego
  // groźniejszy: redaktor nie widzi surowego klucza w miejscu, gdzie spodziewa
  // się zdania - widzi go w ETYKIECIE POLA albo w komunikacie odmowy zapisu,
  // czyli dokładnie tam, gdzie musi zrozumieć, czego brakuje, żeby wpis
  // dało się opublikować. Bramka modułowa
  // (components/admin/post-editor/__tests__/i18nParity.test.ts) pilnowała
  // dotąd tylko ośmiu sub-namespace'ów `adminPostPanes` i nie była wpięta
  // w `check:i18n-parity`; oba braki domknięte razem z tym wpisem.
  "adminPostPanes",
  "adminWorkflows",
  // MODUŁ WYDARZEŃ (Event Builder), obie płaszczyzny: panel organizatora
  // i powierzchnia uczestnika. Do 08.2026 stał poza bramką - i to nie był
  // wybór, tylko przeoczenie: cztery nakładki modułu rejestrowały się dopiero
  // w ciele `ensureXI18n()`, więc parytet ich po prostu NIE WIDZIAŁ i liczył
  // je jako zero rozjazdów. Po wpięciu rejestracji przy imporcie okazało się,
  // że parytet jest pełny (`missingEn` i `missingPl` po zerze), więc bramka
  // nic nie kosztuje TERAZ, a zamyka drogę następnemu brakowi.
  //
  // Dlaczego to musi być bramka, a nie raport. Moduł renderuje z kluczy
  // ETYKIETY ENUMÓW (formaty, stany, role, rodzaje punktów kontroli) i
  // KOMUNIKATY ODMOWY - a odmowa mówi organizatorowi, CO ZROBIĆ, żeby zapis
  // przeszedł. Surowy klucz w tym miejscu zostawia go bez następnego kroku,
  // dokładnie tak jak na powierzchni klubów, gdzie ten sam argument
  // przesądził o bramce od pierwszego dnia.
  "adminEvents",
  "adminEventAgenda",
  "adminEventRegistration",
  "adminEventSponsors",
  "adminEventTerms",
  "adminEventOnsite",
  "adminEventMeetings",
  // Lejek Google Ads: odmowy zapisu kampanii i kosztow mowia, KTORY wiersz
  // wsadu jest zly - surowy klucz zostawilby organizatora z odrzuconym
  // importem i bez numeru wiersza.
  "adminEventAdsFunnel",
  "eventRegistration",
  "eventMeetings",
  "eventFront",
  // Raport dla sponsorów: panel (studio + karta firmy), strona dla sponsora bez
  // konta i nagłówek dokumentu tej strony. Liczby czyta PARTNER, który za nie
  // płaci - surowy klucz obok liczby wyświetleń podważa cały raport.
  "adminEventSponsorReport",
  "eventSponsorReport",
  "eventSponsorReportHead",
  // Aplikacja skanera na bramce. Rozjazd PL/EN kosztuje tu najwięcej z całego
  // modułu: napis czyta wolontariusz, który ma pięć sekund na decyzję, czy
  // wpuścić człowieka - goły klucz zamiast "Kod z innego wydarzenia" zatrzymuje
  // kolejkę. Bramka od pierwszego dnia, nie po pierwszym incydencie.
  "eventScanner",
  // Nabór prelegentów (f1): panel organizatora i powierzchnia prelegenta
  // i recenzenta. Odmowa bazy mówi prelegentowi, co poprawić w zgłoszeniu -
  // surowy klucz w tym miejscu zostawiłby go bez następnego kroku.
  "adminEventCfp",
  "eventCfp",
  // Plan sali: edytor organizatora i karta „Twoje miejsce” uczestnika. Surowy
  // klucz na karcie miejsca to uczestnik bez informacji, gdzie usiąść.
  "adminEventSeating",
  "eventSeating",
  // Klon edycji (f5): formularz nowej edycji z poprzedniej, podgląd
  // przesunięcia i podsumowanie. Surowy klucz w ostrzeżeniu o sesjach poza
  // nowym terminem to organizator, który nie wie, co poprawić.
  "adminEventClone",
  // Siatka zespołu: napisy okna osoby (rola w NES, afiliacja, przynależność
  // projektowa, kontakt) są PUBLICZNE i jadą za językiem treści, nie panelu.
  // Brak klucza po jednej stronie dałby surowe `teamGrid.dialog.affiliation`
  // na karcie człowieka - dlatego bramka od pierwszego dnia, a nie po
  // pierwszym rozjeździe (ta sama lekcja co przy "network" i "club").
  "teamGrid",
  // Faktury wydarzen: studio organizatora i strona kupujacego. Klucze odmow
  // bazy mowia, co poprawic w danych nabywcy albo wystawcy, a etykiety PDF
  // drukuja sie w jezyku faktury - brak klucza po jednej stronie trafia na
  // dokument ksiegowy. Bramka od pierwszego dnia.
  "adminEventInvoices",
  "eventInvoices",
  // Bilet w portfelu (f7b): przyciski Apple Wallet / Google Wallet na stronie
  // biletu i podpowiedź w profilu. Surowy klucz zamiast „nie da się dodać -
  // bilet anulowany” zostawia uczestnika bez wyjaśnienia tuż przed wejściem.
  "eventWallet",
  // FUNKCJE UCZESTNIKA F1-F5 (spec B.14). Osiem nowych nakładek modułu wydarzeń
  // - po dwie na Foundation i każdy z torów A/B/C - wchodzi pod bramkę OD
  // PIERWSZEGO DNIA, razem z zasiewem, zanim tory dopiszą do nich pierwsze
  // klucze: brak zdania w jednym języku to u uczestnika surowy klucz przy
  // ofercie z listy rezerwowej, przekazaniu biletu albo certyfikacie, a u
  // organizatora - przy terminie zwrotu. `eventHead` (tytuły dokumentów zakładek
  // wydarzenia, w tym nowych tras F1-F5) ma parytet pełny już dziś, więc bramka
  // nic nie kosztuje, a zamyka drogę tytułowi karty w jednym języku.
  "eventParticipant",
  "adminEventParticipant",
  "eventCalendar",
  "eventPlan",
  "eventTicketActions",
  "adminEventOffers",
  "eventFollowUp",
  "adminEventFollowUp",
  "eventHead",
  // WYKRESY I MAPY DANYCH (PR2): mapa dla czytelnika, edytor mapy i arkusz
  // danych wykresu. Trzy nakładki zasiane z góry, zanim tory wniosą klucze
  // kontrolek - bramka od pierwszego dnia, bo surowy klucz w legendzie mapy
  // czyta odbiorca opublikowanej analizy.
  "chartsMap",
  "mapEditor",
  "chartEditor",
  // Przeniesienie subskrypcji na cennik v6.2: admin decyduje tu o cenach
  // klientów - powód pominięcia albo blokady wykonania musi być zdaniem
  // w języku panelu, nie surowym kluczem. Bramka od pierwszego dnia.
  "adminRepricing",
  // Hub „Przychód i lejek" i jego ścieżki komunikacji: rdzeń słownika
  // (`i18n-admin-revenue.ts`) powstaje w I0, a wycinki S1-S8 dokładają do tych
  // samych prefiksów po kilka nakładek równolegle. Bramka od pierwszego dnia,
  // zanim pierwsza z nich wniesie klucz tylko po jednej stronie: hub pokazuje
  // kwoty, odmowy roli i diagnozy, a surowy klucz w tych miejscach zostawia
  // admina bez odpowiedzi, co widzi i co może zrobić. `adminJourneys` jest do
  // S5 pusty - bramka przechodzi wtedy trywialnie i czeka na pierwsze klucze.
  "adminRevenue",
  "adminJourneys",
] as const;

// Klucze, dla których identyczny tekst PL i EN jest poprawny (nazwy własne,
// skróty, jednostki).
const IDENTICAL_ALLOWLIST: readonly string[] = [
  // System wykresów: „Status", „demo" i „optimum" to te same słowa w obu
  // językach (etykieta wiersza tooltipa, znaczek danych demonstracyjnych,
  // nazwa pasma i strefy skali przedziału).
  "charts.tip.status",
  "charts.panel.demo",
  "charts.band.labelDemo",
  "charts.kpi.optimum",
  // Nazwy własne poziomów członkostwa i ról - tłumaczenie byłoby błędem.
  "adminPermissions.caps.presidents_circle",
  "adminPermissions.roles.super_admin.name",
  "adminPermissions.roles.admin.name",
  "adminPermissions.roles.editor.name",
  // Słowo kluczowe SQL - w obu językach brzmi tak samo, bo tak brzmi w bazie.
  "adminPermissions.gate.definer",
  // Zapożyczenie funkcjonujące w polskim tak samo jak w angielskim - rodzaj
  // relacji w rekomendacjach (słownik domknięty CHECK-iem w bazie).
  "network.recommendations.relationshipOptions.mentor",
  // Discussion Club: nazwy własne ról i zapożyczenia brzmiące tak samo w obu
  // językach. "Moderator", "Status", "Administrator" i "Super admin" to nie
  // są nieprzetłumaczone stringi - to są te same słowa.
  "club.role.moderator",
  "adminClubs.filterStatus",
  "adminClubs.columns.status",
  "adminClubs.fields.status",
  "adminClubs.permissions.roles.super_admin",
  "adminClubs.permissions.roles.admin",
  "adminClubs.permissions.roles.moderator",
  // "Link" i "Segment" to zapozyczenia brzmiace tak samo w obu jezykach.
  "adminClubs.invitations.channelName.link",
  "adminClubs.invitations.channelName.segment",
  // To samo zapożyczenie w katalogu intencji profilu (pełna etykieta i skrót):
  // "mentoring" jest po polsku tym samym słowem, więc tłumaczenie byłoby błędem.
  "profileIntent.openTo.mentoring",
  "profileIntent.openToShort.mentoring",
  // Czysty format liczbowy miernika kompletności - nie ma czego tłumaczyć.
  "profileCompleteness.score",
  // Newsletter: nazwa modułu i nazwy własne dwóch builderów. "Newsletter",
  // "Inline builder" i "Popup builder" to terminy produktowe, którymi zespół
  // posługuje się tak samo po polsku - przekład ("Kreator wbudowany"?)
  // rozjechałby zakładkę z tym, jak o niej mówią ludzie.
  "adminNewsletter.nav.sectionTitle",
  "adminNewsletter.nav.inline",
  "adminNewsletter.nav.popup",
  // Wykrywanie płci "z automatu" - to samo słowo w obu językach.
  "adminNewsletter.emailPreview.genderAuto",
  // Nazwa punktu załamania w panelu układów wpisu. Sąsiedzi SĄ tłumaczeni
  // ("mobile" -> "Telefon", "desktop" -> "Komputer"), więc identyczność nie
  // wynika tu z pominięcia: "tablet" to po polsku to samo słowo i przekład
  // musiałby je wymyślić.
  "adminLayouts.postLayouts.breakpoint.tablet",
  // Nazwa sekcji cyklu artykułów. Reszta gałęzi jest tłumaczona ("part" ->
  // "część", "Previous part" -> "Poprzednia część"), a samo "Dossier" jest
  // zapożyczeniem używanym po polsku bez zmiany - jak "Newsletter" wyżej.
  "postExperience.series.series",
  // MODUŁ WYDARZEŃ. Dwadzieścia cztery pozycje tej samej klasy: zapożyczenia
  // i nazwy własne, które po polsku brzmią tak samo jak po angielsku.
  // "Sponsor", "Partner", "Moderator", "Catering", "Marketing", "Link",
  // "Format", "Status", "Online" i "Agenda" to nie są nieprzetłumaczone
  // napisy - to są te same słowa. "Chatham House" to nazwa własna reguły.
  // Nazwy walut zapisuje się małą literą w OBU językach ("euro"), więc
  // identyczność jest tu poprawną pisownią, a nie kopią.
  //
  // Jedna pozycja z pierwotnych dwudziestu pięciu NIE trafiła na tę listę, bo
  // była realną usterką: polska odznaka giełdy mówiła "Slot", gdy reszta
  // polskiej powierzchni mówi "Termin" - i została poprawiona, zamiast zostać
  // tu przykryta.
  "adminEvents.formats.online",
  "adminEvents.list.columns.format",
  "adminEvents.list.columns.status",
  "adminEvents.list.filters.formatLabel",
  "adminEvents.list.row.chathamHouse",
  "adminEvents.types.dialog.formatLabel",
  // Skroty i nazwy parametrow Google Ads/GA - te same w obu jezykach.
  "adminEventAdsFunnel.matchKinds.utm_campaign",
  "adminEventAdsFunnel.summary.roas",
  "adminEventAdsFunnel.table.kinds.utm_campaign",
  "adminEventAdsFunnel.table.medium",
  "adminEventAdsFunnel.table.roas",
  "adminEventAgenda.formats.online",
  "adminEventAgenda.nav.sectionTitle",
  "adminEventAgenda.roles.moderator",
  "adminEventMeetings.list.sponsorColumn",
  "adminEventMeetings.list.sponsorFilter",
  "adminEventOnsite.badges.dialog.paperFormat",
  "adminEventOnsite.checkpointKinds.catering",
  "adminEventOnsite.checkpoints.dialog.sponsor",
  "adminEventOnsite.filters.sponsor",
  "adminEventRegistration.currencies.EUR",
  "adminEventRegistration.registrations.columns.status",
  "adminEventRegistration.registrations.filters.status",
  "adminEventRegistration.sources.partner",
  "adminEventSponsors.contactRoles.marketing",
  "adminEventSponsors.materialKinds.link",
  "adminEventSponsors.roles.partner",
  "adminEventSponsors.roles.sponsor",
  "eventFront.formats.online",
  "eventFront.list.formatLabel",
  "eventMeetings.fields.sponsor",
  // Nabór prelegentów (f1): nazwy i jednostki identyczne w obu językach
  // („Online", „Moderator", „E-mail", „min") oraz szablony złożone z samych
  // miejsc interpolacji.
  "adminEventCfp.accept.formats.online",
  "adminEventCfp.detail.duration",
  "eventCfp.page.countdown.value",
  "eventCfp.page.formatDuration",
  "eventCfp.review.scoreButton",
  "eventCfp.roles.moderator",
  "eventCfp.submit.coSpeaker.email",
  // Faktury wydarzen: "SWIFT/BIC" to nazwa wlasna kodu banku, a rdzen nazwy
  // pliku proformy ("proforma") jest ten sam w obu jezykach.
  "adminEventInvoices.settings.bankSwift",
  "eventInvoices.pdf.swift",
  "eventInvoices.pdf.fileStems.proforma",
  // Plan sali: „Plan” to to samo słowo w obu językach, a opcja zamówienia
  // pakietowego składa się wyłącznie z nazw własnych (kupujący, pakiet).
  "adminEventSeating.workspace.viewCanvas",
  "adminEventSeating.holdDialog.packageOption",
  "eventSeating.card.plan",
  // Raport dla sponsorów: rola i skrót miary są tym samym słowem po obu stronach.
  "adminEventSponsorReport.filters.sponsor",
  "adminEventSponsorReport.kpi.ctr",
  "adminEventSponsorReport.links.sponsor",
  "adminEventSponsorReport.placementTable.ctr",
  "adminEventSponsorReport.placementTable.sponsor",
  "adminEventSponsorReport.roles.partner",
  "adminEventSponsorReport.roles.sponsor",
  "adminEventSponsorReport.share.sponsor",
  "adminEventSponsorReport.table.ctr",
  "adminEventSponsorReport.table.sponsor",
  "adminEventSponsorReport.export.columns.sponsor",
  "adminEventSponsorReport.homeAds.colSponsor",
  "eventSponsorReport.kpi.ctr",
  "eventSponsorReport.table.ctr",
  // Nazwy własne usług na przyciskach portfela - tłumaczenie byłoby błędem.
  "eventWallet.apple.name",
  "eventWallet.google.name",
  // Przeniesienie na cennik v6.2: nagłówek kolumny „Plan" to to samo słowo
  // w obu językach (jak `adminEvents.list.columns.status`).
  "adminRepricing.columns.plan",
  "adminRepricing.logColumns.plan",
  // Ścieżki komunikacji (Integrator S8, 2026-10-22): „Marketing”, „Newsletter”,
  // „Status”, „Test” i „CTOR” to te same słowa w PL i EN, a liczniki, wersje,
  // powiększenie i pozycje bloków to szablony złożone z samych miejsc
  // interpolacji („{{count}}/{{max}}”, „v{{version}}”, „{{value}} %”).
  "adminJourneys.canvas.step.labelStats",
  "adminJourneys.canvas.zoom.value",
  "adminJourneys.common.category.marketing",
  "adminJourneys.common.counter",
  "adminJourneys.common.palette.newsletter",
  "adminJourneys.emailStep.addBlockType",
  "adminJourneys.emailStep.blockItem",
  "adminJourneys.enrollments.columns.status",
  "adminJourneys.enrollments.test",
  "adminJourneys.enrollments.versionValue",
  "adminJourneys.lead.test",
  "adminJourneys.list.columns.status",
  "adminJourneys.list.versionValue",
  "adminJourneys.results.emails.columns.ctor",
  "adminJourneys.sheetField.condition.status",
  // Opcje motywu -> Układ strony: wiersz podglądu ramy to szablon złożony z
  // samych miejsc interpolacji i jednostek („{{screen}} px → {{frame}} px”).
  "admin.themeOptions.pageLayout.previewRow",
];

// Teksty analizy treści są podzielone na języki i wczytywane funkcją, nie
// importem nakładki - bez tego bramka nie porównywałaby ich wcale.
await Promise.all([loadAnalysisCopy("pl"), loadAnalysisCopy("en")]);

function loadOverlays(): void {
  // Nakładki rejestrują zasoby jako efekt uboczny importu.
  const modules = import.meta.glob("/src/lib/i18n-*.ts", { eager: true });
  expect(Object.keys(modules).length).toBeGreaterThan(0);
}

function isTree(value: unknown): value is ResourceTree {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Głębokie scalenie - i18n rejestruje rdzeń tylko dla aktywnego języka,
 *  więc płytki spread gubiłby gałęzie drugiego języka i dawał fałszywe braki. */
function deepMerge(base: ResourceTree, overlay: ResourceTree): ResourceTree {
  const out: ResourceTree = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    const existing = out[key];
    out[key] = isTree(value) && isTree(existing) ? deepMerge(existing, value) : value;
  }
  return out;
}

function bundle(lang: "pl" | "en", core: ResourceTree): ResourceTree {
  const registered = i18n.getResourceBundle(lang, "translation") as ResourceTree | undefined;
  return deepMerge(core, registered ?? {});
}

describe("parytet tłumaczeń PL/EN (bramka CI)", () => {
  it("każdy bramkowany klucz ma wersję PL i EN", () => {
    loadOverlays();

    const pl = bundle("pl", corePl as ResourceTree);
    const en = bundle("en", coreEn as ResourceTree);

    const gated = diffParity(pl, en, {
      gatedPrefixes: [...GATED_PREFIXES],
      identicalAllowlist: IDENTICAL_ALLOWLIST,
    });
    const full = diffParity(pl, en, { identicalAllowlist: IDENTICAL_ALLOWLIST });

    mkdirSync("reports", { recursive: true });
    writeFileSync(
      "reports/i18n-parity.json",
      `${JSON.stringify(
        {
          gatedPrefixes: GATED_PREFIXES,
          missing: [...gated.missingEn, ...gated.missingPl],
          missingEn: gated.missingEn,
          missingPl: gated.missingPl,
          untranslated: gated.untranslated,
          repoWide: {
            missingEn: full.missingEn.length,
            missingPl: full.missingPl.length,
            untranslated: full.untranslated.length,
          },
        },
        null,
        2,
      )}\n`,
    );

    if (parityFailed(full) && !parityFailed(gated)) {
      console.warn(
        `[i18n] Poza bramkowanymi prefiksami: ${full.missingEn.length} kluczy bez EN, ${full.missingPl.length} bez PL.`,
      );
    }

    expect(parityFailed(gated), renderParityReport(gated)).toBe(false);
  });
});
