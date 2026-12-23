// Przypadki testowe wyprowadzone z definicji pól (`BLOCK_FIELDS`), a nie spisane
// ręcznie: nowe pole albo nowa opcja wchodzi do bramek bez dopisywania testu.
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import type { BlockType, Json } from "@/lib/blocks/types";
import { BLOCK_PALETTE_KEYS } from "@/lib/blocks/variants";
import { localizedKey } from "../BlockForm";
import type { BlockData, BlockField } from "../blockFields";
import { BLOCK_FIELDS } from "../blockForms";

type ObjectField = Extract<BlockField, { type: "object" }>;

/** Treść pisana w kanwie, więc nieobecna wśród pól, a potrzebna do rysunku bloku. */
const CANVAS_CONTENT: Partial<Record<BlockType, BlockData>> = {
  heading: { text: "Nagłówek" },
  list: { items: ["Pierwsza", "Druga"] },
  quote: { text: "Cytat" },
  pullquote: { text: "Cytat" },
  code: { code: "const a = 1;" },
  callout: { text: "Ramka" },
  table: {
    rows: [
      ["A", "B"],
      ["1", "2"],
    ],
  },
  group: { children: [{ id: "child", type: "paragraph", data: { html: "Dziecko" } }] },
  row: { children: [{ id: "child", type: "paragraph", data: { html: "Dziecko" } }] },
  stack: { children: [{ id: "child", type: "paragraph", data: { html: "Dziecko" } }] },
  grid: { children: [{ id: "child", type: "paragraph", data: { html: "Dziecko" } }] },
  "comparison-table": {
    columns: ["Plan A", "Plan B"],
    rows: [{ feature: "Cecha", values: ["tak", "nie"] }],
  },
};

/** Wartości, których strona nie przyjmie w dowolnym kształcie. */
const SHAPED_TEXT: Record<string, readonly [string, string]> = {
  "embed.url": ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://vimeo.com/76979871"],
  "code.lang": ["ts", "python"],
  "stats-counter.value": ["120", "75"],
  "search.action": ["/szukaj", "/wyszukiwarka"],
};

/** Wartości kontrolki spoza listy pól, które odsłaniają sąsiednie pole. */
const REVEALING: Record<string, readonly Json[]> = {
  "data-map.scheme": ["diverging"],
};

/** Liczby, które muszą do siebie pasować (krawędzie jednego pasma). */
const SHAPED_NUMBER: Record<string, readonly [number, number]> = {
  "chart.min": [10, 20],
  "chart.max": [60, 40],
};

/** Sąsiednie dane, przy których pole ma co zmieniać na stronie. */
const ALONGSIDE: Record<string, BlockData> = {
  // Strona rysuje pasmo tylko ze źródłem albo oznaczone jako demonstracyjne.
  "chart.band.min": { demo: true },
  "chart.band.max": { demo: true },
  // Liczby nad słupkami stoją tylko przy jednej serii.
  "chart.showValues": { series: [{ name: "Seria", values: [12, 19, 14, 24] }] },
};

/** Dwie różne, poprawne liczby; krańce zakresu, gdy pole je ma. */
function numbers(
  type: BlockType,
  field: Extract<BlockField, { type: "number" }>,
  block: BlockData,
): readonly [number, number] {
  const shaped = SHAPED_NUMBER[`${type}.${field.key}`];
  if (shaped) return shaped;
  const min = field.min ?? 1;
  const max = typeof field.max === "function" ? field.max(block) : field.max;
  return [min, max ?? min + 7];
}

/** Dwie różne, poprawne wartości pola tekstowego. */
function texts(type: BlockType, field: BlockField): readonly [string, string] {
  const shaped = SHAPED_TEXT[`${type}.${field.key}`];
  if (shaped) return shaped;
  const key = field.key.replace(/[{}]/g, "");
  switch (field.type) {
    case "link":
      return [`https://example.org/${key}`, `https://example.org/${key}-2`];
    case "image":
      return [`https://cdn.example.com/${key}.png`, `https://cdn.example.com/${key}-2.png`];
    case "file":
      return [`https://cdn.example.com/${key}.mp4`, `https://cdn.example.com/${key}-2.mp4`];
    case "richtext":
      return [`<p>Treść ${key}</p>`, `<p>Inna treść ${key}</p>`];
    case "icon":
      return ["star", "heart"];
    case "color":
      return ["#112233", "#445566"];
    case "palette":
      return [BLOCK_PALETTE_KEYS[0], BLOCK_PALETTE_KEYS[1]];
    case "date":
      return ["2099-09-01T10:00", "2099-10-02T11:30"];
    case "month":
      return ["2026-01", "2026-02"];
    case "category":
      return ["stub-1", "stub-2"];
    case "menu":
      return ["main", "footer"];
    case "person":
      return ["person-1", "person-2"];
    default:
      return [`Tekst ${key}`, `Inny tekst ${key}`];
  }
}

