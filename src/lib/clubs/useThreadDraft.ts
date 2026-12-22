// Autozapis szkicu tematu w localStorage.
//
// BLAD, KTORY TO NAPRAWIA. Kompozytor przyjmuje do 20 000 znakow i stoi na
// WLASNEJ trasie, wiec traci sie go tak samo latwo jak kazda inna strone:
// omylkowe "wstecz", klikniety odnosnik w naglowku, odswiezenie po utracie
// sieci, zamkniecie karty na telefonie przy przelaczaniu aplikacji. Do tej pory
// kazde z tych zdarzen kasowalo cala prace bez sladu - a to jest powierzchnia,
// na ktorej ludzie pisza najdluzsze teksty w calym serwisie.
//
// DLACZEGO localStorage, A NIE BAZA. Szkic nie jest tresc do wspoldzielenia:
// nie ma go czytac nikt inny, nie ma go widziec moderacja, nie ma go byc
// w eksporcie RODO jako "wypowiedz". Tabela szkicow oznaczalaby nowy byt
// z wlasnym cyklem zycia, RLS i sprzataniem - koszt nieproporcjonalny do
// problemu "nie zgub tego, co wpisano w formularz".
//
// KLUCZ JEST PER KLUB, nie globalny: dwa kluby to dwa rozne rozpoczete teksty,
// a wspolny klucz kazalby jednemu nadpisac drugi. Nie jest za to per GRUPA -
// zmiana dzialu w trakcie pisania jest normalnym ruchem i nie moze gubic tresci.
//
// KLUCZ JEST TEZ PER OSOBA. `localStorage` przezywa wylogowanie, wiec na wspolnym
// komputerze kolejny czlonek klubu dostawal cudzy, niewyslany tekst - byc moze
// pisany jako anonimowy. Dawny klucz bez osoby jest kasowany, nie przejmowany:
// nie wiadomo, czyj to tekst.
//
// SZKIC WYGASA. Tydzien to gorna granica sensownego "wroce do tego" - starszy
// wpis czesciej dezorientuje ("skad to sie tu wzielo?"), niz pomaga. Wygasly
// szkic jest kasowany przy odczycie, nie przez osobny job.
import { useCallback, useEffect, useRef, useState } from "react";

const PREFIX = "nes.club.threadDraft.";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Zapisujemy po ciszy w pisaniu, nie po kazdym znaku. */
const DEBOUNCE_MS = 600;

export interface ThreadDraft {
  title: string;
  body: string;
  savedAt: number;
  /** Szkic, o który pasek wznowienia jeszcze pyta - czeka, aż autor zdecyduje. */
  older?: ThreadDraft;
}

/** `null`, dopoki nie wiadomo, czyj to szkic albo ktorego klubu. */
function keyFor(userId: string | undefined, clubId: string | undefined): string | null {
  return userId === undefined || clubId === undefined ? null : `${PREFIX}${userId}.${clubId}`;
}

function parseDraft(value: unknown): ThreadDraft | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const title = "title" in value && typeof value.title === "string" ? value.title : "";
  const body = "body" in value && typeof value.body === "string" ? value.body : "";
  const savedAt = "savedAt" in value && typeof value.savedAt === "number" ? value.savedAt : 0;
  const older = ("older" in value ? parseDraft(value.older) : null) ?? undefined;
  if (title.trim() === "" && body.trim() === "") return older ?? null;
  if (savedAt <= 0 || Date.now() - savedAt > MAX_AGE_MS) return null;
  return { title, body, savedAt, older };
}

/**
 * Odczyt jest defensywny na trzy sposoby: brak `localStorage` (SSR, tryb
 * prywatny w starszych przegladarkach), nieparsowalna zawartosc (recznie
 * zmieniony wpis, kolizja z inna wersja formatu) i wpis przeterminowany.
 * Kazdy z nich konczy sie `null`, a nie wyjatkiem w renderze.
 */
function readDraft(key: string): ThreadDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    const draft = parseDraft(JSON.parse(raw));
    if (draft === null) window.localStorage.removeItem(key);
    return draft;
  } catch {
    return null;
  }
}

export interface ThreadDraftHandle {
  /** Szkic zastany przy wejsciu na formularz (`null` = nie bylo czego wznawiac). */
  restored: ThreadDraft | null;
  /** Znacznik ostatniego zapisu - interfejs pokazuje "zapisano o ...". */
  savedAt: number | null;
  /**
   * Wznowienie: oddaje szkic do wpisania w pola. Tekst, ktory juz w nich stoi,
   * zajmuje jego miejsce w pasku - klikniecie niczego nie kasuje.
   */
  resume: () => ThreadDraft | null;
  /** Odrzucenie szkicu: znika z pamieci, a pasek pyta o starszy (jesli jest). */
  discard: () => void;
  /** Publikacja sie udala. Zostaje tylko szkic, o ktory pasek nadal pyta. */
  clear: () => void;
}

