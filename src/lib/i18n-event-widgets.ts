// Nakładka i18n `eventWidgets.*` - napisy PUBLICZNE widgetów wydarzeń buildera
// (odliczanie, lista wydarzeń, prelegenci, spotkania). Mówi językiem strony
// (`t(klucz, { lng: lang })`), więc podpowiedzi dla redaktora mieszkają osobno,
// w `builder.eventHints.*`. Ma zostać mała: jedzie w paczce publicznej.
import i18n from "@/lib/i18n";

export const eventWidgetsPl = {
  eventWidgets: {
    ended: "Wydarzenie się zakończyło",
    viewEvent: "Zobacz wydarzenie",
    today: "Dziś",
    tomorrow: "Jutro",
    live: "Trwa teraz",
    going_one: "{{count}} zapisana osoba",
    going_few: "{{count}} zapisane osoby",
    going_many: "{{count}} zapisanych osób",
    going_other: "{{count}} zapisanych osób",
    attendees_one: "{{count}} uczestnik",
    attendees_few: "{{count}} uczestników",
    attendees_many: "{{count}} uczestników",
    attendees_other: "{{count}} uczestników",
    speakers_one: "{{count}} prelegent",
    speakers_few: "{{count}} prelegentów",
    speakers_many: "{{count}} prelegentów",
    speakers_other: "{{count}} prelegentów",
    speakersShown_one: "{{shown}} / {{count}} prelegent",
    speakersShown_few: "{{shown}} / {{count}} prelegentów",
    speakersShown_many: "{{shown}} / {{count}} prelegentów",
    speakersShown_other: "{{shown}} / {{count}} prelegentów",
    talks_one: "{{count}} wystąpienie",
    talks_few: "{{count}} wystąpienia",
    talks_many: "{{count}} wystąpień",
    talks_other: "{{count}} wystąpień",
    reviews_one: "{{count}} opinia",
    reviews_few: "{{count}} opinie",
    reviews_many: "{{count}} opinii",
    reviews_other: "{{count}} opinii",
    slotsFailed: "Nie udało się wczytać terminów.",
    retry: "Spróbuj ponownie",
  },
};

export const eventWidgetsEn: typeof eventWidgetsPl = {
  eventWidgets: {
    ended: "This event has ended",
    viewEvent: "View event",
    today: "Today",
    tomorrow: "Tomorrow",
    live: "Happening now",
    going_one: "{{count}} going",
    going_few: "{{count}} going",
    going_many: "{{count}} going",
    going_other: "{{count}} going",
    attendees_one: "{{count}} attending",
    attendees_few: "{{count}} attending",
    attendees_many: "{{count}} attending",
    attendees_other: "{{count}} attending",
    speakers_one: "{{count}} speaker",
    speakers_few: "{{count}} speakers",
    speakers_many: "{{count}} speakers",
    speakers_other: "{{count}} speakers",
    speakersShown_one: "{{shown}} / {{count}} speaker",
    speakersShown_few: "{{shown}} / {{count}} speakers",
    speakersShown_many: "{{shown}} / {{count}} speakers",
    speakersShown_other: "{{shown}} / {{count}} speakers",
    talks_one: "{{count}} gig",
    talks_few: "{{count}} gigs",
    talks_many: "{{count}} gigs",
    talks_other: "{{count}} gigs",
    reviews_one: "{{count}} review",
    reviews_few: "{{count}} reviews",
    reviews_many: "{{count}} reviews",
    reviews_other: "{{count}} reviews",
    slotsFailed: "Available times could not be loaded.",
    retry: "Try again",
  },
};

let registered = false;

/** Idempotentna rejestracja; wołana też na końcu modułu (import = rejestracja). */
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", eventWidgetsPl, true, true);
  i18n.addResourceBundle("en", "translation", eventWidgetsEn, true, true);
}

ensureI18n();
