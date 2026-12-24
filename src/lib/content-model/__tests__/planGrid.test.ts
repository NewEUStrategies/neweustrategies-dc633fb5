import { describe, expect, it } from "vitest";
import { planGridClass } from "@/lib/content-model/planGrid";

describe("planGridClass - siatka cennika w obu edytorach", () => {
  // Najszersza siatka: [plany, kolumny]. Żaden wiersz nie kończy się pojedynczą kartą.
  it.each([
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 3],
    [6, 3],
    [8, 4],
  ])("%i planów w %i kolumnach", (plans, columns) => {
    const last = [...planGridClass(plans).matchAll(/grid-cols-(\d)/g)].at(-1)?.[1] ?? "1";
    expect(Number(last)).toBe(columns);
  });
});
