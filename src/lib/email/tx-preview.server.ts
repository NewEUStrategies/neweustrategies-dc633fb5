import { invitationCopy } from "@/lib/locale/invitation";
// Renderowanie szablonów maili transakcyjnych (subskrypcje, wydarzenia,
// newsletter) do HTML na potrzeby podglądu w panelu admina.
// Plik server-only: React Email `render` nie może trafić do bundla klienta.
//
// F04 (2026-09-20): `@react-email/render` i szablon `TxEmail` (ciągnie
// `@react-email/components`) schodzą ze STATYCZNEGO importu do `await import()`
// wewnątrz `renderTxEmailPreview`. Powód ten sam, co w `auth-preview.server.ts`:
// statyczna krawędź kazała KAŻDEMU izolatowi Workera ewaluować React Email przy
// starcie, także dla żądań bez podglądu poczty. Funkcja i tak była `async`,
// więc publiczny kontrakt modułu się nie zmienia.
import * as React from "react";

import type { EmailLang } from "@/lib/email-templates/nes-layout";
import type { TxDetail } from "@/lib/email-templates/transactional";
import {
  EVENT_CONSENT_PURPOSE_COPY,
  PARTICIPANT_TX_DETAIL_LABELS,
  PARTICIPANT_TX_EMAIL_TYPES,
  isParticipantTxEmailType,
  txCopy,
  txSubject,
  type ParticipantTxDetailLabel,
  type ParticipantTxEmailType,
  type TxEmailType,
} from "@/lib/email-templates/tx-copy";
import type { PolishGender } from "@/lib/i18n/polishVocative";
import { txBody } from "@/lib/email-templates/tx-body";
import {
  overrideFor,
  resolvedField,
  TX_OVERRIDES_DEFAULTS,
  type TxOverrides,
} from "@/lib/email/txOverrides";
import { PROFILE_PLAN_PATH, PROFILE_PORTAL_PATH } from "@/lib/profile/routes";
import { ticketLinkPath } from "@/lib/events/manageToken";

export const TX_EMAIL_TYPES: readonly TxEmailType[] = [
  "subscription_confirmed",
  "subscription_renewed",
  "subscription_canceled",
  "subscription_upgraded",
  "subscription_downgraded",
  "subscription_paused",
  "subscription_resumed",
  "payment_failed",
  "payment_recovered",
  "payment_refunded",
  "subscription_renewal_reminder",
  "subscription_expiring",
  "subscription_price_lowered",
  "team_seat_grace",
  "team_seat_grace_reminder",
  "team_seat_access_ended",
  "event_registered",
  "event_registration_received",
  "event_registration_approved",
  "event_registration_rejected",
  "event_waitlist_promoted",
  "event_registration_already_registered",
  "event_consent_confirm",
  "event_cfp_submission_received",
  "event_cfp_submission_accepted",
  "event_cfp_submission_rejected",
  "event_cfp_submission_changes_requested",
  "event_ticket_paid",
  "event_ticket_paid_waitlisted",
  "event_ticket_paid_pending",
  "event_ticket_refunded",
  "event_ticket_partially_refunded",
  "event_ticket_issued",
  "event_ticket_revoked",
  "event_invoice_issued",
  "donation_received",
  "newsletter_confirmed",
  "customer_portal_link",
  "club_application_accepted",
  "club_application_rejected",
  "club_application_more_info",
  "user_invitation",
  "legal_terms_changed",
  // Funkcje uczestnika F1-F5 (spec B.8) - kolejność jak w `PARTICIPANT_TX_EMAIL_TYPES`.
  ...PARTICIPANT_TX_EMAIL_TYPES,
] as const;

export interface TxEmailPreview {
  type: TxEmailType;
  lang: EmailLang;
  subject: string;
  preview: string;
  html: string;
  text: string;
}

const SITE_URL = "https://neweuropeanstrategies.com";

/**
 * Przykladowy powod odmowy dla uczestnika (`participant_reason`, REG-06)
 * w podgladzie maila - nigdy notatka wewnetrzna.
 *
 * MAPA PO JEZYKU, A NIE TERNARY. Reszta danych demonstracyjnych w tym pliku
 * rozgalezia sie w kodzie (dlug zmierzony przez `check:i18n-hardcoded`);
 * nowy wpis nie ma powodu ten dlug powiekszac, a `Record<EmailLang, string>`
 * jest kanonicznym zapisem tej samej rzeczy.
 */
