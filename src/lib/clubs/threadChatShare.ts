// Co z wątku klubu wolno wynieść do czatu - reguły bez Reacta i bez i18n.
//
// Treść wiadomości i nazwa kręgu są kopiowane do powiadomień i zostają poza
// kontrolą dostępu klubu, więc tytuł wychodzi tylko z miejsca, do którego
// odbiorca i tak ma wstęp. Wejście celowo nie ma pola na autora, cytat ani
// uczestników: czego funkcja nie dostaje, tego nie da się ujawnić.
import { CLUB_VISIBILITIES, type ClubVisibility } from "./types";

/** Statusy, przy których wątek żyje; ukryty albo w kolejce nie ma czego wysyłać. */
export const SHAREABLE_THREAD_STATUSES = ["open", "resolved", "dormant", "locked"] as const;

export function isThreadShareable(status: string | null): boolean {
  return SHAREABLE_THREAD_STATUSES.some((value) => value === status);
}

const isOpenVisibility = (value: string | null | undefined): boolean =>
  value === "public" || value === "members";

/**
 * Widoczność miejsca, w którym stoi wątek. Decyduje dział, ale tylko w klubie,
 * który sam jest otwarty: baza pozwala na dział „dla zalogowanych” w klubie
 * tajnym, a tam osoba spoza klubu i tak nie otworzy niczego.
 *
 * `null` znaczy „nie wiadomo” (działy w drodze albo dział niewidoczny dla
 * czytelnika) i jest traktowane jak miejsce zamknięte.
 */
export function effectiveThreadVisibility(
  clubVisibility: string | null | undefined,
  groupId: string | null,
  groups: readonly { id: string; visibility: string | null }[] | undefined,
): ClubVisibility | null {
  const raw =
    groupId === null || !isOpenVisibility(clubVisibility)
      ? clubVisibility
      : groups?.find((group) => group.id === groupId)?.visibility;
  return CLUB_VISIBILITIES.find((value) => value === raw) ?? null;
}

export interface ThreadShareInput {
  origin: string;
  clubSlug: string;
  threadSlug: string;
  title: string;
  visibility: ClubVisibility | null;
}

export interface ThreadShare {
  url: string;
  /** Dokładna treść wiadomości. */
  body: string;
  /** Propozycja nazwy kręgu; `null` znaczy „użyj nazwy neutralnej”. */
  circleTitle: string | null;
  /** Miejsce zamknięte albo nieznane: wychodzi sam odnośnik. */
  closed: boolean;
}

const CIRCLE_TITLE_MAX = 80;

/**
 * Niewidoczny łącznik po `@` zostawia tekst bez zmian dla oka, a odbiera mu
 * kształt wzmianki. Bez niego tytuł z `@kimś` wysłałby powiadomienie osobie
 * spoza rozmowy.
 */
function cleanTitle(title: string): string {
  return title.replace(/\s+/g, " ").trim().replace(/@/g, "@\u2060");
}

/** Cięcie po znakach, nie po jednostkach UTF-16 - emotka nie rozpada się na pół. */
function toCircleTitle(title: string): string | null {
  let out = "";
  for (const char of title) {
    if (out.length + char.length > CIRCLE_TITLE_MAX) break;
    out += char;
  }
  // Urwane w pół słowo wygląda w powiadomieniu jak literówka.
  const lastSpace = out.lastIndexOf(" ");
  if (out.length < title.length && title[out.length] !== " " && lastSpace > CIRCLE_TITLE_MAX / 2) {
    out = out.slice(0, lastSpace);
  }
  out = out.trim();
  return out.length < 2 ? null : out;
}

export function buildThreadShare(input: ThreadShareInput): ThreadShare {
  const path = `/club/${encodeURIComponent(input.clubSlug)}/t/${encodeURIComponent(input.threadSlug)}`;
  const url = new URL(path, input.origin).toString();
  const closed = !isOpenVisibility(input.visibility);
  const title = closed ? "" : cleanTitle(input.title);
  return {
    url,
    body: title === "" ? url : `${title}\n${url}`,
    circleTitle: toCircleTitle(title),
    closed,
  };
}
