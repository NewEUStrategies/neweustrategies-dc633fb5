// Słownik przewodnika po Trackerze UE (/admin/tracker-guide), PL/EN.
//
// Cała trasa była dwujęzyczna „ręcznie": dwie tablice kroków (`STEPS_PL` /
// `STEPS_EN`) wybierane ternarem plus lokalny bliźniak `L(pl, en)` na resztę
// napisów. Dokumentacja panelu to treść jak każda inna - żyje w słowniku, więc
// widzi ją bramka parytetu PL/EN i tłumacz.
//
// Kroki są TABLICĄ, więc komponent czyta je z `returnObjects: true` - skaner
// rozjazdu zna ten wariant i sprawdza wtedy obecność tablicy, nie napisu.
import i18n from "./i18n";

const pl = {
  adminTrackerGuide: {
    title: "Tracker UE - jak to działa",
    subtitle: "Dodawanie dossier, aktualizacje i powiadomienia dla obserwujących.",
    backToPanel: "Wróć do trackera",
    stepsTitle: "Krok po kroku",
    behaviorTitle: "Co dzieje się samo",
    steps: [
      {
        title: "1. Utwórz dossier",
        body: "W Trackerze UE wybierz „Nowe dossier”. Podaj adres (slug), tytuły PL i EN, obszar, etap i wagę. Status „Opublikowane” pokazuje dossier na stronie /tracker, a „Szkic” zostawia je tylko w panelu.",
      },
      {
        title: "2. Dodaj aktualizację",
        body: "W wierszu dossier wybierz „Aktualizacja” i wpisz notatkę po polsku i angielsku. Jeśli ustawisz nowy etap, dossier samo na niego przejdzie, a obserwujący dostaną powiadomienie.",
      },
      {
        title: "3. Wysyłka powiadomień",
        body: "Powiadomienia czekają w kolejce, którą co minutę opróżnia harmonogram zadań. Administrator platformy może to zrobić od razu przyciskiem „Wyślij powiadomienia teraz” - razem z nimi wyjdą newslettery i przypomnienia o wydarzeniach czekające w kolejkach.",
      },
      {
        title: "4. Włącz harmonogram zadań",
        body: "Harmonogram włącza się w Newsletter - Kampanie, w karcie zadań w tle: podaj stały adres aplikacji i zapisz. Bez tego kolejka rośnie, a powiadomienia czekają na ręczną wysyłkę.",
      },
      {
        title: "5. Uzupełnij stanowiska i powiązania",
        body: "„Stanowiska” to stosunek 27 państw do aktu - z nich powstaje mapa na stronie dossier. „Powiązania” łączą dossier z innymi aktami: nowelizowanym, wdrażanym albo zastępowanym.",
      },
    ],
    behavior: {
      statuses:
        "Każde dossier ma etap prac i status publikacji. Szkice i dossier zarchiwizowane nie są widoczne dla czytelników.",
      trigger:
        "Aktualizacja z etapem zmienia etap dossier, trafia na oś czasu i do listy ostatnich zmian oraz powiadamia obserwujących.",
      tick: "Wysyłka idzie w tle, więc powiadomienie może dotrzeć z opóźnieniem do minuty.",
      stats:
        "Liczby na stronie /tracker (dossier, etapy, obszary) liczą się z bieżących danych i odświeżają się same.",
    },
  },
};

const en = {
  adminTrackerGuide: {
    title: "EU Tracker - how it works",
    subtitle: "Adding dossiers, updates and notifications for followers.",
    backToPanel: "Back to the tracker",
    stepsTitle: "Step by step",
    behaviorTitle: "What happens on its own",
    steps: [
      {
        title: "1. Create a dossier",
        body: 'In the EU Tracker choose "New dossier". Enter the address (slug), PL and EN titles, area, stage and importance. The "Published" status shows the dossier on /tracker; "Draft" keeps it in the panel only.',
      },
      {
        title: "2. Add an update",
        body: 'In the dossier row choose "Update" and write a note in Polish and English. If you set a new stage, the dossier moves to it on its own and followers are notified.',
      },
      {
        title: "3. Sending notifications",
        body: 'Notifications wait in a queue that the task scheduler empties every minute. The platform administrator can do it at once with "Send notifications now" - newsletters and event reminders waiting in their queues go out as well.',
      },
      {
        title: "4. Turn on the task scheduler",
        body: "Turn the scheduler on in Newsletter - Campaigns, in the background tasks card: enter the permanent app address and save. Without it the queue grows and notifications wait for a manual run.",
      },
      {
        title: "5. Fill in positions and links",
        body: '"Positions" is the stance of the 27 member states - the map on the dossier page is built from it. "Links" connect the dossier with other files it amends, implements or supersedes.',
      },
    ],
    behavior: {
      statuses:
        "Every dossier has a stage and a publication status. Drafts and archived dossiers are not visible to readers.",
      trigger:
        "An update with a stage changes the dossier stage, appears on the timeline and in the list of recent changes, and notifies followers.",
      tick: "Sending runs in the background, so a notification may arrive up to a minute later.",
      stats:
        "The numbers on /tracker (dossiers, stages, areas) are counted from current data and refresh on their own.",
    },
  },
};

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
