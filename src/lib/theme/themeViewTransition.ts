// SPÓJNA ZMIANA MOTYWU: JEDNO PRZENIKANIE CAŁEGO EKRANU.
//
// DLACZEGO NIE PRZEJŚCIE KOLORÓW W CSS. Poprzednio klasa na `<html>` włączała
// `transition` kolorów na każdym elemencie. Strona zmieniała się jednak
// KAWAŁKAMI: elementy z własnym `transition` (hover, widżety) szły swoim
// tempem, gradienty, obrazy i logo nie przechodzą w ogóle, a konsumenci
// `useTheme` (dwuźródłowe logo, ikony, widżety) dostawali motyw w React
// `startTransition`, czyli klatkę lub kilka PÓŹNIEJ niż CSS.
//
// ROZWIĄZANIE: View Transitions API. Przeglądarka zamraża ekran (migawka
// starego motywu), my nakładamy motyw i CZEKAMY, aż każdy zamontowany
// konsument `useTheme` zatwierdzi nowy motyw (`ThemeCommitTracker`), a dopiero
// wtedy cały nowy ekran przenika się ze starym JEDNĄ animacją. Na czas zmiany
// klasa `THEME_SWITCH_CLASS` zdejmuje nazwy migawek (nagłówek, stopka, doki,
// okładki), więc żadna część strony nie animuje się osobno - jest jedna
// migawka korzenia.
//
// Bez API (stare przeglądarki), przy ograniczonym ruchu albo w ukrytej karcie
// motyw zmienia się natychmiast - też naraz, tylko bez przenikania.

import type { Theme } from "./themeChoice";

/** Klasa na `<html>` na czas przenikania motywu (gasi nazwane migawki). */
export const THEME_SWITCH_CLASS = "theme-switching";

/**
 * Górna granica czekania na konsumentów. Ekran stoi wtedy na migawce starego
 * motywu, więc dłuższe czekanie byłoby odczuwalne jako opóźnienie kliknięcia;
 * zawieszony widżet nie może trzymać całej zmiany.
 */
export const THEME_SETTLE_TIMEOUT_MS = 250;

/**
 * Rejestr motywu WYRENDEROWANEGO przez każdego zamontowanego konsumenta.
 * `waitFor` rozstrzyga się, gdy wszyscy pokazują motyw docelowy (albo po
 * limicie czasu) - to jest moment, w którym nowa migawka jest kompletna.
 */
export interface ThemeCommitTracker {
  report(id: symbol, rendered: Theme): void;
  release(id: symbol): void;
  waitFor(target: Theme, timeoutMs: number): Promise<void>;
}

export function createThemeCommitTracker(): ThemeCommitTracker {
  const rendered = new Map<symbol, Theme>();
  let waiters: Array<{ target: Theme; done: () => void }> = [];

  const settled = (target: Theme): boolean => {
    for (const value of rendered.values()) if (value !== target) return false;
    return true;
  };
  const flush = () => {
    if (waiters.length === 0) return;
    const still: typeof waiters = [];
    for (const w of waiters) {
      if (settled(w.target)) w.done();
      else still.push(w);
    }
    waiters = still;
  };

  return {
    report(id, theme) {
      rendered.set(id, theme);
      flush();
    },
    release(id) {
      rendered.delete(id);
      flush();
    },
    waitFor(target, timeoutMs) {
      if (settled(target)) return Promise.resolve();
      return new Promise<void>((resolve) => {
        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          waiters = waiters.filter((w) => w.done !== done);
          done();
        }, timeoutMs);
        waiters.push({ target, done });
      });
    },
  };
}

interface ViewTransitionHandle {
  finished: Promise<unknown>;
}
type StartViewTransition = (update: () => Promise<void> | void) => ViewTransitionHandle;

/** Najnowsza zmiana per dokument - starsza nie może zdjąć klasy nowszej. */
const latest = new WeakMap<Document, symbol>();

/**
 * Zmiana motywu jako JEDNA spójna klatka. `update` nakłada motyw i zwraca
 * obietnicę „wszystko już w nowym motywie"; przy przenikaniu przeglądarka
 * trzyma stary ekran, dopóki ta obietnica się nie rozstrzygnie.
 */
export function switchThemeCoherently(doc: Document, update: () => Promise<void> | void): void {
  const view = doc.defaultView;
  const start = (doc as Document & { startViewTransition?: StartViewTransition })
    .startViewTransition;
  const reduce =
    !view ||
    typeof view.matchMedia !== "function" ||
    view.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (typeof start !== "function" || reduce || doc.visibilityState === "hidden") {
    void update();
    return;
  }

  const root = doc.documentElement;
  const token = Symbol("theme-switch");
  latest.set(doc, token);
  // Klasa PRZED startem: migawka starego ekranu ma już być bez nazw.
  root.classList.add(THEME_SWITCH_CLASS);
  const cleanup = () => {
    if (latest.get(doc) === token) root.classList.remove(THEME_SWITCH_CLASS);
  };

  let handle: ViewTransitionHandle;
  try {
    handle = start.call(doc, update);
  } catch {
    cleanup();
    void update();
    return;
  }
  handle.finished.then(cleanup, cleanup);
}
