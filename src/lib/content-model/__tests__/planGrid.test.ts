import { describe, expect, it } from "vitest";
import { planGrid } from "@/lib/content-model/planGrid";

describe("planGrid - siatka cennika w obu edytorach", () => {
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
    expect(planGrid(plans).gridTemplateColumns).toContain(`100% / ${columns} `);
  });
});
