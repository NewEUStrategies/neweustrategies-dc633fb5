// Słownik podpowiedzi AI przy polach SEO, obrazach i zdaniach do poprawki.
import i18n from "@/lib/i18n";

const pl = {
  adminAiText: {
    suggest: {
      title: "Zaproponuj tytuł",
      description: "Zaproponuj opis",
      alt: "Zaproponuj opis obrazu",
      rewrite: "Zaproponuj poprawkę",
    },
    working: "Piszę…",
    use: "Użyj",
    useNamed: "Użyj: {{text}}",
    again: "Inne propozycje",
    close: "Zamknij",
    options: "Propozycje",
    ready: "Propozycje gotowe: {{n}}.",
    tooLong: "Google utnie",
    note: "Napisało AI. Sprawdź fakty.",
    term: "propozycje AI",
    help: "AI czyta ten tekst albo obraz i proponuje kilka wersji. Nic się nie zmieni, dopóki nie klikniesz „Użyj”. Wersje z liczbami, których nie ma w tekście, odrzucamy. Treść trafia do modelu językowego dostawcy zewnętrznego.",
    replaced: "Poprawione. Ctrl+Z cofa zmianę.",
    replaceFailed:
      "Nie zmieniono: w tym miejscu jest link albo pogrubienie. Skopiuj propozycję i popraw tekst ręcznie.",
    failure: {
      unavailable: "Podpowiedzi AI nie są włączone na tym serwerze.",
      busy: "Za dużo próśb naraz. Spróbuj za minutę.",
      empty: "AI nie podało nic użytecznego. Dopisz tekst albo spróbuj ponownie.",
      foreign: "Ten obraz jest spoza biblioteki mediów. Wgraj go do biblioteki.",
      format: "Tego pliku AI nie odczyta. Działają JPG, PNG i WebP do 4 MB.",
      failed: "Nie udało się. Spróbuj ponownie.",
    },
  },
};

const en: typeof pl = {
  adminAiText: {
    suggest: {
      title: "Suggest a title",
      description: "Suggest a description",
      alt: "Suggest an image description",
      rewrite: "Suggest a rewrite",
    },
    working: "Writing…",
    use: "Use",
    useNamed: "Use: {{text}}",
    again: "Other suggestions",
    close: "Close",
    options: "Suggestions",
    ready: "Suggestions ready: {{n}}.",
    tooLong: "Google will cut it",
    note: "Written by AI. Check the facts.",
    term: "AI suggestions",
    help: "AI reads this text or image and suggests a few versions. Nothing changes until you click “Use”. Versions with numbers that are not in the text are rejected. The content is sent to an external provider's language model.",
    replaced: "Corrected. Ctrl+Z undoes it.",
    replaceFailed:
      "Not changed: there is a link or bold text here. Copy the suggestion and edit the text by hand.",
    failure: {
      unavailable: "AI suggestions are not enabled on this server.",
      busy: "Too many requests at once. Try again in a minute.",
      empty: "AI returned nothing useful. Add more text or try again.",
      foreign: "This image is not in the media library. Upload it there first.",
      format: "AI cannot read this file. JPG, PNG and WebP up to 4 MB work.",
      failed: "That did not work. Try again.",
    },
  },
};

let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
ensureI18n();
