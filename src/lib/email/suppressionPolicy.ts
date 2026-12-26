// Polityka listy wykluczeń: KTÓRA blokada zatrzymuje KTÓRY rodzaj wiadomości.
//
// Czysty moduł bez I/O (jak deliveryEvents.ts) - decyzja "wolno wysłać?" jest
// najbardziej kosztowną pomyłką w całym potoku poczty w OBIE strony, więc musi
// być testowalna jednostkowo bez bazy i bez sieci, i musi być tym samym kodem
// na serwerze (brama wysyłki) i w panelu (wyjaśnienie decyzji operatorowi).
//
// PRZYCZYNA ŹRÓDŁOWA. Wcześniej warstwa transakcyjna sprawdzała listę
// wykluczeń, ale respektowała ją dla JEDNEGO z 19 typów maila
// (`input.type === "newsletter_confirmed"`) - pozostałe 18 wychodziło na adresy
// po twardym odbiciu i po skardze na spam. To najgorszy możliwy wariant:
// wysyłka na skarżący się adres kosztuje reputację CAŁEJ domeny nadawczej,
// łącznie z pocztą transakcyjną, której nie wolno stracić.
//
// Odwrotna skrajność jest jednak równie zła: potraktowanie wypisu z newslettera
// jak zakazu wysyłki potwierdzenia płatności odcięłoby odbiorcę od informacji,
// które MUSIMY dostarczyć (art. 6 ust. 1 lit. b RODO - wykonanie umowy; zasady
// organizacji kartowych wymagają uprzedzenia o cyklicznym obciążeniu). Zgoda
// marketingowa i obowiązek umowny to dwie różne rzeczy.
//
// Stąd macierz: POWÓD blokady x KATEGORIA wiadomości.

import type { TxEmailType } from "@/lib/email-templates/tx-copy";

/** Powody blokady - domena kolumny reason w public.email_suppressions. */
export type SuppressionReason =
  "hard_bounce" | "soft_bounce" | "complaint" | "manual" | "unsubscribe" | "invalid" | "blocked";

export type SuppressionScope = "permanent" | "transient";

/**
 * Kategoria wiadomości wychodzącej.
 *
 *  * `transactional` - wiadomość 1:1 wywołana działaniem odbiorcy albo stanem
 *    jego konta, której treść jest mu należna (potwierdzenie płatności, utrata
 *    dostępu, bilet, link do portalu). Wypis z newslettera jej nie dotyczy.
 *  * `bulk` - newsletter, digest, potwierdzenie zapisu na listę: wysyłka na
 *    podstawie ZGODY, którą odbiorca może wycofać w każdej chwili.
 *
 * Świadomie nie ma trzeciej kategorii: rozróżnienie "service" vs "marketing"
 * nie zmieniałoby żadnej decyzji w macierzy poniżej, a każda kategoria bez
 * własnego skutku to tylko miejsce na przyszłą pomyłkę.
 */
export type EmailCategory = "transactional" | "bulk";

/**
 * Powody, które NIE zatrzymują poczty transakcyjnej.
 *
 *  * `unsubscribe` - wycofanie zgody marketingowej. Nie jest oświadczeniem
 *    "nie chcę potwierdzeń płatności"; takiej treści nie wolno nam zatrzymać.
 *  * `soft_bounce` - problem chwilowy (pełna skrzynka, chwilowa odmowa
 *    serwera). Blokada jest czasowa z backoffem, a miękkie odbicia nie ważą na
 *    reputacji tak jak twarde i skargi. Ciche skasowanie ostrzeżenia o
 *    nieudanej płatności na wiele dni byłoby tu kosztem większym od ryzyka.
 *
 * Wszystkie pozostałe powody (`hard_bounce`, `complaint`, `blocked`,
 * `invalid`, `manual`) zatrzymują KAŻDĄ wiadomość: adres jest albo
 * nieosiągalny, albo dalsza wysyłka na niego jest wprost szkodliwa (skarga),
 * albo zablokował go świadomie operator.
 */
