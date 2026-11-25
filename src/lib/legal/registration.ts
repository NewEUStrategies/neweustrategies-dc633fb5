export const LEGAL_ENTITY_KRS = "0001195512";
export const LEGAL_ENTITY_NIP = "7011278375";
export const LEGAL_ENTITY_ADDRESS = "ul. Tytusa Chałubińskiego 8, 00-613 Warszawa, Polska";
/** Sąd rejestrowy prowadzący akta podmiotu. */
export const LEGAL_ENTITY_COURT = {
  pl: "Sąd Rejonowy dla m.st. Warszawy w Warszawie, XII Wydział Gospodarczy Krajowego Rejestru Sądowego",
  en: "District Court for the Capital City of Warsaw in Warsaw, 12th Commercial Division of the National Court Register",
} as const;
/** Organy sprawujące nadzór nad fundacją (ustawa z 6 kwietnia 1984 r. o fundacjach). */
export const LEGAL_ENTITY_SUPERVISION = {
  pl: "Minister Spraw Wewnętrznych i Administracji oraz Prezydent m.st. Warszawy",
  en: "the Minister of the Interior and Administration and the Mayor of the City of Warsaw",
} as const;
/** Data ustanowienia aktem notarialnym, data statutu i data wpisu do KRS. */
export const LEGAL_ENTITY_FOUNDED = "2025-01-30";
export const LEGAL_ENTITY_STATUTE_DATE = "2025-02-03";
export const LEGAL_ENTITY_REGISTERED = "2025-09-19";

/** Organ nadzorczy właściwy dla administratora (RODO art. 77). */
export const SUPERVISORY_AUTHORITY = {
  pl: "Prezes Urzędu Ochrony Danych Osobowych, ul. Stawki 2, 00-193 Warszawa",
  en: "President of the Personal Data Protection Office (UODO), ul. Stawki 2, 00-193 Warsaw, Poland",
} as const;

/** Adres, pod którym zalogowany użytkownik zarządza zgodami i danymi. */
export const PRIVACY_HUB_PATH = "/profile/privacy";

/**
 * Data wydania PAKIETU ZGODNOŚCI: RODO, zarządzanie prywatnością, przetwarzanie
 * danych, komunikacja i marketing, kluby dyskusyjne, moderacja treści,
 * wydarzenia i bilety, subskrypcje oraz przejrzystość AI.
 *
 * Osobna stała, a nie bump dawnej wspólnej daty `LEGAL_UPDATED` (dziś
 * `REFUNDS_UPDATED` w `entity.ts`): regulamin, polityka prywatności
 * i polityka zwrotów NIE zmieniły w tym wydaniu ani jednego zdania, a data
 * „ostatnia aktualizacja" jest dla czytelnika informacją o TREŚCI, nie o dacie
 * wdrożenia repozytorium. Przesunięcie jej na wszystkich dokumentach naraz
 * kasowałoby jedyny sygnał, po którym da się poznać, że dokument realnie się
 * zmienił - a w sporze to jest sygnał dowodowy.
 */
export const COMPLIANCE_PACK_UPDATED = "2026-09-14";
/**
 * Data ostatniej zmiany TREŚCI polityki przetwarzania danych - osobno od pakietu
 * (ta sama doktryna co wyżej). 2026-11-21: pomiar reklam (Google Ads, Meta,
 * LinkedIn), współadministrowanie i narzędzia analityczne w rejestrze.
 * 2026-11-23: rekrutacja w skrócie rejestru i w okresach przechowywania.
 * 2026-11-24: Google Analytics i Clarity wyłącznie po zgodzie (decyzja
 * właściciela: bez zgody gtag.js się nie ładuje), rola Stripe według DPA,
 * jeden okres przechowywania zapisu zgód.
 */
export const DATA_PROCESSING_UPDATED = "2026-11-24";
/**
 * Data ostatniej zmiany TREŚCI strony RODO (/rodo) - osobno od pakietu (ta sama
 * doktryna). 2026-11-24: pełna identyfikacja administratora (art. 13 ust. 1
 * lit. a), obowiązek informowania odbiorców (art. 19), kanał pisemny, skutek
 * braku działania (art. 12 ust. 4), usuwanie konta w centrum prywatności.
 */
export const RODO_UPDATED = "2026-11-24";
/**
 * Data ostatniej zmiany TREŚCI regulaminu subskrypcji i zakupów - osobno od
 * pakietu (ta sama doktryna co wyżej). 2026-11-24: pełne dane sprzedawcy
 * w treści (art. 12 u.p.k.), zmiany dokumentu wyłącznie z ważnych przyczyn
 * (art. 384¹ i 385³ pkt 10 KC), modyfikacja usługi cyfrowej (rozdział 5b
 * u.p.k.), sposób i skutki odstąpienia (art. 32 u.p.k.), reklamacje z art. 7a.
 */
export const SUBSCRIPTIONS_UPDATED = "2026-11-24";

/**
 * Data ostatniej zmiany TREŚCI polityki komunikacji i marketingu - osobno od
 * pakietu (ta sama zasada co wyżej: pozostałe dokumenty pakietu nie zmieniły
 * się ani jednym zdaniem). 2026-10-22 (I9d-Y2, decyzja właściciela
 * 2026-10-21, wariant (a)): pomiar otwarć i kliknięć tylko za zgodą
 * obejmującą pomiar, wersja treści przy każdej zgodzie, osobne wyłączenie
 * pomiaru bez rezygnacji z newslettera. 2026-10-23 (I9d-Y2b, decyzje
 * właściciela 2026-10-23: D1 wariant (b), D2): zgoda na pomiar ma osobne,
 * domyślnie niezaznaczone pole i własną treść, działa dopiero po
 * potwierdzeniu przyciskiem przez właściciela skrzynki i tylko u aktywnego
 * subskrybenta; koniec subskrypcji kończy zgodę na pomiar. Gdy wdrożenie
 * przypadnie później - wpisać dzień wdrożenia (data mówi o treści, którą
 * czytelnik widzi).
 */
export const COMMUNICATIONS_UPDATED = "2026-10-23";

/**
 * Data ostatniej zmiany TREŚCI dokumentów modułu przejrzystości instytucjonalnej
 * (K11): polityki korekt (/polityka-korekt) i zasad wydawniczych
 * (/zasady-wydawnicze). Osobno od pakietu - ta sama doktryna co wyżej: data
 * mówi o treści, którą czytelnik widzi, a nie o dacie wdrożenia repozytorium.
 */
export const TRANSPARENCY_DOCS_UPDATED = "2026-11-25";
