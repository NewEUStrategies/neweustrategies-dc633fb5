// Słownik pulpitu „Audytorium i retencja" (/admin/audience), PL/EN.
//
// Trasa niosła lokalny bliźniak `L(pl, en)` w dwóch komponentach - 23 napisy
// istniejące wyłącznie w kodzie, więc niewidoczne dla bramki parytetu PL/EN
// i dla tłumacza.
import i18n from "./i18n";

const pl = {
  adminAudience: {
    title: "Audytorium i retencja",
    subtitle: "Lejek członka, dzienna aktywność i kohorty retencji.",
    days: "dni",
    window: "Okno danych",
    funnel: {
      title: "Lejek członka",
      error: "Nie udało się pobrać danych lejka.",
      membersTotal: "Członkowie łącznie",
      newMembers: "Nowi członkowie",
      newInWindow: "+{{count}} w oknie",
      discoverable: "Widoczni w katalogu (opt-in)",
      newsletter: "Subskrybenci newslettera",
      paying: "Płacący",
      activeSubscriptions: "aktywne subskrypcje",
      activeInWindow: "Aktywni w oknie",
      anyActivity: "dowolna aktywność",
    },
    activity: {
      title: "Aktywność członków",
      chartDescription:
        "Dziennie aktywni członkowie (odczyty, komentarze, czat, zakładki, obserwacje) i nowe rejestracje.",
      empty: "Brak danych aktywności w tym oknie.",
      error: "Nie udało się wczytać aktywności członków.",
      inWindow: "Aktywność w oknie",
      readers: "Czytający",
      commenters: "Komentujący",
      chatSenders: "Piszący na czacie",
      active: "Aktywni",
    },
    retention: {
      title: "Retencja kohortowa (tygodnie)",
      description:
        "Odsetek członków z danego tygodnia rejestracji aktywnych w kolejnych tygodniach.",
      empty: "Brak rejestracji w analizowanym okresie.",
      error: "Nie udało się wczytać kohort retencji.",
      cohort: "Kohorta",
      size: "Osoby",
    },
  },
};

const en = {
  adminAudience: {
    title: "Audience & retention",
    subtitle: "Member funnel, daily activity and retention cohorts.",
    days: "days",
    window: "Data window",
    funnel: {
      title: "Member funnel",
      error: "Failed to load funnel data.",
      membersTotal: "Members total",
      newMembers: "New members",
      newInWindow: "+{{count}} in window",
      discoverable: "Discoverable (opt-in)",
      newsletter: "Newsletter subscribers",
      paying: "Paying",
      activeSubscriptions: "active subscriptions",
      activeInWindow: "Active in window",
      anyActivity: "any activity",
    },
    activity: {
      title: "Member activity",
      chartDescription:
        "Daily active members (reads, comments, chat, bookmarks, follows) and new sign-ups.",
      empty: "No activity data in this window.",
      error: "Could not load member activity.",
      inWindow: "Activity in window",
      readers: "Readers",
      commenters: "Commenters",
      chatSenders: "Chat senders",
      active: "Active",
    },
    retention: {
      title: "Cohort retention (weeks)",
      description: "Share of members from each sign-up week active in subsequent weeks.",
      empty: "No sign-ups in the analysed period.",
      error: "Could not load the retention cohorts.",
      cohort: "Cohort",
      size: "Size",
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
