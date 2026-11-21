// SPÓJNA ZMIANA MOTYWU: jedno przenikanie całego ekranu (View Transitions).
//
// CO TU JEST SPRAWDZANE:
//   * `switchThemeCoherently` używa przenikania, gdy przeglądarka je ma,
//     zakłada klasę gaszącą nazwane migawki PRZED startem i zdejmuje ją po
//     końcu - a starsza zmiana nie zdejmuje klasy nowszej;
//   * bez API i przy ograniczonym ruchu motyw zmienia się natychmiast;
//   * `ThemeCommitTracker` czeka, aż WSZYSCY konsumenci pokażą nowy motyw
//     (inaczej logo/ikony dochodziłyby po przenikaniu), z limitem czasu;
//   * `applyTheme` nie zakłada już klasy przejścia kolorów, a arkusz gasi
//     nazwy migawek na czas zmiany (jedna migawka korzenia = wszystko naraz).
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyTheme } from "../themeChoice";
import {
  createThemeCommitTracker,
  switchThemeCoherently,
  THEME_SWITCH_CLASS,
} from "../themeViewTransition";

function matchMedia(reduce: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? reduce : false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

type Update = () => Promise<void> | void;
interface FakeTransition {
  update: Update;
  finish: () => void;
}

/** Atrapa `startViewTransition`, która pozwala ręcznie zakończyć przejście. */
function installViewTransitions(): FakeTransition[] {
  const started: FakeTransition[] = [];
  Object.defineProperty(document, "startViewTransition", {
    configurable: true,
    value: (update: Update) => {
      let finish = () => {};
      const finished = new Promise<void>((resolve) => {
        finish = resolve;
      });
      started.push({ update, finish });
      return { finished };
    },
  });
  return started;
}

function removeViewTransitions(): void {
  Reflect.deleteProperty(document, "startViewTransition");
}

const root = () => document.documentElement;

beforeEach(() => {
  root().classList.remove("dark", THEME_SWITCH_CLASS);
  matchMedia(false);
});

afterEach(() => {
  removeViewTransitions();
  vi.useRealTimers();
  root().classList.remove("dark", THEME_SWITCH_CLASS);
});

describe("switchThemeCoherently", () => {
  it("startuje jedno przenikanie z klasą założoną przed startem i zdjętą po końcu", async () => {
    const started = installViewTransitions();
    const update = vi.fn();
    switchThemeCoherently(document, update);

    expect(started).toHaveLength(1);
    expect(root().classList.contains(THEME_SWITCH_CLASS)).toBe(true);
    // Aktualizację woła przeglądarka (po migawce starego ekranu), nie my.
    expect(update).not.toHaveBeenCalled();

    started[0]?.finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(root().classList.contains(THEME_SWITCH_CLASS)).toBe(false);
  });

  it("koniec starszego przejścia nie zdejmuje klasy nowszego", async () => {
    const started = installViewTransitions();
    switchThemeCoherently(document, () => {});
    switchThemeCoherently(document, () => {});

    started[0]?.finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(root().classList.contains(THEME_SWITCH_CLASS)).toBe(true);

    started[1]?.finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(root().classList.contains(THEME_SWITCH_CLASS)).toBe(false);
  });

  it("bez View Transitions zmienia motyw od razu, bez klasy", () => {
    const update = vi.fn();
    switchThemeCoherently(document, update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(root().classList.contains(THEME_SWITCH_CLASS)).toBe(false);
  });

  it("ograniczony ruch pomija przenikanie", () => {
    const started = installViewTransitions();
    matchMedia(true);
    const update = vi.fn();
    switchThemeCoherently(document, update);
    expect(started).toHaveLength(0);
    expect(update).toHaveBeenCalledTimes(1);
  });
});

describe("ThemeCommitTracker", () => {
  it("rozstrzyga się dopiero, gdy wszyscy konsumenci pokażą nowy motyw", async () => {
    const tracker = createThemeCommitTracker();
    const logo = Symbol("logo");
    const ikona = Symbol("ikona");
    tracker.report(logo, "light");
    tracker.report(ikona, "light");

    let done = false;
    void tracker.waitFor("dark", 10_000).then(() => {
      done = true;
    });

    tracker.report(logo, "dark");
    await Promise.resolve();
    expect(done).toBe(false);

    tracker.report(ikona, "dark");
    await Promise.resolve();
    expect(done).toBe(true);
  });

  it("odmontowany konsument nie blokuje zmiany", async () => {
    const tracker = createThemeCommitTracker();
    const widget = Symbol("widget");
    tracker.report(widget, "light");
    let done = false;
    void tracker.waitFor("dark", 10_000).then(() => {
      done = true;
    });
    tracker.release(widget);
    await Promise.resolve();
    expect(done).toBe(true);
  });

  it("zawieszony konsument nie trzyma ekranu dłużej niż limit", async () => {
    vi.useFakeTimers();
    const tracker = createThemeCommitTracker();
    tracker.report(Symbol("zawieszony"), "light");
    let done = false;
    void tracker.waitFor("dark", 250).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(249);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });
});

describe("brak przejścia kolorów po kawałku", () => {
  it("applyTheme nie zakłada już żadnej klasy przejścia", () => {
    applyTheme("dark", "dark", root());
    expect(root().classList.contains("theme-animating")).toBe(false);
    expect(root().classList.contains(THEME_SWITCH_CLASS)).toBe(false);
  });

  it("arkusz gasi nazwane migawki na czas zmiany i nie ma przejścia kolorów", () => {
    const arkusz = readFileSync("src/styles.css", "utf8");
    expect(arkusz).not.toContain(".theme-animating");
    expect(arkusz).toMatch(
      /\.theme-switching \*,[\s\S]*?view-transition-name:\s*none !important/,
    );
    expect(arkusz).toContain(".theme-switching::view-transition-new(root)");
  });
});
