// Opcje wykresu w CMS Gutenberg. Że każde pole zmienia stronę, pilnuje bramka
// `blockOptionsFidelity`; tu jest reszta: pola idące za rodzajem wykresu, odczyt
// zgodny z parserem, arkusz danych, źródła i pasmo, uwagi dla redaktora.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { mountForm } from "@/test/blockForm";
import { itemAction, itemTitles, openItem } from "@/test/editorPanel";
import { realT } from "@/test/i18nReal";
import { enterNumber } from "@/test/numberField";
import { KIND_CAPS } from "@/lib/charts/kindCaps";
import { CHART_KINDS } from "@/lib/charts/types";
import type { ClipboardTable } from "@/lib/charts/clipboardTable";
import type { Json } from "@/lib/blocks/types";
import { BLOCK_FIELDS } from "../blockForms";
import type { BlockData } from "../blockFields";

vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);
vi.mock("@/components/charts/Chart", () => ({
  Chart: ({ lang }: { lang: string }) => <div data-testid="preview" data-lang={lang} />,
}));

const t = realT("pl");
const label = (key: string) => t(`blockForm.${key}`);

const BASE: BlockData = {
  kind: "bar",
  categories: ["2023", "2024", "2025"],
  series: [
    { name: "Eksport", values: [10, 12, 14], colorSlot: 3 },
    { name: "Import", values: [5, 8, 9], colorSlot: 4 },
  ],
};

const mount = (data: BlockData = {}, lang: "pl" | "en" = "pl") =>
  mountForm(BLOCK_FIELDS.chart ?? [], { ...BASE, ...data }, lang);

const number = (key: string) =>
  screen.getByRole<HTMLInputElement>("spinbutton", { name: label(key) });
const select = (key: string) =>
  screen.getByRole<HTMLSelectElement>("combobox", { name: label(key) });
const text = (key: string) => screen.getByRole("textbox", { name: label(key) });
const pick = (key: string, value: string) => fireEvent.change(select(key), { target: { value } });
const options = (key: string) => Array.from(select(key).options, (option) => option.text);

describe("rodzaj wykresu", () => {
  it.each([
    [
      "znany `kind` wygrywa z `variant` innego bloku",
      { kind: "donut", variant: "minimal" },
      "donut",
    ],
    ["szybki przełącznik nad blokiem zapisuje `variant`", { kind: "bar", variant: "line" }, "line"],
    ["nieznany rysuje się jako kolumny", { kind: "nie-ma-takiego" }, "bar"],
  ])("lista pokazuje to, co rysuje strona: %s", (_case, data, shown) => {
    mount(data);
    expect(select("chartKind")).toHaveValue(shown);
  });

  /** Ustawienia zależne od rodzaju: zdolność rysownika, rola i nazwa pola. */
  const SETTINGS = [
    ["stacking", "switch", "stacked"],
    ["legend", "switch", "legend"],
    ["grid", "switch", "gridLines"],
    ["valueLabels", "switch", "valueLabels"],
    ["direction", "combobox", "metricDirection"],
    ["target", "spinbutton", "targetLine"],
    ["band", "spinbutton", "bandFrom"],
    ["band", "spinbutton", "bandTo"],
    ["band", "combobox", "bandSource"],
    ["band", "switch", "bandDemo"],
    ["forecast", "spinbutton", "forecastFrom"],
    ["forecastBand", "spinbutton", "forecastBand"],
    ["smoothing", "spinbutton", "smoothing"],
    ["palette", "combobox", "chartPalette"],
  ] as const;

  it.each(CHART_KINDS)("%s: formularz ma tylko ustawienia, które ten rodzaj rysuje", (kind) => {
    mount({ kind, target: 25, band: { min: 10, max: 20 } });
    const shown = SETTINGS.filter(([, role, key]) =>
      screen.queryByRole(role, { name: label(key) }),
    );
    expect(shown.map(([, , key]) => key)).toEqual(
      SETTINGS.filter(([cap]) => KIND_CAPS[kind][cap]).map(([, , key]) => key),
    );
  });

  it("ukryte pole wraca z wartością razem z rodzajem, który je rysuje", () => {
    const form = mount({ target: 25 });
    pick("chartKind", "pie");
    expect(screen.queryByRole("spinbutton", { name: label("targetLine") })).toBeNull();
    pick("chartKind", "bar");
    expect(number("targetLine")).toHaveValue("25");
    expect(form.data.target).toBe(25);
  });
});