const DEMO_PARTICIPANT_REASON: Record<EmailLang, string> = {
  pl: "Komplet miejsc dla tej grupy uczestników.",
  en: "The seat pool for this participant group is full.",
};

/**
 * Dane demonstracyjne biletu na wydarzenie - ten sam zapis, co
 * `DEMO_PARTICIPANT_REASON` wyzej i z tego samego powodu.
 *
 * `DEMO_TICKET_PRICE` sluzy DWOM rzeczom naraz: to cena biletu i zarazem kwota
 * zwrotu calkowitego (`event_ticket_refunded` oddaje cale wejsciowke). Zwrot
 * czesciowy ma wlasny wpis, bo jest z zalozenia inna kwota.
 */
const DEMO_TICKET_TYPE: Record<EmailLang, string> = {
  pl: "Wejsciowka standard",
  en: "Standard pass",
};
const DEMO_TICKET_PRICE: Record<EmailLang, string> = { pl: "450,00 PLN", en: "PLN 450.00" };
const DEMO_PARTIAL_REFUND: Record<EmailLang, string> = { pl: "150,00 PLN", en: "PLN 150.00" };
/** Kod wejścia w kształcie `_event_new_qr_token()` (32 znaki base64url). */
const DEMO_ENTRY_CODE = "Nes2026DemoTicketCode0123456789A";
/**
 * Token potwierdzenia zgody w kształcie `_event_new_qr_token()` - wyłącznie
 * do podglądu. Jedzie we FRAGMENCIE adresu, jak w prawdziwym mailu.
 */
const DEMO_CONSENT_TOKEN = "Nes2026DemoConsentToken012345678";
const DEMO_REFUND_LABEL: Record<EmailLang, string> = {
  pl: "Kwota zwrotu",
  en: "Refunded amount",
};

/** Przykładowe wystąpienie i informacja zwrotna w podglądzie maili naboru prelegentów. */
const DEMO_CFP_TALK: Record<EmailLang, string> = {
  pl: "Bezpieczeństwo energetyczne Europy Środkowej po 2030 roku",
  en: "Central European energy security after 2030",
};
const DEMO_CFP_FEEDBACK: Record<EmailLang, string> = {
  pl: "Prosimy o skrócenie streszczenia i dopisanie dwóch przykładów z regionu.",
  en: "Please shorten the abstract and add two examples from the region.",
};

interface DemoData {
  subjectName: string | null;
  details: TxDetail[];
  ctaUrl: string;
}

/**
 * Dane demonstracyjne maili uczestnika F1-F5 - JEDNA wartość na etykietę
 * z kontraktu `PARTICIPANT_TX_DETAIL_LABELS`, w obu językach mapą (nie
 * ternarym, patrz `DEMO_PARTICIPANT_REASON`). Wiersze budujemy z kontraktu, więc
 * podgląd nie może pokazać innego zestawu wierszy niż ten, który wysyłają tory.
 */
const DEMO_PARTICIPANT_VALUES: Record<EmailLang, Record<ParticipantTxDetailLabel, string>> = {
  pl: {
    event: "Europejski Briefing Strategiczny",
    date: "29 lipca 2026, 18:00 (czas warszawski)",
    place: "Warszawa / online",
    session: "Panel: bezpieczeństwo energetyczne",
    room: "Sala A, piętro 2",
    ticketType: "Wejściówka standard",
    waitlistPosition: "3",
    price: "450,00 PLN",
    deadline: "28 lipca 2026, 18:00 (czas warszawski)",
    transaction: "pi_demo0participant0refund",
    sender: "Anna",
    recipient: "Jan",
  },
  en: {
    event: "European Strategic Briefing",
    date: "29 July 2026, 18:00 (Warsaw time)",
    place: "Warsaw / online",
    session: "Panel: energy security",
    room: "Room A, 2nd floor",
    ticketType: "Standard pass",
    waitlistPosition: "3",
    price: "PLN 450.00",
    deadline: "28 July 2026, 18:00 (Warsaw time)",
    transaction: "pi_demo0participant0refund",
    sender: "Anna",
    recipient: "Jan",
  },
};

/** Token przekazania w kształcie `_event_new_qr_token()` - wyłącznie do podglądu. */
const DEMO_TRANSFER_TOKEN = "Nes2026DemoTransferToken01234567";