/** Zmiany wartości, z których KAŻDA musi być widoczna na stronie. */
function variants(type: BlockType, field: BlockField, current: Json, block: BlockData): Json[] {
  switch (field.type) {
    case "switch":
      return [current !== true];
    case "number":
      return numbers(type, field, block).filter((value) => value !== current);
    case "select": {
      const options = typeof field.options === "function" ? field.options(block) : field.options;
      return options.map((option) => option.value).filter((value) => value !== current);
    }
    case "align":
      return (field.options ?? ["left", "center", "right"]).filter((value) => value !== current);
    case "checks":
      return field.options.map(({ value }) => {
        const names = field.default.filter((name) => name !== value);
        return names.length < field.default.length ? names : [...names, String(value)];
      });
    case "lines":
      return [["Inna pozycja"]];
    case "list":
      return [(current as Json[]).slice(0, 1)];
    case "object":
      return [];
    case "custom":
      return [...(REVEALING[`${type}.${field.key}`] ?? [])];
    default:
      return [texts(type, field)[1]];
  }
}

function sample(type: BlockType, field: ObjectField): BlockData;
function sample(type: BlockType, field: BlockField): Json;
function sample(type: BlockType, field: BlockField): Json {
  switch (field.type) {
    case "switch":
    case "select":
    case "align":
      return field.default;
    case "number":
      return field.default ?? numbers(type, field, {})[0];
    case "checks":
      return [...field.default];
    case "lines":
      return ["Pierwsza", "Druga"];
    case "object":
      return record(type, field.fields);
    case "list":
      return [record(type, field.fields), record(type, field.fields)].map((item) => ({
        ...field.create(),
        ...item,
      }));
    default:
      return texts(type, field)[0];
  }
}

/** Kilka pól `object` może dzielić klucz (dane osoby w dwóch grupach), więc się sumują. */
function record(type: BlockType, fields: readonly BlockField[]): BlockData {
  const data: BlockData = {};
  for (const field of fields) {
    // Kontrolka spoza listy pól zostaje przy danych nowego bloku.
    if (field.type === "custom") continue;
    const key = localizedKey(field.key, "pl");
    const value = sample(type, field);
    data[key] =
      field.type === "object"
        ? { ...(data[key] as BlockData | undefined), ...(value as BlockData) }
        : value;
  }
  return data;
}

/** Komplet danych bloku: każde pole wypełnione poprawną wartością. */
export function filledData(type: BlockType): BlockData {
  return {
    ...BLOCK_SPECS[type].create().data,
    ...CANVAS_CONTENT[type],
    ...record(type, BLOCK_FIELDS[type] ?? []),
  };
}

export interface FieldCase {
  /** `typ.pole`, a dla pozycji listy `typ.pole[].pole`. */
  name: string;
  field: BlockField;
  /** Wartość, z którą pole startuje w `put(current)`. */
  current: Json;
  variants: Json[];
  /** Pełne dane bloku z tą wartością pola; `undefined` = pola nie ma w dokumencie. */
  put: (value: Json | undefined) => BlockData;
}

/** Dane, przy których pole jest w panelu widoczne (`when`). */
function reveal(
  type: BlockType,
  fields: readonly BlockField[],
  field: BlockField,
  data: BlockData,
  block: BlockData,
) {
  if (!field.when || field.when(data)) return data;
  for (const other of fields) {
    const key = localizedKey(other.key, "pl");
    for (const value of variants(type, other, data[key] ?? null, block)) {
      const next = { ...data, [key]: value };
      if (field.when(next)) return next;
    }
  }
  throw new Error(`${type}.${field.key}: żadna wartość sąsiednich pól nie odsłania tego pola`);
}

function casesOf(
  type: BlockType,
  fields: readonly BlockField[],
  data: BlockData,
  write: (next: BlockData) => BlockData,
  path: string,
): FieldCase[] {
  return fields.flatMap((field) => {
    if (field.type === "custom") return [];
    const start = { ...data, ...ALONGSIDE[`${path}${field.key}`] };
    const shown = reveal(type, fields, field, start, write(start));
    const key = localizedKey(field.key, "pl");
    const current = shown[key] ?? null;
    if (field.type === "object") {
      const nested = (next: BlockData) => write({ ...shown, [key]: next });
      return casesOf(type, field.fields, current as BlockData, nested, `${path}${field.key}.`);
    }
    const own: FieldCase = {
      name: `${path}${field.key}`,
      field,
      current,
      variants: variants(type, field, current, write(shown)),
      put: (value) => {
        // Starsze klucze tego samego ustawienia też znikają: inaczej „brak pola"
        // sprawdzałby wartość spod dawnego klucza.
        const former = field.type === "switch" ? (field.aliases ?? []) : [];
        const rest = Object.fromEntries(
          Object.entries(shown).filter(([name]) => name !== key && !former.includes(name)),
        );
        return write(value === undefined ? rest : { ...rest, [key]: value });
      },
    };
    if (field.type !== "list") return [own];
    const [first, ...others] = current as BlockData[];
    const item = (next: BlockData) => write({ ...shown, [key]: [next, ...others] });
    return [own, ...casesOf(type, field.fields, first, item, `${path}${field.key}[].`)];
  });
}

/** Kontrolki spoza listy pól jako `typ.klucz` - ich skutek sprawdza osobny test. */
export const customFields = (type: BlockType): string[] =>
  (BLOCK_FIELDS[type] ?? [])
    .filter((field) => field.type === "custom")
    .map((field) => `${type}.${field.key}`);

export function fieldCases(type: BlockType): FieldCase[] {
  return casesOf(type, BLOCK_FIELDS[type] ?? [], filledData(type), (next) => next, `${type}.`);
}