describe("pola czytają zapis tak samo jak wykres", () => {
  it.each<[string, BlockData, string, string]>([
    ["cel z bloku", { target: { value: 5 } }, "targetLine", "5"],
    ["cel z widgetu", { target: 5 }, "targetLine", "5"],
    ["cel z arkusza", { target: "\u22122,5" }, "targetLine", "-2.5"],
    ["krawędź pasma napisem", { band: { min: "1 200,5", max: 9 } }, "bandFrom", "1200.5"],
    ["prognoza napisem", { kind: "line", forecastFrom: "1" }, "forecastFrom", "2"],
    ["wygładzenie napisem", { kind: "line", smoothing: "0.3" }, "smoothing", "30"],
    ["brak wygładzenia", { kind: "line" }, "smoothing", "55"],
    ["brak wysokości", {}, "height", "320"],
    ["wysokość, której wykres nie zna", { height: "wysoko" }, "height", "320"],
    ["wysokość ponad to, co narysuje strona", { height: 99999 }, "height", "640"],
    ["liczba obserwacji", { sampleSize: 1200 }, "sampleSize", "1200"],
    ["obiekt zamiast liczby", { sampleSize: { n: 5 } }, "sampleSize", ""],
  ])("%s", (_case, data, key, shown) => {
    mount(data);
    expect(number(key)).toHaveValue(shown);
  });

  it("obiekt zamiast tekstu daje puste pole", () => {
    mount({
      title: { pl: "Tytuł" },
      unit: ["%"],
      caption: { pl: "x" },
      metric: { name: { a: 1 } },
    });
    for (const key of ["title", "unit", "chartCaption", "metricName"]) {
      expect(text(key)).toHaveValue("");
    }
  });

  it("liczby zapisują się w jednostkach wykresu", () => {
    const form = mount({ kind: "line" });
    enterNumber(number("targetLine"), "1 234,5");
    enterNumber(number("smoothing"), "40");
    enterNumber(number("forecastFrom"), "2");
    enterNumber(number("forecastBand"), "7,5");
    expect(form.data).toMatchObject({
      target: 1234.5,
      smoothing: 0.4,
      forecastFrom: 1,
      forecastBandPct: 7.5,
    });
    enterNumber(number("targetLine"), "");
    expect(form.data.target).toBeNull();
  });
});