/** Ścieżki przycisków maili uczestnika (kontrakt z komentarza `PARTICIPANT_TX_DETAIL_LABELS`). */
const DEMO_PARTICIPANT_PATHS: Record<ParticipantTxEmailType, string> = {
  event_reminder: "/events/demo",
  event_session_reminder: "/events/demo/me?tab=schedule#event-session-demo",
  event_waitlist_joined: "/profile/tickets",
  event_waitlist_offer: "/profile/tickets",
  event_waitlist_offer_expired: "/events/demo/register",
  event_waitlist_offer_refunded: "/events/demo",
  event_ticket_transfer_offer: `/tickets/transfer/${DEMO_TRANSFER_TOKEN}`,
  event_ticket_transfer_completed: "/events/demo",
  event_ticket_transfer_revoked: "/events/demo",
  event_survey_invite: "/events/demo/me?tab=follow-up",
  event_certificate_ready: "/events/demo/me?tab=follow-up",
};

/** Podgląd maila uczestnika: wiersze wprost z kontraktu etykiet. */
export function participantDemoData(type: ParticipantTxEmailType, lang: EmailLang): DemoData {
  const labels = txCopy(type, lang).labels;
  const values = DEMO_PARTICIPANT_VALUES[lang];
  return {
    subjectName: values.event,
    details: PARTICIPANT_TX_DETAIL_LABELS[type].map((key) => ({
      label: labels[key],
      value: values[key],
    })),
    ctaUrl: `${SITE_URL}${DEMO_PARTICIPANT_PATHS[type]}`,
  };
}