const TRANSACTIONAL_PASS_REASONS: ReadonlySet<SuppressionReason> = new Set([
  "unsubscribe",
  "soft_bounce",
]);

export interface SuppressionDecisionInput {
  reason: SuppressionReason;
  scope?: SuppressionScope;
  category: EmailCategory;
}

/**
 * Czy aktywna blokada o tym powodzie zatrzymuje wiadomość tej kategorii.
 *
 * Wołane WYŁĄCZNIE dla blokad już potwierdzonych jako aktywne (SQL odsiewa
 * zdjęte i wygasłe) - ta funkcja nie zajmuje się czasem, tylko polityką.
 */
export function suppressionBlocks(input: SuppressionDecisionInput): boolean {
  if (input.category === "bulk") return true;
  return !TRANSACTIONAL_PASS_REASONS.has(input.reason);
}

export interface SignupDecisionInput {
  reason: SuppressionReason;
  scope: SuppressionScope;
  /** Zapis przechodzi przez double opt-in (dowód kontroli nad skrzynką). */
  doubleOptIn: boolean;
}

/**
 * Czy aktywna blokada zatrzymuje ZAPIS na newsletter z formularza na stronie.
 *
 *  * Blokada czasowa (soft bounce) nie zatrzymuje: problem był chwilowy.
 *  * `unsubscribe` to wycofana zgoda, a zgodę można wyrazić ponownie. Wolno to
 *    jednak tylko przez double opt-in: dopiero klik w link z maila dowodzi, że
 *    nową zgodę daje właściciel skrzynki. Bez double opt-in każdy mógłby
 *    wpisać cudzy adres i przywrócić go do wysyłki po wypisie. Samą blokadę
 *    zdejmuje dopiero potwierdzenie (releaseUnsubscribeOnOptIn).
 *  * Pozostałe powody trwałe (skarga, twarde odbicie, ręczna) zatrzymują zapis
 *    zawsze: zdjąć je może wyłącznie operator.
 */
export function suppressionBlocksSignup(input: SignupDecisionInput): boolean {
  if (input.scope !== "permanent") return false;
  if (input.reason === "unsubscribe") return !input.doubleOptIn;
  return true;
}

/** Kod przyczyny pominięcia do logu wysyłki i panelu (stabilny, do i18n). */
export function suppressionSkipReason(reason: SuppressionReason): string {
  return `suppressed:${reason}`;
}

