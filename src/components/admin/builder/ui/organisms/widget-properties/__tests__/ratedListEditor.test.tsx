// Panel listy z oceną. Zakresy, wartości domyślne i widoczność ustawień sprawdzają
// bramki schematów; tutaj jest własna lista pozycji i wybór źródła.
//
// Samą listę (kolejność, kopiowanie, usuwanie) sprawdza `ItemList.test.tsx`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/builder/memoryDb")).memorySupabase,
}));
vi.mock("@/components/admin/editor-panel/panelSections", async () =>
  (await import("@/test/editorPanel")).openPanelSectionsStub(),
);
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);

import "@/test/i18nReal";
import { renderWidgetEditor } from "@/test/builder/editorHost";
import { memoryDb } from "@/test/builder/memoryDb";
import { itemTitles, openItem } from "@/test/editorPanel";
import { enterNumber } from "@/test/numberField";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { RatedListView } from "@/components/builder/organisms/widget-view/RatedListView";
import { toJson, type Json, type WidgetContent } from "@/lib/builder/types";
import { RatedListEditor } from "../RatedListEditor";

type Row = Record<string, Json>;

const mount = (c: WidgetContent, lang: "pl" | "en" = "pl") =>
  renderWidgetEditor((props) => <RatedListEditor {...props} />, c, lang);

const field = (root: HTMLElement, label: string) =>
  within(root).getByLabelText<HTMLInputElement>(label);
const section = (id: string) => document.querySelector<HTMLElement>(`[data-panel-section="${id}"]`);

beforeEach(() => {
  memoryDb.reset();
  memoryDb.tables = {
    categories: [
      { id: "c1", slug: "gospodarka", name_pl: "Gospodarka" },
      { id: "c2", slug: "sport", name_pl: "Sport" },
    ],
    tags: [
      { id: "t1", slug: "raport", name: "Raport" },
      { id: "t2", slug: "archiwum", name: "Archiwum" },
    ],
  };
});
afterEach(cleanup);