describe("źródła i pasmo optimum", () => {
  const SOURCES: Json[] = [
    { id: "s1", author: "Eurostat", title: "Raport" },
    { id: "s2", title: "", url: "" },
    { id: "s3", author: "GUS", url: "https://stat.gov.pl" },
  ];

  it("lista źródeł pasma zna tylko te, które strona pokaże", () => {
    const form = mount({ band: { min: 2, max: 4 }, sources: SOURCES });
    expect(options("bandSource")).toEqual([
      label("bandNoSource"),
      "Eurostat - Raport",
      "GUS - https://stat.gov.pl",
    ]);
    pick("bandSource", "s1");
    expect(form.data.band).toEqual({ min: 2, max: 4, sourceId: "s1" });
  });

  it("krawędź zapisuje się bez ruszania reszty pasma", () => {
    const form = mount({ band: { min: 2, max: 4, sourceId: "s9", demo: true } });
    enterNumber(number("bandTo"), "6,5");
    expect(form.data.band).toEqual({ min: 2, max: 6.5, sourceId: "s9", demo: true });
  });

  it("pasmo, którego strona nie narysuje, ma pod sobą powód", () => {
    const why = label("bandWithoutSource");
    const form = mount({ band: { min: 2, max: 4 }, sources: SOURCES });
    expect(screen.getByText(why)).toBeInTheDocument();
    pick("bandSource", "s1");
    expect(screen.queryByText(why)).toBeNull();

    form.replace({ ...BASE, band: { min: 2, max: 4, demo: true } });
    expect(screen.queryByText(why)).toBeNull();
    form.replace({ ...BASE, band: { min: 2 } });
    expect(screen.queryByText(why)).toBeNull();
  });

  it("nowe źródło nie przejmuje pasma po usuniętym", () => {
    const form = mount({
      band: { min: 2, max: 4, sourceId: "s1" },
      sources: [{ id: "s1", title: "Raport" }],
    });
    itemAction("Raport", "remove");
    expect(screen.getByText(label("bandWithoutSource"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("common.add") }));
    fireEvent.change(text("sourceTitle"), { target: { value: "Inny raport" } });
    const [added] = form.data.sources as { id: string; title: string }[];
    expect(added.title).toBe("Inny raport");
    expect(added.id).not.toBe("s1");
    expect(options("bandSource")).toEqual([label("bandNoSource"), "Inny raport"]);
    expect(screen.getByText(label("bandWithoutSource"))).toBeInTheDocument();
  });

  it("zmiana jednego źródła zostawia pozostałe", () => {
    const form = mount({ sources: SOURCES });
    expect(itemTitles()).toHaveLength(3);
    openItem("Raport");
    pick("reliability", "A");
    fireEvent.change(text("publisher"), { target: { value: "Urząd Publikacji UE" } });
    expect(form.data.sources).toEqual([
      { ...(SOURCES[0] as object), reliability: "A", publisher: "Urząd Publikacji UE" },
      SOURCES[1],
      SOURCES[2],
    ]);
  });
});

describe("objaśnienie wskaźnika", () => {
  it("pyta o szczegóły dopiero, gdy jest skrót", () => {
    const form = mount();
    expect(screen.queryByRole("textbox", { name: label("metricFormula") })).toBeNull();
    fireEvent.change(text("metricName"), { target: { value: "ROIC" } });
    fireEvent.change(text("metricFormula"), { target: { value: "NOPAT / kapitał" } });
    expect(form.data.metric).toEqual({ name: "ROIC", formula: "NOPAT / kapitał" });
  });
});

