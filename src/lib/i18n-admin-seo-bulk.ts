// Teksty edycji zbiorczej tytułów i opisów (`/admin/seo/content`). Osobna, mała
// nakładka, bo cały tryb edycji wczytuje się dopiero po kliknięciu „Edytuj".
import i18n from "@/lib/i18n";

const pl = {
  adminSeoBulk: {
    language: "Język pól",
    exportCsv: "Eksport CSV",
    importCsv: "Import CSV",
    csvTerm: "Eksport i import CSV",
    csvHelp:
      "Eksport zapisuje wszystkie treści pasujące do filtrów. Import wpisuje do pól tylko różnice, a zapisujesz je przyciskiem „Zapisz”. Pusta komórka oznacza „bez zmian”. Kolumn id i updated_at nie zmieniaj: po nich rozpoznajemy treść i nowsze wersje.",
    importDone: "Wczytano plik „{{file}}”. Nic nie jest jeszcze zapisane.",
    importChanged: "Zmienione: {{n}}",
    importUnchanged: "Bez zmian: {{n}}",
    importUnknown: "Nieznane id, pominięte wiersze: {{lines}}",
    importTooLong: "Za długie teksty, pominięte w wierszach: {{lines}}",
    importStale:
      "Zapisane na stronie po eksporcie: {{n}}. Porównaj wersje przy wierszach albo użyj wszystkich z pliku.",
    importUseFile: "Użyj wersji z pliku",
    importWrongFile:
      "W pliku brakuje kolumny id albo kolumn z tytułami i opisami. Zacznij od eksportu CSV.",
    importClose: "Zamknij podsumowanie importu",
    changes: "Zmiany: {{n}}",
    onlyChanged: "Pokaż zmienione",
    save: "Zapisz",
    saving: "Zapisano {{done}} z {{total}}",
    discard: "Odrzuć",
    discardTitle: "Odrzucić niezapisane zmiany?",
    discardBody: "Liczba treści, których zmiany znikną: {{n}}. Tego nie da się cofnąć.",
    saved: "Zapisane treści: {{n}}",
    savedPartly: "Zapisano {{saved}} z {{total}}. Powód odmowy jest przy każdym wierszu.",
    unsaved: "Niezapisane: {{langs}}",
    undo: "Cofnij",
    conflict: "Ktoś zapisał tę treść po wczytaniu listy. Porównaj wersje i wybierz.",
    forbidden: "Nie masz prawa edycji tej treści albo została usunięta.",
    disclosure: "Wpis sponsorowany ma niepełne oznaczenie. Uzupełnij je w edytorze wpisu.",
    error: "Nie udało się zapisać. Spróbuj ponownie.",
    storedNow: "Zapisane teraz",
    mine: "Twoja wersja",
    empty: "puste",
    useMine: "Użyj mojej wersji",
    useStored: "Zostaw zapisaną",
  },
};

const en: typeof pl = {
  adminSeoBulk: {
    language: "Field language",
    exportCsv: "Export CSV",
    importCsv: "Import CSV",
    csvTerm: "CSV export and import",
    csvHelp:
      "Export saves every item that matches the filters. Import fills the fields with differences only, and you save them with “Save”. An empty cell means “no change”. Leave the id and updated_at columns as they are: they identify the item and newer versions.",
    importDone: "Loaded “{{file}}”. Nothing is saved yet.",
    importChanged: "Changed: {{n}}",
    importUnchanged: "Unchanged: {{n}}",
    importUnknown: "Unknown id, skipped rows: {{lines}}",
    importTooLong: "Texts too long, skipped in rows: {{lines}}",
    importStale:
      "Saved on the site after the export: {{n}}. Compare the versions in the rows or use all from the file.",
    importUseFile: "Use the file versions",
    importWrongFile:
      "The file has no id column or no title and description columns. Start with a CSV export.",
    importClose: "Close the import summary",
    changes: "Changes: {{n}}",
    onlyChanged: "Show changed",
    save: "Save",
    saving: "Saved {{done}} of {{total}}",
    discard: "Discard",
    discardTitle: "Discard unsaved changes?",
    discardBody: "Items that will lose their changes: {{n}}. This cannot be undone.",
    saved: "Items saved: {{n}}",
    savedPartly: "Saved {{saved}} of {{total}}. Each remaining row shows the reason.",
    unsaved: "Unsaved: {{langs}}",
    undo: "Undo",
    conflict: "Someone saved this item after the list was loaded. Compare the versions and choose.",
    forbidden: "You cannot edit this item, or it has been deleted.",
    disclosure: "This sponsored post has an incomplete label. Complete it in the post editor.",
    error: "Could not save. Try again.",
    storedNow: "Saved now",
    mine: "Your version",
    empty: "empty",
    useMine: "Use my version",
    useStored: "Keep the saved one",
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
