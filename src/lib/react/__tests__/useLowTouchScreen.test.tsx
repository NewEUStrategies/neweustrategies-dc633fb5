// Progi telefonu trzymanego poziomo: kiedy czat przechodzi na niski układ.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { stubTouchScreen } from "@/test/lowTouchScreen";
import { LANDSCAPE_KEYBOARD, LANDSCAPE_PHONE, useLowTouchScreen } from "../useLowTouchScreen";

const read = () =>
  renderHook(() => [useLowTouchScreen(LANDSCAPE_PHONE), useLowTouchScreen(LANDSCAPE_KEYBOARD)]);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useLowTouchScreen", () => {
  it.each([
    ["telefon poziomo", 844, 390, [true, false]],
    ["telefon poziomo z klawiaturą", 844, 200, [true, true]],
    ["telefon pionowo", 390, 664, [false, false]],
    // Niski, ale wąski: układ nie może przeskoczyć przy fokusie w polu.
    ["telefon pionowo z klawiaturą", 390, 340, [false, false]],
    ["tablet", 1024, 768, [false, false]],
  ])("%s", (_name, width, height, expected) => {
    stubTouchScreen(width, height);
    expect(read().result.current).toEqual(expected);
  });

  it("idzie za klawiaturą", () => {
    const screen = stubTouchScreen(844, 390);
    const { result } = read();
    screen.resize(844, 200);
    expect(result.current).toEqual([true, true]);
    screen.resize(844, 390);
    expect(result.current).toEqual([true, false]);
  });

  it("bez `matchMedia` zostaje zwykły układ", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(read().result.current).toEqual([false, false]);
  });
});
