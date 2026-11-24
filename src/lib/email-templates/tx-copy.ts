import type { EmailIconName } from "./icons";
import type { EmailLang } from "./nes-layout";

/**
 * Treści maili transakcyjnych (subskrypcje, wydarzenia, newsletter) w PL i EN.
 * Jedno źródło prawdy dla szablonów (body) i sendera (subject/preheader).
 */

export type TxEmailType =
  | "subscription_confirmed"
  | "subscription_renewed"
  | "subscription_canceled"
  | "subscription_upgraded"
  | "subscription_downgraded"
  | "subscription_paused"
  | "subscription_resumed"
  | "payment_failed"
  | "payment_recovered"
  | "payment_refunded"
  | "subscription_renewal_reminder"
  | "subscription_expiring"
  // Cennik v6.2: obecny subskrybent przechodzi na NIŻSZĄ cenę od najbliższego
  // odnowienia (akcja admina). Osobny typ, bo „przypomnienie o odnowieniu"
  // pokazuje kwotę bez porównania, a tu sednem jest różnica: dotychczas X,
  // od odnowienia Y - i to, że klient nie musi nic robić.
  | "subscription_price_lowered"
  | "team_seat_grace"
  | "team_seat_grace_reminder"
  | "team_seat_access_ended"
  | "event_registered"
  // CZTERY MAILE SCIEZKI FORMULARZOWEJ (`events.registration_mode = 'form'`).
  // `event_registered` opisuje RSVP: klikniecie „ide" jest jednoczesnie
  // decyzja. Zgloszenie przez formularz ma CYKL ZYCIA - przyjete, rozpatrzone,
  // ewentualnie awansowane z rezerwy - i kazdy z tych momentow mowi odbiorcy
  // co innego. Jeden szablon na wszystkie cztery musialby albo obiecywac
  // miejsce, ktorego jeszcze nie ma, albo nie potwierdzac tego, ktore jest.
  | "event_registration_received"
  | "event_registration_approved"
  | "event_registration_rejected"
  | "event_waitlist_promoted"
  // ZAPIS NA ADRES, KTORY JUZ MA ZGLOSZENIE (REG-04, decyzja D3). Formularz
  // odpowiada wtedy tym samym „sprawdz skrzynke", co przy nowym zgloszeniu
  // (inaczej bylby wyrocznia czlonkostwa), a wlasciciel adresu dostaje te
  // wiadomosc - bez klucza samoobslugi i bez zadnego poswiadczenia.
  | "event_registration_already_registered"
  // POTWIERDZENIE ZGODY (double opt-in, REG-02/REG-14, decyzja D5). Zgoda
  // marketingowa i na przekazanie partnerom zaznaczona przez kogos, kto nie
  // jest zweryfikowanym wlascicielem adresu, dziala dopiero po kliknieciu
  // w link z tej wiadomosci.
  | "event_consent_confirm"
  // NABOR PRELEGENTOW (f1): potwierdzenie wyslania zgloszenia (samoobsluga) i
  // trzy decyzje organizatora (przyjecie, odmowa, prosba o zmiany). Osobne
  // typy, bo kazda decyzja mowi prelegentowi co innego o tym, co ma zrobic.
  | "event_cfp_submission_received"
  | "event_cfp_submission_accepted"
  | "event_cfp_submission_rejected"
  | "event_cfp_submission_changes_requested"
  // Wynik platnosci za bilet przeniesiony z webhooka operatora: zaksiegowanie,
  // zwrot calkowity (miejsce wraca do puli) i zwrot czesciowy (korekta ceny,
  // miejsce zostaje). Osobne typy, bo kazdy z nich mowi co innego o miejscu.
  | "event_ticket_paid"
  // Wpłata bez miejsca (20260926180000): pula wyczerpała się między kasą
  // a webhookiem (kolejka OPŁACONA) albo bilet wymaga akceptacji organizatora
  // (wpłata nie jest akceptacją). „Bilet opłacony - miejsce jest Twoje"
  // obiecywałby w obu przypadkach miejsce, którego jeszcze nie ma.
  | "event_ticket_paid_waitlisted"
  | "event_ticket_paid_pending"
  | "event_ticket_refunded"
  | "event_ticket_partially_refunded"
  // Bilet z kodem QR - osobny mail do KAZDEJ osoby z miejscem (takze gosci
  // zapisanych przez prowadzacego grupy). Jawny kod istnieje tylko w chwili
  // wydania, wiec ten mail jest jedyna jego kopia u uczestnika.
  | "event_ticket_issued"
  // Bilet odwolany razem z grupa (odrzucenie lub anulowanie prowadzacego,
  // zwrot) - tylko do goscia, do ktorego bilet dotarl. Bez niego gosc
  // dowiadywal sie o odwolaniu dopiero przy bramce.
  | "event_ticket_revoked"
  // Faktura organizatora wydarzenia (faktura, proforma, korekta) wystawiona
  // w studiu - powiadomienie z odnosnikiem do profilu, BEZ zalacznika (plik
  // PDF skladany jest z migawki dokumentu w profilu kupujacego).
  | "event_invoice_issued"
  | "donation_received"
  | "newsletter_confirmed"
  | "customer_portal_link"
  | "club_application_accepted"
  | "club_application_rejected"
  | "club_application_more_info"
  // Zaproszenie do konta wysyłane z panelu administratora: link aktywacyjny albo
  // dane logowania z hasłem tymczasowym. Poczta 1:1 - bez niej odbiorca nie
  // wejdzie na przygotowane dla niego konto.
  | "user_invitation"
  // Zmiana ISTOTNA regulaminu (art. 384¹ KC): zawiadomienie co najmniej 14 dni
  // przed wejściem w życie, do każdego posiadacza konta. Podsumowanie zmian
  // z panelu jedzie jako `intro`, termin w szczegółach.
  | "legal_terms_changed"
  // FUNKCJE UCZESTNIKA F1-F5 (Foundation dodaje wszystkie jedenaście naraz,
  // tory A/B/C tylko je wysyłają - rejestr zamrożony, spec B.8). Treść jest
  // STATYCZNA: zmienne dane jadą wyłącznie w temacie (`{subject}` = tytuł
  // wydarzenia) i w wierszach szczegółów (`PARTICIPANT_TX_DETAIL_LABELS`).
  | ParticipantTxEmailType;

/** Jedenaście maili funkcji uczestnika F1-F5 - kolejność = kolejność w panelu podglądu. */
export const PARTICIPANT_TX_EMAIL_TYPES = [
  "event_reminder",
  "event_session_reminder",
  "event_waitlist_joined",
  "event_waitlist_offer",
  "event_waitlist_offer_expired",
  "event_waitlist_offer_refunded",
  "event_ticket_transfer_offer",
  "event_ticket_transfer_completed",
  "event_ticket_transfer_revoked",
  "event_survey_invite",
  "event_certificate_ready",
] as const;
export type ParticipantTxEmailType = (typeof PARTICIPANT_TX_EMAIL_TYPES)[number];

export interface TxSubjectVars {
  /** Nazwa planu subskrypcji lub tytuł wydarzenia. */
  subject?: string | null;
}

export interface TxCopy {
  subject: (vars: TxSubjectVars) => string;
  icon: EmailIconName;
  preview: string;
  eyebrow: string;
  heading: string;
  intro: string;
  cta: string;
  /** Sekcja "co dalej" pod szczegółami. */
  note: string;
  /** Etykiety wiersza szczegółów. */
  labels: {
    plan: string;
    price: string;
    period: string;
    renewsAt: string;
    endsAt: string;
    event: string;
    date: string;
    place: string;
    previousPlan: string;
    newPlan: string;
    attemptedAt: string;
    retryAt: string;
    accessUntil: string;
    transaction: string;
    ticketCode: string;
    /** Nazwa rodzaju wejściówki (nie numer biletu - ten ma własną etykietę). */
    ticketType: string;
    /** Pozycja w kolejce rezerwowej - tylko mail o awansie. */
    waitlistPosition: string;
    /**
     * Powód decyzji napisany DLA uczestnika (`participant_reason`, REG-06) -
     * tylko mail odmowny. Nigdy wewnętrzna notatka organizatora.
     */
    participantReason: string;
    /** Wiadomość darczyńcy przekazana w formularzu darowizny. */
    donorMessage: string;
    /** Kod wejścia (to samo, co w QR) - do wpisania ręcznie, gdy skaner zawiedzie. */
    entryCode: string;
    /** Kto zapisał gościa grupy - bez tego mail od obcej osoby wygląda na spam. */
    registeredBy: string;
    /**
     * Napis przycisku prowadzącego do samoobsługi zgłoszenia.
     *
     * Etykieta jest osobna, bo przycisk zmienia CEL: bez klucza `manage_token`
     * prowadzi do wydarzenia („Szczegóły wydarzenia"), a z kluczem - na stronę
     * zgłoszenia, gdzie gość bez konta może je wycofać. Ten sam napis pod
     * dwoma różnymi adresami byłby wprowadzaniem w błąd.
     */
    manageCta: string;
    /** Tytuł zgłoszonego wystąpienia - maile naboru prelegentów. */
    talk: string;
    /** Informacja zwrotna organizatora dla prelegenta - maile decyzji naboru. */
    organizerMessage: string;
    /** Numer dokumentu organizatora (faktura, proforma, korekta). */
    documentNumber: string;
    /** Termin decyzji odbiorcy: płatność oferty, akceptacja przekazania, zamknięcie ankiety. */
    deadline: string;
    /** Tytuł sesji z planu uczestnika - tylko przypomnienie o sesji. */
    session: string;
    /** Sala sesji (wiersz pomijany, gdy sesja nie ma sali). */
    room: string;
    /** Imię nowego posiadacza biletu - mail „bilet przekazany". */
    recipient: string;
    /** Imię osoby przekazującej bilet - mail z zaproszeniem do przyjęcia. */
    sender: string;
    /** Zgoda do potwierdzenia - wiersz na cel w mailu double opt-in. */
    consent: string;
    /** Kwota przed obniżką ceny - mail o niższej cenie od odnowienia. */
    previousPrice: string;
    /** Kwota po obniżce ceny. */
    newPrice: string;
    /** Data pierwszej faktury po nowej cenie. */
    effectiveFrom: string;
    /** Liczba miejsc (Zespół) - tylko gdy większa niż jedno. */
    seats: string;
  };
  footerHelp: string;
}

type Dict = Record<TxEmailType, TxCopy>;