// ----------------------------------------------------------------------------
// Kategoria per typ maila transakcyjnego
//
// Rekord po TxEmailType (nie Partial): dodanie nowego typu maila bez wpisu tutaj
// nie skompiluje się, więc nowa ścieżka wysyłki NIE MOŻE po cichu wrócić do
// stanu "suppression nie dotyczy tego typu".
// ----------------------------------------------------------------------------
export const TX_EMAIL_CATEGORY: Readonly<Record<TxEmailType, EmailCategory>> = {
  // Zaproszenie do konta: bez niego odbiorca nie wejdzie na konto założone dla
  // niego przez administratora - poczta 1:1, nie wysyłka za zgodą.
  user_invitation: "transactional",
  // Zawiadomienie o zmianie istotnej regulaminu: obowiązek z art. 384¹ KC
  // i z sekcji „Zmiany regulaminu” - dociera także do osób wypisanych
  // z poczty marketingowej (twarde odbicie i skarga nadal blokują).
  legal_terms_changed: "transactional",
  // Rozliczenia i stan subskrypcji: pieniądze i dostęp. Odbiorca musi wiedzieć,
  // co i kiedy zostanie obciążone oraz do kiedy ma dostęp.
  subscription_confirmed: "transactional",
  subscription_renewed: "transactional",
  subscription_canceled: "transactional",
  subscription_upgraded: "transactional",
  subscription_downgraded: "transactional",
  subscription_paused: "transactional",
  subscription_resumed: "transactional",
  payment_failed: "transactional",
  payment_recovered: "transactional",
  payment_refunded: "transactional",
  // Uprzedzenie o cyklicznym obciążeniu / wygaśnięciu dostępu - wymagane przez
  // zasady organizacji kartowych i oczekiwane przez konsumenta.
  subscription_renewal_reminder: "transactional",
  subscription_expiring: "transactional",
  // Zawiadomienie o zmianie ceny przy odnowieniu (cennik v6.2) - wiadomość
  // serwisowa o warunkach trwającej umowy, nie wysyłka za zgodą marketingową.
  subscription_price_lowered: "transactional",
  // Utrata dostępu zespołowego: konsekwencja natychmiastowa i kosztowna.
  team_seat_grace: "transactional",
  team_seat_grace_reminder: "transactional",
  team_seat_access_ended: "transactional",
  // Bilet / potwierdzenie rejestracji - dowód uczestnictwa.
  event_registered: "transactional",
  // Cykl życia zgłoszenia formularzowego: przyjęcie, decyzja i awans z rezerwy.
  // Wszystkie cztery są odpowiedzią na WŁASNE działanie odbiorcy (wysłał
  // zgłoszenie) i niosą informację o dostępie, którego nie da się odtworzyć
  // z innego źródła - to jest definicja maila transakcyjnego, nie wysyłki
  // za zgodą marketingową. Mail odmowny należy do tej samej klasy: człowiek,
  // który wypisał się z newslettera, nadal ma prawo dowiedzieć się, że nie
  // wejdzie na wydarzenie, na które się zgłosił.
  event_registration_received: "transactional",
  event_registration_approved: "transactional",
  event_registration_rejected: "transactional",
  event_waitlist_promoted: "transactional",
  // Ponowny zapis na adres, który już ma zgłoszenie (REG-04): informacja dla
  // WŁAŚCICIELA adresu o próbie użycia go w formularzu - poczta 1:1 o jego
  // własnym zgłoszeniu, bez treści marketingowej.
  event_registration_already_registered: "transactional",
  // Double opt-in zgód z formularza zapisu (REG-02/REG-14): bez tej wiadomości
  // zaznaczona zgoda nigdy nie zacznie działać. Wywołana działaniem w
  // formularzu, ograniczona kubełkiem odbiorcy (3 / 60 min).
  event_consent_confirm: "transactional",
  // Nabór prelegentów: potwierdzenie wysłania zgłoszenia i decyzja organizatora
  // o NIM - odpowiedź na własne działanie odbiorcy, nie wysyłka marketingowa.
  event_cfp_submission_received: "transactional",
  event_cfp_submission_accepted: "transactional",
  event_cfp_submission_rejected: "transactional",
  event_cfp_submission_changes_requested: "transactional",
  // Skutek platnosci za bilet - dowod rozliczenia, nie wysylka marketingowa.
  event_ticket_paid: "transactional",
  // Wpłata bez miejsca (kolejka opłacona, czeka na decyzję) - ta sama klasa:
  // informacja o pieniądzach i o miejscu, którego jeszcze nie ma.
  event_ticket_paid_waitlisted: "transactional",
  event_ticket_paid_pending: "transactional",
  event_ticket_refunded: "transactional",
  event_ticket_partially_refunded: "transactional",
  // Bilet z kodem QR - jedyna kopia kodu wejścia, dowód uczestnictwa.
  event_ticket_issued: "transactional",
  // Bilet odwolany razem z grupa - informacja o utracie dostepu.
  event_ticket_revoked: "transactional",
  // Powiadomienie o wystawionej fakturze organizatora - dokument rozliczenia
  // zamowienia kupujacego, nie wysylka marketingowa.
  event_invoice_issued: "transactional",
  // Potwierdzenie darowizny - dokument dla darczyńcy.
  donation_received: "transactional",
  // Jednorazowy link do portalu operatora płatności, wywołany kliknięciem
  // odbiorcy chwilę wcześniej.
  customer_portal_link: "transactional",
  // Potwierdzenie zapisu na newsletter to sama esencja wysyłki za zgodą.
  // Decyzja redakcji w sprawie zgłoszenia złożonego przez tę osobę - poczta 1:1
  // wywołana jej własnym działaniem, nie wysyłka za zgodą marketingową.
  club_application_accepted: "transactional",
  club_application_rejected: "transactional",
  club_application_more_info: "transactional",
  newsletter_confirmed: "bulk",
  // Funkcje uczestnika F1-F5 (spec B.8). Przypomnienia, oferty miejsc z listy
  // rezerwowej, przekazanie biletu, zwrot po zajęciu miejsca i gotowy
  // certyfikat są skutkiem WŁASNEGO działania odbiorcy (zapis, płatność,
  // przekazanie) i niosą termin albo informację o pieniądzach - poczta 1:1.
  event_reminder: "transactional",
  event_session_reminder: "transactional",
  event_waitlist_joined: "transactional",
  event_waitlist_offer: "transactional",
  event_waitlist_offer_expired: "transactional",
  event_waitlist_offer_refunded: "transactional",
  event_ticket_transfer_offer: "transactional",
  event_ticket_transfer_completed: "transactional",
  event_ticket_transfer_revoked: "transactional",
  // Zaproszenie do ankiety to prośba o opinię, nie informacja o dostępie -
  // wypis z wysyłek masowych MA je zatrzymać (bulk), a tor C sprawdza listę
  // wykluczeń PRZED wydaniem tokenu gościa.
  event_survey_invite: "bulk",
  event_certificate_ready: "transactional",
};

