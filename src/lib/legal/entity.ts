// Stałe używane przez publiczne strony prawne (regulamin, prywatność, zwroty)
// oraz przez komunikaty w checkoucie. Sprzedawcą jest nasz podmiot - Stripe
// pełni rolę operatora płatności obsługującego naliczanie i pobór podatków,
// wsparcie transakcyjne oraz spory i obciążenia zwrotne.
export const LEGAL_ENTITY = "New European Strategies";
/**
 * PEŁNE DANE IDENTYFIKACYJNE WYDAWCY - wymagane, a nie ozdobne.
 *
 * `LEGAL_ENTITY` to nazwa handlowa i tak zostaje w zdaniach („dane przetwarza
 * New European Strategies"). Nie jest jednak identyfikacją podmiotu w rozumieniu
 * art. 13 ust. 1 lit. a RODO, art. 5 ustawy o świadczeniu usług drogą
 * elektroniczną ani art. 12 ust. 1 ustawy o prawach konsumenta - te przepisy
 * wymagają formy prawnej, adresu siedziby, numeru w rejestrze i numeru NIP.
 * Dane pochodzą z odpisu pełnego KRS nr 0001195512 (stan na 19.09.2025).
 */
export const LEGAL_ENTITY_FULL = "Fundacja New European Strategies";
// Pozostałe dane rejestrowe (KRS, NIP, adres, sąd, organy nadzoru, daty)
// mieszkają w `lib/legal/registration.ts` - czyta je WYŁĄCZNIE treść dokumentów,
// więc nie mają czego szukać w module, który przez `meta.ts` i `head()` ląduje
// w chunku wejściowym każdej strony. Uzasadnienie w nagłówku tamtego pliku.

export const LEGAL_CONTACT_EMAIL = "office@neweuropeanstrategies.com";
export const LEGAL_SITE_URL = "https://neweuropeanstrategies.com";
/**
 * Data ostatniej zmiany TREŚCI polityki zwrotów i reklamacji (ISO, wyświetlana
 * wprost). Do 2026-11-24 była to wspólna data wszystkich dokumentów prawnych
 * (`LEGAL_UPDATED`, 2026-07-30); ostatnim jej użytkownikiem została polityka
 * zwrotów, więc nosi teraz jej nazwę (ta sama doktryna co `PRIVACY_UPDATED`).
 * 2026-11-24: pełne dane sprzedawcy (art. 12 u.p.k.), reklamacje z art. 7a,
 * zwrot przy odstąpieniu w 14 dni (art. 32), bilety zgodne z regułą bazy
 * `_event_registration_refund_assess`, darowizny przez /donate lub zbiórkę
 * zewnętrzną, pozasądowe rozwiązywanie sporów po wyłączeniu platformy ODR.
 */
export const REFUNDS_UPDATED = "2026-11-24";
/**
 * Data ostatniej zmiany TREŚCI polityki prywatności - osobno od
 * dawnej wspólnej daty (dziś `REFUNDS_UPDATED`), bo regulamin i polityka zwrotów nie zmieniły się wtedy
 * ani jednym zdaniem (uzasadnienie przy `COMPLIANCE_PACK_UPDATED`
 * w `registration.ts`). 2026-10-12: okres przechowywania dowodów księgowych
 * zgodny z regułą retencji (`accountingRetentionRule.ts`, INV-13).
 * 2026-10-22: pomiar otwarć i kliknięć wiadomości tylko za zgodą, z osobnym
 * wycofaniem (I9d-Y2, wytyczne EDPB 2/2023). 2026-10-23: zgoda na pomiar to
 * osobne pole, potwierdzane przyciskiem przez właściciela skrzynki (I9d-Y2b,
 * decyzje właściciela 2026-10-23: D1 wariant (b), D2); przy późniejszym
 * wdrożeniu - dzień wdrożenia. 2026-11-21: narzędzia analityczne i piksele
 * reklamowe (Clarity, Google Ads, Meta, LinkedIn, X Ads), współadministrowanie,
 * transfery DPF, pomiar odwiedzin bez cookies. 2026-11-23: sekcja
 * „Rekrutacja - informacja dla kandydatów" (art. 13 RODO), dane kandydatów
 * w katalogu danych i okresach przechowywania
 * (docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md). 2026-11-24: pełna identyfikacja
 * administratora i informacja o braku IOD (art. 13 ust. 1 lit. a-b), źródła
 * danych (art. 14), dobrowolność podania danych, osobna sekcja prawa sprzeciwu
 * (art. 21 ust. 4), odbiorcy zgodni z kodem (kopia zdarzeń z serwera do Meta
 * i X), Google Analytics 4 wyłącznie po zgodzie analitycznej (decyzja
 * właściciela 2026-11-24: bez zgody gtag.js się nie ładuje, a zakup z serwera
 * idzie do GA4 tylko przy zgodzie z chwili checkoutu), rola Stripe według DPA,
 * jeden okres przechowywania zapisu zgód, zapis akceptacji regulaminu i
 * zawiadomień (bez IP; pseudonimizacja i 6 lat po usunięciu konta, art. 118 KC),
 * Google Tag Manager i Plausible.
 */
