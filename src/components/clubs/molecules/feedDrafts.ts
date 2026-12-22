// Szkice pisane w hubie klubu (komentarz wpisu, odpowiedź z karty wątku, wpis
// na ścianę) - poza drzewem Reacta.
//
// DLACZEGO NIE STAN KARTY. Hub podmienia cały strumień na wyniki
// wyszukiwania, szkielet albo komunikat: klik w #tag w komentarzu, chip działu
// na karcie, zmiana porządku albo trybu. Szkic trzymany w `useState` karty
// znikał wtedy bez słowa - razem z rozwiniętą sekcją - choć autor napisał już
// pół zdania. Rejestr modułowy przeżywa odmontowanie karty: po powrocie
// strumienia karta odzyskuje szkic (i sama rozwija rozmowę, w której czeka).
// Panel pisania nad strumieniem zwija się do jednej linii i znika razem
// z hubem przy wejściu w wątek - jego tekst wraca tą samą drogą, a panel
// z czekającym szkicem startuje rozwinięty.
//
// REJESTR JEST ŹRÓDŁEM, karta go tylko pokazuje. Wysyłka kończy się czasem po
// zniknięciu karty, która ją zaczęła - wyczyszczenie szkicu musi wtedy dotrzeć
// do rejestru i do karty otwartej ponownie, inaczej wysłany tekst wraca jako
// szkic gotowy do wysłania drugi raz.
//
// ZAKRES. Pamięć karty przeglądarki, bez `sessionStorage`: szkic ma przetrwać
// przełączenie widoku, nie przeładowanie strony. Na serwerze rejestr się nie
// zapełnia - zapis idzie wyłącznie z obsługi zdarzeń po stronie klienta. Pusty
// szkic znika z rejestru, a rejestr ma sufit, żeby długa sesja nie zbierała
// porzuconych zdań bez końca.
import { useCallback, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";

/** Ile porzuconych szkiców pamiętamy naraz - najstarsze wypadają pierwsze. */
const MAX_DRAFTS = 50;

const drafts = new Map<string, string>();
/** Zamiar autora obok szkicu - patrz `useDraftIntent`. Wypada razem z nim. */
const intents = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Klucz szkicu komentarza pod wpisem ściany. */
export function postDraftKey(postId: string): string {
  return `post:${postId}`;
}

/** Klucz szkicu odpowiedzi z karty wątku. */
export function threadDraftKey(threadId: string): string {
  return `thread:${threadId}`;
}

/**
 * Klucz odpowiedzi pisanej na stronie wątku. Osobny od `threadDraftKey`: strona
 * zna odpowiedź anonimową, a karta strumienia wysłałaby ten sam tekst
 * z nazwiskiem.
 */
export function threadPageDraftKey(threadId: string): string {
  return `page:${threadId}`;
}

/** Klucz zamiaru „komu odpowiadam" - osobny, bo pod kluczem szkicu stoi już podpis. */
export function replyTargetKey(draftKey: string): string {
  return `${draftKey}:to`;
}

/** Klucz szkicu wpisu na ścianę klubu; wątek dostaje własny, osobny szkic. */
export function clubPostDraftKey(clubId: string, threadId: string | null = null): string {
  return threadId === null ? `club:${clubId}` : `club:${clubId}:${threadId}`;
}

export function readFeedDraft(key: string): string {
  return drafts.get(key) ?? "";
}

/** Czy pod kluczem czeka niewysłany tekst (sam biały znak się nie liczy). */
export function hasFeedDraft(key: string): boolean {
  return readFeedDraft(key).trim() !== "";
}

export function writeFeedDraft(key: string, value: string): void {
  drafts.delete(key);
  if (value !== "") drafts.set(key, value);
  // `Map` pamięta kolejność wstawienia - pierwszy klucz to najdawniej pisany.
  while (drafts.size > MAX_DRAFTS) {
    const oldest = drafts.keys().next().value;
    if (oldest === undefined) break;
    drafts.delete(oldest);
    intents.delete(oldest);
    intents.delete(replyTargetKey(oldest));
  }
  listeners.forEach((listener) => listener());
}

/** Sprzątanie między testami - rejestr żyje tyle, co moduł. */
export function clearFeedDrafts(): void {
  drafts.clear();
  intents.clear();
}

/**
 * Szkic jak `useState`, ale z pamięcią poza kartą. Setter działa także po
 * odmontowaniu; wyczyszczenie po wysyłce (`""`) usuwa wpis.
 */
export function useFeedDraft(key: string): [string, Dispatch<SetStateAction<string>>] {
  const value = useSyncExternalStore(
    subscribe,
    () => readFeedDraft(key),
    () => "",
  );
  const setValue = useCallback(
    (next: SetStateAction<string>) =>
      writeFeedDraft(key, typeof next === "function" ? next(readFeedDraft(key)) : next),
    [key],
  );
  return [value, setValue];
}

/**
 * Co zostaje w polu po wysłaniu `sent`. Pole nie jest blokowane w trakcie
 * wysyłki, więc dopisek z tego czasu ma przetrwać - ale bez wysłanej części,
 * która inaczej poszłaby drugi raz.
 */
export function withoutSent(sent: string): (current: string) => string {
  return (current) => (current.startsWith(sent) ? current.slice(sent.length).trimStart() : current);
}

export function readDraftIntent(key: string): string | undefined {
  return intents.get(key);
}

/**
 * Zamiar autora zapamiętany obok szkicu: dział, dla którego powstaje wpis, albo
 * „anonimowo" i adresat przy odpowiedzi. Tekst, który wraca bez niego, poszedłby
 * nie tam, gdzie miał, albo pod nazwiskiem.
 */
export function useDraftIntent(
  key: string,
): [string | undefined, (next: string | undefined) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => readDraftIntent(key),
    () => undefined,
  );
  const setValue = useCallback(
    (next: string | undefined) => {
      if (next === undefined) intents.delete(key);
      else intents.set(key, next);
      listeners.forEach((listener) => listener());
    },
    [key],
  );
  return [value, setValue];
}
