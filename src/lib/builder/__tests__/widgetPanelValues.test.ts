// Warstwa dostępu do wartości pól panelu właściwości widgetu - wyprowadzona
// z `WidgetProperties.tsx` (1 800 linii), gdzie te reguły siedziały jako
// domknięcia wewnątrz komponentu i dały się przetestować wyłącznie przez render
// całego panelu. Audyt 2026-08-18 wskazał dokładnie ten zabieg jako drogę do
// pokrycia `components/admin/builder/**` (13,6% linii, 166 z 2 077 funkcji).
//
// Testy są wyczerpujące CELOWO: to jedyne miejsce, w którym „auto" znaczy brak
// wartości, „100%" znaczy pełną szerokość (a nie procent), a wpis nieliczbowy
// musi zostać ZIGNOROWANY zamiast zapisać `NaN` do CSS.
import { describe, it, expect } from "vitest";
import {
  widgetWidthMode,
  widgetWidthValue,
  seedWidthForMode,
  type WidgetWidthMode,
} from "../widgetPanelValues";

describe("widgetWidthMode", () => {
  it("`auto` to tryb „do treści”", () => {
    expect(widgetWidthMode("auto")).toBe("wrapped");
  });

  it("`100%` to PEŁNA szerokość, nie procent", () => {
    // Gdyby wpadło w „percent", przełącznik pokazywałby suwak na 100 zamiast
    // zaznaczonego trybu pełnego - i redaktor nie miałby jak wrócić.
    expect(widgetWidthMode("100%")).toBe("full");
  });

  it("inny procent to tryb procentowy", () => {
    expect(widgetWidthMode("50%")).toBe("percent");
    expect(widgetWidthMode("33.5%")).toBe("percent");
    expect(widgetWidthMode("0%")).toBe("percent");
  });

  it("liczba to tryb pikselowy", () => {
    expect(widgetWidthMode(320)).toBe("px");
    expect(widgetWidthMode(0)).toBe("px");
  });

  it("brak wartości i wartość nierozpoznana dają `full` (domyślna szerokość)", () => {
    expect(widgetWidthMode(undefined)).toBe("full");
    expect(widgetWidthMode("szeroko" as never)).toBe("full");
  });
});

describe("widgetWidthValue", () => {
  it("procent czyta liczbę z łańcucha", () => {
    expect(widgetWidthValue("50%", "percent")).toBe(50);
    expect(widgetWidthValue("33.5%", "percent")).toBe(33.5);
  });

  it("procent nieparsowalny spada na 50", () => {
    expect(widgetWidthValue("abc%" as never, "percent")).toBe(50);
  });

  it("procent równy 0 spada na 50 (`||`, nie `??`)", () => {
    // Utrwalone świadomie: 0% to szerokość niewidoczna, więc panel pokazuje
    // wartość użyteczną zamiast zera.
    expect(widgetWidthValue("0%", "percent")).toBe(50);
  });

  it("piksele czytają liczbę, a śmieć spada na 320", () => {
    expect(widgetWidthValue(480, "px")).toBe(480);
    expect(widgetWidthValue("abc" as never, "px")).toBe(320);
    expect(widgetWidthValue(0, "px")).toBe(320);
  });

  it("tryb pełny to zawsze 100, niezależnie od zapisu", () => {
    expect(widgetWidthValue(undefined, "full")).toBe(100);
    expect(widgetWidthValue("100%", "full")).toBe(100);
  });

  it("tryb „do treści” nie ma liczby", () => {
    expect(widgetWidthValue("auto", "wrapped")).toBe(0);
  });
});

describe("seedWidthForMode", () => {
  it("każdy tryb ma wartość startową", () => {
    expect(seedWidthForMode("full")).toBe("100%");
    expect(seedWidthForMode("percent")).toBe("50%");
    expect(seedWidthForMode("px")).toBe(320);
    expect(seedWidthForMode("wrapped")).toBe("auto");
  });

  it("wartość startowa wraca do TEGO SAMEGO trybu (pętla domknięta)", () => {
    // Gdyby seed dla „percent" był `100%`, przełącznik natychmiast skakałby
    // na „full" - klik w tryb procentowy byłby nieklikalny.
    const modes: WidgetWidthMode[] = ["full", "percent", "px", "wrapped"];
    for (const mode of modes) {
      expect(widgetWidthMode(seedWidthForMode(mode))).toBe(mode);
    }
  });
});
