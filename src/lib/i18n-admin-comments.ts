import i18n from "./i18n";

// Overlay dla moderacji zbiorczej komentarzy (kolejka /admin/comments). Bazowe
// klucze adminComments.* żyją w locale/pl|en; tu DOKŁADAMY podklucze zaznaczenia
// i akcji zbiorczych (deep-merge addResourceBundle), żeby zmiana pozostała
// skupiona i nie ruszała wielkich plików locale. Parytet PL/EN wymuszony przez
// `en: typeof pl` na etapie kompilacji.

const pl = {
  adminComments: {
    statusFilter: "Status komentarzy",
    total: "Komentarze w tym widoku: {{count}}",
    noAccess:
      "Komentarze moderuje administrator lub redaktor. Twoja rola nie widzi tej kolejki, więc mogą w niej czekać komentarze.",
    selection: {
      selectRow: "Zaznacz komentarz",
      selectAll: "Zaznacz widoczne",
      count: "Zaznaczono: {{count}}",
      clear: "Wyczyść",
    },
    bulk: {
      approve: "Zatwierdź zaznaczone",
      spam: "Oznacz jako spam",
      delete: "Usuń zaznaczone",
      done: "Zaktualizowano komentarze: {{count}}",
      confirmTitle: "Potwierdź akcję zbiorczą",
      confirmSpamBody: "Oznaczyć zaznaczone komentarze jako spam? Dotyczy: {{count}}.",
      confirmDeleteBody: "Usunąć zaznaczone komentarze? Dotyczy: {{count}}.",
      confirm: "Wykonaj",
      cancel: "Anuluj",
    },
  },
};

const en: typeof pl = {
  adminComments: {
    statusFilter: "Comment status",
    total: "Comments in this view: {{count}}",
    noAccess:
      "Comments are moderated by an administrator or an editor. Your role cannot see this queue, so comments may be waiting in it.",
    selection: {
      selectRow: "Select comment",
      selectAll: "Select visible",
      count: "Selected: {{count}}",
      clear: "Clear",
    },
    bulk: {
      approve: "Approve selected",
      spam: "Mark as spam",
      delete: "Delete selected",
      done: "Comments updated: {{count}}",
      confirmTitle: "Confirm bulk action",
      confirmSpamBody: "Mark the selected comments as spam? Affects: {{count}}.",
      confirmDeleteBody: "Delete the selected comments? Affects: {{count}}.",
      confirm: "Apply",
      cancel: "Cancel",
    },
  },
};

export {};

/** No-op wołany w komponencie, by rejestracja bundla nie została wytrzepana. */
// Explicit registration must survive both Vite and Nitro tree shaking.
// Keep the legacy side-effect import contract, and avoid repeated deep merges.
let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
ensureI18n();
