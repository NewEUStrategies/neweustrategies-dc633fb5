import { useEffect, useState } from "react";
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

describe("useHistory - zmiany w jednym zdarzeniu", () => {
  it("budują jedna na drugiej, a każda jest osobnym krokiem", () => {
    const history = mount();
    act(() => {
      history.current.set((text) => `${text}a`);
      history.current.set((text) => `${text}b`);
    });
    expect(history.current.state).toBe("ab");
    act(() => history.current.undo());
    expect(history.current.state).toBe("a");
    act(() => {
      history.current.undo();
      history.current.redo();
      history.current.redo();
    });
    expect(history.current.state).toBe("ab");
  });

  it("rodzic dowiaduje się o zmianie w zdarzeniu, a nie w trakcie renderowania", () => {
    const seen: string[] = [];
    let rendering = false;
    const { result } = renderHook(() => {
      rendering = true;
      const [, setSelection] = useState(0);
      const history = useHistory("", {
        onChange: (text) => seen.push(`${text}${rendering ? " w renderze" : ""}`),
      });
      useEffect(() => {
        rendering = false;
      });
      return { history, setSelection };
    });
    act(() => {
      // Zaznaczenie zmienione w tym samym geście odracza stan do renderu.
      result.current.setSelection(1);
      result.current.history.set("raz");
    });
    act(() => {
      result.current.setSelection(2);
      result.current.history.undo();
    });
    act(() => {
      result.current.setSelection(3);
      result.current.history.redo();
    });
    expect(seen).toEqual(["raz", "", "raz"]);
  });
});

it("nowa wartość z zewnątrz zastępuje stan bez kroku cofania", () => {
  const { result, rerender } = renderHook(
    ({ value }) => useHistory(value, { syncExternal: true }),
    { initialProps: { value: "pierwsza" } },
  );
  act(() => result.current.set("zmiana"));
  rerender({ value: "z serwera" });
  expect(result.current.state).toBe("z serwera");
  act(() => result.current.undo());
  expect(result.current.state).toBe("pierwsza");
});
