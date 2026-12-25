import { describe, expect, it } from "vitest";
import { smallTouchTargets } from "../touchTargets";

function small(html: string): string[] {
  const root = document.createElement("div");
  root.innerHTML = html;
  return smallTouchTargets(root);
}

describe("cele dotyku", () => {
  it("pole bez własnej wysokości bierze token pól, pole z własną musi mieć 44 px", () => {
    expect(small('<input aria-label="token" class="w-full" />')).toEqual([]);
    for (const own of ["h-8", "!h-8", "sm:h-8", "max-h-8"]) {
      expect(small(`<input aria-label="${own}" class="${own}" />`)).toEqual([own]);
      expect(small(`<input aria-label="x" class="${own} pointer-coarse:min-h-11" />`)).toEqual([]);
    }
  });
});
