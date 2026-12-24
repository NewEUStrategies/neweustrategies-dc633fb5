// Bundle i18n dla przycisku "Direct Message" na profilach eksperckich i
// zwykłych użytkowników. Trzymamy jako osobny plik, żeby nie kolidować
// z parity-testem `i18n-chat` (który sprawdza równość drzew PL/EN dla czatu).
import i18n from "./i18n";

export const directMessagePl = {
  directMessage: {
    button: "Napisz wiadomość",
    short: "Napisz",
    opening: "Otwieram rozmowę…",
    ariaLabel: "Napisz wiadomość do {{name}}",
    ariaBusy: "Otwieranie rozmowy z {{name}}",
    tooltipEnabled: "Rozpocznij bezpośrednią rozmowę",
    tooltipLocked: "Nowe rozmowy wymagają planu z czatem",
    tooltipBusy: "Otwieram rozmowę…",
    refusal: {
      moduleDisabled: "Czat jest obecnie wyłączony.",
      notInNetwork:
        "Napisać możesz do osób ze swojej sieci kontaktów. Najpierw wyślij zaproszenie.",
      refused: "Nie można teraz napisać do tej osoby.",
      rateLimited: "Zbyt wiele prób w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.",
      generic: "Nie udało się otworzyć rozmowy. Spróbuj ponownie.",
    },

    upgrade: {
      title: "Rozmowy w planie Członek",
      description:
        "Twój plan nie pozwala rozpoczynać rozmów, więc nie napiszesz teraz do: {{name}}. Od planu Członek możesz pisać do osób ze swojej sieci, a do ekspertów wysyłać zapytania.",
      benefitsHeading: "Co daje plan Członek:",
      benefit1: "Rozmowy z osobami ze swojej sieci kontaktów",
      benefit2: "Pełny dostęp do pogłębionych materiałów analitycznych",
      benefit3: "Komentarze, dyskusje i obserwowanie profili ekspertów",
      cta: "Zobacz plany",
      cancel: "Może później",
    },
  },
};

export const directMessageEn = {
  directMessage: {
    button: "Direct Message",
    short: "Message",
    opening: "Opening chat…",
    ariaLabel: "Send a message to {{name}}",
    ariaBusy: "Opening chat with {{name}}",
    tooltipEnabled: "Start a direct conversation",
    tooltipLocked: "New conversations need a plan with chat",
    tooltipBusy: "Opening chat…",
    refusal: {
      moduleDisabled: "Chat is currently turned off.",
      notInNetwork: "You can message people in your network. Send an invitation first.",
      refused: "You can't message this person right now.",
      rateLimited: "Too many attempts in a short time. Wait a moment and try again.",
      generic: "The conversation could not be opened. Please try again.",
    },

    upgrade: {
      title: "Conversations in the Member plan",
      description:
        "Your plan does not let you start conversations, so you can't write to {{name}} yet. From the Member plan up you can message people in your network and send requests to experts.",
      benefitsHeading: "What the Member plan gives you:",
      benefit1: "Conversations with people in your network",
      benefit2: "Full access to in-depth analysis",
      benefit3: "Comments, discussions and following expert profiles",
      cta: "See plans",
      cancel: "Maybe later",
    },
  },
};

let registered = false;
export function ensureDirectMessageI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", directMessagePl, true, true);
  i18n.addResourceBundle("en", "translation", directMessageEn, true, true);
}
ensureDirectMessageI18n();
