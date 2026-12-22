// Discussion Club - reguły formularza cyklu, bez Reacta i bez bazy.
import type { ClubDocumentUpsertInput } from "./workspaceTypes";
import type {
  ClubCycle,
  ClubCyclePerson,
  ClubCycleStatus,
  ClubCycleUpsertInput,
} from "./cycleTypes";
import { clubEventSlug } from "./eventSlug";

/**
 * Rola zaproponowana osobie ukrytej w spisie. Prowadzący nie zna jej id, więc
 * lista pokazuje tę pozycję zamiast "Nie wybrano", a do bazy nigdy nie idzie.
 */
export const CYCLE_HIDDEN_PERSON = "hidden";

export interface ClubCycleOption {
  value: string;
  label: string;
}

/** Dokłada bieżący wybór, gdy lista (pierwsza strona) go nie zawiera. */
export function withCurrentOption(
  options: readonly ClubCycleOption[],
  current: ClubCycleOption | null,
): readonly ClubCycleOption[] {
  if (current === null || options.some((option) => option.value === current.value)) return options;
  return [current, ...options];
}

/** Pusty tekst = brak wyboru; pola formularza są zawsze sterowane. */
export interface ClubCycleDraft {
  titlePl: string;
  titleEn: string;
  questionPl: string;
  questionEn: string;
  startsOn: string;
  endsOn: string;
  status: ClubCycleStatus;
  moderatorId: string;
  rapporteurId: string;
  briefingId: string;
  outcomeId: string;
  threadId: string;
  eventId: string;
}

export const EMPTY_CYCLE_DRAFT: ClubCycleDraft = {
  titlePl: "",
  titleEn: "",
  questionPl: "",
  questionEn: "",
  startsOn: "",
  endsOn: "",
  status: "planned",
  moderatorId: "",
  rapporteurId: "",
  briefingId: "",
  outcomeId: "",
  threadId: "",
  eventId: "",
};

const personValue = (person: ClubCyclePerson | null): string =>
  person === null ? "" : (person.user_id ?? CYCLE_HIDDEN_PERSON);

export function clubCycleDraft(cycle: ClubCycle | null): ClubCycleDraft {
  if (cycle === null) return EMPTY_CYCLE_DRAFT;
  return {
    titlePl: cycle.title_pl,
    // Taki sam tekst w obu językach to kopia zrobiona przy zapisie. Puste pole
    // sprawia, że po poprawce polskiego tekstu kopia powstanie na nowo.
    titleEn: cycle.title_en === cycle.title_pl ? "" : cycle.title_en,
    questionPl: cycle.question_pl,
    questionEn: cycle.question_en === cycle.question_pl ? "" : cycle.question_en,
    startsOn: cycle.starts_on,
    endsOn: cycle.ends_on,
    status: cycle.status,
    moderatorId: personValue(cycle.moderator),
    rapporteurId: personValue(cycle.rapporteur),
    briefingId: cycle.briefing?.id ?? "",
    outcomeId: cycle.outcome?.id ?? "",
    threadId: cycle.thread?.id ?? "",
    eventId: cycle.event?.id ?? "",
  };
}

/** Jeden język wystarczy: brakujący przejmuje tekst drugiego. */
function bothLanguages(pl: string, en: string): { pl: string; en: string } {
  const a = pl.trim();
  const b = en.trim();
  return { pl: a || b, en: b || a };
}

/** Końcówki kluczy `club.cycle.error.*`; komplet w obu językach pilnuje test. */
export const CLUB_CYCLE_ERROR_FIELDS = [
  "title",
  "question",
  "dates",
  "range",
  "current",
  "notMember",
  "personUnavailable",
  "linkGone",
  "linkPending",
  "url",
  "save",
] as const;
export type ClubCycleErrorField = (typeof CLUB_CYCLE_ERROR_FIELDS)[number];

export type ClubCycleFormErrors = Partial<
  Record<"title" | "question" | "dates", ClubCycleErrorField>
>;

/** Długość w znakach, nie w jednostkach UTF-16: tak samo liczy ją baza. */
const within = (value: string, min: number, max: number): boolean => {
  const length = [...value].length;
  return length >= min && length <= max;
};

const isDate = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value);

export function clubCycleFormErrors(draft: ClubCycleDraft): ClubCycleFormErrors {
  const errors: ClubCycleFormErrors = {};
  const title = bothLanguages(draft.titlePl, draft.titleEn);
  const question = bothLanguages(draft.questionPl, draft.questionEn);
  if (!within(title.pl, 2, 200) || !within(title.en, 2, 200)) errors.title = "title";
  if (!within(question.pl, 10, 400) || !within(question.en, 10, 400)) errors.question = "question";
  if (!isDate(draft.startsOn) || !isDate(draft.endsOn)) errors.dates = "dates";
  else if (draft.endsOn < draft.startsOn) errors.dates = "range";
  return errors;
}

/** Pole, do którego ma trafić fokus po nieudanym zapisie; `null` = szkic jest dobry. */
export function firstInvalidCycleField(draft: ClubCycleDraft): keyof ClubCycleDraft | null {
  const errors = clubCycleFormErrors(draft);
  const title = bothLanguages(draft.titlePl, draft.titleEn);
  const question = bothLanguages(draft.questionPl, draft.questionEn);
  if (errors.title) return within(title.pl, 2, 200) ? "titleEn" : "titlePl";
  if (errors.question) return within(question.pl, 10, 400) ? "questionEn" : "questionPl";
  if (errors.dates) return isDate(draft.startsOn) ? "endsOn" : "startsOn";
  return null;
}