/**
 * Zapisuje `{title, body}` po `DEBOUNCE_MS` ciszy i zwraca szkic zastany przy
 * MONTOWANIU (odczytany raz, w inicjalizatorze `useState`) - odczyt przy kazdym
 * renderze nadpisywalby to, co uzytkownik wlasnie pisze.
 */
export function useThreadDraft(
  userId: string | undefined,
  clubId: string | undefined,
  title: string,
  body: string,
): ThreadDraftHandle {
  const key = keyFor(userId, clubId);
  const [restored, setRestored] = useState<ThreadDraft | null>(() =>
    key === null ? null : readDraft(key),
  );
  const [savedAt, setSavedAt] = useState<number | null>(null);
  // `cleared` przezywa zmiany propsow: po udanej publikacji efekt nie moze
  // zapisac szkicu z pol, ktore dopiero za chwile wyczysci nawigacja.
  const cleared = useRef(false);
  // Czy TEN formularz nadpisal juz wpis, o ktory pyta pasek wznowienia.
  const overwrotePending = useRef(false);

  // Osoba i klub rozwiazuja sie asynchronicznie (sesja, slug, karta), wiec
  // szkic czasem trzeba doczytac PO pierwszym renderze - ale tylko raz.
  const bootstrapped = useRef(false);
  useEffect(() => {
    if (key === null || bootstrapped.current) return;
    bootstrapped.current = true;
    setRestored(readDraft(key));
    try {
      window.localStorage.removeItem(`${PREFIX}${clubId}`);
    } catch {
      // jw.
    }
  }, [key, clubId]);

  useEffect(() => {
    if (key === null || cleared.current) return;
    if (typeof window === "undefined") return;
    const empty = title.trim() === "" && body.trim() === "";
    // Pasek wznowienia czeka na decyzje: pusty formularz znaczy wtedy "jeszcze
    // nie wybral", a nie "skasowal". Usuniecie wpisu gubilo szkic kazdemu, kto
    // wszedl na strone i wyszedl bez klikniecia. Kasuje dopiero `discard()`.
    if (empty && restored !== null && !overwrotePending.current) return;
    const timer = window.setTimeout(() => {
      // Sprawdzenie MUSI być też tutaj, nie tylko przy planowaniu. `clear()`
      // po udanej publikacji przychodzi typowo w środku odliczania - timer
      // zaplanowany, gdy flaga była jeszcze fałszywa, i tak by wystrzelił
      // i zapisał tekst, który przed chwilą trafił do bazy.
      if (cleared.current) return;
      try {
        if (empty) {
          if (restored === null) window.localStorage.removeItem(key);
          // Autor wycofal sie z nowego tekstu, a pasek nadal proponuje stary:
          // w pamieci ma zostac ten proponowany, nie ten wymazany.
          else window.localStorage.setItem(key, JSON.stringify(restored));
          overwrotePending.current = false;
          setSavedAt(null);
          return;
        }
        const stamp = Date.now();
        // Autor pominal pasek i pisze: stary szkic jedzie dalej obok nowego.
        window.localStorage.setItem(
          key,
          JSON.stringify({ title, body, savedAt: stamp, older: restored ?? undefined }),
        );
        overwrotePending.current = restored !== null;
        setSavedAt(stamp);
      } catch {
        // Brak miejsca albo zablokowany magazyn - autozapis jest wygoda,
        // nie kontraktem; cisza jest tu lepsza niz komunikat o bledzie
        // przy KAZDYM nacisnieciu klawisza.
      }
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [key, title, body, restored]);

  /** Pasek pyta dalej o `next` (albo znika), a pamiec mowi to samo co pasek. */
  const propose = useCallback(
    (next: ThreadDraft | undefined) => {
      try {
        if (key !== null) window.localStorage.removeItem(key);
        if (key !== null && next !== undefined) {
          window.localStorage.setItem(key, JSON.stringify(next));
        }
      } catch {
        // jw.
      }
      overwrotePending.current = false;
      setRestored(next ?? null);
      setSavedAt(null);
    },
    [key],
  );

  const discard = useCallback(() => propose(restored?.older), [propose, restored]);

  const resume = useCallback(() => {
    if (restored === null) return null;
    const { older } = restored;
    const typed = title.trim() !== "" || body.trim() !== "";
    propose(typed ? { title, body, savedAt: Date.now(), older } : older);
    return restored;
  }, [propose, restored, title, body]);

  const clear = useCallback(() => {
    cleared.current = true;
    propose(restored ?? undefined);
  }, [propose, restored]);

  return { restored, savedAt, resume, discard, clear };
}
