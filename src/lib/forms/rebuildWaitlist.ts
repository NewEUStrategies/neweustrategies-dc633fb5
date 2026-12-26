import { z } from "zod";
import { CONTACT_FIELD_LIMITS } from "./contactLimits";

export const REBUILD_WAITLIST_FORM_ID = "homepage-rebuild-waitlist";
export const rebuildWaitlistInput = z.object({
  email: z.string().trim().email().max(CONTACT_FIELD_LIMITS.email),
  consent: z.literal(true),
  lang: z.enum(["pl", "en"]),
});

export const rebuildWaitlistCopy = {
  pl: {
    title: "Dołącz do listy oczekujących",
    email: "Adres e-mail",
    consent:
      "Zgadzam się na wykorzystanie mojego adresu e-mail do powiadomienia o ponownym uruchomieniu strony.",
    privacy: "Polityka prywatności",
    submit: "Zapisz mnie na listę",
    pending: "Zapisywanie...",
    success: "Twój zapis został przyjęty. Dziękujemy za zainteresowanie!",
    error: "Nie udało się zapisać. Zapisy mogą być chwilowo niedostępne. Spróbuj ponownie później.",
    invalid: "Podaj poprawny adres e-mail i zaznacz zgodę na powiadomienie.",
    note: "Zapis dotyczy wyłącznie powiadomienia o uruchomieniu strony - nie zapisuje Cię do newslettera.",
  },
  en: {
    title: "Join the waitlist",
    email: "Email address",
    consent: "I agree to the use of my email address to notify me when the website relaunches.",
    privacy: "Privacy policy",
    submit: "Join the waitlist",
    pending: "Joining...",
    success: "Your request has been received. Thank you for your interest!",
    error:
      "We couldn't save your request. Sign-ups may be temporarily unavailable. Please try again later.",
    invalid: "Enter a valid email address and agree to the relaunch notification.",
    note: "This sign-up is only for the website relaunch notification - it does not subscribe you to our newsletter.",
  },
} as const;

export function rebuildWaitlistPayload(input: z.infer<typeof rebuildWaitlistInput>) {
  const data = rebuildWaitlistInput.parse(input);
  return {
    name: data.email,
    email: data.email,
    lang: data.lang,
    consent: data.consent,
    newsletterOptIn: false,
    formId: REBUILD_WAITLIST_FORM_ID,
    formName: data.lang === "pl" ? "Lista oczekujących - przebudowa" : "Website relaunch waitlist",
    source: REBUILD_WAITLIST_FORM_ID,
    subject:
      data.lang === "pl" ? "Powiadomienie o uruchomieniu strony" : "Website relaunch notification",
    message: rebuildWaitlistCopy[data.lang].consent,
    consents: [
      {
        key: "website_relaunch",
        text: rebuildWaitlistCopy[data.lang].consent,
        version: "1",
        given: true,
        lang: data.lang,
      },
    ],
  };
}
