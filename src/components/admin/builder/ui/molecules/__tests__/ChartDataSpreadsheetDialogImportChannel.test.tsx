// Arkusz danych wykresu: IMPORT Z PLIKU.
//
// Import zastępuje całą siatkę. Etykieta ze średnikiem („Kraków; Polska")
// rozbiłaby format średnikowy widgetu na dwie kolumny i przesunęła wszystkie
// wartości w wierszu - arkusz zamienia średnik na przecinek i ZGŁASZA, ile
// etykiet zmienił (`labelsAdjusted`), zamiast zmieniać cicho. Układ wybrany
// w podglądzie importu (nagłówek, obrót) dociera do parsera, a import bez
// wyróżnionej serii zdejmuje jej wskaźnik tym samym zapisem.
//
// Atrapy: `Chart` (silnik wykresów ma własne testy), Radix Select (wzorzec
// sąsiednich testów) i `DataImportControl` - czytanie pliku (xlsx/csv,
// kodowania, wybór arkusza) jest jego własnym kontraktem; tu przechwytujemy
// `onRows`, czyli dokładnie to, co arkusz robi z wierszami pliku.
import { describe, expect, it, vi } from "vitest";
import { act } from "@testing-library/react";
import type { TableLayout } from "@/components/admin/charts/tableLayout";
import type { ImportProblem } from "@/lib/charts/importTable";
import { mountChartSheet, openChartSheet } from "@/test/builder/chartSheet";

const importer = vi.hoisted(() => ({
  onRows: null as ((rows: string[][], layout?: TableLayout) => ImportProblem[]) | null,
}));

vi.mock("@/components/charts/Chart", () => ({
  Chart: () => <div data-testid="podglad" />,
}));
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(React);
});
vi.mock("@/components/admin/blocks/DataImportControl", () => ({
  DataImportControl: ({
    onRows,
  }: {
    onRows: (rows: string[][], layout?: TableLayout) => ImportProblem[];
  }) => {
    importer.onRows = onRows;
    return null;
  },
}));

const CSV = "; Eksport; Import\n2023; 1; 2\n2024; 3; 4";

function mount(content: Record<string, unknown>) {
  const { patches } = mountChartSheet(content);
  openChartSheet();
  return { patches };
}

function runImport(rows: string[][], layout?: TableLayout): ImportProblem[] {
  const onRows = importer.onRows;
  if (!onRows) throw new Error("test: arkusz nie zamontował importu");
  let problems: ImportProblem[] = [];
  act(() => {
    problems = onRows(rows, layout);
  });
  return problems;
}

/** Każdy wiersz CSV ma tyle samo pól - etykieta nie rozbiła kolumny. */
function columnsPerLine(csv: string): number[] {
  return csv.split("\n").map((line) => line.split(";").length);
}

describe("arkusz widgetu - import z pliku", () => {
  it("etykiety ze średnikiem są poprawione i policzone, kolumny się nie przesuwają", () => {
    const { patches } = mount({ data: CSV });
    const problems = runImport([
      ["", "Kraków; Polska", "Import"],
      ["2023", "10", "20"],
      ["2024;Q1", "30", "40"],
    ]);
    const csv = String(patches.at(-1)?.data);
    expect(csv).toContain("Kraków, Polska");
    expect(csv).toContain("2024,Q1");
    expect(new Set(columnsPerLine(csv))).toEqual(new Set([3]));
    expect(problems).toContainEqual({ code: "labelsAdjusted", count: 2 });
  });

  it("czyste etykiety nie dostają zgłoszenia o poprawce", () => {
    mount({ data: CSV });
    const problems = runImport([
      ["", "Eksport", "Import"],
      ["2025", "5", "6"],
    ]);
    expect(problems.some((p) => p.code === "labelsAdjusted")).toBe(false);
  });

  it("układ z podglądu importu (obrót tabeli) trafia do parsera", () => {
    const { patches } = mount({ data: CSV });
    // Serie w WIERSZACH (tabela GUS/Eurostatu): po obróceniu lata stają się
    // kategoriami, a „Eksport" serią.
    runImport(
      [
        ["", "2023", "2024"],
        ["Eksport", "7", "8"],
      ],
      { header: true, transpose: true, locale: "auto", valueColumn: 1 },
    );
    expect(patches.at(-1)?.data).toBe("; Eksport\n2023; 7\n2024; 8");
  });

  it("import bez wyróżnionej serii zdejmuje jej wskaźnik tym samym zapisem", () => {
    // Akcent na drugiej serii („Import"), której plik nie ma.
    const { patches } = mount({ data: CSV, accentSeries: 1 });
    runImport([
      ["", "Eksport"],
      ["2023", "9"],
    ]);
    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({ data: "; Eksport\n2023; 9" });
    expect(patches[0]).toHaveProperty("accentSeries", undefined);
  });
});