/**
 * Ładunek zapisu. Przy edycji idą WYŁĄCZNIE zmienione pola: lista ukrywa linki
 * i osoby, których czytelnik nie może zobaczyć, więc odesłanie wszystkiego
 * wyczyściłoby je po cichu.
 */
export function buildClubCycleUpsert(
  draft: ClubCycleDraft,
  initial: ClubCycle | null,
): ClubCycleUpsertInput {
  const title = bothLanguages(draft.titlePl, draft.titleEn);
  const question = bothLanguages(draft.questionPl, draft.questionEn);
  const before = clubCycleDraft(initial);
  const input: ClubCycleUpsertInput = {};
  if (initial !== null) input.id = initial.id;

  if (title.pl !== initial?.title_pl) input.title_pl = title.pl;
  if (title.en !== initial?.title_en) input.title_en = title.en;
  if (question.pl !== initial?.question_pl) input.question_pl = question.pl;
  if (question.en !== initial?.question_en) input.question_en = question.en;
  if (draft.startsOn !== initial?.starts_on) input.starts_on = draft.startsOn;
  if (draft.endsOn !== initial?.ends_on) input.ends_on = draft.endsOn;
  if (draft.status !== initial?.status) input.status = draft.status;

  const optional = (now: string, was: string): string | null | undefined =>
    now === was || now === CYCLE_HIDDEN_PERSON ? undefined : now === "" ? null : now;
  const links: Pick<
    ClubCycleUpsertInput,
    | "moderator_id"
    | "rapporteur_id"
    | "briefing_document_id"
    | "outcome_document_id"
    | "thread_id"
    | "event_id"
  > = {
    moderator_id: optional(draft.moderatorId, before.moderatorId),
    rapporteur_id: optional(draft.rapporteurId, before.rapporteurId),
    briefing_document_id: optional(draft.briefingId, before.briefingId),
    outcome_document_id: optional(draft.outcomeId, before.outcomeId),
    thread_id: optional(draft.threadId, before.threadId),
    event_id: optional(draft.eventId, before.eventId),
  };
  // `undefined` odpada przy zapisie do JSON-a, ale test i `hasCycleChanges`
  // patrzą na klucze, więc puste nie wchodzą do ładunku wcale.
  const set = Object.fromEntries(Object.entries(links).filter(([, value]) => value !== undefined));
  return { ...input, ...set };
}

/** Czy zapis cokolwiek zmieni (samo `id` to za mało). */
export function hasCycleChanges(input: ClubCycleUpsertInput): boolean {
  return Object.keys(input).some((key) => key !== "id");
}

// --- błędy bazy --------------------------------------------------------------

/** Stałe fragmenty komunikatów `club_cycle_upsert`, w kolejności sprawdzania. */
const DB_ERRORS: readonly (readonly [fragment: string, field: ClubCycleErrorField])[] = [
  ["cycle title must have", "title"],
  ["cycle question must have", "question"],
  ["cycle dates required", "dates"],
  ["cycle ends before it starts", "range"],
  ["another cycle is in progress", "current"],
  ["not a member", "notMember"],
  ["user not available", "personUnavailable"],
  ["not in this club", "linkGone"],
];

/** Komunikat bazy -> klucz `club.cycle.error.*`. Nieznany błąd to `save`. */
export function clubCycleErrorKey(error: unknown): ClubCycleErrorField {
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String(error.message)
      : String(error ?? "");
  return DB_ERRORS.find(([fragment]) => message.includes(fragment))?.[1] ?? "save";
}

// --- link do dokumentu ---------------------------------------------------------

export type CycleDocumentRole = "briefing" | "outcome";

/** Link wpisany w formularzu, ale jeszcze niedodany do biblioteki. */
export interface CycleLinkDraft {
  title: string;
  url: string;
}

/** Czy ktoś zaczął wpisywać link: zapis cyklu nie może go po cichu zgubić. */
export function isLinkPending(link: CycleLinkDraft | null): boolean {
  return link !== null && (link.title.trim() !== "" || link.url.trim() !== "");
}

/**
 * Tylko pełny adres https: `http:` i `javascript:` nie trafiają do biblioteki.
 * Ukośniki sprawdzamy osobno, bo `https:strona.pl` jest dla `URL` poprawne,
 * a w odnośniku prowadzi w głąb NASZEJ strony.
 */
export function isHttpsAddress(value: string): boolean {
  const address = value.trim();
  try {
    return /^https:\/\//i.test(address) && new URL(address).protocol === "https:";
  } catch {
    return false;
  }
}

/** Wejście `club_document_upsert` albo `null`, gdy tytuł lub adres jest błędny. */
export function buildCycleDocumentUpsert(
  title: string,
  url: string,
  role: CycleDocumentRole,
): ClubDocumentUpsertInput | null {
  const name = title.trim();
  if (!within(name, 2, 200) || !isHttpsAddress(url)) return null;
  return {
    slug: clubEventSlug(name),
    title_pl: name,
    title_en: name,
    kind: role === "briefing" ? "brief" : "policy_brief",
    external_url: url.trim(),
    visibility: "club",
    status: "published",
  };
}
