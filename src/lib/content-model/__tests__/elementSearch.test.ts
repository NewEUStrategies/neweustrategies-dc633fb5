// Wyszukiwanie elementów - jedno dla biblioteki obu edytorów i menu „/".
import { describe, expect, it } from "vitest";
import { searchElements } from "../elementSearch";

const elements = [
  { label: "Tekst", terms: ["text", "Text"] },
  { label: "Animowany nagłówek", terms: ["animated-heading"] },
  { label: "Nagłówek", terms: ["heading", "Heading"] },
  { label: "Separator", terms: ["divider"], description: "Linia oddzielająca treść." },
  { label: "Etykieta sekcji", terms: ["section-label"], description: "Tytuł jak nagłówek." },
];
const found = (query: string) => searchElements(elements, query).map(({ label }) => label);

describe("searchElements", () => {
  it.each(["naglowek", "NAGŁÓWEK", "  nagłówek  "])(
    "„%s” - trafienie w nazwę przed opisem",
    (q) => {
      expect(found(q)).toEqual(["Nagłówek", "Animowany nagłówek", "Etykieta sekcji"]);
    },
  );

  it("znajduje po nazwie z drugiego języka, typie i opisie", () => {
    expect(found("heading")).toContain("Nagłówek");
    expect(found("divider")).toEqual(["Separator"]);
    expect(found("linia")).toEqual(["Separator"]);
  });

  it("wymaga wszystkich słów zapytania, w dowolnej kolejności", () => {
    expect(found("nagłówek animowany")).toEqual(["Animowany nagłówek"]);
    expect(found("nagłówek separator")).toEqual([]);
  });

  it("puste zapytanie zwraca wszystko w kolejności wejścia", () => {
    expect(found("   ")).toEqual(elements.map(({ label }) => label));
  });
});
