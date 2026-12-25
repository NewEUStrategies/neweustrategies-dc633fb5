// KAŻDY TYP BLOKU: edytor w kanwie i formularz opcji na danych świeżo wstawionych,
// skrajnych i uszkodzonych. Typy i pola pochodzą z rejestrów, więc nowy blok
// wchodzi do przejazdu sam.
//
// Uszkodzone dane to realne wejście: import z WordPressa zapisywał poziom
// nagłówka jako "h2", a starsze wydania panelu listę jako napis.
import { renderEditor, type BlockEditor } from "./blockEditMatrix.shared";

import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPanelSections } from "@/components/admin/editor-panel/panelSections";
import { containerLists } from "@/lib/blocks/nested";
import { BLOCK_SPECS, IMPLEMENTED_BLOCKS } from "@/lib/blocks/registry";
import type { BlockStyle, BlockType, Json } from "@/lib/blocks/types";
import { INLINE_EDITORS } from "../../BlockEditRenderer";
import { BlockForm } from "../../options/BlockForm";
import { BLOCK_EDITORS, BLOCK_FIELDS } from "../../options/blockForms";
import { filledData } from "../../options/__tests__/blockFieldCases";

type Data = Record<string, Json>;

/** Wszystko, w czym redaktor zmienia blok: kanwa, pola i edytor specjalny. */
const Everything: BlockEditor = (props) => {
  const { block, onChange } = props;
  const Inline = INLINE_EDITORS[block.type];
  const Special = BLOCK_EDITORS[block.type];
  return (
    <>
      {Inline ? <Inline {...props} /> : null}
      <BlockForm
        fields={BLOCK_FIELDS[block.type] ?? []}
        data={block.data}
        onChange={(change) => onChange({ ...block, data: change(block.data) })}
      />
      {Special ? <Special block={block} onChange={onChange} /> : null}
    </>
  );
};

const mount = (type: BlockType, data: Data, style?: BlockStyle) =>
  renderEditor(Everything, { id: `blk-${type}`, type, data, style });

const isRecord = (value: Json): value is Data =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const mapValues = (data: Data, change: (value: Json) => Json): Data =>
  Object.fromEntries(Object.entries(data).map(([key, value]) => [key, change(value)]));

/** Poprawny kształt, skrajny rozmiar. */
const extreme =
  (sign: 1 | -1) =>
  (value: Json): Json => {
    if (typeof value === "string") return "ą".repeat(4000);
    if (typeof value === "number") return sign * 1e9;
    if (Array.isArray(value)) {
      const item = value[0] ?? "";
      return Array.from({ length: 40 }, () => extreme(sign)(item));
    }
    return isRecord(value) ? mapValues(value, extreme(sign)) : value;
  };

/** Zły typ w każdym polu, także w pozycjach list. */
const brokenDeep = (value: Json): Json => {
  if (typeof value === "string") return { pl: value };
  if (typeof value === "number") return "nie-liczba";
  if (typeof value === "boolean") return "tak";
  if (Array.isArray(value)) return [null, 7, "napis", ...value.map(brokenDeep)];
  return isRecord(value) ? mapValues(value, brokenDeep) : 7;
};
const brokenFlat = (value: Json): Json => {
  if (typeof value === "string") return 7;
  if (typeof value === "number") return null;
  return typeof value === "boolean" ? "nie" : "x";
};

const inputs = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"));

function expectSane(root: HTMLElement) {
  const shown = [root.textContent ?? "", ...inputs(root).map((field) => field.value)].join("\n");
  for (const leak of ["undefined", "NaN", "[object Object]"]) expect(shown).not.toContain(leak);
  for (const field of root.querySelectorAll<HTMLInputElement>(
    'input[type="number"], input[type="range"]',
  )) {
    if (field.value === "") continue;
    if (field.min !== "") expect(Number(field.value)).toBeGreaterThanOrEqual(Number(field.min));
    if (field.max !== "") expect(Number(field.value)).toBeLessThanOrEqual(Number(field.max));
  }
  // Wartość spoza listy ginęłaby przy pierwszej zmianie, bez słowa ostrzeżenia.
  for (const select of root.querySelectorAll("select")) {
    const values = Array.from(select.options, (option) => option.value);
    if (values.length > 0) expect(values).toContain(select.value);
  }
}

