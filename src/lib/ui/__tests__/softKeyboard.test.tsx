import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { stubTouchScreen } from "@/test/lowTouchScreen";
import { useTypingOnTouchScreen } from "@/lib/ui/softKeyboard";

function field(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}

function typingIn(html: string): boolean {
  const node = field(html);
  const { result, unmount } = renderHook(() => useTypingOnTouchScreen());
  act(() => node.focus());
  const typing = result.current;
  unmount();
  return typing;
}

beforeEach(() => {
  stubTouchScreen(390, 844);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("useTypingOnTouchScreen", () => {
  it("pola tekstowe otwierają klawiaturę ekranową", () => {
    for (const html of ["<textarea></textarea>", "<input>", '<input type="search">']) {
      expect(typingIn(html)).toBe(true);
    }
  });

  it("przyciski i pola wyboru nie", () => {
    for (const html of ["<button></button>", '<input type="checkbox">', '<input type="file">']) {
      expect(typingIn(html)).toBe(false);
    }
  });

  it("wyjście z pola kończy pisanie", () => {
    const node = field("<textarea></textarea>");
    const { result } = renderHook(() => useTypingOnTouchScreen());
    act(() => node.focus());
    expect(result.current).toBe(true);
    act(() => node.blur());
    expect(result.current).toBe(false);
  });

  it("z myszą i klawiaturą fizyczną nic się nie zmienia", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(typingIn("<textarea></textarea>")).toBe(false);
  });
});
