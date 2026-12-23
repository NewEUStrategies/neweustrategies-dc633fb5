// NOTKI PRZY DANYCH WYKRESU I MAPY, TE SAME W OBU EDYTORACH.
//
// Nowy wykres i nowa mapa startują z przykładem, żeby autor widział kształt
// rysunku - ale zmyślone liczby nie mogą trafić na stronę niezauważone.
// Druga notka mówi, dlaczego włączone etykiety wartości się nie rysują.
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "@/lib/i18n";
import { BlockEditorProvider } from "@/components/admin/blocks/BlockEditorContext";
import { ChartBlock, DataMapBlock } from "@/components/admin/blocks/edit/DataVizBlocks";
import { SchemaFieldControl } from "@/components/admin/builder/ui/molecules/SchemaFieldControl";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import type { Json } from "@/lib/blocks/types";
import { WIDGETS } from "@/lib/builder/registry";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { installWidgetGateFetch } from "@/test/widgetGateEnvironment";

installWidgetGateFetch();

vi.mock("@/components/charts/Chart", () => ({ Chart: () => null }));
vi.mock("@/components/charts/ChoroplethMap", () => ({ ChoroplethMap: () => null }));

const SAMPLE = "To są dane przykładowe. Zastąp je własnymi przed publikacją.";
const SAMPLE_EN = "This is sample data. Replace it with your own before publishing.";
const ONE_SERIES = /tylko przy jednej serii danych/;

type Data = Record<string, Json>;
type Kind = "chart" | "data-map";

function Block({ type, start }: { type: Kind; start: Data }) {
  const [block, setBlock] = useState({ id: "b", type, data: start });
  const Editor = type === "chart" ? ChartBlock : DataMapBlock;
  return (
    <BlockEditorProvider lang="pl">
      <Editor block={block} onChange={(next) => setBlock({ ...block, data: next.data })} />
    </BlockEditorProvider>
  );
}
const renderBlock = (type: Kind, patch: Data = {}) =>
  renderWithQueryClient(
    <Block type={type} start={{ ...BLOCK_SPECS[type].create().data, ...patch }} />,
  );

/** Całe pole panelu widgetu, bez reszty okna ustawień. */
function Field({ type, name, start }: { type: Kind; name: string; start: Data }) {
  const [content, setContent] = useState<Data>(start);
  const field = WIDGET_SCHEMAS[type]?.find((f) => f.key === name);
  if (!field) throw new Error(`brak pola ${type}.${name}`);
  return (
    <SchemaFieldControl
      field={field}
      lang="pl"
      content={content}
      setContent={(key, value) => setContent((c) => ({ ...c, [key]: value }))}
    />
  );
}
const defaultsOf = (type: Kind): Data => {
  const def = WIDGETS.find((w) => w.type === type);
  if (!def) throw new Error(`brak widgetu ${type}`);
  return def.defaults() as Data;
};
const renderField = (type: Kind, name: string, patch: Data = {}) =>
  renderWithQueryClient(
    <Field type={type} name={name} start={{ ...defaultsOf(type), ...patch }} />,
  );

const note = (text: string | RegExp) => screen.queryByText(text);

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("pl");
});

describe("dane przykładowe", () => {
  it.each(["chart", "data-map"] as const)("%s: nowy blok ostrzega autora", (type) => {
    renderBlock(type);
    expect(note(SAMPLE)).toBeTruthy();
  });

  it("notka w bloku znika po zmianie jednej liczby, a nie po zmianie rodzaju", () => {
    renderBlock("chart", { kind: "line" });
    expect(note(SAMPLE)).toBeTruthy();
    const cell = screen.getByDisplayValue("12");
    fireEvent.focus(cell);
    fireEvent.change(cell, { target: { value: "13" } });
    fireEvent.blur(cell);
    expect(note(SAMPLE)).toBeNull();
  });

  it("notka mapy w bloku znika, gdy zmieniono wartość kraju", () => {
    renderBlock("data-map", { values: [{ id: "PL", value: 1 }] });
    expect(note(SAMPLE)).toBeNull();
  });

  it.each(["chart", "data-map"] as const)(
    "%s: notka w panelu widgetu znika, a pole nie gubi kursora",
    (type) => {
      renderField(type, "data");
      expect(note(SAMPLE)).toBeTruthy();
      const area = screen.getAllByRole<HTMLTextAreaElement>("textbox")[0];
      area.focus();
      fireEvent.change(area, {
        target: { value: area.value.replace("38", "39").replace("12", "13") },
      });
      expect(note(SAMPLE)).toBeNull();
      expect(document.activeElement).toBe(area);
      expect(area.isConnected).toBe(true);
    },
  );

  it("po angielsku", async () => {
    await i18n.changeLanguage("en");
    renderField("chart", "data");
    expect(note(SAMPLE_EN)).toBeTruthy();
  });
});

describe("etykiety wartości", () => {
  const ONE = [{ name: "A", values: [1, 2, 3, 4] }];

  it("blok: kilka serii na słupkach - notka podaje powód", () => {
    renderBlock("chart");
    expect(note(ONE_SERIES)).toBeTruthy();
    cleanup();
    renderBlock("chart", { series: ONE });
    expect(note(ONE_SERIES)).toBeNull();
    cleanup();
    renderBlock("chart", { kind: "line" });
    expect(note(ONE_SERIES)).toBeNull();
  });

  it("panel widgetu mówi to samo", () => {
    renderField("chart", "showValues");
    expect(note(ONE_SERIES)).toBeTruthy();
    cleanup();
    renderField("chart", "showValues", { data: "; A\n2021; 1\n2022; 2" });
    expect(note(ONE_SERIES)).toBeNull();
  });
});