const LABELS_PL: TxCopy["labels"] = {
  plan: "Plan",
  price: "Kwota",
  period: "Okres rozliczeniowy",
  renewsAt: "Kolejne odnowienie",
  endsAt: "Dostęp do",
  event: "Wydarzenie",
  date: "Termin",
  place: "Miejsce",
  previousPlan: "Dotychczasowy plan",
  newPlan: "Nowy plan",
  attemptedAt: "Próba obciążenia",
  retryAt: "Kolejna próba",
  accessUntil: "Dostęp aktywny do",
  transaction: "Numer transakcji",
  // Numer `NES-…` to potwierdzenie zakupu, nie kod wejścia (REG-12).
  ticketCode: "Numer potwierdzenia",
  ticketType: "Rodzaj wejściówki",
  waitlistPosition: "Miejsce w kolejce",
  participantReason: "Powód podany przez organizatora",
  donorMessage: "Twoja wiadomość",
  entryCode: "Kod wejścia",
  registeredBy: "Zgłoszenie od",
  manageCta: "Zarządzaj zgłoszeniem",
  talk: "Wystąpienie",
  organizerMessage: "Wiadomość od organizatora",
  documentNumber: "Numer dokumentu",
  // „Ostateczny termin", nie samo „Termin": etykieta `date` jest już „Termin",
  // a mail o przekazaniu biletu niesie OBA wiersze naraz (termin wydarzenia
  // i termin akceptacji) - dwa jednakowe napisy byłyby nieczytelne.
  deadline: "Ostateczny termin",
  session: "Sesja",
  room: "Sala",
  recipient: "Odbiorca",
  sender: "Nadawca",
  consent: "Zgoda",
  previousPrice: "Dotychczasowa cena",
  newPrice: "Nowa cena",
  effectiveFrom: "Obowiązuje od",
  seats: "Liczba miejsc",
};

const LABELS_EN: TxCopy["labels"] = {
  plan: "Plan",
  price: "Amount",
  period: "Billing period",
  renewsAt: "Next renewal",
  endsAt: "Access until",
  event: "Event",
  date: "Date",
  place: "Location",
  previousPlan: "Previous plan",
  newPlan: "New plan",
  attemptedAt: "Payment attempt",
  retryAt: "Next attempt",
  accessUntil: "Access active until",
  transaction: "Transaction number",
  ticketCode: "Booking reference",
  ticketType: "Ticket type",
  waitlistPosition: "Waiting list position",
  participantReason: "Reason given by the organiser",
  donorMessage: "Your message",
  entryCode: "Entry code",
  registeredBy: "Registered by",
  manageCta: "Manage your registration",
  talk: "Talk",
  organizerMessage: "Message from the organiser",
  documentNumber: "Document number",
  deadline: "Deadline",
  session: "Session",
  room: "Room",
  recipient: "Recipient",
  sender: "From",
  consent: "Consent",
  previousPrice: "Previous price",
  newPrice: "New price",
  effectiveFrom: "Effective from",
  seats: "Seats",
};

const HELP_PL =
  "Masz pytania dotyczące płatności lub dostępu? Napisz do nas - odpowiadamy w dni robocze.";
const HELP_EN = "Questions about billing or access? Write to us - we reply on business days.";

