// Agenda w formularzu spotkania: szkic bloków i ładunek zapisu. Zakresy pól
// pilnuje sam formularz (jak limit miejsc), a baza sprawdza je drugi raz
// (`club_event_agenda_normalize`).
import type { ClubAgendaBlock } from "./meetingAgenda";

export const CLUB_AGENDA_MAX_BLOCKS = 20;

export interface ClubAgendaDraftBlock {
  /** Tożsamość wiersza w Reakcie i w identyfikatorach pól; nie jedzie do bazy. */
  readonly key: number;
  readonly title_pl: string;
  readonly title_en: string;
  readonly minutes: string;
}

export type ClubAgendaDraft = readonly ClubAgendaDraftBlock[];

/** Identyfikator części bloku: po zmianie listy fokus wraca właśnie po nim. */
export const agendaFieldId = (key: number, part: string): string => `club-agenda-${key}-${part}`;

/**
 * Układ 120 minut: części spotkania z par. 6 projektu klubu (pytanie przewodnie,
 * briefing, dyskusja z moderatorem, synteza, rezultat, dalsze kroki) i otwarcie.
 */
export const CLUB_AGENDA_OUTLINE = [
  ["opening", 5],
  ["question", 5],
  ["briefing", 15],
  ["discussion", 60],
  ["synthesis", 15],
  ["outcome", 10],
  ["next", 10],
] as const;

export function clubAgendaDraft(blocks: readonly ClubAgendaBlock[]): ClubAgendaDraft {
  return blocks.map((block, key) => ({
    key,
    title_pl: block.title_pl ?? "",
    title_en: block.title_en ?? "",
    minutes: `${block.minutes ?? ""}`,
  }));
}

export function buildClubAgenda(draft: ClubAgendaDraft): ClubAgendaBlock[] {
  return draft.map((block) => ({
    title_pl: block.title_pl.trim() || null,
    title_en: block.title_en.trim() || null,
    minutes: block.minutes === "" ? null : Number(block.minutes),
  }));
}