describe("wpisy z serwisu", () => {
  it("wybór źródła zamienia własną listę i ocenę na wybór wpisów", () => {
    const { last } = mount({ source: "manual", items: [] });
    expect(section("content.Które wpisy")).toBeNull();
    expect(screen.getByLabelText("Pokaż ocenę")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Skąd brać pozycje"), { target: { value: "dynamic" } });
    expect(last("source")).toBe("dynamic");
    expect(section("content.Które wpisy")).not.toBeNull();
    expect(screen.queryByRole("group", { name: "Pozycje" })).toBeNull();
    // Wpisy nie mają oceny, więc przełącznik niczego by nie włączał.
    expect(screen.queryByLabelText("Pokaż ocenę")).toBeNull();
  });

  it.each([
    ["Tylko z kategorii", "categoriesFilter", "gospodarka"],
    ["Bez kategorii", "excludeCategories", "sport"],
    ["Tylko z tagami", "tagsFilter", "raport"],
    ["Bez tagów", "excludeTags", "archiwum"],
  ])("„%s”: zdjęcie ostatniej pozycji zapisuje pusty %s", async (label, key, slug) => {
    const { last } = mount({ source: "dynamic", [key]: slug });
    const box = screen.getByText(label, { selector: "label" }).parentElement as HTMLElement;
    await waitFor(() => expect(box.querySelector("span button")).not.toBeNull());
    fireEvent.click(box.querySelector("span button") as HTMLElement);
    expect(last(key)).toBe("");
  });

  it("wybrane i pominięte wpisy mają własne klucze", () => {
    const { last } = mount({
      source: "dynamic",
      postIdsFilter: "id-1, id-2",
      excludePostIds: "id-3, id-4",
    });
    fireEvent.click(screen.getByRole("button", { name: "Usuń: id-1" }));
    fireEvent.click(screen.getByRole("button", { name: "Usuń: id-3" }));
    expect(last("postIdsFilter")).toBe("id-2");
    expect(last("excludePostIds")).toBe("id-4");
  });
});

describe("własna lista", () => {
  const item = (n: number, over: Row = {}): Row => ({
    title_pl: `Pozycja ${n}`,
    title_en: `Item ${n}`,
    excerpt_pl: "",
    excerpt_en: "",
    author: "",
    rating: 0,
    href: "",
    ...over,
  });

  it.each([
    ["Tytuł (EN)", "title_en", "Report"],
    ["Zajawka (EN)", "excerpt_en", "Short lead"],
    ["Kategoria (EN)", "category_en", "Analysis"],
    ["Link", "href", "/post/raport"],
    ["Autor", "author", "Jan Nowak"],
    ["Format wpisu", "format", "gallery"],
  ])("„%s” zapisuje %s w otwartej pozycji", (label, key, value) => {
    const { last } = mount({ source: "manual", items: [item(1), item(2)] }, "en");
    fireEvent.change(field(openItem("Item 2"), label), { target: { value } });
    expect(last("items")).toEqual([item(1), item(2, { [key]: value })]);
  });

  it("format bez zapisu to „standard”", () => {
    mount({ source: "manual", items: [item(1)] });
    expect(field(openItem("Pozycja 1"), "Format wpisu").value).toBe("standard");
  });

  it("ocena przyjmuje ułamki i zero, domyka do 10, a samo wyjście z pola nie zapisuje", () => {
    const { writes } = mount({ source: "manual", items: [item(1, { rating: "15" })] });
    const rating = field(openItem("Pozycja 1"), "Ocena (0–10)");
    // Strona pisze zapisaną liczbę dosłownie, więc panel też jej nie ukrywa.
    expect(rating.value).toBe("15");
    fireEvent.focus(rating);
    fireEvent.blur(rating);
    enterNumber(rating, "abc");
    expect(writes("items")).toEqual([]);
    for (const typed of ["7.5", "0", "12"]) enterNumber(rating, typed);
    expect(writes("items").map((items) => (items as Row[])[0].rating)).toEqual([7.5, 0, 10]);
  });

  it.each([
    ["zapis dawny", "05.09.2026", "5 wrz 2026"],
    ["zapis bieżący", "2026-09-05", "5 wrz 2026"],
    ["nie data", "marzec", "Wybierz datę"],
  ])("data pozycji: %s w kalendarzu", (_name, date, shown) => {
    const { written, last } = mount({ source: "manual", items: [item(1, { date })] });
    const row = openItem("Pozycja 1");
    // Data, której strona nie pokaże, mówi redakcji dlaczego.
    expect(within(row).queryAllByText(/Nie rozumiemy daty „marzec”/)).toHaveLength(
      date === "marzec" ? 1 : 0,
    );
    const box = within(row).getByText("Data", { selector: "label" }).parentElement as HTMLElement;
    fireEvent.click(within(box).getByText(shown));
    expect(written).toEqual([]);
    fireEvent.click(within(document.body).getByRole("button", { name: /15/ }));
    expect((last("items") as Row[])[0].date).toMatch(/^\d{4}-\d{2}-15$/);
  });

  it("nowa pozycja ma teksty w obu językach, a uszkodzone wpisy nie robią wierszy", () => {
    const { last } = mount({ source: "manual", items: ["x", null, item(1), item(2)] });
    expect(itemTitles()).toEqual(["Pozycja 1", "Pozycja 2"]);
    fireEvent.click(screen.getByRole("button", { name: "Dodaj" }));
    expect(last("items")).toEqual([
      item(1),
      item(2),
      item(1, { title_pl: "Nowa pozycja", title_en: "New item" }),
    ]);
  });

  it("link wpisany w panelu włącza na stronie „Czytaj więcej”", () => {
    const { last } = mount({ source: "manual", items: [item(1)] });
    fireEvent.change(field(openItem("Pozycja 1"), "Link"), { target: { value: "/post/raport" } });
    const items = toJson(last("items"));
    cleanup();
    renderWithQueryClient(
      <RatedListView c={{ source: "manual", items, showReadMore: true }} lang="pl" />,
    );
    expect(document.querySelector(".rl-more")).toHaveAttribute("href", "/post/raport");
  });

  it("zapis listy liczy się z bieżącej treści widgetu", () => {
    const current: WidgetContent = { items: [item(1, { author: "Dopisany obok" })] };
    renderWithQueryClient(
      <RatedListEditor
        c={{ source: "manual", items: [item(1)] }}
        lang="pl"
        setContent={() => {}}
        updateContent={(change) => change(current)}
      />,
    );
    fireEvent.change(field(openItem("Pozycja 1"), "Link"), { target: { value: "/a" } });
    expect(current.items).toEqual([item(1, { author: "Dopisany obok", href: "/a" })]);
  });
});
