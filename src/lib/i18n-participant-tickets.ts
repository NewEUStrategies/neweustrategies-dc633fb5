// i18n panelu uczestnika (moje zgłoszenia).
import i18n from "@/lib/i18n";
import { registrationLabelsEn, registrationLabelsPl } from "@/lib/events/registrationLabels";

export const participantTicketsPl = {
  participantTickets: {
    title: "Moje zgłoszenia",
    lead: "Status każdego zapisu na wydarzenie, historia zdarzeń płatności oraz powód anulowania lub zwrotu. Tu też decydujesz, czy o zmianach mamy pisać mailem, SMS-em, czy wcale.",
    empty: "Nie masz jeszcze żadnego zgłoszenia na wydarzenie.",
    loadError: "Nie udało się wczytać zgłoszeń. Odśwież stronę.",
    // Karta ma nad stanem własny nagłówek, więc „Status nieznany" powtarzałoby słowo.
    status: { label: "Status zgłoszenia", ...registrationLabelsPl.status, unknown: "Nieznany" },
    payment: {
      label: "Płatność",
      ...registrationLabelsPl.payment,
      amount: "Kwota",
      refundedAmount: "Kwota zwrotu",
    },
    // Stan zwrotu zamkniętego zgłoszenia (przegląd R45) - także po odwołaniu
    // całego wydarzenia przez organizatora.
    refundState: {
      queued: "Zwrot został zlecony - pieniądze wrócą na kartę lub konto, z którego zapłacono.",
      processing: "Zwrot jest realizowany przez operatora płatności.",
      review: "Organizator rozpatruje zwrot - dostaniesz informację o decyzji.",
      refunded: "Zwrot został wykonany.",
      declined: "Organizator nie zlecił zwrotu dla tego zgłoszenia.",
    },
    waitlistPosition: "Pozycja na liście rezerwowej: {{position}}",
    reason: {
      title: "Powód anulowania / zwrotu",
      cancelled: "Zgłoszenie anulowane {{date}}.",
      refunded: "Płatność zwrócona w całości.",
      partial: "Zwrócono część kwoty - miejsce pozostaje zarezerwowane.",
      partialClosed: "Zwrócono część kwoty.",
      eventCancelled: "Organizator odwołał to wydarzenie.",
      none: "Brak anulowania i zwrotu dla tego zgłoszenia.",
      // REG-06: WYŁĄCZNIE powód napisany dla uczestnika (`participant_reason`),
      // nigdy wewnętrzna notatka organizatora.
      participantReason: "Powód podany przez organizatora: {{reason}}",
      source: "Źródło decyzji: {{source}}",
    },
    channels: {
      title: "Powiadomienia o tym zgłoszeniu",
      hint: "Wiadomości krytyczne dla wejścia (potwierdzenie i kod QR) wysyłamy zawsze mailem, o ile masz e-mail włączony. Wyłączenie e-maila wycisza też przypomnienia mailowe.",
      email: "E-mail",
      sms: "SMS",
      saved: "Preferencje zapisane.",
      failed: "Nie udało się zapisać preferencji.",
      smsUnavailable: "SMS-y nie są obecnie wysyłane na tej platformie.",
      smsConsent: {
        title: "Zgoda na SMS-y",
        body: "Zgadzam się na SMS-y o tym zgłoszeniu (płatność, zmiany statusu, przypomnienia) na numer kończący się na {{hint}}. Zgodę wycofasz, wyłączając SMS.",
        bodyNoHint:
          "Zgadzam się na SMS-y o tym zgłoszeniu (płatność, zmiany statusu, przypomnienia) na numer podany w zgłoszeniu. Zgodę wycofasz, wyłączając SMS.",
        confirm: "Zgadzam się",
        cancel: "Anuluj",
      },
      // Odmowy `event_registration_set_channels` (REG-10). Bez interpolacji -
      // bramka `eventErrorMapsI18n.gate.test.ts`.
      errors: {
        smsConsentRequired: "Włączenie SMS-ów wymaga Twojej zgody.",
        phoneRequired: "Zgłoszenie nie ma numeru telefonu - SMS-ów nie ma dokąd wysłać.",
        manageExpired:
          "Link do zgłoszenia wygasł wraz z końcem wydarzenia - powiadomienia można już tylko wyłączyć.",
        alreadyClosed: "Zgłoszenie jest już zamknięte - powiadomienia można już tylko wyłączyć.",
        phoneChanged:
          "Numer telefonu w zgłoszeniu zmienił się, gdy okno zgody było otwarte. Odśwież stronę i sprawdź numer przed zgodą.",
        notFound: "Nie znaleźliśmy tego zgłoszenia.",
        authRequired: "Zaloguj się albo otwórz link z maila, aby zmienić powiadomienia.",
        invalidPayload: "Nie udało się zapisać tej zmiany. Odśwież stronę i spróbuj ponownie.",
        invalidTenant: "Nie rozpoznaliśmy tej strony. Odśwież ją i spróbuj ponownie.",
        unknown: "Nie udało się zapisać preferencji.",
      },
    },
    reminders: {
      title: "Przypomnienia o wydarzeniu",
      lead: "Wybierz, jak mamy przypominać o tym wydarzeniu i o sesjach z Twojego planu.",
      show: "Pokaż przypomnienia",
      hide: "Ukryj przypomnienia",
      loadError: "Nie udało się wczytać przypomnień.",
      unavailable: "Ustawienia przypomnień są chwilowo niedostępne.",
      expired: "Wydarzenie się zakończyło - przypomnienia nie są już wysyłane.",
      organizerOff: "Organizator wyłączył przypomnienia dla tego wydarzenia.",
      closed: "Zgłoszenie jest zamknięte - przypomnienia nie są wysyłane.",
      email: "Przypomnienia e-mailem",
      emailOff:
        "E-mail jest wyłączony dla tego zgłoszenia - włącz go w powiadomieniach, aby dostawać przypomnienia.",
      push: "Powiadomienia w aplikacji",
      sms: "Przypomnienia SMS-em",
      smsHint: "Włączenie wymaga zgody na SMS-y o tym zgłoszeniu.",
      smsNoPhone: "Zgłoszenie nie ma numeru telefonu.",
      sessions: "Przypomnienia o sesjach z mojego planu",
      saved: "Przypomnienia zapisane.",
    },
    // Przegląd R67: zgłoszenie zamknięte albo link po końcu wydarzenia - zgodę
    // na SMS i e-maile da się już tylko WYCOFAĆ (baza odmawia włączenia).
    withdraw: {
      title: "Wyłącz powiadomienia o tym zgłoszeniu",
      closedBody:
        "Zgłoszenie jest zamknięte. Możesz w każdej chwili wyłączyć SMS-y i e-maile o nim - włączyć ich stąd już się nie da.",
      expiredBody:
        "Wydarzenie się zakończyło. Możesz w każdej chwili wyłączyć SMS-y i e-maile o tym zgłoszeniu - włączyć ich stąd już się nie da.",
      smsOff: "Wyłącz SMS-y",
      emailOff: "Wyłącz e-maile",
      smsDone: "SMS-y o tym zgłoszeniu są wyłączone - zgoda wycofana.",
      emailDone: "E-maile o tym zgłoszeniu są wyłączone.",
      saved: "Powiadomienia wyłączone.",
    },
    webhooks: {
      title: "Historia zdarzeń płatności",
      empty: "Brak zdarzeń operatora płatności dla tego zgłoszenia.",
      occurred: "Czas",
      type: "Typ",
      status: "Status",
      retries: "Ponowienia",
    },
    openEvent: "Strona wydarzenia",
  },
};

