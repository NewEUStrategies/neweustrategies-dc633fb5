// WYKRES I MAPA MAJĄ W OBU EDYTORACH TE SAME OPCJE.
//
// CMS Elementor opisuje je schematem z polskim napisem jako kluczem tłumaczenia
// (`dataVizSchemas` + `labelsEn`), a CMS Gutenberg - słownikiem (`blockForm.*`).
// Bez porównania rozchodzą się po cichu: „Schemat barw" był w jednym edytorze
// „Colour scheme", a w drugim „Color scheme", a pochodzenie liczb stało w innej
// grupie. Pole dodane tylko w jednym edytorze musi tu dostać wpis z powodem.
import { describe, expect, it } from "vitest";
import type { BlockField } from "@/components/admin/blocks/options/blockFields";
import { BLOCK_FIELDS } from "@/components/admin/blocks/options/blockForms";
import { BUILDER_LABELS_EN } from "@/lib/builder/labelsEn";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import { blockFormEn, blockFormPl, type BlockFormText } from "@/lib/i18n-block-forms";

type Kind = "chart" | "data-map";

/** Pole bloku pod inną nazwą klucza w widgecie. */
const WIDGET_KEYS: Record<Kind, Record<string, string>> = {
  chart: {
    variant: "kind",
    series: "data",
    "band.min": "bandMin",
    "band.max": "bandMax",
    "sources.author": "bandSourceAuthor",
    "sources.title": "bandSourceTitle",
    "sources.container": "bandSourceContainer",
    "sources.publisher": "bandSourcePublisher",
    "sources.published": "bandSourcePublished",
    "sources.accessed": "bandSourceAccessed",
    "sources.url": "bandSourceUrl",
    "sources.reliability": "bandSourceReliability",
  },
  "data-map": { values: "data" },
};
/** Widget trzyma JEDNO źródło (pasma), blok całą listę i pasmo „demo". */
const BLOCK_ONLY: Record<Kind, RegExp> = {
  chart: /^(band|band\.(sourceId|demo)|sources|metric(\..+)?)$/,
  "data-map": /^sources(\..+)?$/,
};

interface Option {
  value: string;
  pl: string;
  en: string;
}
interface Shown {
  key: string;
  isNumber: boolean;
  tab: "content" | "style";
  label: [string, string];
  group: [string, string] | null;
  hint: [string, string] | null;
  options: Option[] | null;
}

const text = (key: BlockFormText): [string, string] => [
  blockFormPl.blockForm[key],
  blockFormEn.blockForm[key],
];
const label = (pl: string): [string, string] => [pl, BUILDER_LABELS_EN[pl] ?? pl];
/** W liście CMS Elementor wielką literę opcji daje kontrolka, a w bloku - słownik. */
const capital = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

function blockFields(type: Kind): Shown[] {
  const walk = (fields: readonly BlockField[], prefix = "", parent?: BlockField): Shown[] =>
    fields.flatMap((field) => {
      const key = prefix + field.key;
      const group = field.group ?? parent?.group;
      const tab = (field.tab ?? parent?.tab) === "style" ? "style" : "content";
      const own: Shown = {
        key: WIDGET_KEYS[type][key] ?? key,
        isNumber: field.type === "number",
        tab,
        label: text(field.label),
        group: group ? text(group) : null,
        hint: field.hint ? text(field.hint) : null,
        options:
          field.type === "select" && typeof field.options !== "function"
            ? field.options.map((option) => {
                if (option.label === undefined) throw new Error(`opcja bez nazwy: ${key}`);
                const [pl, en] = text(option.label);
                return { value: String(option.value), pl, en };
              })
            : null,
      };
      const nested = "fields" in field ? walk(field.fields, `${key}.`, field) : [];
      return BLOCK_ONLY[type].test(key) ? nested : [own, ...nested];
    });
  return walk(BLOCK_FIELDS[type] ?? []);
}

const widgetFields = (type: Kind): Shown[] =>
  (WIDGET_SCHEMAS[type] ?? []).map((field) => ({
    key: field.key,
    isNumber: field.type === "number",
    tab: field.tab ?? "content",
    label: label(field.label),
    group: field.group ? label(field.group) : null,
    hint: field.hint ? label(field.hint) : null,
    options:
      field.type === "select"
        ? (field.options ?? []).map(({ value, label: name = value }) => {
            const [pl, en] = label(name);
            return { value, pl: capital(pl), en: capital(en) };
          })
        : null,
  }));

/** Przełącznik w widgecie ma wartości „on"/„off", w bloku - prawdę i fałsz. */
const isSwitch = (options: Option[] | null) =>
  options?.length === 2 && options.every(({ value }) => value === "on" || value === "off");
const byValue = (options: Option[]) =>
  [...options].sort((a, b) => a.value.localeCompare(b.value, "en"));

describe.each(["chart", "data-map"] as const)("%s: te same opcje w obu edytorach", (type) => {
  const block = blockFields(type);
  const widget = widgetFields(type);

  it("te same pola", () => {
    expect(widget.map(({ key }) => key).sort()).toEqual(block.map(({ key }) => key).sort());
  });

  it("liczbę wpisuje się w pole liczby, a nie tekstu", () => {
    const numbers = (fields: Shown[]) =>
      fields.flatMap(({ key, isNumber }) => (isNumber ? [key] : [])).sort();
    expect(numbers(widget)).toEqual(numbers(block));
  });

  it("te same nazwy, zakładki i grupy, po polsku i po angielsku", () => {
    const names = (fields: Shown[]) =>
      Object.fromEntries(
        fields.map(({ key, tab, label: name, group }) => [key, { tab, name, group }]),
      );
    expect(names(widget)).toEqual(names(block));
  });

  it("te same wartości i nazwy opcji", () => {
    const lists = (fields: Shown[]) =>
      Object.fromEntries(
        fields.flatMap(({ key, options }) =>
          options && !isSwitch(options) ? [[key, byValue(options)]] : [],
        ),
      );
    expect(lists(widget)).toEqual(lists(block));
  });

  it("podpowiedź, którą mają oba, brzmi tak samo", () => {
    // Dane wpisuje się różnie (tekst z oknem albo samo okno), więc i opis jest inny.
    const shared = block.flatMap(({ key, hint }) => {
      const other = widget.find((field) => field.key === key)?.hint;
      return hint && other && key !== "data" ? [[key, hint, other]] : [];
    });
    expect(shared.length).toBeGreaterThan(3);
    for (const [key, hint, other] of shared) expect(other, String(key)).toEqual(hint);
  });
});
