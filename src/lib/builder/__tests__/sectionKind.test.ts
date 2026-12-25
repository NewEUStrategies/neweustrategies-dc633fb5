import { describe, it, expect } from "vitest";
import { peoplePhoneColumns } from "@/lib/builder/sectionKind";
import type { SectionChild } from "@/lib/builder/types";

const widget = (type: string) => ({ id: `w-${type}`, kind: "widget", type, content: {} });
const col = (...types: string[]) => ({ id: "c", kind: "column", children: types.map(widget) });
const inner = (...columns: unknown[]) => ({ id: "i", kind: "inner-section", columns });
const cols = (...children: unknown[]) => peoplePhoneColumns(children as SectionChild[]);

const tile = col("team-member");

describe("peoplePhoneColumns - układ kart osób na telefonie", () => {
  it("same kafelki idą po trzy, dwie osoby po połowie, jedna na całą szerokość", () => {
    expect([1, 2, 3, 6].map((n) => cols(...Array<unknown>(n).fill(tile)))).toEqual([0, 2, 3, 3]);
  });

  it("z tekstem pod kafelkiem po dwa, bo w jednej trzeciej telefonu tekst się nie mieści", () => {
    expect(cols(tile, col("team-member", "text"), tile)).toBe(2);
  });

  it("karta profilu autora i kolumna bez osoby dają zwykły wiersz", () => {
    expect(cols(col("author-profile-card"), col("author-profile-card"))).toBe(0);
    expect(cols(tile, col("text"))).toBe(0);
    expect(cols(tile, col())).toBe(0);
  });

  it("sekcja z sekcją zagnieżdżoną nie dzieli szerokości drugi raz", () => {
    expect(cols(inner(tile, tile, tile), inner(tile, tile, tile))).toBe(0);
  });

  it("pusta sekcja nie jest wierszem osób", () => {
    expect(cols()).toBe(0);
  });
});
