import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COALESCE_MS, useHistory } from "../useHistory";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const mount = () => renderHook(() => useHistory("")).result;

describe("useHistory - zlewanie zmian w jeden krok", () => {
  it("seria zmian w jednym polu to jeden krok, a po przerwie zaczyna się następny", () => {
    const history = mount();
    const type = (text: string) =>
      act(() => history.current.set(text, { coalesceKey: "treść", label: "Pisanie" }));
    type("a");
    vi.advanceTimersByTime(COALESCE_MS);
    type("ab");
    vi.advanceTimersByTime(COALESCE_MS + 1);
    type("ab c");
    act(() => history.current.undo());
    expect(history.current.state).toBe("ab");
    expect(history.current.nextLabel).toBe("Pisanie");
    act(() => history.current.undo());
    expect(history.current.state).toBe("");
    expect(history.current.canUndo).toBe(false);
  });

  it("zmiana w innym polu i zmiana po cofnięciu to osobne kroki", () => {
    const history = mount();
    act(() => history.current.set("tytuł", { coalesceKey: "tytuł" }));
    act(() => history.current.set("treść", { coalesceKey: "treść" }));
    act(() => history.current.undo());
    expect(history.current.state).toBe("tytuł");
    act(() => history.current.set("inna treść", { coalesceKey: "treść" }));
    expect(history.current.canRedo).toBe(false);
    act(() => history.current.undo());
    expect(history.current.state).toBe("tytuł");
  });
});
