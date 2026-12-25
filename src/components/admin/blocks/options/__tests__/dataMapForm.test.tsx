// Opcje mapy danych w CMS Gutenberg: arkusz krajów, wskazane państwa, skala barw
// i uwagi. Że pola zmieniają stronę, pilnuje bramka `blockOptionsFidelity`.
// Geometrię serwuje `public/geo`, więc nazwy krajów są takie, jakie widzi redaktor.
import { readFileSync } from "node:fs";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { mountForm } from "@/test/blockForm";
import { realT } from "@/test/i18nReal";
import { enterNumber } from "@/test/numberField";
import { installWidgetGateFetch } from "@/test/widgetGateEnvironment";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import { readClipboardTable } from "@/lib/charts/clipboardTable";
import { parseDataMapConfig } from "@/lib/charts/parse";
import { GEO_ASSET_URL } from "@/lib/charts/types";
import { BLOCK_FIELDS } from "../blockForms";
import type { BlockData } from "../blockFields";

vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);
installWidgetGateFetch();

const t = realT("pl");
const label = (key: string) => t(`blockForm.${key}`);

const BASE: BlockData = {
  region: "europe",
  animate: false,
  values: [
    { id: "PL", value: 12 },
    { id: "DE", value: 30 },
  ],
};

const mount = (data: BlockData = {}, lang: "pl" | "en" = "pl") =>
  mountForm(BLOCK_FIELDS["data-map"] ?? [], { ...BASE, ...data }, lang);

const select = (name: string) => screen.getByRole<HTMLSelectElement>("combobox", { name });
const pick = (name: string, value: string) => fireEvent.change(select(name), { target: { value } });

const pasted = (text: string) => {
  const table = readClipboardTable({ text });
  if (!table) throw new Error("schowek bez tabeli");
  return table;
};

it("nowa mapa startuje od pięciu klas, a treść bez tych kluczy zostaje skalą ciągłą", () => {
  const fresh = BLOCK_SPECS["data-map"].create().data;
  const scale = { scheme: "blue", classes: 5, method: "quantile" };
  expect(parseDataMapConfig(fresh)).toMatchObject(scale);
  expect(parseDataMapConfig({ values: [] })).toMatchObject({ scheme: "blue", classes: 0 });
});

