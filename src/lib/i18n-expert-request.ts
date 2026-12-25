// Pakiet i18n systemu „Zapytanie do eksperta" (Expert Request).
// Rejestracja przy pierwszym imporcie modułu (patrz ExpertRequestDialogHost).
import i18n from "./i18n";

export const expertRequestPl = {
  expertRequest: {
    cta: "Zapytanie do eksperta",
    ctaShort: "Zapytanie",
    dialogTitle: "Zapytanie do eksperta",
    dialogSubtitle:
      "Napisz, w jakiej sprawie chcesz porozmawiać. Gdy odbiorca przyjmie zapytanie, otworzymy Wam rozmowę na czacie.",
    plansWithRequests: "Sprawdź w cenniku, które plany obejmują zapytania do ekspertów",
    plansWithMore: "Sprawdź w cenniku, które plany mają więcej zapytań",
    recipientLabel: "Odbiorca",
    unknownPerson: "Osoba niedostępna",
    close: "Zamknij",
    quota: {
      remaining: "Pozostało {{remaining}} z {{quota}} zapytań w tym miesiącu.",
      direct: "Twój plan pozwala pisać do ekspertów bez limitu zapytań.",
      none: "Twój plan nie obejmuje zapytań do ekspertów.",
      exhausted: "Pula zapytań na ten miesiąc ({{quota}}) jest wykorzystana.",
      renews: "Pula odnowi się {{date}}.",
      cancelledCounts: "Zapytanie wycofane też liczy się do puli.",
    },
    unavailable: {
      module: "Zapytania do ekspertów są obecnie wyłączone w tej organizacji.",
      recipient: "Ta osoba nie przyjmuje teraz zapytań. Spróbuj ponownie później.",
    },
    fields: {
      subject: "Temat rozmowy",
      subjectHint: "O czym chcesz porozmawiać - jedno krótkie zdanie.",
      reason: "Dlaczego piszesz",
      reasonHint: "Przedstaw kontekst i cel rozmowy, najmniej 20 znaków.",
      questions: "Twoje pytania (opcjonalnie, do 5)",
      questionPlaceholder: "Pytanie nr {{n}}",
      addQuestion: "Dodaj pytanie",
      removeQuestion: "Usuń pytanie nr {{n}}",
      expectedAnswers: "Oczekiwane odpowiedzi (opcjonalnie)",
      expectedAnswersHint: "Jakiej odpowiedzi potrzebujesz - forma, zakres, termin.",
      links: "Linki zewnętrzne (opcjonalnie, do 3)",
      linkPlaceholder: "Link nr {{n}}",
      linkExample: "https://…",
      addLink: "Dodaj link",
      removeLink: "Usuń link nr {{n}}",
      count: "{{count}}/{{max}}",
      countLabel: "Znaki: {{count}} z {{max}}",
    },
    validation: {
      subject: "Temat musi mieć od 5 do 140 znaków.",
      reason: "Tu wpisz od 20 do 2000 znaków.",
      question: "Pytanie musi mieć od 5 do 500 znaków.",
      expectedAnswers: "Opis oczekiwanych odpowiedzi może mieć najwyżej 2000 znaków.",
      link: "Wpisz pełny adres, który zaczyna się od https:// lub http://.",
      linkLength: "Link może mieć najwyżej 2048 znaków.",
      summary: "Popraw zaznaczone pola, aby wysłać zapytanie.",
    },
    submit: "Wyślij zapytanie",
    cancel: "Anuluj",
    sending: "Wysyłam…",
    sentToast: "Zapytanie wysłane. Damy Ci znać, gdy przyjdzie odpowiedź.",
    error: {
      rateLimit:
        "Do jednej osoby można wysłać najwyżej 5 zapytań na dobę. Spróbuj ponownie później.",
      monthlyQuota: "Pula zapytań na ten miesiąc jest wykorzystana.",
      notExpert:
        "Do tej osoby nie wysyła się zapytań - dodaj ją do sieci kontaktów i napisz zwykłą wiadomość.",
      tierDisabled:
        "Twój plan nie obejmuje zapytań do ekspertów. Sprawdź w cenniku, które je mają.",
      recipientDisabled: "Ta osoba nie przyjmuje teraz zapytań. Spróbuj ponownie później.",
      featureDisabled: "Zapytania do ekspertów są obecnie wyłączone w tej organizacji.",
      notAvailable: "Nie można teraz wysłać zapytania do tej osoby ani otworzyć z nią rozmowy.",
      invalidTransition: "To zapytanie zostało już rozstrzygnięte. Lista właśnie się odświeża.",
      notFound: "Nie znaleziono tego zapytania - mogło zostać usunięte.",
      forbidden: "Nie masz uprawnień do tej operacji.",
      invalidContent: "Sprawdź długość pól i adresy linków, a potem wyślij ponownie.",
      chatDisabled: "Czat jest obecnie wyłączony, więc nie można otworzyć rozmowy.",
      quietMode:
        "Ekspert ma włączony tryb cichy, więc nadawca nie mógłby odpisać. W ustawieniach prywatności zmień „Nikt” na „Tylko dotychczasowi rozmówcy” i przyjmij zapytanie ponownie.",
      generic: "Nie udało się wykonać tej operacji. Spróbuj ponownie.",
    },
    status: {
      pending: "Oczekuje",
      approved: "Przyjęte",
      declined: "Odrzucone",
      answered: "Odpowiedziano",
      cancelled: "Wycofane",
    },
    box: {
      sent: "Wysłane",
      received: "Otrzymane",
      emptyReceived: "Brak zapytań. Gdy ktoś wyśle do Ciebie zapytanie, zobaczysz je tutaj.",
      emptySent: "Nie masz wysłanych zapytań. Zapytanie wyślesz z profilu eksperta.",
      loadError: "Nie udało się wczytać zapytań.",
      retry: "Spróbuj ponownie",
      loading: "Wczytuję zapytania…",
      limited: "Pokazujemy 200 najnowszych zapytań.",
    },
    inbox: {
      tab: "Zapytania",
      title: "Zapytania z formularzy",
      subtitle: "Zapytania wysłane do Ciebie. Gdy przyjmiesz zapytanie, otworzy się rozmowa.",
      from: "Od",
      to: "Do",
      more: "Pokaż szczegóły",
      less: "Ukryj szczegóły",
      questions: "Pytania",
      links: "Linki od nadawcy",
      declineReason: "Powód odrzucenia",
      noDeclineReason: "Odrzucone bez podania powodu.",
      openedToast: "Zapytanie przyjęte. Odpowiedz w otwartej rozmowie.",
    },
    actions: {
      approve: "Przyjmij i odpowiedz",
      decline: "Odrzuć",
      cancel: "Wycofaj",
      openConversation: "Otwórz rozmowę",
    },
    confirmCancel: {
      title: "Wycofać to zapytanie?",
      description:
        "Odbiorca przestanie je widzieć jako oczekujące. Wycofanie nie zwraca puli - zapytanie nadal liczy się do limitu w tym miesiącu.",
      confirm: "Wycofaj zapytanie",
      keep: "Zostaw",
      doneToast: "Zapytanie wycofane.",
    },
    confirmDecline: {
      title: "Odrzucić to zapytanie?",
      description: "Tej decyzji nie da się cofnąć. Nadawca dostanie powiadomienie.",
      reasonLabel: "Powód odrzucenia (opcjonalnie)",
      reasonHint: "Nadawca zobaczy ten tekst.",
      tooLong: "Powód może mieć najwyżej 2000 znaków.",
      confirm: "Odrzuć zapytanie",
      doneToast: "Zapytanie odrzucone.",
    },
    admin: {
      title: "Zapytania do ekspertów",
      subtitle:
        "Zapytania wysłane do ekspertów w tej organizacji. Przyjęcie otwiera rozmowę nadawcy z ekspertem, odrzucenie kończy zapytanie.",
      filter: "Status",
      filterAll: "Wszystkie",
      countTotal: "Łącznie: {{count}}",
      columnPeople: "Nadawca i odbiorca",
      columnActions: "Akcje",
      columnSent: "Wysłano",
      approve: "Przyjmij",
      doneApprove: "Zapytanie przyjęte. Nadawca i ekspert mają wspólną rozmowę.",
      empty: "Brak zapytań do pokazania.",
      loadMore: "Pokaż więcej",
    },
    profile: {
      title: "Zapytania do ekspertów",
      subtitle: "Zapytania, które wysyłasz do ekspertów, i te, które przychodzą do Ciebie.",
    },
    chatGate: {
      tierDisabledToast: "Twój plan nie pozwala rozpoczynać rozmów. Wybierz plan z czatem.",
      openPricing: "Zobacz plany",
    },
  },
};

