// Słownik ekranu trackera legislacyjnego w administracji (PL/EN) - źródła,
// harmonogram pobrań, diagnostyka ticka i kolejka powiadomień push.
//
// PO CO POWSTAŁ. Ekran niósł TRZY kopie bliźniaka
// `const L = (pl, en) => (lang === "pl" ? pl : en)` - po jednej na komponent.
// 52 napisy istniały wyłącznie w kodzie, w tym komunikaty diagnostyczne
// mówiące operatorowi, czy pobranie się powiodło i ile powiadomień poszło
// w świat. Bramka parytetu nie miała czego z czym porównać.
import i18n from "./i18n";

export const adminTrackerPl = {
  adminTracker: {
    tickComplete_one: "Wysłano {{count}} powiadomienie.",
    tickComplete_few: "Wysłano {{count}} powiadomienia.",
    tickComplete_many: "Wysłano {{count}} powiadomień.",
    tickComplete_other: "Wysłano {{count}} powiadomień.",
    dossierSaved: "Zapisano dossier",
    euLegislativeTracker: "Tracker legislacyjny UE",
    dossiersTheirStagesUpdateTimeline:
      "Dossier, ich etapy i oś czasu aktualizacji. Aktualizacja z etapem powiadamia obserwujących.",
    howWorks: "Jak to działa",
    runTickNow: "Wyślij powiadomienia teraz",
    loadFailed: "Nie udało się wczytać listy dossier.",
    empty: "Nie ma jeszcze żadnego dossier.",
    slug: "Adres (slug)",
    statusLabel: "Status",
    status: { draft: "Szkic", published: "Opublikowane", archived: "Zarchiwizowane" },
    relations: {
      related: "Powiązane",
      amends: "Nowelizuje",
      implements: "Wdraża",
      supersedes: "Zastępuje",
    },
    newDossier: "Nowe dossier",
    editDossier: "Edycja dossier",
    titlePl: "Tytuł PL",
    titleEn: "Tytuł EN",
    summaryPl: "Opis PL",
    summaryEn: "Opis EN",
    updateNotePl: "Notatka PL",
    updateNoteEn: "Notatka EN",
    noteEn: "Nota EN",
    reference: "Referencja",
    area: "Obszar",
    stage: "Etap",
    importance: "Waga",
    low: "niska",
    medium: "średnia",
    key: "kluczowa",
    rapporteur: "Sprawozdawca",
    leadCommittee: "Komisja wiodąca",
    commissionDg: "DG Komisji",
    nextMilestonePl: "Nast. kamień PL",
    nextMilestoneEn: "Nast. kamień EN",
    milestoneDate: "Data kamienia",
    sourceUrl: "Źródło (URL)",
    save: "Zapisz",
    cancel: "Anuluj",
    edit: "Edytuj",
    positions: "Stanowiska",
    links: "Powiązania",
    update: "Aktualizacja",
    positionsSaved: "Zapisano stanowiska",
    memberStatePositions: "Stanowiska państw członkowskich",
    rowWithoutStancePublishedNote:
      "Wiersz bez stanowiska nie jest publikowany. Nota jest opcjonalna (max 500 znaków).",
    loading: "Wczytywanie…",
    positionsLoadFailed: "Nie udało się wczytać stanowisk. Zapis jest zablokowany.",
    linksLoadFailed: "Nie udało się wczytać powiązań.",
    relatedFilesHint: "Inne dossier pokazywane na stronie tego aktu.",
    addUpdateHint:
      "Wpis pojawi się na osi czasu dossier, a obserwujący dostaną powiadomienie. Zmiana etapu przestawi też etap dossier.",
    stance: "stanowisko",
    none: "- brak -",
    notePl: "Nota PL",
    savePositions: "Zapisz stanowiska",
    relatedFiles: "Powiązane akty",
    remove: "Usuń",
    linksYet: "Brak powiązań.",
    dossier: "Dossier",
    chooseDossier: "Wybierz dossier",
    relation: "Relacja",
    addLink: "Dodaj powiązanie",
    close: "Zamknij",
    updatePublishedFollowersWereNotified:
      "Aktualizacja opublikowana - obserwujący dostali powiadomienie",
    addUpdate: "Dodaj aktualizację",
    stageChangeOptional: "Zmiana etapu (opcjonalnie)",
    stageChange: "- bez zmiany etapu -",
    publish: "Opublikuj",
  },
};

export const adminTrackerEn = {
  adminTracker: {
    tickComplete_one: "{{count}} notification sent.",
    tickComplete_other: "{{count}} notifications sent.",
    dossierSaved: "Dossier saved",
    euLegislativeTracker: "EU legislative tracker",
    dossiersTheirStagesUpdateTimeline:
      "Dossiers, their stages and update timeline. A staged update notifies followers.",
    howWorks: "How it works",
    runTickNow: "Send notifications now",
    loadFailed: "The dossier list could not be loaded.",
    empty: "There are no dossiers yet.",
    slug: "Address (slug)",
    statusLabel: "Status",
    status: { draft: "Draft", published: "Published", archived: "Archived" },
    relations: {
      related: "Related",
      amends: "Amends",
      implements: "Implements",
      supersedes: "Supersedes",
    },
    newDossier: "New dossier",
    editDossier: "Edit dossier",
    titlePl: "Title PL",
    titleEn: "Title EN",
    summaryPl: "Summary PL",
    summaryEn: "Summary EN",
    updateNotePl: "Note PL",
    updateNoteEn: "Note EN",
    noteEn: "Note EN",
    reference: "Reference",
    area: "Area",
    stage: "Stage",
    importance: "Importance",
    low: "low",
    medium: "medium",
    key: "key",
    rapporteur: "Rapporteur",
    leadCommittee: "Lead committee",
    commissionDg: "Commission DG",
    nextMilestonePl: "Next milestone PL",
    nextMilestoneEn: "Next milestone EN",
    milestoneDate: "Milestone date",
    sourceUrl: "Source (URL)",
    save: "Save",
    cancel: "Cancel",
    edit: "Edit",
    positions: "Positions",
    links: "Links",
    update: "Update",
    positionsSaved: "Positions saved",
    memberStatePositions: "Member state positions",
    rowWithoutStancePublishedNote:
      "A row without a stance is not published. The note is optional (max 500 chars).",
    loading: "Loading…",
    positionsLoadFailed: "The positions could not be loaded. Saving is blocked.",
    linksLoadFailed: "The links could not be loaded.",
    relatedFilesHint: "Other dossiers shown on the page of this file.",
    addUpdateHint:
      "The entry appears on the dossier timeline and followers are notified. A stage change also moves the dossier stage.",
    stance: "stance",
    none: "- none -",
    notePl: "Note PL",
    savePositions: "Save positions",
    relatedFiles: "Related files",
    remove: "Remove",
    linksYet: "No links yet.",
    dossier: "Dossier",
    chooseDossier: "Choose a dossier",
    relation: "Relation",
    addLink: "Add link",
    close: "Close",
    updatePublishedFollowersWereNotified: "Update published - followers were notified",
    addUpdate: "Add update",
    stageChangeOptional: "Stage change (optional)",
    stageChange: "- no stage change -",
    publish: "Publish",
  },
};

// Explicit registration must survive both Vite and Nitro tree shaking.
// Keep the legacy side-effect import contract, and avoid repeated deep merges.
let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", adminTrackerPl, true, true);
  i18n.addResourceBundle("en", "translation", adminTrackerEn, true, true);
}
ensureI18n();
