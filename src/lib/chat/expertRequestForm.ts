// Reguły formularza „Zapytania do eksperta": te same granice, które sprawdza
// `send_expert_request`. Niczego nie ucinamy - za długi tekst zostaje w polu,
// a użytkownik widzi, o ile go skrócić.

export const EXPERT_REQUEST_LIMITS = {
  subject: { min: 5, max: 140 },
  reason: { min: 20, max: 2000 },
  question: { min: 5, max: 500 },
  questions: 5,
  expectedAnswers: 2000,
  link: 2048,
  links: 3,
  /** Powód odrzucenia i notatka przy decyzji. */
  note: 2000,
} as const;

export interface ExpertRequestDraft {
  subject: string;
  reason: string;
  questions: readonly string[];
  expectedAnswers: string;
  links: readonly string[];
}

export type ExpertRequestFieldError =
  "subject" | "reason" | "question" | "expectedAnswers" | "link" | "linkLength";

/** Klucz to miejsce błędu w formularzu: `subject`, `questions.1`, `links.0`… */
export type ExpertRequestFormErrors = Readonly<Record<string, ExpertRequestFieldError>>;

export interface ExpertRequestContent {
  subject: string;
  reason: string;
  questions: string[];
  expectedAnswers?: string;
  externalLinks: string[];
}

/** Długość jak w Postgresie (`char_length`): emoji liczy się raz, nie dwa razy. */
export function textLength(text: string): number {
  return [...text.trim()].length;
}

function outside(text: string, { min, max }: { min: number; max: number }): boolean {
  const length = textLength(text);
  return length < min || length > max;
}

function linkError(link: string): ExpertRequestFieldError | null {
  if (textLength(link) > EXPERT_REQUEST_LIMITS.link) return "linkLength";
  if (!/^https?:\/\//i.test(link.trim())) return "link";
  return linkHost(link) ? null : "link";
}

/** Host odnośnika do pokazania obok niego; `null` = to nie jest adres http(s). */
export function linkHost(link: string): string | null {
  try {
    const url = new URL(link.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.hostname || null : null;
  } catch {
    return null;
  }
}

export function validateExpertRequest(draft: ExpertRequestDraft): ExpertRequestFormErrors {
  const errors: Record<string, ExpertRequestFieldError> = {};
  if (outside(draft.subject, EXPERT_REQUEST_LIMITS.subject)) errors.subject = "subject";
  if (outside(draft.reason, EXPERT_REQUEST_LIMITS.reason)) errors.reason = "reason";
  draft.questions.forEach((question, index) => {
    if (question.trim() && outside(question, EXPERT_REQUEST_LIMITS.question)) {
      errors[`questions.${index}`] = "question";
    }
  });
  if (textLength(draft.expectedAnswers) > EXPERT_REQUEST_LIMITS.expectedAnswers) {
    errors.expectedAnswers = "expectedAnswers";
  }
  draft.links.forEach((link, index) => {
    const error = link.trim() ? linkError(link) : null;
    if (error) errors[`links.${index}`] = error;
  });
  return errors;
}

/** Treść do wysłania: przycięte napisy i tylko wypełnione pytania oraz linki. */
export function expertRequestContent(draft: ExpertRequestDraft): ExpertRequestContent {
  const filled = (items: readonly string[]) => items.map((item) => item.trim()).filter(Boolean);
  return {
    subject: draft.subject.trim(),
    reason: draft.reason.trim(),
    questions: filled(draft.questions),
    expectedAnswers: draft.expectedAnswers.trim() || undefined,
    externalLinks: filled(draft.links),
  };
}