export function txEmailCategory(type: TxEmailType): EmailCategory {
  return TX_EMAIL_CATEGORY[type];
}

// ----------------------------------------------------------------------------
// Kategoria per etykieta wysyłki surowej (enqueueRawEmail) i szablon rejestru
//
// Kanały budujące własny HTML nie mają TxEmailType, tylko etykietę w logu
// (`digest_daily`). Domyślnie `bulk`: nieznana etykieta ma być traktowana
// ostrożniej, a nie luźniej - fail-safe idzie w stronę mniejszej wysyłki.
// ----------------------------------------------------------------------------
const RAW_LABEL_CATEGORY: Readonly<Record<string, EmailCategory>> = {
  digest_daily: "bulk",
  digest_weekly: "bulk",
  newsletter_campaign: "bulk",
  // Podsumowanie SEO dla redakcji: osoba włącza je sama i sama wyłącza.
  seo_digest: "bulk",
  // Ścieżki komunikacji (S5): marketing to wysyłka za zgodą (wypis ją
  // zatrzymuje); usługa z podstawą prawną i test na żywo admina - poczta 1:1,
  // którą zatrzymują wyłącznie blokady techniczne (twarde odbicie, skarga).
  journey: "bulk",
  journey_service: "transactional",
  journey_test: "transactional",
  // Natychmiastowy e-mail o @wzmiance i prośbie o zdanie: odbiorca sam go
  // włącza, więc wypis ze stopki ma go zatrzymać jak digest - nie omijać.
  notification_signal: "bulk",
  // Maile autoryzacyjne (magic link, reset hasła, zmiana adresu, zaproszenie):
  // odbiorca właśnie o nie poprosił i bez nich nie wejdzie na konto.
  auth_magic_link: "transactional",
  auth_recovery: "transactional",
  auth_signup: "transactional",
  auth_email_change: "transactional",
  auth_invite: "transactional",
  auth_reauthentication: "transactional",
};

/**
 * Kategoria dla etykiety/nazwy szablonu. Rozpoznaje kolejno: etykiety surowe,
 * typy transakcyjne (`payment_failed`), nazwy z rejestru szablonów w wariancie
 * z myślnikami (`subscription-renewed`) oraz prefiks kolejki autoryzacyjnej.
 */
