// Agenda spotkania klubu (`club_events.agenda`): bloki w kolejności z bazy.
// Kształt pilnuje `club_event_agenda_normalize`, więc klient go nie poprawia.

export interface ClubAgendaBlock {
  title_pl: string | null;
  title_en: string | null;
  /** `null` = długość nieznana. */
  minutes: number | null;
}

/**
 * Początek każdego bloku w milisekundach, liczony z początku spotkania, więc
 * zmiana terminu nie rusza agendy. `NaN` = godziny nie znamy: spotkanie jest
 * całodniowe (pusty początek) albo wcześniejszy blok nie ma długości.
 */
export function clubAgendaStarts(blocks: readonly ClubAgendaBlock[], startsAt: string): number[] {
  let next = Date.parse(startsAt);
  return blocks.map(({ minutes }) => {
    const current = next;
    next += (minutes ?? NaN) * 60_000;
    return current;
  });
}