export const expertRequestEn = {
  expertRequest: {
    cta: "Expert request",
    ctaShort: "Request",
    dialogTitle: "Expert request",
    dialogSubtitle:
      "Say what you would like to talk about. Once the recipient accepts, we open a chat for the two of you.",
    plansWithRequests: "See on the pricing page which plans include expert requests",
    plansWithMore: "See on the pricing page which plans include more requests",
    recipientLabel: "Recipient",
    unknownPerson: "Person unavailable",
    close: "Close",
    quota: {
      remaining: "{{remaining}} of {{quota}} requests left this month.",
      direct: "Your plan lets you write to experts with no request limit.",
      none: "Your plan does not include expert requests.",
      exhausted: "You have used all of this month's requests ({{quota}}).",
      renews: "Your requests renew on {{date}}.",
      cancelledCounts: "A withdrawn request still counts.",
    },
    unavailable: {
      module: "Expert requests are currently turned off in this organisation.",
      recipient: "This person is not taking requests right now. Please try again later.",
    },
    fields: {
      subject: "Subject",
      subjectHint: "What you would like to talk about - one short sentence.",
      reason: "Why you are writing",
      reasonHint: "Give the context and goal of the conversation, at least 20 characters.",
      questions: "Your questions (optional, up to 5)",
      questionPlaceholder: "Question {{n}}",
      addQuestion: "Add question",
      removeQuestion: "Remove question {{n}}",
      expectedAnswers: "Expected answers (optional)",
      expectedAnswersHint: "The kind of answer you need - form, scope, timing.",
      links: "External links (optional, up to 3)",
      linkPlaceholder: "Link {{n}}",
      linkExample: "https://…",
      addLink: "Add link",
      removeLink: "Remove link {{n}}",
      count: "{{count}}/{{max}}",
      countLabel: "Characters: {{count}} of {{max}}",
    },
    validation: {
      subject: "The subject must be 5 to 140 characters long.",
      reason: "Enter 20 to 2000 characters here.",
      question: "A question must be 5 to 500 characters long.",
      expectedAnswers: "The description of expected answers can be up to 2000 characters long.",
      link: "Enter a full address that starts with https:// or http://.",
      linkLength: "A link can be up to 2048 characters long.",
      summary: "Correct the marked fields to send the request.",
    },
    submit: "Send request",
    cancel: "Cancel",
    sending: "Sending…",
    sentToast: "Request sent. We will let you know when there is a reply.",
    error: {
      rateLimit: "You can send one person up to 5 requests a day. Please try again later.",
      monthlyQuota: "You have used all of this month's requests.",
      notExpert:
        "This person does not take requests - add them to your network and send a regular message.",
      tierDisabled:
        "Your plan does not include expert requests. See the pricing page for plans that do.",
      recipientDisabled: "This person is not taking requests right now. Please try again later.",
      featureDisabled: "Expert requests are currently turned off in this organisation.",
      notAvailable:
        "You can't send this person a request or open a conversation with them right now.",
      invalidTransition: "This request has already been resolved. The list is refreshing.",
      notFound: "This request could not be found - it may have been deleted.",
      forbidden: "You do not have permission to do this.",
      invalidContent: "Check the length of the fields and the link addresses, then send again.",
      chatDisabled: "Chat is currently turned off, so the conversation cannot be opened.",
      quietMode:
        "The expert is in quiet mode, so the sender could not reply. In the privacy settings change “Nobody” to “Existing conversations only” and accept the request again.",
      generic: "This did not work. Please try again.",
    },
    status: {
      pending: "Pending",
      approved: "Accepted",
      declined: "Declined",
      answered: "Answered",
      cancelled: "Withdrawn",
    },
    box: {
      sent: "Sent",
      received: "Received",
      emptyReceived: "No requests. When someone sends you a request, it will show up here.",
      emptySent: "You have not sent any requests. You can send one from an expert's profile.",
      loadError: "The requests could not be loaded.",
      retry: "Try again",
      loading: "Loading requests…",
      limited: "Showing the 200 most recent requests.",
    },
    inbox: {
      tab: "Requests",
      title: "Form requests",
      subtitle: "Requests sent to you. When you accept one, a conversation opens.",
      from: "From",
      to: "To",
      more: "Show details",
      less: "Hide details",
      questions: "Questions",
      links: "Links from the sender",
      declineReason: "Reason for declining",
      noDeclineReason: "Declined without a reason.",
      openedToast: "Request accepted. Reply in the open conversation.",
    },
    actions: {
      approve: "Accept and reply",
      decline: "Decline",
      cancel: "Withdraw",
      openConversation: "Open conversation",
    },
    confirmCancel: {
      title: "Withdraw this request?",
      description:
        "The recipient will no longer see it as pending. Withdrawing does not give the request back - it still counts towards this month's limit.",
      confirm: "Withdraw request",
      keep: "Keep it",
      doneToast: "Request withdrawn.",
    },
    confirmDecline: {
      title: "Decline this request?",
      description: "This cannot be undone. The sender will be notified.",
      reasonLabel: "Reason for declining (optional)",
      reasonHint: "The sender will see this text.",
      tooLong: "The reason can be up to 2000 characters long.",
      confirm: "Decline request",
      doneToast: "Request declined.",
    },
    admin: {
      title: "Expert requests",
      subtitle:
        "Requests sent to experts in this organisation. Accepting opens a conversation between the sender and the expert, declining closes the request.",
      filter: "Status",
      filterAll: "All",
      countTotal: "Total: {{count}}",
      columnPeople: "Sender and recipient",
      columnActions: "Actions",
      columnSent: "Sent",
      approve: "Accept",
      doneApprove: "Request accepted. The sender and the expert now share a conversation.",
      empty: "No requests to show.",
      loadMore: "Show more",
    },
    profile: {
      title: "Expert requests",
      subtitle: "Requests you send to experts and requests that come to you.",
    },
    chatGate: {
      tierDisabledToast: "Your plan does not let you start conversations. Choose a plan with chat.",
      openPricing: "See plans",
    },
  },
};

/** No-op - side-effect import registers the bundle. */
// Explicit registration must survive both Vite and Nitro tree shaking.
// Keep the legacy side-effect import contract, and avoid repeated deep merges.
let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", expertRequestPl, true, true);
  i18n.addResourceBundle("en", "translation", expertRequestEn, true, true);
}
ensureI18n();
