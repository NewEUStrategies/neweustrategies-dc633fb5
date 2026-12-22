// Discussion Club - cykl pracy klubu: jedno pytanie przewodnie, terminy,
// osoby odpowiedzialne i dokument końcowy (tabela `club_cycles`).
//
// Generator typów Supabase oddaje karty jako `Json`, a kolumny jako niepuste,
// choć RPC zwraca `null` przy braku osoby, linku i daty zamknięcia. Zawężenie
// do prawdziwego kształtu dzieje się WYŁĄCZNIE tutaj, w `parseClubCycle`.

export const CLUB_CYCLE_STATUSES = ["planned", "active", "synthesis", "closed"] as const;
export type ClubCycleStatus = (typeof CLUB_CYCLE_STATUSES)[number];

/**
 * Osoba w cyklu. `user_id === null` przy `confirmed === false` znaczy: rola
 * zaproponowana osobie ukrytej w spisie członków. Prowadzący widzi fakt, bez
 * nazwiska.
 */
export interface ClubCyclePerson {
  user_id: string | null;
  name: string | null;
  confirmed: boolean;
}

export interface ClubCycleDocument {
  id: string;
  title_pl: string;
  title_en: string;
  file_url: string | null;
  external_url: string | null;
  kind: string;
  status: string;
  visibility: string;
}

export interface ClubCycleThread {
  id: string;
  slug: string;
  title: string;
}

export interface ClubCycleEvent {
  id: string;
  slug: string;
  title_pl: string;
  title_en: string;
  starts_at: string | null;
  status: string;
}

export interface ClubCycle {
  id: string;
  club_id: string;
  title_pl: string;
  title_en: string;
  question_pl: string;
  question_en: string;
  starts_on: string;
  ends_on: string;
  status: ClubCycleStatus;
  closed_at: string | null;
  moderator: ClubCyclePerson | null;
  rapporteur: ClubCyclePerson | null;
  briefing: ClubCycleDocument | null;
  outcome: ClubCycleDocument | null;
  thread: ClubCycleThread | null;
  event: ClubCycleEvent | null;
  my_role_pending: boolean;
  can_manage: boolean;
}

/**
 * Wejście `club_cycle_upsert`. Brak klucza = pole bez zmian, `null` = wyczyść.
 * `moderator_id` i `rapporteur_id` wolno wysłać TYLKO po zmianie w formularzu:
 * osoba ukryta wraca z bazy jako `null`, a odesłany `null` zdejmuje jej rolę.
 */
export interface ClubCycleUpsertInput {
  id?: string;
  title_pl?: string;
  title_en?: string;
  question_pl?: string;
  question_en?: string;
  starts_on?: string;
  ends_on?: string;
  status?: ClubCycleStatus;
  moderator_id?: string | null;
  rapporteur_id?: string | null;
  briefing_document_id?: string | null;
  outcome_document_id?: string | null;
  thread_id?: string | null;
  event_id?: string | null;
}

// --- odczyt ------------------------------------------------------------------

type Raw = Record<string, unknown>;

const isRaw = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

/** Nieznany stan traktujemy jak zaplanowany: nie udaje pracy ani wyniku. */
export function toClubCycleStatus(value: unknown): ClubCycleStatus {
  return CLUB_CYCLE_STATUSES.find((status) => status === value) ?? "planned";
}

function parsePerson(value: unknown): ClubCyclePerson | null {
  if (!isRaw(value) || typeof value.confirmed !== "boolean") return null;
  return {
    user_id: textOrNull(value.user_id),
    name: textOrNull(value.name),
    confirmed: value.confirmed,
  };
}

function parseDocument(value: unknown): ClubCycleDocument | null {
  if (!isRaw(value) || text(value.id) === "") return null;
  return {
    id: text(value.id),
    title_pl: text(value.title_pl),
    title_en: text(value.title_en),
    file_url: textOrNull(value.file_url),
    external_url: textOrNull(value.external_url),
    kind: text(value.kind),
    status: text(value.status),
    visibility: text(value.visibility),
  };
}

function parseThread(value: unknown): ClubCycleThread | null {
  if (!isRaw(value) || text(value.id) === "" || text(value.slug) === "") return null;
  return { id: text(value.id), slug: text(value.slug), title: text(value.title) };
}

function parseEvent(value: unknown): ClubCycleEvent | null {
  if (!isRaw(value) || text(value.id) === "" || text(value.slug) === "") return null;
  return {
    id: text(value.id),
    slug: text(value.slug),
    title_pl: text(value.title_pl),
    title_en: text(value.title_en),
    starts_at: textOrNull(value.starts_at),
    status: text(value.status),
  };
}

/** Wiersz RPC -> cykl. Uszkodzona karta staje się `null`, wiersz bez id odpada. */
export function parseClubCycle(row: unknown): ClubCycle | null {
  if (!isRaw(row) || text(row.id) === "") return null;
  return {
    id: text(row.id),
    club_id: text(row.club_id),
    title_pl: text(row.title_pl),
    title_en: text(row.title_en),
    question_pl: text(row.question_pl),
    question_en: text(row.question_en),
    starts_on: text(row.starts_on),
    ends_on: text(row.ends_on),
    status: toClubCycleStatus(row.status),
    closed_at: textOrNull(row.closed_at),
    moderator: parsePerson(row.moderator),
    rapporteur: parsePerson(row.rapporteur),
    briefing: parseDocument(row.briefing),
    outcome: parseDocument(row.outcome),
    thread: parseThread(row.thread),
    event: parseEvent(row.event),
    my_role_pending: row.my_role_pending === true,
    can_manage: row.can_manage === true,
  };
}

// --- wybór -------------------------------------------------------------------

/** Cykl w toku: trwa praca albo opracowanie wniosków. Baza pilnuje, że jest jeden. */
export function isCycleRunning(cycle: ClubCycle): boolean {
  return cycle.status === "active" || cycle.status === "synthesis";
}

/** Kolejność (bieżący, zaplanowane od najbliższego, zamknięte) ustala RPC. */
export function openCycles(rows: readonly ClubCycle[]): ClubCycle[] {
  return rows.filter((cycle) => cycle.status !== "closed");
}

export function closedCycles(rows: readonly ClubCycle[]): ClubCycle[] {
  return rows.filter((cycle) => cycle.status === "closed");
}

/** Cykl w toku, w razie braku najbliższy zaplanowany. Zamknięty nigdy. */
export function pickCurrentCycle(rows: readonly ClubCycle[]): ClubCycle | null {
  return rows.find(isCycleRunning) ?? openCycles(rows)[0] ?? null;
}

/** Dzisiaj jako `YYYY-MM-DD` w czasie LOKALNYM; `toISOString()` myli dobę. */
export function localToday(): string {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** `today` w formacie `YYYY-MM-DD`: obie strony są datami bez godziny i strefy. */
export function isCycleOverdue(cycle: ClubCycle, today: string): boolean {
  return isCycleRunning(cycle) && cycle.ends_on !== "" && cycle.ends_on < today;
}

export type ClubCycleRole = "moderator" | "rapporteur";

/** Role danej osoby w cyklu, zależnie od tego, czy już się na nie zgodziła. */
export function cycleRolesOf(
  cycle: ClubCycle,
  userId: string | null,
  confirmed: boolean,
): ClubCycleRole[] {
  if (userId === null) return [];
  return (["moderator", "rapporteur"] as const).filter((role) => {
    const person = cycle[role];
    return person !== null && person.user_id === userId && person.confirmed === confirmed;
  });
}
