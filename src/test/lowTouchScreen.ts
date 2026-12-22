// Ekran dotykowy o podanym rozmiarze dla testów: happy-dom nie zna urządzenia
// wskazującego, więc `matchMedia` liczy tylko te cechy, o które pytają zapytania.
import { act } from "@testing-library/react";
import { vi } from "vitest";

export function stubTouchScreen(width: number, height: number) {
  let size = { width, height };
  const listeners = new Map<(event: { matches: boolean }) => void, string>();
  const matches = (query: string) =>
    query.split(" and ").every((part) => {
      const [name, value = ""] = part.replace(/[()]/g, "").split(": ");
      const px = Number.parseFloat(value);
      if (name === "min-width") return size.width >= px;
      if (name === "max-width") return size.width <= px;
      if (name === "max-height") return size.height <= px;
      return name === "pointer" && value === "coarse";
    });
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    get matches() {
      return matches(query);
    },
    addEventListener: (_type: string, notify: (event: { matches: boolean }) => void) =>
      listeners.set(notify, query),
    removeEventListener: (_type: string, notify: (event: { matches: boolean }) => void) =>
      listeners.delete(notify),
  }));
  return {
    resize(nextWidth: number, nextHeight: number) {
      size = { width: nextWidth, height: nextHeight };
      act(() => listeners.forEach((query, notify) => notify({ matches: matches(query) })));
    },
  };
}