export const participantTicketsEn = {
  participantTickets: {
    title: "My registrations",
    lead: "Status of every event registration, the payment event history, and the exact reason for a cancellation or refund. You also decide here whether we write by email, SMS, or not at all.",
    empty: "You have no event registrations yet.",
    loadError: "Could not load your registrations. Refresh the page.",
    status: { label: "Registration status", ...registrationLabelsEn.status, unknown: "Unknown" },
    payment: {
      label: "Payment",
      ...registrationLabelsEn.payment,
      amount: "Amount",
      refundedAmount: "Refunded amount",
    },
    refundState: {
      queued:
        "The refund has been ordered - the money will return to the card or account you paid from.",
      processing: "The payment provider is processing the refund.",
      review: "The organiser is reviewing the refund - you will be told about the decision.",
      refunded: "The refund has been completed.",
      declined: "The organiser did not order a refund for this registration.",
    },
    waitlistPosition: "Waiting list position: {{position}}",
    reason: {
      title: "Cancellation / refund reason",
      cancelled: "Registration cancelled on {{date}}.",
      refunded: "Payment fully refunded.",
      partial: "Part of the amount was refunded - your seat stays reserved.",
      partialClosed: "Part of the amount was refunded.",
      eventCancelled: "The organiser cancelled this event.",
      none: "No cancellation or refund for this registration.",
      participantReason: "Reason given by the organiser: {{reason}}",
      source: "Decision source: {{source}}",
    },
    channels: {
      title: "Notifications for this registration",
      hint: "Entry-critical messages (confirmation and QR code) are always sent by email while email stays enabled. Turning email off also silences email reminders.",
      email: "Email",
      sms: "SMS",
      saved: "Preferences saved.",
      failed: "Could not save preferences.",
      smsUnavailable: "Text messages are not sent on this platform at the moment.",
      smsConsent: {
        title: "Consent to text messages",
        body: "I agree to receive text messages about this registration (payment, status changes, reminders) at the number ending in {{hint}}. You can withdraw consent by turning SMS off.",
        bodyNoHint:
          "I agree to receive text messages about this registration (payment, status changes, reminders) at the number given in the registration. You can withdraw consent by turning SMS off.",
        confirm: "I agree",
        cancel: "Cancel",
      },
      errors: {
        smsConsentRequired: "Turning text messages on requires your consent.",
        phoneRequired: "This registration has no phone number - there is nowhere to send texts.",
        manageExpired:
          "The registration link expired when the event ended - notifications can now only be turned off.",
        alreadyClosed: "This registration is closed - notifications can now only be turned off.",
        phoneChanged:
          "The phone number in this registration changed while the consent window was open. Refresh the page and check the number before agreeing.",
        notFound: "We could not find this registration.",
        authRequired: "Sign in or open the link from your email to change notifications.",
        invalidPayload: "We could not save this change. Refresh the page and try again.",
        invalidTenant: "We did not recognise this site. Refresh the page and try again.",
        unknown: "Could not save preferences.",
      },
    },
    reminders: {
      title: "Event reminders",
      lead: "Choose how we remind you about this event and about the sessions in your plan.",
      show: "Show reminders",
      hide: "Hide reminders",
      loadError: "Could not load reminders.",
      unavailable: "Reminder settings are temporarily unavailable.",
      expired: "The event has ended - reminders are no longer sent.",
      organizerOff: "The organiser turned reminders off for this event.",
      closed: "This registration is closed - reminders are not sent.",
      email: "Email reminders",
      emailOff:
        "Email is off for this registration - turn it on in notifications to receive reminders.",
      push: "In-app notifications",
      sms: "Text message reminders",
      smsHint: "Turning this on requires consent to text messages about this registration.",
      smsNoPhone: "This registration has no phone number.",
      sessions: "Reminders about sessions in my plan",
      saved: "Reminders saved.",
    },
    withdraw: {
      title: "Turn off notifications about this registration",
      closedBody:
        "This registration is closed. You can turn off text messages and emails about it at any time - they can no longer be turned on here.",
      expiredBody:
        "The event has ended. You can turn off text messages and emails about this registration at any time - they can no longer be turned on here.",
      smsOff: "Turn off text messages",
      emailOff: "Turn off emails",
      smsDone: "Text messages about this registration are off - consent withdrawn.",
      emailDone: "Emails about this registration are off.",
      saved: "Notifications turned off.",
    },
    webhooks: {
      title: "Payment event history",
      empty: "No payment provider events for this registration.",
      occurred: "Time",
      type: "Type",
      status: "Status",
      retries: "Retries",
    },
    openEvent: "Event page",
  },
};

let registered = false;

/** Rejestruje słownik w chunku trasy, nie w entry aplikacji. */
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", participantTicketsPl, true, true);
  i18n.addResourceBundle("en", "translation", participantTicketsEn, true, true);
}

ensureI18n();
