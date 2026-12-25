import { describe, expect, it } from "vitest";
import { peoplePhoneColumns } from "@/lib/builder/sectionKind";
import type { SectionChild } from "@/lib/builder/types";

// `BuilderRenderer` pyta `peoplePhoneColumns` o KAŻDY wiersz kolumn strony.
// Dokument przychodzi z bazy, więc dziecko sekcji może mieć kształt spoza typu
// (stara rewizja, widget wpięty wprost pod sekcję). Kontrakt: takie dziecko NIE
// robi z wiersza siatki osób, a render strony nie może się od niego wywrócić.

const widget = (type: string) => ({ id: `w-${type}`, kind: "widget", type, content: {} });
const kolumna = (...types: string[]) => ({
  id: "c",
  kind: "column",
  span: { desktop: 6 },
  children: types.map(widget),
});

const nieznane = { id: "x", kind: "widget", type: "team-member", content: {} };

describe("sectionKind - dziecko sekcji o nieznanym rodzaju", () => {
  it("widget wpięty wprost pod sekcję nie czyni jej siatką osób", () => {
    const children = [kolumna("team-member"), nieznane] as unknown as SectionChild[];
    expect(peoplePhoneColumns(children)).toBe(0);
  });

  it("same nieznane dzieci dają zero kolumn", () => {
    expect(peoplePhoneColumns([nieznane, nieznane] as unknown as SectionChild[])).toBe(0);
  });
});