describe("uwagi dla redaktora - z parą, przy której ich nie ma", () => {
  const row = (count: number, values: number[]): Json[] =>
    Array.from({ length: count }, (_, i) => ({ name: `S${i + 1}`, values }));
  const names = (count: number) => Array.from({ length: count }, (_, i) => `k${i}`);
  const HISTORY = Array.from({ length: 20 }, (_, i) => (i % 7) + 1);

  it.each<[string, RegExp, BlockData, BlockData]>([
    [
      "więcej serii niż barw odróżnialnych przy daltonizmie",
      /Powyżej 6 kolorów kategorialnych/,
      { kind: "line", series: row(7, [1, 2]) },
      { kind: "line", series: row(6, [1, 2]) },
    ],
    [
      "zbyt wiele wycinków",
      /Tarcza powyżej 5 kategorii/,
      { kind: "pie", categories: names(7), series: row(1, [30, 20, 15, 12, 10, 8, 5]) },
      { kind: "bar", categories: names(7), series: row(1, [30, 20, 15, 12, 10, 8, 5]) },
    ],
    [
      "udziały nie do odróżnienia",
      /Udziały różnią się o mniej niż 3 punkty procentowe/,
      { kind: "donut", categories: names(4), series: row(1, [26, 25, 30, 19]) },
      { kind: "donut", categories: names(4), series: row(1, [10, 20, 30, 40]) },
    ],
    [
      "kolor serii, który na mostku znaczy spadek",
      /terakota \(slot 6\)/,
      { kind: "waterfall", series: [{ name: "EBITDA", values: [100, -20, 80], colorSlot: 6 }] },
      { kind: "bar", series: [{ name: "EBITDA", values: [100, -20, 80], colorSlot: 6 }] },
    ],
    [
      "prognoza bez pasma niepewności",
      /Prognoza bez pasma niepewności/,
      { kind: "line", forecastFrom: 1 },
      { kind: "line", forecastFrom: 1, forecastBandPct: 10 },
    ],
    [
      "rodzaj niepasujący do danych",
      /Beeswarm/,
      { kind: "histogram", categories: names(5), series: row(1, [1, 2, 3, 4, 5]) },
      { kind: "histogram", categories: names(20), series: row(1, HISTORY) },
    ],
    [
      "brak zdania o tym, czego wykres nie pokazuje",
      /Podpis bez zdania „czego nie pokazuje”/,
      {},
      { notesHidden: "Nie pokazuje inflacji." },
    ],
    [
      "liczby nad słupkami przy kilku seriach",
      /tylko przy jednej serii danych/,
      { showValues: true },
      { showValues: true, series: row(1, [1, 2, 3]) },
    ],
  ])("%s", (_case, note, present, absent) => {
    const first = mount(present);
    const found = screen.getByText(note);
    expect(found.textContent).not.toContain("{{");
    first.unmount();
    mount(absent);
    expect(screen.queryByText(note)).toBeNull();
  });
});

describe("kolory", () => {
  it("lista „seriesColors” zapisuje kolor przy swojej serii", () => {
    const form = mount({ palette: "categorical" });
    fireEvent.click(screen.getByRole("button", { name: "Kolor serii Import" }));
    fireEvent.click(screen.getByRole("radio", { name: /indygo/i }));
    const series = form.data.series as { name: string; colorSlot: number }[];
    expect(series.map(({ name }) => name)).toEqual(["Eksport", "Import"]);
    expect(series[0].colorSlot).toBe(3);
    expect(series[1].colorSlot).not.toBe(4);
    expect(form.writes).toHaveLength(1);
  });

  it("wyróżnić można każdą serię po nazwie, a na tarczy wycinek", () => {
    const form = mount();
    expect(options("accentSeries")).toEqual(["Eksport", "Import"]);
    pick("accentSeries", "1");
    expect(form.data.accentSeries).toBe(1);
    pick("chartKind", "pie");
    expect(options("accentSlice")).toEqual([label("largestSlice"), "2023", "2024", "2025"]);
    pick("accentSlice", "0");
    expect(form.data.accentCategory).toBe(0);
    pick("accentSlice", "");
    expect(form.data.accentCategory).toBe("");
  });
});

