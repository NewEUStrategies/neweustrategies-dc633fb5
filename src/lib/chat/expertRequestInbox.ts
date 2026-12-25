// Czyste reguły skrzynki zapytań: kolejność i to, co z treści wolno pokazać.
import { linkHost } from "./expertRequestForm";
import type { ExpertRequestBox, ExpertRequestRow } from "./useExpertRequests";

/** Odebrane: najpierw czekające na decyzję, potem od najnowszych. Wysłane: od najnowszych. */
export function sortExpertRequests(
  rows: readonly ExpertRequestRow[],
  box: ExpertRequestBox,
): ExpertRequestRow[] {
  const waiting = (row: ExpertRequestRow) =>
    box === "received" && row.status === "pending" ? 0 : 1;
  return [...rows].sort(
    (a, b) => waiting(a) - waiting(b) || b.created_at.localeCompare(a.created_at),
  );
}

export function filledQuestions(row: Pick<ExpertRequestRow, "questions">): string[] {
  return row.questions.map((question) => question.trim()).filter(Boolean);
}

export interface ExpertRequestLink {
  href: string;
  /** Host na widoku, żeby było wiadomo, dokąd prowadzi link od nieznajomej osoby. */
  host: string;
}

/** Tylko adresy http(s) - inny schemat nie ma prawa trafić do `href`. */
export function safeLinks(row: Pick<ExpertRequestRow, "external_links">): ExpertRequestLink[] {
  return row.external_links.flatMap((href) => {
    const host = linkHost(href);
    return host ? [{ href: href.trim(), host }] : [];
  });
}

/** Tyle znaków uzasadnienia mieści się w dwóch wierszach zwiniętej karty na telefonie. */
const COLLAPSED_REASON = 90;

/** Czy rozwinięcie karty cokolwiek doda. */
export function hasMoreToShow(row: ExpertRequestRow): boolean {
  return (
    row.reason.length > COLLAPSED_REASON ||
    row.reason.includes("\n") ||
    !!row.expected_answers ||
    filledQuestions(row).length > 0 ||
    safeLinks(row).length > 0
  );
}
