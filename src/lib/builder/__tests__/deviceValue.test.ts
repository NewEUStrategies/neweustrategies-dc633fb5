// Jedna reguła wartości na urządzeniu dla strony, kanwy i panelu opcji.
import { describe, expect, it } from "vitest";
import { columnSpan, ownOnDevice, rowShares, setOnDevice, valueOnDevice } from "../deviceValue";
import type { Device } from "../types";

const DEVICES: readonly Device[] = ["desktop", "tablet", "mobile"];

describe("valueOnDevice", () => {
  it("mniejszy ekran bez własnej wartości bierze ją z komputera", () => {
    const stored = { desktop: "80%", tablet: "50%" };
    expect(DEVICES.map((device) => valueOnDevice(stored, device))).toEqual(["80%", "50%", "80%"]);
  });

  it("wartość telefonu i tabletu nie zmienia komputera", () => {
    expect(valueOnDevice({ mobile: 200 }, "desktop")).toBeUndefined();
    expect(valueOnDevice({ tablet: 300 }, "desktop")).toBeUndefined();
    expect(valueOnDevice({ tablet: 300 }, "mobile")).toBeUndefined();
  });

  it("dawny zapis jednej wartości obowiązuje wszędzie", () => {
    expect(DEVICES.map((device) => valueOnDevice(320, device))).toEqual([320, 320, 320]);
  });

  it("brak zapisu i `null` z bazy znaczą brak wartości", () => {
    expect(valueOnDevice(undefined, "mobile")).toBeUndefined();
    expect(valueOnDevice(null as never, "mobile")).toBeUndefined();
    expect(valueOnDevice({ desktop: 400, mobile: null as never }, "mobile")).toBe(400);
  });
});

describe("ownOnDevice", () => {
  it("odróżnia własną wartość od odziedziczonej", () => {
    expect(ownOnDevice({ desktop: 400 }, "tablet")).toBeUndefined();
    expect(ownOnDevice({ desktop: 400, tablet: 300 }, "tablet")).toBe(300);
    expect(ownOnDevice(320, "desktop")).toBe(320);
    expect(ownOnDevice(320, "mobile")).toBeUndefined();
  });
});

describe("setOnDevice", () => {
  it("zmienia jedno urządzenie i nie rusza zapisu wejściowego", () => {
    const stored = { desktop: 400, tablet: 300 };
    expect(setOnDevice(stored, "mobile", 200)).toEqual({ desktop: 400, tablet: 300, mobile: 200 });
    expect(stored).toEqual({ desktop: 400, tablet: 300 });
  });

  it("dawna wspólna wartość zostaje na komputerze, gdy telefon dostaje własną", () => {
    expect(setOnDevice(320, "mobile", 200)).toEqual({ desktop: 320, mobile: 200 });
    expect(setOnDevice(320, "desktop", 500)).toEqual({ desktop: 500 });
  });

  it("brak wartości usuwa własną, a pusty zapis znika z dokumentu", () => {
    expect(setOnDevice({ desktop: 400, mobile: 200 }, "mobile", undefined)).toEqual({
      desktop: 400,
    });
    expect(setOnDevice({ mobile: 200 }, "mobile", undefined)).toBeUndefined();
    expect(setOnDevice(undefined, "desktop", undefined)).toBeUndefined();
  });

  it("odczyt zwraca to, co zapis wpisał", () => {
    for (const device of DEVICES) {
      expect(valueOnDevice(setOnDevice({ desktop: "10%" }, device, "50%"), device)).toBe("50%");
    }
  });
});

describe("columnSpan", () => {
  it("na telefonie kolumna zajmuje cały wiersz niezależnie od zapisu", () => {
    expect(columnSpan({ desktop: 6, mobile: 4 }, "mobile")).toBe(12);
  });

  it("tablet dziedziczy po komputerze, a brak zapisu daje wartość domyślną", () => {
    expect(columnSpan({ desktop: 6 }, "tablet")).toBe(6);
    expect(columnSpan({ desktop: 6, tablet: 12 }, "tablet")).toBe(12);
    expect(columnSpan(undefined, "desktop")).toBe(12);
    expect(columnSpan({}, "desktop", 6)).toBe(6);
  });
});

describe("rowShares", () => {
  it.each([
    ["cztery powielone kolumny na cały wiersz", [12, 12, 12, 12], [1, 1, 1, 1]],
    ["dwie trzecie i jedna trzecia", [8, 4], [2, 1]],
    ["bez wspólnego dzielnika", [5, 7], [5, 7]],
    ["zapis ułamkowy zostaje bez zmian", [4.5, 7.5], [4.5, 7.5]],
    ["pusta sekcja", [], []],
  ])("%s", (_label, spans, shares) => {
    expect(rowShares(spans)).toEqual(shares);
  });
});