describe("arkusz danych", () => {
  const openSheet = () => {
    fireEvent.click(screen.getByRole("button", { name: "Otwórz arkusz" }));
    return screen.getByRole("dialog", { name: "Arkusz danych wykresu" });
  };
  const pasteInto = (target: Element, content: string) => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { getData: (type: string) => (type === "text/plain" ? content : "") },
    });
    fireEvent(target, event);
  };
  const table = (over: Partial<ClipboardTable> = {}): ClipboardTable => ({
    rows: [
      ["", "Import", "Nowa"],
      ["2021", "1", "2"],
    ],
    source: "tsv",
    cells: 6,
    truncated: false,
    ...over,
  });

  it("panel mówi, ile jest danych, a okno pokazuje wykres w języku treści", () => {
    mount({}, "en");
    expect(screen.getByText("Kategorie: 3, serie: 2")).toBeInTheDocument();
    const sheet = openSheet();
    expect(within(sheet).getByTestId("preview")).toHaveAttribute("data-lang", "en");
  });

  it("zakres wklejony w komórkę to jeden zapis, a „Przywróć” wraca do danych sprzed otwarcia", () => {
    const form = mount();
    const sheet = openSheet();
    pasteInto(within(sheet).getByRole("textbox", { name: "2024 - Eksport" }), "20\t30\n40\t50");
    expect(form.writes).toHaveLength(1);
    expect(form.data.series).toEqual([
      { name: "Eksport", values: [10, 20, 40], colorSlot: 3 },
      { name: "Import", values: [5, 30, 50], colorSlot: 4 },
    ]);
    fireEvent.click(within(sheet).getByRole("button", { name: "Przywróć" }));
    expect(form.data).toMatchObject(BASE);
  });

  it("zamknięcie okna zapisuje liczbę z komórki, w której stoi kursor", async () => {
    const form = mount();
    const sheet = openSheet();
    const cell = within(sheet).getByRole("textbox", { name: "2023 - Eksport" });
    cell.focus();
    fireEvent.change(cell, { target: { value: "77" } });
    fireEvent.click(within(sheet).getByText("Zamknij", { selector: "button" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const [first] = form.data.series as { values: number[] }[];
    expect(first.values[0]).toBe(77);
  });

  it("przesunięta seria zabiera swój kolor i wyróżnienie", () => {
    const form = mount({ accentSeries: 1, palette: "categorical" });
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole("button", { name: "Działania na serii Import" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Przesuń w lewo" }));
    expect(form.writes).toHaveLength(1);
    const series = form.data.series as { name: string; colorSlot: number }[];
    expect(series.map(({ name, colorSlot }) => [name, colorSlot])).toEqual([
      ["Import", 4],
      ["Eksport", 3],
    ]);
    expect(form.data.accentSeries ?? 0).toBe(0);
  });

  it("tabela wklejona na kanwie otwiera arkusz z podglądem i jednym zapisem zastępuje dane", () => {
    const form = mount({ palette: "categorical" });
    form.paste(table());
    expect(form.writes).toHaveLength(0);
    const preview = screen.getByRole("dialog", { name: "Wklejanie tabeli" });
    expect(within(preview).queryByText(/przekraczają limit/)).toBeNull();
    fireEvent.click(within(preview).getByRole("button", { name: "Zastosuj" }));
    expect(form.writes).toHaveLength(1);
    expect(form.data.categories).toEqual(["2021"]);
    const series = form.data.series as { name: string; colorSlot: number }[];
    expect(series.map(({ name }) => name)).toEqual(["Import", "Nowa"]);
    expect(series[0].colorSlot).toBe(4);
    expect(screen.getByRole("dialog", { name: "Arkusz danych wykresu" })).toBeInTheDocument();
  });

  it("obcięta wklejka mówi, że wczytano tylko początek", () => {
    mount().paste(table({ truncated: true }));
    expect(
      screen.getByText(/przekraczają limit - wczytano tylko ich początek/),
    ).toBeInTheDocument();
  });

  it("plik zastępuje dane jednym zapisem dopiero po „Zastosuj”", async () => {
    const form = mount({ title: "Handel" });
    const sheet = openSheet();
    const input = sheet.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("brak pola pliku");
    fireEvent.change(input, {
      target: { files: [new File([";Eksport;Import\n2021;120;80\n2022;130;90"], "dane.csv")] },
    });
    const preview = await screen.findByRole("dialog", { name: "Import tabeli z pliku" });
    expect(form.writes).toHaveLength(0);
    fireEvent.click(within(preview).getByRole("button", { name: "Zastosuj" }));
    expect(form.writes).toHaveLength(1);
    expect(form.data).toMatchObject({
      title: "Handel",
      categories: ["2021", "2022"],
      series: [
        { name: "Eksport", values: [120, 130] },
        { name: "Import", values: [80, 90] },
      ],
    });
  });
});