describe("arkusz krajów („values”)", () => {
  const openSheet = () => {
    fireEvent.click(screen.getByRole("button", { name: "Otwórz arkusz" }));
    return screen.getByRole("dialog", { name: t("mapEditor.dialog.title") });
  };

  it("nazwa kraju staje się kodem, a każda zmiana to jeden zapis", async () => {
    const form = mount();
    expect(screen.getByText("Kraje: 2")).toBeInTheDocument();
    const grid = within(openSheet()).getByRole("table", { name: "Dane mapy - kraj i wartość" });
    expect(await within(grid).findByText("Polska")).toBeInTheDocument();
    const code = screen.getByRole("textbox", { name: "Kod albo nazwa kraju, wiersz 2" });
    fireEvent.focus(code);
    fireEvent.change(code, { target: { value: "Czechy" } });
    fireEvent.blur(code);
    expect(form.writes).toHaveLength(1);
    expect(form.data.values).toEqual([
      { id: "PL", value: 12 },
      { id: "CZ", value: 30 },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Dodaj kraj" }));
    expect(form.writes).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Przywróć" }));
    expect(form.data).toEqual(BASE);
  });

  it("nazwy krajów są w języku treści, a napisy okna w języku panelu", async () => {
    mount({}, "en");
    const grid = within(openSheet()).getByRole("table", { name: "Dane mapy - kraj i wartość" });
    expect(await within(grid).findByText("Poland")).toBeInTheDocument();
  });

  it("tabela wklejona na kanwie otwiera arkusz z podglądem i jednym zapisem zastępuje dane", () => {
    const form = mount();
    form.paste(pasted("Kraj\tWartość\nPL\t1\nFR\t2"));
    const preview = screen.getByRole("dialog", { name: "Wklejanie tabeli" });
    expect(form.writes).toHaveLength(0);
    fireEvent.click(within(preview).getByRole("button", { name: "Zastosuj" }));
    expect(form.writes).toHaveLength(1);
    expect(form.data.values).toEqual([
      { id: "PL", value: 1 },
      { id: "FR", value: 2 },
    ]);
  });

  it("nazwy krajów z pliku stają się kodami, dane zmienia dopiero „Zastosuj”", async () => {
    const form = mount({ title: "Eksport" });
    const input = openSheet().querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("brak pola pliku");
    fireEvent.change(input, {
      target: { files: [new File(["Kraj;Wartość\nPolska;5\nFrancja;7,5"], "mapa.csv")] },
    });
    const preview = await screen.findByRole("dialog", { name: "Import tabeli z pliku" });
    expect(form.writes).toHaveLength(0);
    fireEvent.click(within(preview).getByRole("button", { name: "Zastosuj" }));
    expect(form.writes).toHaveLength(1);
    expect(form.data).toMatchObject({
      title: "Eksport",
      values: [
        { id: "PL", value: 5 },
        { id: "FR", value: 7.5 },
      ],
    });
  });
});

describe("wskazane państwa („focusCountries”)", () => {
  const country = () => t("mapEditor.focus.country");
  const compare = () => t("mapEditor.focus.compare");

  it("jedno państwo, porównanie z drugim i powrót do całego regionu", () => {
    const form = mount();
    expect(screen.queryByRole("combobox", { name: compare() })).toBeNull();
    pick(country(), "PL");
    expect(form.data.focusCountries).toBe("PL");
    pick(compare(), "DE");
    expect(form.data.focusCountries).toBe("PL,DE");
    fireEvent.click(screen.getByRole("switch", { name: t("mapEditor.focus.divisions") }));
    expect(form.data.showDivisions).toBe(false);
    pick(country(), "");
    expect(form.data.focusCountries).toBeNull();
    expect(form.data.values).toEqual(BASE.values);
  });
});

describe("skala barw", () => {
  /** Kody krajów regionu z tego samego pliku, który rysuje mapę. */
  const countriesOf = (region: keyof typeof GEO_ASSET_URL): string[] => {
    const asset = JSON.parse(readFileSync(`public${GEO_ASSET_URL[region]}`, "utf8"));
    return (asset as { countries: { id: string }[] }).countries.map(({ id }) => id);
  };
  const legend = () => {
    const box = document.querySelector<HTMLElement>("[data-map-legend-preview]");
    if (!box) throw new Error("brak podglądu legendy");
    return within(box);
  };

  it("schemat („scheme”), klasy i metoda zapisują się osobno", () => {
    const form = mount({ classes: 5 });
    const group = screen.getByRole("radiogroup", { name: label("colorScheme") });
    fireEvent.click(within(group).getByRole("radio", { name: /łupkowy/i }));
    pick(label("mapMethod"), "equal");
    pick(label("mapClasses"), "0");
    expect(form.data).toMatchObject({ scheme: "slate", method: "equal", classes: 0 });
    expect(form.writes).toHaveLength(3);
    // Skala ciągła nie dzieli wartości, więc pole metody znika.
    expect(screen.queryByRole("combobox", { name: label("mapMethod") })).toBeNull();
  });

  it("środek skali jest tylko przy schemacie rozbieżnym i przyjmuje przecinek", () => {
    const form = mount({ midpoint: "2,5" });
    const name = label("scaleMidpoint");
    expect(screen.queryByRole("spinbutton", { name })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /rozbieżny/i }));
    const midpoint = screen.getByRole("spinbutton", { name });
    expect(midpoint).toHaveValue("2.5");
    enterNumber(midpoint, "0,5");
    expect(form.data.midpoint).toBe(0.5);
    enterNumber(midpoint, "");
    expect(form.data.midpoint).toBeNull();
  });

  it("legenda obiecuje „brak danych” tylko wtedy, gdy jakiś kraj regionu jest pusty", async () => {
    const codes = countriesOf("south-america");
    const values = codes.map((id, i) => ({ id, value: i + 1 }));
    const full = mount({ region: "south-america", classes: 5, values });
    await waitFor(() => expect(legend().queryByText(/brak danych/)).toBeNull());
    full.unmount();

    const [, ...rest] = values;
    mount({ region: "south-america", classes: 5, values: rest });
    expect(legend().getByText(/brak danych/)).toBeInTheDocument();
  });
});

describe("uwagi dla redaktora", () => {
  it("mapa bez zdania o brakach prosi o nie, a z nim już nie", () => {
    const note = t("mapEditor.block.missingNotes");
    const bare = mount();
    expect(screen.getByText(note)).toBeInTheDocument();
    bare.unmount();
    mount({ notesHidden: "Kosowo bez danych." });
    expect(screen.queryByText(note)).toBeNull();
  });
});