function demoData(type: TxEmailType, lang: EmailLang): DemoData {
  if (isParticipantTxEmailType(type)) return participantDemoData(type, lang);
  const c = txCopy(type, lang);
  const l = c.labels;
  const plan = "Professional";
  const eventTitle =
    lang === "pl" ? "Europejski Briefing Strategiczny" : "European Strategic Briefing";
  const eventDate = lang === "pl" ? "29 lipca 2026, 18:00" : "29 July 2026, 18:00";
  const place = lang === "pl" ? "Warszawa / online" : "Warsaw / online";

  switch (type) {
    case "subscription_confirmed":
    case "subscription_renewed":
      return {
        subjectName: plan,
        details: [
          { label: l.plan, value: plan },
          { label: l.price, value: "249,00 PLN" },
          { label: l.period, value: lang === "pl" ? "miesięczny" : "monthly" },
          { label: l.renewsAt, value: lang === "pl" ? "29 sierpnia 2026" : "29 August 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "subscription_canceled":
      return {
        subjectName: plan,
        details: [
          { label: l.plan, value: plan },
          { label: l.endsAt, value: lang === "pl" ? "29 sierpnia 2026" : "29 August 2026" },
        ],
        ctaUrl: `${SITE_URL}/pricing`,
      };
    case "subscription_upgraded":
      return {
        subjectName: "Executive",
        details: [
          { label: l.previousPlan, value: plan },
          { label: l.newPlan, value: "Executive" },
          { label: l.renewsAt, value: lang === "pl" ? "29 sierpnia 2026" : "29 August 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "subscription_downgraded":
      return {
        subjectName: "Essential",
        details: [
          { label: l.previousPlan, value: plan },
          { label: l.newPlan, value: "Essential" },
          { label: l.renewsAt, value: lang === "pl" ? "29 sierpnia 2026" : "29 August 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "subscription_paused":
      return {
        subjectName: plan,
        details: [
          { label: l.plan, value: plan },
          { label: l.endsAt, value: lang === "pl" ? "29 sierpnia 2026" : "29 August 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "subscription_resumed":
      return {
        subjectName: plan,
        details: [
          { label: l.plan, value: plan },
          { label: l.renewsAt, value: lang === "pl" ? "29 sierpnia 2026" : "29 August 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "payment_failed":
      return {
        subjectName: plan,
        details: [
          { label: l.plan, value: plan },
          { label: l.price, value: "249,00 PLN" },
          { label: l.attemptedAt, value: lang === "pl" ? "29 lipca 2026" : "29 July 2026" },
          { label: l.retryAt, value: lang === "pl" ? "1 sierpnia 2026" : "1 August 2026" },
          { label: l.accessUntil, value: lang === "pl" ? "29 sierpnia 2026" : "29 August 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "payment_recovered":
      return {
        subjectName: plan,
        details: [
          { label: l.plan, value: plan },
          { label: l.price, value: "249,00 PLN" },
          { label: l.renewsAt, value: lang === "pl" ? "29 sierpnia 2026" : "29 August 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "payment_refunded":
      return {
        subjectName: plan,
        details: [
          { label: l.plan, value: plan },
          { label: l.price, value: "249,00 PLN" },
          { label: l.transaction, value: "txn_01hxyz9k2m4n6p8q" },
          { label: l.accessUntil, value: lang === "pl" ? "29 lipca 2026" : "29 July 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "subscription_renewal_reminder":
      return {
        subjectName: plan,
        details: [
          { label: l.plan, value: plan },
          { label: l.price, value: "249,00 PLN" },
          { label: l.renewsAt, value: lang === "pl" ? "5 sierpnia 2026" : "5 August 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "subscription_expiring":
      return {
        subjectName: plan,
        details: [
          { label: l.plan, value: plan },
          { label: l.endsAt, value: lang === "pl" ? "5 sierpnia 2026" : "5 August 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "subscription_price_lowered":
      return {
        subjectName: plan,
        details: [
          { label: l.plan, value: plan },
          { label: l.previousPrice, value: "59,00 PLN" },
          { label: l.newPrice, value: "39,00 PLN" },
          { label: l.effectiveFrom, value: lang === "pl" ? "5 listopada 2026" : "5 November 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "event_registered":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.date, value: eventDate },
          { label: l.place, value: place },
        ],
        ctaUrl: `${SITE_URL}/events`,
      };
    case "event_registration_received":
    case "event_registration_approved":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.date, value: eventDate },
          { label: l.place, value: place },
        ],
        ctaUrl: `${SITE_URL}/events`,
      };
    case "event_registration_rejected":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.date, value: eventDate },
          { label: l.participantReason, value: DEMO_PARTICIPANT_REASON[lang] },
        ],
        ctaUrl: `${SITE_URL}/events`,
      };
    case "event_waitlist_promoted":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.date, value: eventDate },
          { label: l.place, value: place },
          { label: l.waitlistPosition, value: "3" },
        ],
        ctaUrl: `${SITE_URL}/events`,
      };
    // Ponowny zapis na zajęty adres: sam tytuł wydarzenia i przycisk do jego
    // strony - ŻADNEGO klucza samoobsługi ani statusu (to nie jest
    // potwierdzenie, tylko wiadomość o próbie).
    case "event_registration_already_registered":
      return {
        subjectName: eventTitle,
        details: [{ label: l.event, value: eventTitle }],
        ctaUrl: `${SITE_URL}/events/demo`,
      };
    // Double opt-in: jeden wiersz na potwierdzany cel, z dokładnym napisem
    // checkboxa; token jedzie we fragmencie, jak w wysyłce.
    case "event_consent_confirm":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.consent, value: EVENT_CONSENT_PURPOSE_COPY[lang].marketing },
          { label: l.consent, value: EVENT_CONSENT_PURPOSE_COPY[lang].partner_sharing },
        ],
        ctaUrl: `${SITE_URL}/event-consent/confirm#token=${DEMO_CONSENT_TOKEN}`,
      };
    // Nabór prelegentów: potwierdzenie wysłania i trzy decyzje organizatora.
    // Decyzje niosą informację zwrotną organizatora; przycisk prowadzi do
    // panelu prelegenta, w którym prelegent odpowiada na decyzję.
    case "event_cfp_submission_received":
    case "event_cfp_submission_accepted":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.talk, value: DEMO_CFP_TALK[lang] },
          { label: l.date, value: eventDate },
        ],
        ctaUrl: `${SITE_URL}/events/demo/speaker`,
      };
    case "event_cfp_submission_rejected":
    case "event_cfp_submission_changes_requested":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.talk, value: DEMO_CFP_TALK[lang] },
          { label: l.organizerMessage, value: DEMO_CFP_FEEDBACK[lang] },
        ],
        ctaUrl: `${SITE_URL}/events/demo/speaker`,
      };
    // Skutek platnosci za bilet: kwota w temacie, a w szczegolach zawsze
    // widac, czego dotyczy zwrot i ile faktycznie wrocilo do kupujacego.
    case "event_ticket_paid":
    case "event_ticket_refunded":
    case "event_ticket_partially_refunded":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.date, value: eventDate },
          { label: l.ticketType, value: DEMO_TICKET_TYPE[lang] },
          { label: l.price, value: DEMO_TICKET_PRICE[lang] },
          ...(type === "event_ticket_paid"
            ? []
            : [
                {
                  label: DEMO_REFUND_LABEL[lang],
                  value:
                    type === "event_ticket_refunded"
                      ? DEMO_TICKET_PRICE[lang]
                      : DEMO_PARTIAL_REFUND[lang],
                },
              ]),
        ],
        ctaUrl: `${SITE_URL}/events`,
      };
    // Wpłata bez miejsca: bez kwoty zwrotu (nikt niczego nie zwracał), a przy
    // kolejce z pozycją - ten sam wiersz, który dokłada powiadomienie z webhooka.
    case "event_ticket_paid_waitlisted":
    case "event_ticket_paid_pending":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.date, value: eventDate },
          { label: l.ticketType, value: DEMO_TICKET_TYPE[lang] },
          { label: l.price, value: DEMO_TICKET_PRICE[lang] },
          ...(type === "event_ticket_paid_waitlisted"
            ? [{ label: l.waitlistPosition, value: "3" }]
            : []),
        ],
        ctaUrl: `${SITE_URL}/events`,
      };
    // Bilet z kodem QR: podgląd z przykładowym gościem grupy (wiersz „zgłoszenie
    // od") i kodem w kształcie `_event_new_qr_token()` - przycisk prowadzi na
    // stronę biletu z kodem we fragmencie adresu.
    case "event_ticket_issued":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.date, value: eventDate },
          { label: l.place, value: place },
          { label: l.ticketType, value: DEMO_TICKET_TYPE[lang] },
          { label: l.registeredBy, value: "Anna Nowak" },
          { label: l.entryCode, value: DEMO_ENTRY_CODE },
        ],
        ctaUrl: `${SITE_URL}${ticketLinkPath("demo", DEMO_ENTRY_CODE)}`,
      };
    // Bilet odwolany razem z grupa: bez kodu wejscia (juz nie wpuszcza),
    // z tym, kto zapisal goscia - to jego zgloszenie odwolano.
    case "event_ticket_revoked":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.date, value: eventDate },
          { label: l.ticketType, value: DEMO_TICKET_TYPE[lang] },
          { label: l.registeredBy, value: "Anna Nowak" },
        ],
        ctaUrl: `${SITE_URL}/events`,
      };
    // Faktura organizatora: numer z serii FV, kwota brutto, odnosnik do
    // profilu (mail nie niesie zalacznika - PDF sklada profil).
    case "event_invoice_issued":
      return {
        subjectName: eventTitle,
        details: [
          { label: l.event, value: eventTitle },
          { label: l.documentNumber, value: "FV/2026/09/0007" },
          { label: l.price, value: DEMO_TICKET_PRICE[lang] },
        ],
        ctaUrl: `${SITE_URL}/profile/invoices`,
      };
    case "donation_received":
      return {
        subjectName: lang === "pl" ? "100,00 PLN" : "EUR 50.00",
        details: [
          { label: l.price, value: lang === "pl" ? "100,00 PLN" : "EUR 50.00" },
          { label: l.transaction, value: "txn_01j0demo0donation0nes" },
          {
            label: l.donorMessage,
            value:
              lang === "pl"
                ? "Trzymajcie kurs na rzetelne analizy."
                : "Keep up the rigorous analysis.",
          },
        ],
        ctaUrl: `${SITE_URL}/analizy`,
      };
    case "newsletter_confirmed":
      return { subjectName: null, details: [], ctaUrl: SITE_URL };
    case "club_application_accepted":
      return {
        subjectName: lang === "pl" ? "Energetyka" : "Energy",
        details: [],
        ctaUrl: `${SITE_URL}/club`,
      };
    case "club_application_rejected":
    case "club_application_more_info":
      return {
        subjectName: lang === "pl" ? "Energetyka" : "Energy",
        details: [],
        ctaUrl: `${SITE_URL}/club/apply`,
      };
    case "legal_terms_changed":
      return {
        subjectName: null,
        details: [
          { label: l.effectiveFrom, value: lang === "pl" ? "8 grudnia 2026" : "8 December 2026" },
        ],
        ctaUrl: `${SITE_URL}/regulamin`,
      };
    case "user_invitation":
      return {
        subjectName: null,
        details: [
          {
            label: invitationCopy[lang].loginAddress,
            value: "anna@example.com",
          },
          { label: invitationCopy[lang].role, value: "author" },
          {
            label: invitationCopy[lang].organisation,
            value: "New European Strategies",
          },
        ],
        ctaUrl: `${SITE_URL}/auth`,
      };
    case "customer_portal_link":
      return {
        subjectName: plan,
        details: [
          { label: l.plan, value: plan },
          { label: l.renewsAt, value: lang === "pl" ? "29 sierpnia 2026" : "29 August 2026" },
        ],
        // Ten sam stały adres wejścia, który niesie prawdziwy mail
        // (`portalLink.server` -> `portalEntryPath`).
        ctaUrl: `${SITE_URL}${PROFILE_PORTAL_PATH}?environment=live`,
      };
    case "team_seat_grace":
      return {
        subjectName: "Acme Group",
        details: [
          { label: invitationCopy[lang].organisation, value: "Acme Group" },
          { label: l.endsAt, value: lang === "pl" ? "5 sierpnia 2026" : "5 August 2026" },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "team_seat_grace_reminder":
      return {
        subjectName: "Acme Group",
        details: [
          { label: invitationCopy[lang].organisation, value: "Acme Group" },
          { label: l.endsAt, value: lang === "pl" ? "5 sierpnia 2026" : "5 August 2026" },
          {
            label: lang === "pl" ? "Pozostało" : "Time left",
            value: lang === "pl" ? "7 dni" : "7 days",
          },
        ],
        ctaUrl: `${SITE_URL}${PROFILE_PLAN_PATH}`,
      };
    case "team_seat_access_ended":
      return {
        subjectName: "Acme Group",
        details: [{ label: invitationCopy[lang].organisation, value: "Acme Group" }],
        ctaUrl: `${SITE_URL}/pricing`,
      };
  }
}

/** Renderuje pojedynczy mail transakcyjny z danymi demonstracyjnymi. */
export async function renderTxEmailPreview(
  type: TxEmailType,
  lang: EmailLang,
  firstName: string | null,
  gender: PolishGender,
  overrides: TxOverrides = TX_OVERRIDES_DEFAULTS,
): Promise<TxEmailPreview> {
  const c = txCopy(type, lang);
  const demo = demoData(type, lang);
  const body = txBody(type, lang, gender, {
    planName: demo.subjectName,
    orgName: demo.subjectName,
    accessUntil: lang === "pl" ? "29 sierpnia 2026" : "29 August 2026",
    daysLeft: 7,
  });

  const override = overrideFor(overrides, type, lang);
  const tokens = {
    planName: demo.subjectName,
    orgName: demo.subjectName,
    accessUntil: lang === "pl" ? "29 sierpnia 2026" : "29 August 2026",
    daysLeft: 7,
    subject: demo.subjectName,
    firstName,
  };
  const ov = (key: Parameters<typeof resolvedField>[1]) => resolvedField(override, key, tokens);

  const [{ render }, { TxEmail }] = await Promise.all([
    import("@react-email/render"),
    import("@/lib/email-templates/transactional"),
  ]);
  const element = React.createElement(TxEmail, {
    type,
    lang,
    siteUrl: SITE_URL,
    ctaUrl: demo.ctaUrl,
    firstName,
    gender,
    details: demo.details,
    intro: ov("intro") ?? body.intro ?? null,
    extra: ov("extra") ?? body.extra ?? null,
    note: ov("note") ?? body.note ?? null,
    preview: ov("preview"),
    eyebrow: ov("eyebrow"),
    heading: ov("heading"),
    ctaLabel: ov("cta") ?? undefined,
  });

  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);

  return {
    type,
    lang,
    subject: ov("subject") ?? txSubject(type, lang, { subject: demo.subjectName }),
    preview: ov("preview") ?? c.preview,
    html,
    text,
  };
}

/** Renderuje komplet maili transakcyjnych dla jednego języka. */
export async function renderAllTxEmailPreviews(
  lang: EmailLang,
  firstName: string | null,
  gender: PolishGender,
  overrides: TxOverrides = TX_OVERRIDES_DEFAULTS,
): Promise<TxEmailPreview[]> {
  return Promise.all(
    TX_EMAIL_TYPES.map((type) => renderTxEmailPreview(type, lang, firstName, gender, overrides)),
  );
}