export const PRIVACY_UPDATED = "2026-11-24";
/**
 * Data ostatniej zmiany TREŚCI regulaminu - osobno od `REFUNDS_UPDATED` (polityka
 * zwrotów się nie zmieniła; doktryna jak przy `PRIVACY_UPDATED`). 2026-11-21:
 * sekcja o plikach cookie, analityce i pikselach reklamowych (w tym X Ads).
 * 2026-11-24: pełna identyfikacja usługodawcy (art. 5 u.ś.u.d.e.), wymagania
 * techniczne i zagrożenia (art. 6, art. 8 ust. 3), zawarcie i rozwiązanie
 * umowy, tryb reklamacji (art. 7a u.p.k.), dokumenty uzupełniające i ich
 * pierwszeństwo, zmiany regulaminu z ważnych przyczyn (art. 384¹ i 385³ pkt 10
 * KC), odpowiedzialność rozdzielona na konsumentów i przedsiębiorców (art.
 * 385³ pkt 2, art. 385⁵, art. 473 § 2 KC), uzasadnienia decyzji (art. 17 DSA);
 * tego samego dnia: zapis akceptacji (pole w rejestracji, okno dla kont Google,
 * 30 dni) i zawiadomienia o zmianach w Serwisie (`legal_acceptances`,
 * `legal_notices`, migracje 0423-0424).
 */
export const TERMS_UPDATED = "2026-11-24";
/**
 * Data ostatniej zmiany TREŚCI polityki cookies (/cookies) - osobno od
 * `PRIVACY_UPDATED`, którą strona pokazywała dotąd (ta sama doktryna: data mówi
 * o treści dokumentu). 2026-11-24: podstawa z art. 399 PKE, Google Analytics 4
 * wyłącznie po zgodzie analitycznej (zmiana ładowania w `ConsentScriptInjector`), cookies
 * niezbędne zgodne z kodem (bez CSRF i `cf_clearance`; `nes_gpc`, `nes_mvid`,
 * Stripe), zapis decyzji o zgodzie, pełna identyfikacja administratora.
 */
export const COOKIES_UPDATED = "2026-11-24";
/** Liczba dni na odstąpienie / zwrot bez podania przyczyny. */
export const REFUND_WINDOW_DAYS = 30;
/** Warunki kupującego operatora płatności (Stripe / Link). */
export const PAYMENT_PROVIDER_BUYER_TERMS_URL = "https://stripe.com/legal/consumer";
/** Nazwa operatora płatności widoczna w treściach prawnych. */
export const PAYMENT_PROVIDER_NAME = "Stripe";
/** Deskryptor widoczny na wyciągu bankowym kupującego obok naszej nazwy. */
export const PAYMENT_PROVIDER_STATEMENT_DESCRIPTOR = "LINK.COM*";
/**
 * Ujawnienie rzeczywistego modelu rozliczeń: sprzedawcą jest nasz podmiot,
 * a Stripe działa jako operator płatności - nalicza,
 * pobiera i rozlicza podatek dla kupujących w ok. 80 krajach, obsługuje
 * oszustwa, spory i obciążenia zwrotne oraz wsparcie transakcyjne.
 */
export const PAYMENT_PROVIDER_DISCLOSURE = {
  pl: `Sprzedawcą jest ${LEGAL_ENTITY}. Płatności obsługuje nasz operator płatności, Stripe, który nalicza, pobiera i rozlicza podatek od sprzedaży w Twojej jurysdykcji (obsługuje ponad 80 krajów), a także zajmuje się zapobieganiem oszustwom, sporami i obciążeniami zwrotnymi (chargeback) oraz wsparciem transakcyjnym. Na wyciągu z konta lub karty obok naszej nazwy zobaczysz dopisek ${PAYMENT_PROVIDER_STATEMENT_DESCRIPTOR}. Obsługę produktową, reklamacje i pytania o usługę prowadzimy my.`,
  en: `The seller is ${LEGAL_ENTITY}. Payments are processed by our payment provider, Stripe, which calculates, collects and remits sales tax for your jurisdiction (covering more than 80 countries), and also handles fraud prevention, disputes and chargebacks as well as transactional support. Your bank or card statement will show ${PAYMENT_PROVIDER_STATEMENT_DESCRIPTOR} next to our name. We handle product support and complaints ourselves.`,
} as const;