const PL: Dict = {
  customer_portal_link: {
    subject: () => "🔐 Link do portalu płatności | New European Strategies",
    icon: "hero-key",
    preview: "Jedno kliknięcie do faktur, metody płatności i zarządzania subskrypcją.",
    eyebrow: "Portal płatności",
    heading: "Twój link do portalu płatności",
    intro:
      "Przyciskiem poniżej otworzysz bezpieczny portal płatności. Pobierzesz w nim faktury, zmienisz metodę płatności oraz zarządzisz subskrypcją lub ją anulujesz.",
    cta: "Otwórz portal płatności",
    note: "Link prowadzi do Twojego konta - po zalogowaniu od razu otworzymy portal płatności. Działa także później, bo nową sesję portalu tworzymy przy każdym kliknięciu.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },

  subscription_confirmed: {
    subject: (v) =>
      `✅ Subskrypcja aktywna${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview:
      "Twoja subskrypcja jest aktywna - pełny dostęp do analiz i danych New European Strategies.",
    eyebrow: "Subskrypcja",
    heading: "Twoja subskrypcja jest aktywna",
    intro:
      "Dziękujemy za dołączenie do grona subskrybentów New European Strategies. Płatność została zaksięgowana, a dostęp do materiałów w ramach wybranego planu jest już aktywny.",
    cta: "Przejdź do platformy",
    note: "Fakturę i historię płatności znajdziesz w swoim profilu w zakładce Zamówienia.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  subscription_renewed: {
    subject: (v) =>
      `🔄 Subskrypcja przedłużona${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Subskrypcja została przedłużona na kolejny okres rozliczeniowy.",
    eyebrow: "Odnowienie subskrypcji",
    heading: "Subskrypcja przedłużona",
    intro:
      "Twoja subskrypcja została automatycznie przedłużona na kolejny okres rozliczeniowy. Nie musisz nic robić - dostęp pozostaje nieprzerwany.",
    cta: "Zobacz szczegóły subskrypcji",
    note: "Możesz w każdej chwili zarządzać subskrypcją lub pobrać fakturę w swoim profilu.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  subscription_canceled: {
    subject: (v) =>
      `🛑 Subskrypcja anulowana${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "Potwierdzamy anulowanie subskrypcji - dostęp trwa do końca opłaconego okresu.",
    eyebrow: "Anulowanie subskrypcji",
    heading: "Subskrypcja została anulowana",
    intro:
      "Potwierdzamy anulowanie Twojej subskrypcji. Nie pobierzemy kolejnych płatności, a dostęp do materiałów pozostaje aktywny do końca opłaconego okresu.",
    cta: "Wznów subskrypcję",
    note: "Jeśli anulowanie było pomyłką, możesz wznowić subskrypcję jednym kliknięciem - dane i historia pozostają zachowane.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  subscription_upgraded: {
    subject: (v) =>
      `⬆️ Plan podniesiony${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-handshake",
    preview: "Twój plan subskrypcji został podniesiony - szerszy dostęp działa od razu.",
    eyebrow: "Zmiana planu",
    heading: "Twój plan został podniesiony",
    intro:
      "Zmiana planu została wykonana. Nowy, szerszy zakres dostępu obowiązuje natychmiast, a rozliczenie zostało proporcjonalnie skorygowane przez operatora płatności.",
    cta: "Zobacz nowy zakres dostępu",
    note: "Różnicę w cenie rozliczamy proporcjonalnie do pozostałego okresu rozliczeniowego.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  subscription_downgraded: {
    subject: (v) =>
      `⬇️ Plan zmieniony${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Twój plan subskrypcji został zmieniony na niższy.",
    eyebrow: "Zmiana planu",
    heading: "Twój plan został zmieniony",
    intro:
      "Zmiana planu została zapisana. Zakres dostępu odpowiada nowemu planowi, a kolejne rozliczenie będzie już według niższej stawki.",
    cta: "Zobacz szczegóły planu",
    note: "W każdej chwili możesz wrócić do wyższego planu - dostęp rozszerzy się natychmiast.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  subscription_paused: {
    subject: (v) =>
      `⏸️ Subskrypcja wstrzymana${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Twoja subskrypcja została wstrzymana - wznowisz ją jednym kliknięciem.",
    eyebrow: "Wstrzymanie subskrypcji",
    heading: "Subskrypcja została wstrzymana",
    intro:
      "Zgodnie z dyspozycją wstrzymaliśmy Twoją subskrypcję. W czasie pauzy nie pobieramy płatności, a Twoje dane, historia i zapisane materiały pozostają nienaruszone.",
    cta: "Wznów subskrypcję",
    note: "Subskrypcję możesz wznowić w dowolnym momencie - dostęp premium wraca natychmiast.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  subscription_resumed: {
    subject: (v) =>
      `▶️ Subskrypcja wznowiona${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-handshake",
    preview: "Twoja subskrypcja znów działa - pełny dostęp premium jest aktywny.",
    eyebrow: "Wznowienie subskrypcji",
    heading: "Subskrypcja została wznowiona",
    intro:
      "Twoja subskrypcja została wznowiona, a pełny dostęp do materiałów premium jest już aktywny. Kolejne rozliczenie odbędzie się w standardowym cyklu.",
    cta: "Przejdź do subskrypcji",
    note: "Jeśli to nie Ty wznowiłeś subskrypcję, skontaktuj się z nami natychmiast.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  payment_failed: {
    subject: (v) =>
      `⚠️ Płatność nie powiodła się${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "Nie udało się pobrać płatności za subskrypcję - zaktualizuj metodę płatności.",
    eyebrow: "Płatność",
    heading: "Nie udało się pobrać płatności",
    intro:
      "Operator płatności nie zdołał obciążyć zapisanej metody płatności. Dostęp pozostaje aktywny, a my ponowimy próbę automatycznie. Najszybszym rozwiązaniem jest aktualizacja karty w panelu subskrypcji.",
    cta: "Zaktualizuj metodę płatności",
    note: "Jeśli kolejne próby również się nie powiodą, subskrypcja zostanie wstrzymana po zakończeniu opłaconego okresu.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  payment_refunded: {
    subject: (v) =>
      `↩️ Zwrot płatności${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Zwróciliśmy płatność - poniżej szczegóły rozliczenia.",
    eyebrow: "Zwrot",
    heading: "Płatność została zwrócona",
    intro:
      "Potwierdzamy zwrot płatności. Środki wracają na tę samą metodę płatności, którą zrealizowano zakup - w zależności od banku księgowanie zajmuje zwykle od 3 do 10 dni roboczych.",
    cta: "Zobacz historię płatności",
    note: "Dostęp powiązany ze zwróconą płatnością został zakończony. Jeśli zwrot jest pomyłką, napisz do nas - przywrócimy dostęp od ręki.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  payment_recovered: {
    subject: (v) =>
      `✅ Płatność zaksięgowana${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Zaległa płatność została rozliczona - subskrypcja działa normalnie.",
    eyebrow: "Płatność",
    heading: "Płatność została zaksięgowana",
    intro:
      "Dziękujemy - zaległa płatność została rozliczona, a Twoja subskrypcja wróciła do normalnego trybu. Nie musisz podejmować żadnych działań.",
    cta: "Zobacz szczegóły subskrypcji",
    note: "Fakturę za rozliczony okres znajdziesz w profilu w zakładce Zamówienia.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  // Słowo „subskrypcja" celowo poza treścią: katalog v6.2 mówi o członkostwie
  // (zakładka „Wdrożenie"), a mechanizm u operatora nie jest tu tematem.
  subscription_price_lowered: {
    subject: (v) =>
      `💶 Niższa cena członkostwa${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Od najbliższego odnowienia zapłacisz mniej - nie musisz nic robić.",
    eyebrow: "Cennik",
    heading: "Obniżamy cenę Twojego członkostwa",
    intro:
      "Wprowadziliśmy nowy cennik członkostwa. Od najbliższego odnowienia Twoje członkostwo będzie kosztować mniej, a jego zakres pozostaje bez zmian.",
    cta: "Zobacz szczegóły członkostwa",
    note: "Bieżący, opłacony okres rozliczamy bez zmian. Członkostwo możesz zmienić lub zakończyć w profilu w każdej chwili.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  subscription_renewal_reminder: {
    subject: (v) =>
      `🗓️ Zbliża się odnowienie${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Twoja subskrypcja odnowi się wkrótce - poniżej szczegóły.",
    eyebrow: "Przypomnienie",
    heading: "Zbliża się odnowienie subskrypcji",
    intro:
      "Przypominamy, że Twoja subskrypcja odnowi się automatycznie w podanym niżej terminie. Jeśli chcesz ją kontynuować, nie musisz nic robić.",
    cta: "Zarządzaj subskrypcją",
    note: "Zmiany planu lub rezygnacji możesz dokonać w profilu przed datą odnowienia.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  subscription_expiring: {
    subject: (v) =>
      `⏳ Dostęp wkrótce wygasa${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "Anulowana subskrypcja wkrótce się kończy - możesz ją wznowić.",
    eyebrow: "Przypomnienie",
    heading: "Twój dostęp wkrótce wygasa",
    intro:
      "Twoja subskrypcja została anulowana, a dostęp zakończy się w podanym niżej terminie. Wznowienie przed tą datą zachowuje pełną historię i ustawienia.",
    cta: "Wznów subskrypcję",
    note: "Po tej dacie treści płatne pozostaną zamknięte do czasu ponownego wykupienia subskrypcji.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  team_seat_grace: {
    subject: (v) =>
      `⏳ Twój dostęp zespołowy kończy się wkrótce${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview:
      "Liczba miejsc w zespole została zmniejszona - masz jeszcze dostęp przez okres karencji.",
    eyebrow: "Dostęp zespołowy",
    heading: "Twoje miejsce w zespole wygasa",
    intro:
      "Organizacja zmniejszyła liczbę wykupionych miejsc, dlatego Twoje miejsce zostało objęte okresem karencji. Do podanej niżej daty korzystasz ze wszystkich treści bez zmian.",
    cta: "Sprawdź swój dostęp",
    note: "Co dalej: poproś administratora organizacji o przywrócenie miejsca albo wykup własną subskrypcję przed końcem karencji - historia czytania, zapisane materiały i ustawienia zostają nienaruszone.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  team_seat_grace_reminder: {
    subject: (v) =>
      `⏰ Przypomnienie: dostęp zespołowy wygasa${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "Okres karencji Twojego miejsca w zespole dobiega końca.",
    eyebrow: "Dostęp zespołowy",
    heading: "Przypomnienie o końcu karencji",
    intro:
      "Przypominamy, że okres karencji Twojego miejsca w zespole dobiega końca. Do podanej niżej daty korzystasz ze wszystkich treści bez zmian.",
    cta: "Sprawdź swój dostęp",
    note: "Co dalej: poproś administratora organizacji o przywrócenie miejsca albo wykup własną subskrypcję przed końcem karencji - historia czytania, zapisane materiały i ustawienia zostają nienaruszone.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  team_seat_access_ended: {
    subject: (v) =>
      `🔒 Dostęp zespołowy zakończony${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "Okres karencji minął - miejsce w zespole nie nadaje już dostępu do treści płatnych.",
    eyebrow: "Dostęp zespołowy",
    heading: "Twój dostęp zespołowy został zakończony",
    intro:
      "Okres karencji po zmniejszeniu liczby miejsc w organizacji dobiegł końca, więc Twoje miejsce nie nadaje już dostępu do treści płatnych. Konto pozostaje aktywne, nic nie zostało usunięte.",
    cta: "Zobacz plany dostępu",
    note: "Co dalej: administrator organizacji może w każdej chwili przywrócić Ci miejsce, a Ty możesz wykupić własną subskrypcję - wszystkie zapisane materiały wrócą od razu.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_registered: {
    subject: (v) =>
      `🎟️ Potwierdzenie zapisu${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Twój udział w wydarzeniu jest potwierdzony.",
    eyebrow: "Wydarzenie",
    heading: "Zapis na wydarzenie potwierdzony",
    intro:
      "Dziękujemy za rejestrację. Twoje miejsce jest zarezerwowane - poniżej znajdziesz najważniejsze szczegóły wydarzenia.",
    cta: "Szczegóły wydarzenia",
    note: "Jeśli organizator włączył przypomnienia, przed rozpoczęciem wydarzenia wyślemy wiadomość z linkiem lub instrukcją wejścia.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_registration_received: {
    subject: (v) =>
      `📝 Zgłoszenie przyjęte${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Mamy Twoje zgłoszenie - czeka na decyzję organizatora.",
    eyebrow: "Wydarzenie",
    heading: "Zgłoszenie przyjęte",
    intro:
      "Dziękujemy za zgłoszenie. Organizator rozpatruje zgłoszenia pojedynczo, więc miejsce nie jest jeszcze zarezerwowane - napiszemy do Ciebie z decyzją.",
    cta: "Szczegóły wydarzenia",
    note: "Co dalej: decyzję wyślemy na ten adres. Jeśli Twoje plany się zmienią, możesz wycofać zgłoszenie odnośnikiem z tej wiadomości.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_registration_approved: {
    subject: (v) =>
      `✅ Zgłoszenie zaakceptowane${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Masz miejsce na wydarzeniu.",
    eyebrow: "Wydarzenie",
    heading: "Widzimy się na wydarzeniu",
    intro:
      "Organizator zaakceptował Twoje zgłoszenie. Miejsce jest zarezerwowane - poniżej najważniejsze szczegóły.",
    cta: "Szczegóły wydarzenia",
    note: "Kod wejścia i instrukcję dotarcia wyślemy przed rozpoczęciem. Zabierz ze sobą dokument tożsamości, jeśli wydarzenie odbywa się na miejscu.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_registration_rejected: {
    subject: (v) =>
      `Decyzja w sprawie zgłoszenia${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Organizator rozpatrzył Twoje zgłoszenie.",
    eyebrow: "Wydarzenie",
    heading: "Tym razem bez miejsca",
    intro:
      "Organizator nie mógł przyjąć Twojego zgłoszenia na to wydarzenie. To nie zamyka drogi na kolejne - Twoje konto i dostęp do materiałów pozostają bez zmian.",
    cta: "Zobacz inne wydarzenia",
    note: "Jeśli decyzja wygląda na pomyłkę, odpisz organizatorowi - dane kontaktowe są na stronie wydarzenia.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_waitlist_promoted: {
    subject: (v) =>
      `🎟️ Zwolniło się miejsce${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Z listy rezerwowej wchodzisz na listę uczestników.",
    eyebrow: "Wydarzenie",
    heading: "Masz miejsce z listy rezerwowej",
    intro:
      "Zwolniło się miejsce i przeszłaś/przeszedłeś z listy rezerwowej na listę uczestników. Nie musisz nic potwierdzać - zapis jest już aktywny.",
    cta: "Szczegóły wydarzenia",
    note: "Jeśli nie możesz przyjść, odwołaj udział odnośnikiem z potwierdzenia zapisu - miejsce trafi do kolejnej osoby z kolejki.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_registration_already_registered: {
    subject: (v) =>
      `Ten adres ma już zgłoszenie${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Ktoś ponownie wysłał formularz zapisu z tym adresem - niczego nie zmieniliśmy.",
    eyebrow: "Wydarzenie",
    heading: "Masz już zgłoszenie na to wydarzenie",
    intro:
      "Ktoś - być może Ty - wysłał formularz zapisu z tym adresem e-mail, ale ten adres ma już aktywne zgłoszenie na to wydarzenie. Niczego nie zmieniliśmy: zgłoszenie i Twoje dane zostają takie, jak były.",
    cta: "Szczegóły wydarzenia",
    note: "Zgłoszeniem zarządzasz odnośnikiem z pierwszego potwierdzenia zapisu albo w profilu („Moje zgłoszenia”), jeśli masz konto z tym adresem. Jeśli formularz wysłał ktoś inny, zignoruj tę wiadomość.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_consent_confirm: {
    subject: (v) =>
      `Potwierdź zgodę${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "Zgody zaznaczone przy zapisie zaczną obowiązywać po Twoim potwierdzeniu.",
    eyebrow: "Wydarzenie",
    heading: "Potwierdź swoją zgodę",
    intro:
      "Przy zapisie na wydarzenie zaznaczono zgody wymienione poniżej. Zaczną obowiązywać dopiero wtedy, gdy je potwierdzisz - przycisk otwiera stronę, na której zrobisz to jednym kliknięciem.",
    cta: "Potwierdź zgodę",
    note: "Odnośnik jest ważny przez 7 dni. Jeśli zgody zaznaczono bez Twojej wiedzy albo nie chcesz ich udzielać, zignoruj tę wiadomość - bez potwierdzenia żadnej z nich nie zapiszemy. Zgodę możesz w każdej chwili wycofać.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_cfp_submission_received: {
    subject: (v) =>
      `📝 Zgłoszenie wystąpienia wysłane${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Mamy Twoje zgłoszenie - trafi do recenzentów naboru.",
    eyebrow: "Nabór prelegentów",
    heading: "Zgłoszenie wystąpienia wysłane",
    intro:
      "Dziękujemy za zgłoszenie. Recenzenci ocenią je po zamknięciu naboru, a decyzję organizatora wyślemy na ten adres.",
    cta: "Panel prelegenta",
    note: "Co dalej: stan zgłoszenia widzisz w panelu prelegenta. Do czasu oceny możesz je stamtąd wycofać.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_cfp_submission_accepted: {
    subject: (v) =>
      `🎤 Wystąpienie przyjęte${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Organizator przyjął Twoje wystąpienie - potwierdź udział.",
    eyebrow: "Nabór prelegentów",
    heading: "Twoje wystąpienie zostało przyjęte",
    intro:
      "Gratulacje! Organizator przyjął Twoje zgłoszenie do programu wydarzenia. Potwierdź udział w panelu prelegenta, żeby wystąpienie mogło zostać ogłoszone.",
    cta: "Potwierdź udział",
    note: "Po potwierdzeniu udziału uzupełnisz w panelu prelegenta biogram i zdjęcie oraz dodasz materiały. Szczegóły sesji ogłosimy w programie.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_cfp_submission_rejected: {
    subject: (v) =>
      `Decyzja w sprawie zgłoszenia wystąpienia${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Organizator rozpatrzył Twoje zgłoszenie wystąpienia.",
    eyebrow: "Nabór prelegentów",
    heading: "Tym razem bez wystąpienia",
    intro:
      "Dziękujemy za zgłoszenie. Organizator nie mógł włączyć go do programu tego wydarzenia. Jeśli dołączył informację zwrotną, znajdziesz ją poniżej.",
    cta: "Zobacz wydarzenie",
    note: "Twoje konto pozostaje bez zmian. Zapraszamy do udziału w wydarzeniu i do kolejnych naborów.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_cfp_submission_changes_requested: {
    subject: (v) =>
      `✏️ Prośba o zmiany w zgłoszeniu${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Organizator prosi o poprawki w Twoim zgłoszeniu wystąpienia.",
    eyebrow: "Nabór prelegentów",
    heading: "Organizator prosi o zmiany",
    intro:
      "Organizator przeczytał Twoje zgłoszenie i prosi o kilka zmian, zanim podejmie decyzję. Wiadomość od organizatora znajdziesz poniżej.",
    cta: "Popraw zgłoszenie",
    note: "Po wprowadzeniu zmian wyślij zgłoszenie ponownie z panelu prelegenta - wróci wtedy do oceny.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_ticket_paid: {
    subject: (v) =>
      `\u{1F39F}\uFE0F Bilet op\u0142acony${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "P\u0142atno\u015b\u0107 za bilet zaksi\u0119gowana - miejsce jest Twoje.",
    eyebrow: "Wydarzenie",
    heading: "Bilet op\u0142acony",
    intro:
      "Zaksi\u0119gowali\u015bmy p\u0142atno\u015b\u0107 za wej\u015bci\u00f3wk\u0119. Twoje zg\u0142oszenie ma status potwierdzonego, a bilet z kodem QR wysy\u0142amy w osobnej wiadomo\u015bci.",
    cta: "Szczeg\u00f3\u0142y wydarzenia",
    note: "Faktur\u0119 i potwierdzenie p\u0142atno\u015bci znajdziesz w profilu, w sekcji p\u0142atno\u015bci.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_ticket_paid_waitlisted: {
    subject: (v) =>
      `⏳ Płatność przyjęta - lista rezerwowa${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "clock",
    preview: "Płatność za bilet dotarła po wyczerpaniu miejsc - czekasz na liście rezerwowej.",
    eyebrow: "Wydarzenie",
    heading: "Płatność przyjęta - jesteś na liście rezerwowej",
    intro:
      "Zaksięgowaliśmy płatność za wejściówkę, ale ostatnie miejsce zajęto, zanim płatność do nas dotarła. Twoje zgłoszenie czeka opłacone na liście rezerwowej - gdy zwolni się miejsce, przyjmiemy Cię automatycznie i wyślemy bilet z kodem QR w osobnej wiadomości.",
    cta: "Szczegóły wydarzenia",
    note: "Nie musisz nic robić. Jeśli miejsce się nie zwolni, organizator zwróci płatność. Możesz też wycofać zgłoszenie odnośnikiem z potwierdzenia zapisu - wtedy płatność zostanie zwrócona.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_ticket_paid_pending: {
    subject: (v) =>
      `📝 Płatność przyjęta - czeka na decyzję${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "clock",
    preview: "Płatność za bilet zaksięgowana - zgłoszenie czeka na decyzję organizatora.",
    eyebrow: "Wydarzenie",
    heading: "Płatność przyjęta - czekamy na decyzję organizatora",
    intro:
      "Zaksięgowaliśmy płatność za wejściówkę. Ten bilet wymaga akceptacji organizatora, więc miejsce nie jest jeszcze zarezerwowane - napiszemy do Ciebie z decyzją, a po akceptacji wyślemy bilet z kodem QR.",
    cta: "Szczegóły wydarzenia",
    note: "W razie odmowy organizator zwróci płatność.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_ticket_issued: {
    subject: (v) => `🎟️ Twój bilet${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Bilet z kodem QR do okazania przy wejściu.",
    eyebrow: "Wydarzenie",
    heading: "Twój bilet z kodem QR",
    intro:
      "Masz potwierdzone miejsce na wydarzeniu. Przycisk poniżej otwiera bilet z kodem QR - pokaż go przy wejściu. Kod jest przypisany do Ciebie, nie przekazuj go dalej.",
    cta: "Pokaż bilet z kodem QR",
    note: "Zachowaj tę wiadomość - to jedyna kopia kodu. Gdy skaner nie odczyta QR, obsługa wpisze kod wejścia ręcznie.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_ticket_revoked: {
    subject: (v) =>
      `Bilet unieważniony${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Kod QR z wcześniejszej wiadomości nie wpuści Cię już na wydarzenie.",
    eyebrow: "Wydarzenie",
    heading: "Twój bilet stracił ważność",
    intro:
      "Zgłoszenie grupowe, w którym zapisano Cię na to wydarzenie, zostało odwołane albo nie zostało przyjęte przez organizatora. Kod QR z wcześniejszej wiadomości nie wpuści Cię już na wydarzenie.",
    cta: "Szczegóły wydarzenia",
    note: "Jeśli to pomyłka, skontaktuj się z osobą, która Cię zapisała, albo z organizatorem. Gdy zgłoszenie zostanie przywrócone albo zwolni się miejsce, wyślemy nowy bilet w osobnej wiadomości.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_invoice_issued: {
    subject: (v) =>
      `Dokument od organizatora${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-mail",
    preview: "Organizator wystawił dokument do Twojego zamówienia - pobierzesz go z profilu.",
    eyebrow: "Wydarzenie",
    heading: "Twój dokument jest gotowy",
    intro:
      "Organizator wydarzenia wystawił dokument na dane nabywcy podane przy zamówieniu. Plik PDF pobierzesz w profilu, w sekcji faktur za wydarzenia.",
    cta: "Przejdź do faktur",
    note: "Jeśli dane na dokumencie wymagają poprawki, odpowiedz organizatorowi - zmiany po wystawieniu wprowadza się fakturą korygującą.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_ticket_refunded: {
    subject: (v) => `Zwrot za bilet${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview:
      "Zwr\u00f3cili\u015bmy p\u0142atno\u015b\u0107 za bilet, a udzia\u0142 zosta\u0142 anulowany.",
    eyebrow: "Wydarzenie",
    heading: "Bilet anulowany, p\u0142atno\u015b\u0107 zwr\u00f3cona",
    intro:
      "Twoja p\u0142atno\u015b\u0107 zosta\u0142a zwr\u00f3cona w ca\u0142o\u015bci, a rezerwacja miejsca - anulowana. \u015arodki wracaj\u0105 t\u0105 sam\u0105 drog\u0105, kt\u00f3r\u0105 dokona\u0142e\u015b/dokona\u0142a\u015b p\u0142atno\u015bci.",
    cta: "Zobacz inne wydarzenia",
    note: "Bank zwykle ksi\u0119guje zwrot w ci\u0105gu kilku dni roboczych. Je\u015bli chcesz wr\u00f3ci\u0107 na list\u0119 uczestnik\u00f3w, zapisz si\u0119 ponownie na stronie wydarzenia.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_ticket_partially_refunded: {
    subject: (v) =>
      `Cz\u0119\u015bciowy zwrot za bilet${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Cz\u0119\u015b\u0107 kwoty wr\u00f3ci\u0142a na Twoje konto - miejsce zostaje.",
    eyebrow: "Wydarzenie",
    heading: "Cz\u0119\u015bciowy zwrot p\u0142atno\u015bci",
    intro:
      "Skorygowali\u015bmy kwot\u0119 za wej\u015bci\u00f3wk\u0119 i zwr\u00f3cili\u015bmy r\u00f3\u017cnic\u0119. Twoje miejsce na wydarzeniu pozostaje zarezerwowane, a kod wej\u015bcia jest wa\u017cny.",
    cta: "Szczeg\u00f3\u0142y wydarzenia",
    note: "Zaktualizowany dokument rozliczeniowy znajdziesz w profilu, w sekcji p\u0142atno\u015bci.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  donation_received: {
    subject: (v) =>
      `❤️ Dziękujemy za darowiznę${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Twoja darowizna została zaksięgowana - dziękujemy za mecenat.",
    eyebrow: "Mecenat obywatelski",
    heading: "Dziękujemy za Twoją darowiznę",
    intro:
      "Twoja wpłata została zaksięgowana. Dzięki mecenatowi obywatelskiemu utrzymujemy niezależny tracker legislacyjny UE, raporty i debaty - bez zależności od jednego sponsora.",
    cta: "Zobacz nasze analizy",
    note: "Potwierdzenie płatności otrzymasz również od operatora płatności. W razie pytań o darowiznę odpisz na tę wiadomość.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  newsletter_confirmed: {
    subject: () => "📨 Zapis do newslettera potwierdzony | New European Strategies",
    icon: "hero-mail",
    preview: "Jesteś na liście - analizy New European Strategies trafią prosto do Twojej skrzynki.",
    eyebrow: "Newsletter",
    heading: "Zapis do newslettera potwierdzony",
    intro:
      "Potwierdzamy zapis do newslettera New European Strategies. Będziesz otrzymywać nasze analizy, dane i komentarze eksperckie prosto na skrzynkę.",
    cta: "Czytaj najnowsze analizy",
    note: "Z newslettera możesz wypisać się w każdej chwili jednym kliknięciem - link znajduje się w stopce każdej wiadomości.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  club_application_accepted: {
    subject: (v) =>
      `✅ Zgłoszenie do klubu przyjęte${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-handshake",
    preview: "Twoje zgłoszenie do klubu dyskusyjnego zostało przyjęte - oto kolejne kroki.",
    eyebrow: "Kluby dyskusyjne",
    heading: "Twoje zgłoszenie zostało przyjęte",
    intro:
      "Redakcja rozpatrzyła Twoje zgłoszenie i przyjęła je. Masz już dostęp do przestrzeni klubu: wątków członkowskich, dokumentów oraz kalendarza najbliższych spotkań.",
    cta: "Przejdź do klubu",
    note: "Jeśli masz pytania o formułę klubu lub harmonogram spotkań, po prostu odpisz na tę wiadomość.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  club_application_rejected: {
    subject: (v) =>
      `Zgłoszenie do klubu - decyzja${v.subject ? ` (${v.subject})` : ""} | New European Strategies`,
    icon: "info",
    preview: "Zapadła decyzja w sprawie Twojego zgłoszenia do klubu dyskusyjnego.",
    eyebrow: "Kluby dyskusyjne",
    heading: "Decyzja w sprawie Twojego zgłoszenia",
    intro:
      "Dziękujemy za zainteresowanie naszymi klubami dyskusyjnymi. Tym razem nie możemy zaproponować Ci miejsca w wybranym klubie - liczba miejsc w każdej edycji jest ograniczona i dobierana pod jej bieżącą agendę.",
    cta: "Zobacz inne specjalizacje",
    note: "Możesz zaaplikować ponownie w dowolnym momencie, także do innej specjalizacji. Twój profil zawodowy pozostaje w naszej kartotece.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  club_application_more_info: {
    subject: (v) =>
      `Uzupełnij zgłoszenie do klubu${v.subject ? ` (${v.subject})` : ""} | New European Strategies`,
    icon: "info",
    preview: "Potrzebujemy kilku dodatkowych informacji, aby ocenić Twoje zgłoszenie.",
    eyebrow: "Kluby dyskusyjne",
    heading: "Prosimy o uzupełnienie zgłoszenia",
    intro:
      "Zaczęliśmy ocenę Twojego zgłoszenia i potrzebujemy jeszcze kilku informacji o Twoim profilu zawodowym oraz oczekiwaniach wobec klubu, zanim panel podejmie decyzję.",
    cta: "Uzupełnij zgłoszenie",
    note: "Możesz odpisać na tę wiadomość z brakującymi danymi albo wypełnić formularz ponownie - powiążemy oba zapisy z tym samym zgłoszeniem.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  user_invitation: {
    subject: () => "Aktywuj swoje konto | New European Strategies",
    icon: "hero-handshake",
    preview: "Twoje konto na platformie New European Strategies czeka na aktywację.",
    eyebrow: "Zaproszenie",
    heading: "Witamy w New European Strategies",
    intro:
      "Przygotowaliśmy dla Ciebie konto na platformie New European Strategies. Aktywuj je, aby korzystać z analiz, klubów dyskusyjnych i wydarzeń.",
    cta: "Aktywuj konto",
    note: "Jeśli nie spodziewasz się tej wiadomości, po prostu ją zignoruj - konto pozostanie nieaktywne.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  legal_terms_changed: {
    subject: () => "Zmieniamy regulamin serwisu | New European Strategies",
    icon: "info",
    preview:
      "Nowa wersja regulaminu wchodzi w życie w podanym terminie - poniżej podsumowanie zmian.",
    eyebrow: "Regulamin",
    heading: "Zmieniamy regulamin serwisu",
    intro:
      "Wprowadzamy zmiany w regulaminie serwisu New European Strategies. Poniżej znajdziesz termin ich wejścia w życie, a pełny tekst nowej wersji - na stronie regulaminu.",
    cta: "Przeczytaj nowy regulamin",
    note: "Jeśli nie akceptujesz zmian, możesz przed dniem ich wejścia w życie wypowiedzieć umowę, usuwając konto lub anulując subskrypcję. Zmiany nie działają wstecz i nie zmieniają ceny ani zakresu okresu, za który już zapłaciłeś.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_reminder: {
    subject: (v) =>
      `⏰ Wydarzenie już wkrótce${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "clock",
    preview: "Przypominamy o wydarzeniu - sprawdź termin i sposób dołączenia.",
    eyebrow: "Przypomnienie",
    heading: "Wydarzenie zaczyna się wkrótce",
    intro:
      "Przypominamy o wydarzeniu, na które masz potwierdzone miejsce. Informacje o tym, jak dołączyć albo dotrzeć na miejsce, znajdziesz na stronie wydarzenia.",
    cta: "Otwórz stronę wydarzenia",
    note: "Ustawienia przypomnień zmienisz w swoich biletach - w profilu albo pod linkiem z potwierdzenia zgłoszenia.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_session_reminder: {
    subject: (v) =>
      `⏰ Sesja już wkrótce${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "clock",
    preview: "Sesja z Twojego planu wydarzenia zaczyna się niedługo.",
    eyebrow: "Przypomnienie",
    heading: "Sesja z Twojego planu zaczyna się wkrótce",
    intro:
      "Sesja, którą masz w swoim planie wydarzenia, zaczyna się niedługo. Szczegóły, salę i pozostałe punkty planu znajdziesz w zakładce z planem.",
    cta: "Otwórz mój plan",
    note: "Przypomnienia o sesjach wyłączysz w ustawieniach biletu. Obejmują sesje zapisane albo oznaczone w Twoim koncie.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_waitlist_joined: {
    subject: (v) =>
      `🕒 Lista rezerwowa${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Twoje zgłoszenie jest na liście rezerwowej - teraz nic nie płacisz.",
    eyebrow: "Lista rezerwowa",
    heading: "Zgłoszenie na liście rezerwowej",
    intro:
      "Zgłoszenie na płatną wejściówkę trafiło na listę rezerwową. Teraz niczego nie pobieramy. Gdy zwolni się miejsce, wyślemy ofertę z terminem płatności.",
    cta: "Moje bilety",
    note: "Miejsce w kolejce sprawdzisz w swoich biletach. Jeśli plany się zmienią, zgłoszenie można wycofać w każdej chwili.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_waitlist_offer: {
    subject: (v) =>
      `🎟️ Miejsce czeka na Ciebie${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-key",
    preview: "Zwolniło się miejsce - opłać bilet przed terminem, aby je potwierdzić.",
    eyebrow: "Oferta z listy rezerwowej",
    heading: "Miejsce jest zarezerwowane dla Ciebie",
    intro:
      "Zwolniło się miejsce i trzymamy je dla Ciebie. Opłać bilet przed terminem podanym poniżej, aby potwierdzić udział.",
    cta: "Opłać bilet",
    note: "Po upływie terminu miejsce trafi do kolejnej osoby z listy rezerwowej. Obowiązuje aktualna cena wejściówki.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_waitlist_offer_expired: {
    subject: (v) =>
      `Oferta miejsca wygasła${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Termin płatności minął - wpis na liście rezerwowej został anulowany.",
    eyebrow: "Lista rezerwowa",
    heading: "Oferta miejsca wygasła",
    intro:
      "Termin płatności za zarezerwowane miejsce minął, więc wpis na liście rezerwowej został anulowany, a miejsce przeszło do kolejnej osoby.",
    cta: "Zapisz się ponownie",
    note: "Nadal można dołączyć do listy rezerwowej - wystarczy zapisać się ponownie na stronie rejestracji wydarzenia.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_waitlist_offer_refunded: {
    subject: (v) =>
      `💳 Zwrot płatności za bilet${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Płatność dotarła po zajęciu miejsca - zwróciliśmy całą kwotę.",
    eyebrow: "Płatność",
    heading: "Zwróciliśmy Twoją płatność",
    intro:
      "Płatność za bilet dotarła, gdy miejsce nie było już dostępne. Zwróciliśmy całą kwotę na tę samą metodę płatności.",
    cta: "Strona wydarzenia",
    note: "Zwrot może potrwać kilka dni roboczych, zależnie od banku. Jeśli udział nadal wchodzi w grę, sprawdź dostępność na stronie wydarzenia.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_ticket_transfer_offer: {
    subject: (v) =>
      `🎟️ Przekazano Ci bilet${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-mail",
    preview: "Ktoś przekazuje Ci bilet - przyjmij go przed terminem.",
    eyebrow: "Przekazanie biletu",
    heading: "Otrzymujesz bilet na wydarzenie",
    intro:
      "Uczestnik przekazuje Ci swój bilet. Aby go przyjąć, podaj swoje dane i zaakceptuj warunki przed terminem podanym poniżej.",
    cta: "Przyjmij bilet",
    note: "Jeśli nie spodziewasz się tej wiadomości, po prostu ją zignoruj - bez akceptacji bilet zostaje u obecnego posiadacza.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_ticket_transfer_completed: {
    subject: (v) =>
      `Bilet przekazany${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Bilet należy teraz do innej osoby - poprzedni kod już nie działa.",
    eyebrow: "Przekazanie biletu",
    heading: "Bilet został przekazany",
    intro:
      "Przekazanie biletu zostało zakończone. Bilet należy teraz do innej osoby, a poprzedni kod QR i link do zarządzania zgłoszeniem przestały działać.",
    cta: "Strona wydarzenia",
    note: "Jeśli przekazanie wygląda na pomyłkę, skontaktuj się z organizatorem - dane kontaktowe są na stronie wydarzenia.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_ticket_transfer_revoked: {
    subject: (v) =>
      `Przekazanie biletu anulowane${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Przekazanie biletu zostało wycofane albo wygasło.",
    eyebrow: "Przekazanie biletu",
    heading: "Przekazanie biletu nie doszło do skutku",
    intro:
      "Przekazanie biletu zostało wycofane przez nadawcę albo wygasło przed akceptacją. Link z poprzedniej wiadomości przestał działać.",
    cta: "Strona wydarzenia",
    note: "Jeśli udział w wydarzeniu nadal wchodzi w grę, sprawdź dostępne wejściówki na stronie wydarzenia.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_survey_invite: {
    subject: (v) => `📋 Jak było?${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-mail",
    preview: "Podziel się opinią o wydarzeniu - ankieta jest otwarta do terminu.",
    eyebrow: "Ankieta",
    heading: "Powiedz nam, jak było",
    intro:
      "Dziękujemy za udział. Twoja opinia pomoże organizatorowi przygotować kolejne wydarzenia - ankieta zajmie kilka minut i jest otwarta do terminu podanego poniżej.",
    cta: "Wypełnij ankietę",
    note: "Odpowiedzi mogą być anonimowe - organizator widzi wtedy wyłącznie zbiorcze wyniki. Ankietę można wypełnić tylko raz.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
  event_certificate_ready: {
    subject: (v) =>
      `🏅 Certyfikat uczestnictwa${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Twój certyfikat uczestnictwa jest gotowy do pobrania.",
    eyebrow: "Certyfikat",
    heading: "Certyfikat uczestnictwa jest gotowy",
    intro:
      "Dziękujemy za udział w wydarzeniu. Certyfikat uczestnictwa pobierzesz jako plik PDF - przycisk poniżej prowadzi prosto do niego.",
    cta: "Pobierz certyfikat",
    note: "Certyfikat ma kod weryfikacyjny, dzięki któremu każdy może potwierdzić jego ważność. Pobierzesz go ponownie w każdej chwili.",
    labels: LABELS_PL,
    footerHelp: HELP_PL,
  },
};

const EN: Dict = {
  customer_portal_link: {
    subject: () => "🔐 Your billing portal link | New European Strategies",
    icon: "hero-key",
    preview: "One-click access to invoices, payment method and your subscription.",
    eyebrow: "Billing portal",
    heading: "Your billing portal link",
    intro:
      "Use the button below to open the secure billing portal. You can download invoices, update your payment method and manage or cancel your subscription there.",
    cta: "Open billing portal",
    note: "The link opens your account - once you are signed in, we take you straight to the billing portal. It keeps working later, because a fresh portal session is created on every click.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },

  subscription_confirmed: {
    subject: (v) =>
      `✅ Subscription active${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview:
      "Your subscription is active - full access to New European Strategies analysis and data.",
    eyebrow: "Subscription",
    heading: "Your subscription is active",
    intro:
      "Thank you for subscribing to New European Strategies. Your payment has been recorded and access to the content included in your plan is now active.",
    cta: "Go to the platform",
    note: "Your invoice and payment history are available in your profile under Orders.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  subscription_renewed: {
    subject: (v) =>
      `🔄 Subscription renewed${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Your subscription has been renewed for another billing period.",
    eyebrow: "Subscription renewal",
    heading: "Subscription renewed",
    intro:
      "Your subscription has been renewed automatically for another billing period. No action is needed - your access continues uninterrupted.",
    cta: "View subscription details",
    note: "You can manage your subscription or download the invoice in your profile at any time.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  subscription_canceled: {
    subject: (v) =>
      `🛑 Subscription cancelled${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "Your cancellation is confirmed - access runs until the end of the paid period.",
    eyebrow: "Subscription cancellation",
    heading: "Your subscription has been cancelled",
    intro:
      "We confirm the cancellation of your subscription. No further payments will be taken and your access remains active until the end of the period you already paid for.",
    cta: "Resume subscription",
    note: "If this was a mistake, you can resume the subscription in one click - your data and history are preserved.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  subscription_upgraded: {
    subject: (v) =>
      `⬆️ Plan upgraded${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-handshake",
    preview: "Your subscription plan has been upgraded - wider access is live right away.",
    eyebrow: "Plan change",
    heading: "Your plan has been upgraded",
    intro:
      "The plan change is complete. Your wider access applies immediately and billing has been prorated by the payment provider.",
    cta: "See your new access",
    note: "The price difference is prorated against the remaining part of your billing period.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  subscription_downgraded: {
    subject: (v) =>
      `⬇️ Plan changed${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Your subscription plan has been moved to a lower tier.",
    eyebrow: "Plan change",
    heading: "Your plan has been changed",
    intro:
      "Your plan change has been saved. Access now matches the new plan and the next invoice will use the lower rate.",
    cta: "View plan details",
    note: "You can move back to a higher plan at any time - access expands immediately.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  subscription_paused: {
    subject: (v) =>
      `⏸️ Subscription paused${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Your subscription is paused - you can resume it in one click.",
    eyebrow: "Subscription paused",
    heading: "Your subscription has been paused",
    intro:
      "As requested, your subscription is now paused. We take no payments while it is paused, and your data, history and saved material stay exactly as they are.",
    cta: "Resume subscription",
    note: "You can resume at any time - premium access comes back immediately.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  subscription_resumed: {
    subject: (v) =>
      `▶️ Subscription resumed${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-handshake",
    preview: "Your subscription is active again - full premium access is back.",
    eyebrow: "Subscription resumed",
    heading: "Your subscription has been resumed",
    intro:
      "Your subscription is active again and full access to premium material is restored. Billing continues on the regular cycle.",
    cta: "Go to your subscription",
    note: "If you did not resume this subscription, contact us straight away.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  payment_failed: {
    subject: (v) =>
      `⚠️ Payment failed${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "We could not take the payment for your subscription - please update your card.",
    eyebrow: "Payment",
    heading: "We could not take your payment",
    intro:
      "The payment provider could not charge your saved payment method. Your access stays active and we will retry automatically. Updating your card in the subscription panel is the fastest fix.",
    cta: "Update payment method",
    note: "If the following attempts fail as well, the subscription will be paused once the paid period ends.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  payment_refunded: {
    subject: (v) =>
      `↩️ Payment refunded${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Your payment has been refunded - here are the details.",
    eyebrow: "Refund",
    heading: "Your payment has been refunded",
    intro:
      "We are confirming that your payment has been refunded. The funds return to the payment method used for the purchase - depending on your bank this usually takes 3 to 10 working days.",
    cta: "View payment history",
    note: "Access linked to the refunded payment has ended. If this refund was issued in error, reply to this email and we will restore access straight away.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  payment_recovered: {
    subject: (v) =>
      `✅ Payment received${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "The outstanding payment cleared - your subscription is back to normal.",
    eyebrow: "Payment",
    heading: "Your payment has been received",
    intro:
      "Thank you - the outstanding payment has cleared and your subscription is back to normal. No further action is needed.",
    cta: "View subscription details",
    note: "The invoice for this period is available in your profile under Orders.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  subscription_price_lowered: {
    subject: (v) =>
      `💶 A lower membership price${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "From your next renewal you pay less - nothing to do on your side.",
    eyebrow: "Pricing",
    heading: "We are lowering the price of your membership",
    intro:
      "We have introduced a new membership price list. From your next renewal your membership will cost less, and its scope stays exactly the same.",
    cta: "See membership details",
    note: "The current, paid period is not affected. You can change or end your membership in your profile at any time.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  subscription_renewal_reminder: {
    subject: (v) =>
      `🗓️ Upcoming renewal${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Your subscription renews soon - here are the details.",
    eyebrow: "Reminder",
    heading: "Your subscription renews soon",
    intro:
      "This is a courtesy reminder that your subscription will renew automatically on the date below. No action is needed if you wish to continue.",
    cta: "Manage subscription",
    note: "If you would like to change or cancel your plan, you can do it before the renewal date in your profile.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  subscription_expiring: {
    subject: (v) =>
      `⏳ Access ends soon${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "Your cancelled subscription ends soon - you can resume it at any time.",
    eyebrow: "Reminder",
    heading: "Your access ends soon",
    intro:
      "Your subscription has been cancelled and access will end on the date below. Resuming before that date keeps your history and settings intact.",
    cta: "Resume subscription",
    note: "After the end date, paid content stays locked until you start a new subscription.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  team_seat_grace: {
    subject: (v) =>
      `⏳ Your team access ends soon${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "Your organisation reduced its seats - you keep access during a grace period.",
    eyebrow: "Team access",
    heading: "Your team seat is ending",
    intro:
      "Your organisation reduced the number of paid seats, so your seat has entered a grace period. Until the date below you keep full access to everything, unchanged.",
    cta: "Check your access",
    note: "What happens next: ask your organisation admin to restore the seat, or start your own subscription before the grace period ends - your reading history, saved items and settings stay intact.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  team_seat_grace_reminder: {
    subject: (v) =>
      `⏰ Reminder: your team access is ending${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "The grace period for your team seat is almost over.",
    eyebrow: "Team access",
    heading: "Reminder: your grace period ends soon",
    intro:
      "A quick reminder that the grace period for your team seat is coming to an end. Until the date below you keep full access to everything, unchanged.",
    cta: "Check your access",
    note: "What happens next: ask your organisation admin to restore the seat, or start your own subscription before the grace period ends - your reading history, saved items and settings stay intact.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  team_seat_access_ended: {
    subject: (v) =>
      `🔒 Team access ended${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "The grace period has ended - your team seat no longer unlocks paid content.",
    eyebrow: "Team access",
    heading: "Your team access has ended",
    intro:
      "The grace period after your organisation reduced its seats has ended, so your seat no longer unlocks paid content. Your account stays active and nothing has been deleted.",
    cta: "See access plans",
    note: "What happens next: your organisation admin can restore the seat at any time, or you can start your own subscription - everything you saved comes back immediately.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_registered: {
    subject: (v) =>
      `🎟️ Registration confirmed${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Your attendance is confirmed.",
    eyebrow: "Event",
    heading: "Your registration is confirmed",
    intro:
      "Thank you for registering. Your seat is reserved - the key details of the event are below.",
    cta: "Event details",
    note: "If the organiser enabled reminders, we will send a message with the joining link or entry instructions before the event starts.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_registration_received: {
    subject: (v) =>
      `📝 Registration received${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "We have your registration - it is waiting for the organiser's decision.",
    eyebrow: "Event",
    heading: "Registration received",
    intro:
      "Thank you for registering. The organiser reviews registrations one by one, so your seat is not reserved yet - we will write to you with the decision.",
    cta: "Event details",
    note: "What happens next: the decision goes to this address. If your plans change, you can withdraw using the link from this message.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_registration_approved: {
    subject: (v) =>
      `✅ Registration approved${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Your seat at the event is confirmed.",
    eyebrow: "Event",
    heading: "See you at the event",
    intro:
      "The organiser approved your registration. Your seat is reserved - the key details are below.",
    cta: "Event details",
    note: "We will send the entry code and travel instructions before the start. Bring an ID document if the event takes place on site.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_registration_rejected: {
    subject: (v) =>
      `Decision on your registration${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "The organiser reviewed your registration.",
    eyebrow: "Event",
    heading: "No seat this time",
    intro:
      "The organiser could not accept your registration for this event. That does not close the door on the next ones - your account and access to materials stay unchanged.",
    cta: "See other events",
    note: "If the decision looks like a mistake, reply to the organiser - the contact details are on the event page.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_waitlist_promoted: {
    subject: (v) =>
      `🎟️ A seat opened up${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "You move from the waiting list to the attendee list.",
    eyebrow: "Event",
    heading: "You have a seat from the waiting list",
    intro:
      "A seat opened up and you moved from the waiting list to the attendee list. Nothing to confirm - your registration is already active.",
    cta: "Event details",
    note: "If you cannot come, cancel with the link from your registration confirmation - the seat goes to the next person in the queue.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_registration_already_registered: {
    subject: (v) =>
      `This address is already registered${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Someone submitted the registration form with this address again - nothing changed.",
    eyebrow: "Event",
    heading: "You already have a registration for this event",
    intro:
      "Someone - possibly you - submitted the registration form with this e-mail address, but the address already has an active registration for this event. We changed nothing: the registration and your details stay as they were.",
    cta: "Event details",
    note: "Manage your registration with the link from your first registration confirmation, or in your profile (“My registrations”) if you have an account with this address. If someone else submitted the form, ignore this message.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_consent_confirm: {
    subject: (v) =>
      `Confirm your consent${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-shield",
    preview: "The consents ticked at registration take effect once you confirm them.",
    eyebrow: "Event",
    heading: "Confirm your consent",
    intro:
      "When registering for the event, the consents listed below were ticked. They take effect only once you confirm them - the button opens a page where you can do so with one click.",
    cta: "Confirm consent",
    note: "The link is valid for 7 days. If the consents were ticked without your knowledge or you do not want to give them, ignore this message - without confirmation we record none of them. You can withdraw your consent at any time.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_cfp_submission_received: {
    subject: (v) =>
      `📝 Talk submission sent${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "We have your submission - it goes to the call's reviewers.",
    eyebrow: "Call for speakers",
    heading: "Talk submission sent",
    intro:
      "Thank you for your submission. The reviewers will score it after the call closes, and we will send the organiser's decision to this address.",
    cta: "Speaker panel",
    note: "What next: you can follow the status in the speaker panel and withdraw the submission there until it is reviewed.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_cfp_submission_accepted: {
    subject: (v) =>
      `🎤 Talk accepted${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "The organiser accepted your talk - please confirm your participation.",
    eyebrow: "Call for speakers",
    heading: "Your talk has been accepted",
    intro:
      "Congratulations! The organiser accepted your submission into the event programme. Confirm your participation in the speaker panel so the talk can be announced.",
    cta: "Confirm participation",
    note: "Once you confirm, you can complete your bio and photo and add materials in the speaker panel. Session details will be announced in the programme.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_cfp_submission_rejected: {
    subject: (v) =>
      `Decision on your talk submission${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "The organiser has reviewed your talk submission.",
    eyebrow: "Call for speakers",
    heading: "No talk this time",
    intro:
      "Thank you for your submission. The organiser could not include it in this event's programme. If they added feedback, you will find it below.",
    cta: "See the event",
    note: "Your account stays unchanged. You are welcome to attend the event and to submit to future calls.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_cfp_submission_changes_requested: {
    subject: (v) =>
      `✏️ Changes requested to your submission${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "The organiser asks for changes to your talk submission.",
    eyebrow: "Call for speakers",
    heading: "The organiser asks for changes",
    intro:
      "The organiser has read your submission and asks for a few changes before deciding. You will find the organiser's message below.",
    cta: "Update the submission",
    note: "Once you have made the changes, send the submission again from the speaker panel - it then goes back to review.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_ticket_paid: {
    subject: (v) =>
      `\u{1F39F}\uFE0F Ticket paid${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Your ticket payment has settled - the seat is yours.",
    eyebrow: "Event",
    heading: "Ticket payment received",
    intro:
      "We have recorded your ticket payment. Your registration is confirmed and your ticket with the QR code follows in a separate email.",
    cta: "Event details",
    note: "The invoice and payment receipt are available in your profile, under payments.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_ticket_paid_waitlisted: {
    subject: (v) =>
      `⏳ Payment received - waiting list${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "clock",
    preview: "Your ticket payment arrived after seats ran out - you are on the waiting list.",
    eyebrow: "Event",
    heading: "Payment received - you are on the waiting list",
    intro:
      "We have recorded your ticket payment, but the last seat was taken before it reached us. Your registration waits, paid, on the waiting list - when a seat frees up we admit you automatically and send your ticket with the QR code in a separate email.",
    cta: "Event details",
    note: "Nothing to do on your side. If no seat frees up, the organiser will refund your payment. You can also withdraw with the link from your registration confirmation - the payment will then be refunded.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_ticket_paid_pending: {
    subject: (v) =>
      `📝 Payment received - awaiting decision${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "clock",
    preview: "Ticket payment recorded - your registration awaits the organiser's decision.",
    eyebrow: "Event",
    // Nagłówek BEZ apostrofu: React Email zamienia go na `&#x27;`, a nagłówek
    // jest jedynym zdaniem, które podgląd porównuje z treścią słownika 1:1.
    heading: "Payment received - awaiting a decision from the organiser",
    intro:
      "We have recorded your ticket payment. This ticket needs the organiser's approval, so your seat is not reserved yet - we will write to you with the decision and send your ticket with the QR code once you are accepted.",
    cta: "Event details",
    note: "If the registration is declined, the organiser will refund your payment.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_ticket_issued: {
    subject: (v) => `🎟️ Your ticket${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Your ticket with the QR code to show at the entrance.",
    eyebrow: "Event",
    heading: "Your ticket with the QR code",
    intro:
      "Your seat at the event is confirmed. The button below opens your ticket with the QR code - show it at the entrance. The code belongs to you, please do not pass it on.",
    cta: "Show my ticket with the QR code",
    note: "Keep this email - it is the only copy of your code. If the scanner cannot read the QR, staff can type in the entry code by hand.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_ticket_revoked: {
    subject: (v) =>
      `Ticket no longer valid${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "The QR code from our earlier message will no longer get you in.",
    eyebrow: "Event",
    heading: "Your ticket is no longer valid",
    intro:
      "The group registration that signed you up for this event was cancelled or not accepted by the organiser. The QR code from our earlier message will no longer get you in.",
    cta: "Event details",
    note: "If this looks like a mistake, contact the person who registered you or the organiser. If the registration is restored or a seat frees up, we will send you a new ticket in a separate email.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_invoice_issued: {
    subject: (v) =>
      `A document from the organizer${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-mail",
    preview: "The organizer has issued a document for your order - download it from your profile.",
    eyebrow: "Event",
    heading: "Your document is ready",
    intro:
      "The event organizer has issued a document for the buyer details given with your order. Download the PDF in your profile, under event invoices.",
    cta: "Go to invoices",
    note: "If the details on the document need a change, reply to the organizer - after issue, changes are made with a credit note.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_ticket_refunded: {
    subject: (v) =>
      `Ticket refunded${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "We refunded your ticket and released the seat.",
    eyebrow: "Event",
    heading: "Ticket cancelled, payment refunded",
    intro:
      "Your payment has been refunded in full and the seat reservation has been cancelled. The money returns through the same method you paid with.",
    cta: "Browse other events",
    note: "Banks usually post refunds within a few business days. If you want to attend after all, register again on the event page.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_ticket_partially_refunded: {
    subject: (v) =>
      `Partial ticket refund${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Part of the amount is on its way back - your seat stays.",
    eyebrow: "Event",
    heading: "Partial refund issued",
    intro:
      "We adjusted the ticket price and refunded the difference. Your seat remains reserved and your entry code stays valid.",
    cta: "Event details",
    note: "The updated billing document is available in your profile, under payments.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  donation_received: {
    subject: (v) =>
      `❤️ Thank you for your donation${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Your donation has been recorded - thank you for your patronage.",
    eyebrow: "Citizen patronage",
    heading: "Thank you for your donation",
    intro:
      "Your contribution has been recorded. Citizen patronage keeps our EU legislative tracker, reports and debates independent - never tied to a single sponsor.",
    cta: "Read our analysis",
    note: "You will also receive a payment receipt from our payment provider. Reply to this message with any questions about your donation.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  newsletter_confirmed: {
    subject: () => "📨 Newsletter subscription confirmed | New European Strategies",
    icon: "hero-mail",
    preview:
      "You are on the list - New European Strategies analysis delivered straight to your inbox.",
    eyebrow: "Newsletter",
    heading: "Newsletter subscription confirmed",
    intro:
      "We confirm your subscription to the New European Strategies newsletter. You will receive our analysis, data and expert commentary directly in your inbox.",
    cta: "Read the latest analysis",
    note: "You can unsubscribe at any time in one click - the link is in the footer of every message.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  club_application_accepted: {
    subject: (v) =>
      `✅ Club application accepted${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-handshake",
    preview: "Your discussion club application has been accepted - here is what happens next.",
    eyebrow: "Discussion clubs",
    heading: "Your application has been accepted",
    intro:
      "Our editorial team has reviewed your application and accepted it. You now have access to the club workspace: member threads, documents and the calendar of upcoming sessions.",
    cta: "Open the club",
    note: "Should you have any questions about the club's format or the schedule of sessions, simply reply to this message.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  club_application_rejected: {
    subject: (v) =>
      `Club application - decision${v.subject ? ` (${v.subject})` : ""} | New European Strategies`,
    icon: "info",
    preview: "A decision has been made on your discussion club application.",
    eyebrow: "Discussion clubs",
    heading: "Decision on your application",
    intro:
      "Thank you for your interest in our discussion clubs. This time we are unable to offer you a seat in the selected club - places in each cohort are limited and matched to its current agenda.",
    cta: "See other specialisations",
    note: "You may apply again at any time, also for a different specialisation. Your professional profile stays in our records.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  club_application_more_info: {
    subject: (v) =>
      `Please complete your club application${v.subject ? ` (${v.subject})` : ""} | New European Strategies`,
    icon: "info",
    preview: "We need a few more details before we can review your application.",
    eyebrow: "Discussion clubs",
    heading: "Please complete your application",
    intro:
      "We have started reviewing your application and need a few more details about your professional profile and your expectations of the club before the panel can take a decision.",
    cta: "Complete the application",
    note: "You can simply reply to this message with the missing details, or resubmit the form - we will link both to the same record.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  user_invitation: {
    subject: () => "Activate your account | New European Strategies",
    icon: "hero-handshake",
    preview: "Your New European Strategies account is ready to be activated.",
    eyebrow: "Invitation",
    heading: "Welcome to New European Strategies",
    intro:
      "We have prepared an account for you on the New European Strategies platform. Activate it to access our analysis, discussion clubs and events.",
    cta: "Activate account",
    note: "If you were not expecting this message, simply ignore it - the account stays inactive.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  legal_terms_changed: {
    subject: () => "We are changing our terms of service | New European Strategies",
    icon: "info",
    preview:
      "A new version of our terms takes effect on the date below - here is a summary of the changes.",
    eyebrow: "Terms",
    heading: "We are changing our terms of service",
    intro:
      "We are making changes to the New European Strategies terms of service. Below you will find the date they take effect; the full text of the new version is on the terms page.",
    cta: "Read the new terms",
    note: "If you do not accept the changes, you may terminate the agreement before they take effect by deleting your account or cancelling your subscription. Changes do not apply retroactively and do not alter the price or scope of a period you have already paid for.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_reminder: {
    subject: (v) =>
      `⏰ Your event starts soon${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "clock",
    preview: "A reminder about your event - check the time and how to join.",
    eyebrow: "Reminder",
    heading: "Your event starts soon",
    intro:
      "This is a reminder about an event you have a confirmed place at. How to join or get to the venue is described on the event page.",
    cta: "Open the event page",
    note: "You can change your reminder settings in your tickets - in your profile or via the link in your registration confirmation.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_session_reminder: {
    subject: (v) =>
      `⏰ Your session starts soon${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "clock",
    preview: "A session from your event plan starts shortly.",
    eyebrow: "Reminder",
    heading: "A session from your plan starts soon",
    intro:
      "A session in your event plan starts shortly. The details, the room and the rest of your plan are in the plan tab.",
    cta: "Open my plan",
    note: "You can turn off session reminders in your ticket settings. They cover sessions you signed up for or saved in your account.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_waitlist_joined: {
    subject: (v) =>
      `🕒 Waiting list${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Your registration is on the waiting list - no charge now.",
    eyebrow: "Waiting list",
    heading: "Your registration is on the waiting list",
    intro:
      "Your registration for a paid ticket is on the waiting list. We are not charging anything now. When a seat frees up, we will e-mail you an offer with a payment deadline.",
    cta: "My tickets",
    note: "You can check your place in the queue in your tickets. If your plans change, you can withdraw the registration at any time.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_waitlist_offer: {
    subject: (v) =>
      `🎟️ A seat is waiting for you${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-key",
    preview: "A seat has freed up - pay before the deadline to confirm it.",
    eyebrow: "Waiting list offer",
    heading: "A seat is held for you",
    intro:
      "A seat has freed up and we are holding it for you. Pay for the ticket before the deadline below to confirm your place.",
    cta: "Pay for the ticket",
    note: "After the deadline the seat goes to the next person on the waiting list. The current ticket price applies.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_waitlist_offer_expired: {
    subject: (v) =>
      `Your seat offer has expired${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "The payment deadline has passed - your waiting list entry was cancelled.",
    eyebrow: "Waiting list",
    heading: "Your seat offer has expired",
    intro:
      "The payment deadline for the seat held for you has passed, so your waiting list entry was cancelled and the seat went to the next person.",
    cta: "Register again",
    note: "You can still join the waiting list - simply register again on the event registration page.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_waitlist_offer_refunded: {
    subject: (v) =>
      `💳 Ticket payment refunded${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "Your payment arrived after the seat was taken - we refunded it in full.",
    eyebrow: "Payment",
    heading: "We refunded your payment",
    intro:
      "Your ticket payment arrived after the seat was no longer available. We refunded the full amount to the same payment method.",
    cta: "Event page",
    note: "The refund may take a few business days depending on your bank. If you still want to attend, check availability on the event page.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_ticket_transfer_offer: {
    subject: (v) =>
      `🎟️ A ticket is being passed to you${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-mail",
    preview: "Someone is passing a ticket to you - accept it before the deadline.",
    eyebrow: "Ticket transfer",
    heading: "You are receiving an event ticket",
    intro:
      "A participant is passing their ticket to you. To accept it, enter your details and accept the terms before the deadline below.",
    cta: "Accept the ticket",
    note: "If you did not expect this e-mail, simply ignore it - without acceptance the ticket stays with its current holder.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_ticket_transfer_completed: {
    subject: (v) =>
      `Your ticket has been transferred${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "The ticket now belongs to someone else - your old code no longer works.",
    eyebrow: "Ticket transfer",
    heading: "Your ticket has been transferred",
    intro:
      "The ticket transfer is complete. The ticket now belongs to someone else, and the previous QR code and registration management link no longer work.",
    cta: "Event page",
    note: "If this transfer looks like a mistake, contact the organiser - contact details are on the event page.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_ticket_transfer_revoked: {
    subject: (v) =>
      `Ticket transfer cancelled${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "info",
    preview: "The ticket transfer was withdrawn or has expired.",
    eyebrow: "Ticket transfer",
    heading: "The ticket transfer did not go through",
    intro:
      "The ticket transfer was withdrawn by the sender or expired before it was accepted. The link from the previous e-mail no longer works.",
    cta: "Event page",
    note: "If you still want to attend the event, check the available tickets on the event page.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_survey_invite: {
    subject: (v) => `📋 How was it?${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-mail",
    preview: "Share your feedback on the event - the survey is open until the deadline.",
    eyebrow: "Survey",
    heading: "Tell us how it went",
    intro:
      "Thank you for taking part. Your feedback helps the organiser prepare future events - the survey takes a few minutes and is open until the deadline below.",
    cta: "Take the survey",
    note: "Answers may be anonymous - the organiser then sees aggregate results only. The survey can be completed only once.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
  event_certificate_ready: {
    subject: (v) =>
      `🏅 Certificate of participation${v.subject ? ` - ${v.subject}` : ""} | New European Strategies`,
    icon: "hero-check",
    preview: "Your certificate of participation is ready to download.",
    eyebrow: "Certificate",
    heading: "Your certificate of participation is ready",
    intro:
      "Thank you for attending the event. You can download your certificate of participation as a PDF - the button below takes you straight to it.",
    cta: "Download certificate",
    note: "The certificate carries a verification code so anyone can confirm it is valid. You can download it again at any time.",
    labels: LABELS_EN,
    footerHelp: HELP_EN,
  },
};

const DICTS: Record<EmailLang, Dict> = { pl: PL, en: EN };

/**
 * Wszystkie typy maila transakcyjnego - JEDNA lista wyprowadzona ze słownika
 * treści, więc nie da się dodać typu bez treści ani treści bez typu. Konsumenci:
 * polityka listy wykluczeń (kategoria per typ) i testy pokrycia.
 */
export const TX_EMAIL_TYPES = Object.keys(PL) as readonly TxEmailType[];

/**
 * KONTRAKT WIERSZY SZCZEGÓŁÓW maili uczestnika (spec B.8, S34). Każdy mail
 * pokazuje dokładnie te etykiety, w tej kolejności - wartości składa nadawca
 * (tory A/B/C). Zmienne dane NIE wchodzą do akapitów (treść jest statyczna),
 * więc wszystko, co odbiorca ma zobaczyć „o sobie", jedzie tutaj:
 *   - `date` / `deadline`: `formatEventMoment` w strefie wydarzenia + etykieta strefy,
 *   - `place`: lokalizacja albo „Online",
 *   - `room`: pomijany, gdy sesja nie ma sali (jedyny wiersz opcjonalny),
 *   - `sender` / `recipient`: WYŁĄCZNIE imię (nigdy e-mail ani nazwisko),
 *   - `waitlistPosition`: pozycja liczona w chwili wysyłki.
 * Adresy przycisków (z `tenantPublicUrl`): przypomnienie -> `/events/<slug>`,
 * sesja -> `/events/<slug>/me?tab=schedule#event-session-<id>`, lista rezerwowa
 * i oferta -> `/profile/tickets`, oferta wygasła -> `/events/<slug>/register`,
 * zwrot / przekazanie zakończone / anulowane -> `/events/<slug>`, przekazanie ->
 * `/tickets/transfer/<token>`, ankieta i certyfikat -> zakładka follow-up albo
 * link gościa z tokenem we fragmencie.
 */
export const PARTICIPANT_TX_DETAIL_LABELS = {
  event_reminder: ["event", "date", "place"],
  event_session_reminder: ["event", "session", "date", "room"],
  event_waitlist_joined: ["event", "ticketType", "waitlistPosition"],
  event_waitlist_offer: ["event", "ticketType", "price", "deadline"],
  event_waitlist_offer_expired: ["event", "ticketType"],
  event_waitlist_offer_refunded: ["event", "price", "transaction"],
  event_ticket_transfer_offer: ["event", "date", "ticketType", "sender", "deadline"],
  event_ticket_transfer_completed: ["event", "recipient"],
  event_ticket_transfer_revoked: ["event"],
  event_survey_invite: ["event", "deadline"],
  event_certificate_ready: ["event", "date"],
} as const satisfies Record<ParticipantTxEmailType, readonly (keyof TxCopy["labels"])[]>;

/** Etykieta wiersza szczegółów używana przez maile uczestnika. */
export type ParticipantTxDetailLabel =
  (typeof PARTICIPANT_TX_DETAIL_LABELS)[ParticipantTxEmailType][number];

/** Cele zgody, które potwierdza mail double opt-in (`event_consent_confirm`). */
export type EventConsentConfirmPurpose = "marketing" | "partner_sharing";

/**
 * Treść zgód w mailu double opt-in - DOKŁADNIE napisy checkboxów formularza
 * zapisu (`eventRegistration.consents.*`, wersja `EVENT_CONSENT_TEXT_VERSION`).
 * Odbiorca potwierdza TEN tekst, który pokazał formularz, więc kopia nie może
 * się od niego różnić - test porównuje oba słowniki (ten plik nie wciąga
 * i18next, patrz nagłówek `txCopy.test.ts`).
 */
export const EVENT_CONSENT_PURPOSE_COPY: Record<
  EmailLang,
  Record<EventConsentConfirmPurpose, string>
> = {
  pl: {
    marketing: "Chcę otrzymywać informacje o kolejnych wydarzeniach.",
    partner_sharing: "Zgadzam się na przekazanie danych partnerom tego wydarzenia.",
  },
  en: {
    marketing: "I want to hear about upcoming events.",
    partner_sharing: "I agree to share my data with the partners of this event.",
  },
};

export function isParticipantTxEmailType(type: TxEmailType): type is ParticipantTxEmailType {
  return (PARTICIPANT_TX_EMAIL_TYPES as readonly string[]).includes(type);
}

/**
 * Etykieta CTA maila o rezygnacji wysłanego PO końcu dostępu (P12). Szkielet
 * `subscription_canceled` mówi „Wznów subskrypcję" - po końcu okresu nie ma
 * czego wznawiać, więc przycisk prowadzi do cennika i tak się nazywa.
 */
export const TX_CANCELED_ENDED_CTA: Readonly<Record<EmailLang, string>> = {
  pl: "Zobacz plany",
  en: "See plans",
};

export function txCopy(type: TxEmailType, lang: EmailLang): TxCopy {
  return DICTS[lang][type];
}

export function txSubject(type: TxEmailType, lang: EmailLang, vars: TxSubjectVars = {}): string {
  return txCopy(type, lang).subject(vars);
}