/** Wpis zgodny z typem pola - inny przeglądarka sprowadza do pustego. */
const TYPED: Partial<Record<string, string>> = {
  date: "2026-09-01",
  time: "10:00",
  url: "https://example.org/z",
  email: "redakcja@example.com",
  color: "#123456",
  number: "3",
  range: "3",
};

function useEveryControl(root: HTMLElement) {
  for (const field of inputs(root)) {
    if (field.disabled || field.readOnly || field.type === "file") continue;
    if (field.type === "checkbox" || field.type === "radio") fireEvent.click(field);
    else {
      fireEvent.change(field, { target: { value: TYPED[field.type] ?? "7" } });
      fireEvent.blur(field);
    }
  }
  for (const select of root.querySelectorAll("select")) {
    for (const { value } of Array.from(select.options)) {
      fireEvent.change(select, { target: { value } });
    }
  }
  for (const button of root.querySelectorAll("button")) {
    if (!button.disabled) fireEvent.click(button);
  }
}

beforeEach(() => {
  // Przejazd klika też nagłówki sekcji, a zwinięcie jest zapamiętywane - bez
  // zerowania następny blok pokazywałby pustą sekcję zamiast swoich pól.
  localStorage.clear();
  resetPanelSections();
  // Atrapa `<select>` i podglądy wykresu na uszkodzonych danych ostrzegają Reactem.
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe.each(IMPLEMENTED_BLOCKS)("%s", (type) => {
  it.each<[string, () => Data]>([
    ["bez danych", () => ({})],
    ["z palety", () => BLOCK_SPECS[type].create().data],
    ["wypełniony", () => filledData(type)],
    ["skrajne wartości", () => mapValues(filledData(type), extreme(1))],
    ["skrajne ujemne", () => mapValues(filledData(type), extreme(-1))],
    ["złe typy", () => mapValues(filledData(type), brokenDeep)],
    ["złe typy na wierzchu", () => mapValues(filledData(type), brokenFlat)],
  ])("%s: pokazuje poprawne pola i niczego nie zapisuje", (_name, data) => {
    const { container, changes } = mount(type, data());
    expectSane(container);
    expect(changes).toEqual([]);
  });

  it("każdy zapis oddaje ten sam blok, bez wartości znikających w JSON-ie", () => {
    const { container, changes } = mount(type, filledData(type));
    const editable = container.querySelector("input, textarea, select, button");
    useEveryControl(container);
    // Przyciski kontenera zmieniają dokument działaniami na drzewie, nie zapisem bloku.
    if (editable && containerLists(type).length === 0) expect(changes.length).toBeGreaterThan(0);
    for (const next of changes) {
      expect(next).toMatchObject({ id: `blk-${type}`, type });
      expect(isRecord(next.data)).toBe(true);
      expect(Object.values(next.data)).not.toContain(undefined);
    }
  });
});

describe("blok ukryty na stronie", () => {
  it.each(Object.keys(INLINE_EDITORS) as BlockType[])("%s zostaje w pełni edytowalny", (type) => {
    const blocked = (style?: BlockStyle) => {
      const { container, unmount } = mount(type, BLOCK_SPECS[type].create().data, style);
      const count = container.querySelectorAll("[disabled], [readonly]").length;
      const editable = container.querySelectorAll("input, textarea, [contenteditable=true]").length;
      unmount();
      return [count, editable];
    };
    expect(blocked({ hidden: true })).toEqual(blocked());
  });
});
