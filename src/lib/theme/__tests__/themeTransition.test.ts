// PŁYNNE PRZEJŚCIE MOTYMU: klasa `theme-animating` na `<html>`.
//
// CO TU JEST SPRAWDZANE. `applyTheme` ma zakładać klasę przejścia kolorów
// WYŁĄCZNIE przy realnej zmianie motywu i zdejmować ją po czasie przejścia:
//   * zmiana light -> dark zakłada klasę i zdejmuje ją po 320 ms,
//   * ponowne nałożenie TEGO SAMEGO motywu (przyjęcie zapisanego wyboru po
//     montażu, gdy skrypt anty-FOUC już ustawił klasę) NIE animuje,
//   * systemowa prośba o ograniczony ruch wyłącza animację całkowicie,
//   * arkusz ma regułę `.theme-animating` z przejściem kolorów (bez niej
//     klasa byłaby martwa i przełączenie znów skakałoby).
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyTheme, THEME_TRANSITION_CLASS } from "../themeChoice";

/** Odpowiedź `matchMedia`; `reduce` steruje zapytaniem o ograniczony ruch. */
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

beforeEach(() => {
  vi.useFakeTimers();
  document.documentElement.classList.remove("dark", THEME_TRANSITION_CLASS);
  matchMedia(false);
});

afterEach(() => {
  vi.useRealTimers();
  document.documentElement.classList.remove("dark", THEME_TRANSITION_CLASS);
});

describe("klasa przejścia motywu", () => {
  it("realna zmiana zakłada klasę i zdejmuje ją po czasie przejścia", () => {
    applyTheme("dark", "dark", document.documentElement);
    expect(document.documentElement.classList.contains(THEME_TRANSITION_CLASS)).toBe(true);

    vi.advanceTimersByTime(400);
    expect(document.documentElement.classList.contains(THEME_TRANSITION_CLASS)).toBe(false);
  });

  it("ponowne nałożenie TEGO SAMEGO motywu nie animuje", () => {
    // Ścieżka montażu: skrypt anty-FOUC już ustawił `.dark`, provider
    // przyjmuje zapisany wybór - bez klasy przejścia nic nie miga.
    document.documentElement.classList.add("dark");
    applyTheme("dark", "dark", document.documentElement);
    expect(document.documentElement.classList.contains(THEME_TRANSITION_CLASS)).toBe(false);
  });

  it("systemowa prośba o ograniczony ruch wyłącza animację", () => {
    matchMedia(true);
    applyTheme("dark", "dark", document.documentElement);
    expect(document.documentElement.classList.contains(THEME_TRANSITION_CLASS)).toBe(false);
  });
});

describe("reguła przejścia w arkuszu", () => {
  const arkusz = readFileSync("src/styles.css", "utf8");

  it("arkusz ma `.theme-animating` z przejściem kolorów, nie geometrii", () => {
    expect(arkusz).toContain(`.${THEME_TRANSITION_CLASS}`);
    expect(arkusz).toMatch(/\.theme-animating[\s\S]*?background-color/);
    // Przejście nie może objąć geometrii - elementy nie mogą „płynąć".
    expect(arkusz).not.toMatch(/\.theme-animating[\s\S]*?transition-property:\s*all/);
  });
});
