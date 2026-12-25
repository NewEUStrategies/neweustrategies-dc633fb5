// Dane wykresu i mapy edytuje się w arkuszu otwieranym z lewego panelu, a tabelę
// wkleja na kanwie. Obie drogi mają trafić do zaznaczonego bloku i do tej samej
// historii.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Block } from "@/lib/blocks/types";
import { blockRow, paragraph } from "@/test/blockCanvas";
import { editorPanel, localized, mountEditor } from "@/test/blockEditor";
import { installWidgetGateFetch } from "@/test/widgetGateEnvironment";

installWidgetGateFetch();

vi.mock("@/components/ui/select", async () => {
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(await import("react"));
});
vi.mock("@/components/charts/Chart", () => ({ Chart: () => <div /> }));
vi.mock("@/components/charts/ChoroplethMap", () => ({ ChoroplethMap: () => <div /> }));

const CHART: Block = {
  id: "w1",
  type: "chart",
  data: {
    kind: "bar",
    categories: ["2023", "2024"],
    series: [{ name: "Import", values: [10, 12], colorSlot: 12 }],
  },
};
const MAP: Block = {
  id: "m1",
  type: "data-map",
  data: {
    region: "europe",
    values: [
      { id: "PL", value: 10 },
      { id: "DE", value: 12 },
    ],
  },
};

function mount(block: Block, active = block.id) {
  const editor = mountEditor(localized([paragraph("p1", "tekst"), block]));
  fireEvent.click(blockRow(active));
  return {
    editor,
    get data() {
      return editor.value.pl.blocks[1].data;
    },
  };
}

/** Wklejenie na kanwie; `false` = edytor przejął zdarzenie. */
function paste(text: string, html = ""): boolean {
  const canvas = document.querySelector("[data-block-canvas]") as Element;
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      getData: (type: string) => ({ "text/plain": text, "text/html": html })[type] ?? "",
      setData: () => {},
      files: [],
    },
  });
  let free = true;
  act(() => {
    free = canvas.dispatchEvent(event);
  });
  return free;
}
const asHtml = (tsv: string) =>
  `<table>${tsv
    .split("\n")
    .map((row) => `<tr><td>${row.split("\t").join("</td><td>")}</td></tr>`)
    .join("")}</table>`;

const CHART_TABLE = "\tImport\tEksport\n2021\t5\t6\n2022\t7\t8";
const MAP_TABLE = "Lp.\tKraj\t2023\t2024\n1\tPolska\t5\t6\n2\tCzechy\t7\t8";
const pasteDialog = () => screen.getByRole("dialog", { name: "Wklejanie tabeli" });
const apply = () =>
  fireEvent.click(within(pasteDialog()).getByRole("button", { name: "Zastosuj" }));

beforeEach(() => localStorage.clear());

describe("tabela wklejona przy zaznaczonym bloku danych", () => {
  it.each([
    ["tekst", ""],
    ["HTML z Excela", asHtml(CHART_TABLE)],
  ])("wykres bierze dane po podglądzie, a kolor idzie za nazwą serii (%s)", (_name, html) => {
    const chart = mount(CHART);
    expect(paste(CHART_TABLE, html)).toBe(false);
    expect(chart.editor.writes).toEqual([]);
    apply();
    expect(chart.editor.outline).toBe("p1 w1");
    expect(chart.data.categories).toEqual(["2021", "2022"]);
    expect(chart.data.series).toMatchObject([
      { name: "Import", colorSlot: 12 },
      { name: "Eksport" },
    ]);
    expect(chart.editor.writes).toHaveLength(1);
  });

  it("mapa rozpoznaje kolumnę krajów, choć nie jest pierwsza", () => {
    const map = mount(MAP);
    paste(MAP_TABLE);
    expect(
      within(pasteDialog()).getByRole("combobox", { name: "Kolumna krajów" }),
    ).toBeInTheDocument();
    apply();
    expect(map.data.values).toEqual([
      { id: "PL", value: 5 },
      { id: "CZ", value: 7 },
    ]);
  });

  it("arkusz otwiera się także z innej zakładki i ze zwiniętego panelu", () => {
    const { editor } = mount(CHART);
    fireEvent.mouseDown(editorPanel().getByRole("tab", { name: "Styl" }));
    fireEvent.click(editorPanel().getByRole("button", { name: "Zwiń panel" }));
    paste(CHART_TABLE);
    apply();
    expect(editor.value.pl.blocks[1].data.categories).toEqual(["2021", "2022"]);
  });

  it("przy zaznaczonym akapicie powstaje nowy blok tabeli", () => {
    const { editor } = mount(CHART, "p1");
    paste(CHART_TABLE, asHtml(CHART_TABLE));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(editor.outline).toBe("p1 +table w1");
  });
});

describe("Ctrl+Z w arkuszu danych", () => {
  const mountSheet = (block: Block) => {
    const mounted = mount(block);
    fireEvent.click(editorPanel().getByRole("button", { name: "Otwórz arkusz" }));
    return mounted;
  };
  const field = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name });
  const press = (name: string, key: string) =>
    fireEvent.keyDown(field(name), { key, ctrlKey: true });
  const undo = (name: string) => press(name, "z");

  it.each([
    ["wykresu", CHART, "2023 - Import", "Etykieta kategorii 1", "series"],
    ["mapy", MAP, "Polska - wartość", "Kod albo nazwa kraju, wiersz 1", "values"],
  ])("zatwierdzoną liczbę cofa w całym dokumencie (arkusz %s)", (_n, block, cell, other, key) => {
    const mounted = mountSheet(block);
    fireEvent.change(field(cell), { target: { value: "99" } });
    fireEvent.blur(field(cell));
    expect(JSON.stringify(mounted.data[key])).toContain("99");
    undo(other);
    expect(mounted.data[key]).toEqual(block.data[key]);
    press(other, "y");
    expect(JSON.stringify(mounted.data[key])).toContain("99");
  });

  it("cofanie kończy się na danych z chwili otwarcia arkusza", () => {
    const mounted = mount(CHART);
    const panel = editorPanel();
    fireEvent.change(panel.getByRole("textbox", { name: "Tytuł" }), {
      target: { value: "Handel" },
    });
    fireEvent.click(panel.getByRole("button", { name: "Otwórz arkusz" }));
    undo("2023 - Import");
    expect(mounted.data.title).toBe("Handel");
    expect(screen.getByRole("button", { name: "Przywróć" })).toBeDisabled();
  });

  it.each([
    ["wykresu", CHART, "2023 - Import", "99", "10"],
    ["mapy", MAP, "Kod albo nazwa kraju, wiersz 1", "Czec", "PL"],
  ])("niezatwierdzony wpis cofa tylko w komórce (arkusz %s)", (_n, block, cell, typed, saved) => {
    const { editor } = mountSheet(block);
    fireEvent.change(field(cell), { target: { value: typed } });
    const before = editor.writes.length;
    undo(cell);
    expect(field(cell).value).toBe(saved);
    expect(editor.writes).toHaveLength(before);
  });
});