export function emailCategoryForLabel(label: string | null | undefined): EmailCategory {
  const key = (label ?? "").trim().toLowerCase();
  if (!key) return "bulk";
  const raw = RAW_LABEL_CATEGORY[key];
  if (raw) return raw;
  // Rejestr szablonów używa myślników ("subscription-renewed"), typy
  // transakcyjne podkreśleń - normalizujemy do jednej postaci.
  const normalized = key.replace(/-/g, "_");
  if (normalized in TX_EMAIL_CATEGORY) {
    return TX_EMAIL_CATEGORY[normalized as TxEmailType];
  }
  const rawNormalized = RAW_LABEL_CATEGORY[normalized];
  if (rawNormalized) return rawNormalized;
  // Kolejka autoryzacyjna ma własną nazwę i własny prefiks etykiet.
  if (normalized === "auth_emails" || normalized.startsWith("auth_")) return "transactional";
  // Warianty językowe rejestru: "donation-received-pl" -> "donation_received".
  const withoutLangSuffix = normalized.replace(/_(pl|en)$/, "");
  if (withoutLangSuffix in TX_EMAIL_CATEGORY) {
    return TX_EMAIL_CATEGORY[withoutLangSuffix as TxEmailType];
  }
  if (withoutLangSuffix === "free_rsvp") return "transactional";
  return "bulk";
}

// ----------------------------------------------------------------------------
// Poczta związana z kontem albo zapisem (I9c-X1, RODO po usunięciu konta)
//
// Wiadomości, których podstawa wygasa razem z kontem albo zapisem odbiorcy:
// kroki ścieżek komunikacji (marketing, usługa i test na żywo - zapis kończy
// się przy usunięciu konta z powodem `account_deleted`) i digest powiadomień
// konta. Dwie warstwy (migracja 20261020160900):
//   1. usunięcie konta wyjmuje je z kolejki (`_hub_account_erase_mail_queue`),
//   2. dren przed wysyłką pyta bazę (`email_queue_send_recheck`), czy zapis
//      i zgoda nadal obowiązują - także po wypisie w trakcie cyklu.
// Poczta transakcyjna (rozliczenia, bilety, autoryzacja) i potwierdzenie
// newslettera (zgoda niezależna od konta) nie są na liście - wychodzą.
// Lustro SQL: `_hub_account_bound_email_labels()`; parytet pilnuje
// `accountBoundLabelsParity.test.ts`.
// ----------------------------------------------------------------------------
export const ACCOUNT_BOUND_EMAIL_LABELS = [
  "journey",
  "journey_service",
  "journey_test",
  "digest_daily",
  "digest_weekly",
] as const;
export type AccountBoundEmailLabel = (typeof ACCOUNT_BOUND_EMAIL_LABELS)[number];

const ACCOUNT_BOUND_LABEL_SET: ReadonlySet<string> = new Set(ACCOUNT_BOUND_EMAIL_LABELS);

/** Czy etykieta wiadomości w kolejce należy do poczty związanej z kontem albo zapisem. */
export function isAccountBoundEmailLabel(label: string | null | undefined): boolean {
  return ACCOUNT_BOUND_LABEL_SET.has((label ?? "").trim().toLowerCase());
}

/**
 * Powód anulowania niewysłanej wiadomości przy usunięciu konta (wpis
 * `email_send_log` ze statusem `suppressed`) - ten sam napis pisze SQL.
 */
export const ACCOUNT_DELETED_CANCEL_REASON = "cancelled:account_deleted";

/**
 * Odbiorca w dzienniku wysyłek wiadomości zatrzymanej z powodu usunięcia
 * konta (kolumna `recipient_email` jest NOT NULL) - ten sam napis pisze SQL.
 */
export const REDACTED_RECIPIENT = "[redacted]";

/** Czy werdykt bazy dla poczty konta mówi o usuniętym koncie. */
export function isAccountDeletedVerdict(verdict: string): boolean {
  return verdict.endsWith("account_deleted");
}
