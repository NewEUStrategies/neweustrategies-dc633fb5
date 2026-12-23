// RatedListEditor: każda opcja ma JEDEN klucz, a pokazana wartość domyślna
// i zakres są tymi, które rysuje `RatedListView` (`ratedListQuery` dla wpisów
// z serwisu). Pomyłka klucza nie wywraca panelu: ustawienie po prostu nie działa.
//
// Samą listę pozycji (kolejność, kopiowanie, usuwanie) sprawdza `ItemList.test.tsx`.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { ok, supabaseFromStub, type SupabaseFromStub } from "@/test/supabaseChain";
import { itemTitles, openItem } from "@/test/editorPanel";
import { enterNumber } from "@/test/numberField";
import { toJson, type Json, type WidgetContent } from "@/lib/builder/types";
import { RatedListView } from "@/components/builder/organisms/widget-view/RatedListView";
import { RatedListEditor } from "../RatedListEditor";

const db: { current: SupabaseFromStub } = { current: supabaseFromStub() };

vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.current.from(table) },
}));
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(React);
});
vi.mock("@/components/ui/switch", async () => {
  const React = await import("react");
  const { radixSwitchStub } = await import("@/test/reactStubs");
  return radixSwitchStub(React);
});

type Row = Record<string, Json>;

function renderEditor(initial: WidgetContent, lang: "pl" | "en" = "pl") {
  const written: Array<[string, Json]> = [];
  function Host() {
    const [content, setContent] = useState(initial);
    return (
      <RatedListEditor
        c={content}
        lang={lang}
        setContent={(key, value) => {
          written.push([key, value]);
          setContent((prev) => ({ ...prev, [key]: value }));
        }}
      />
    );
  }
  renderWithQueryClient(<Host />);
  const writes = (key: string) => written.filter(([k]) => k === key).map(([, value]) => value);
  return { written, writes, last: (key: string) => writes(key).at(-1) };
}

/** Grupa opcji po identyfikatorze: te same etykiety powtarzają się w kilku. */
const section = (id: string): HTMLElement => {
  const found = document.querySelector<HTMLElement>(
    `[data-panel-section="content.ratedList.${id}"]`,
  );
  if (!found) throw new Error(`test: brak grupy ${id}`);
  return found;
};

function field(root: HTMLElement, label: string): HTMLInputElement {
  const found = within(root)
    .getByText(label, { selector: "label" })
    .parentElement?.querySelector<HTMLInputElement>("input, textarea, select");
  if (!found) throw new Error(`test: brak pola „${label}”`);
  return found;
}

const MANUAL: WidgetContent = { source: "manual", items: [] };

beforeEach(() => {
  db.current = supabaseFromStub();
  db.current.setResponse(
    "categories",
    ok([
      { id: "c1", slug: "gospodarka", name_pl: "Gospodarka" },
      { id: "c2", slug: "sport", name_pl: "Sport" },
    ]),
  );
  db.current.setResponse(
    "tags",
    ok([
      { id: "t1", slug: "raport", name: "Raport" },
      { id: "t2", slug: "archiwum", name: "Archiwum" },
    ]),
  );
  for (const table of ["post_categories", "post_tags", "posts", "pages"]) {
    db.current.setResponse(table, ok([]));
  }
});

describe("RatedListEditor - opcje listy", () => {
  // [grupa, etykieta, klucz, domyślna, minimum, maksimum]
  it.each([
    ["indexCounter", "Rozmiar (px)", "numberSizePx", 52, 12, 240],
    ["entryCategory", "Rozmiar (px)", "categorySizePx", 11, 8, 32],
    ["entryMeta", "Rozmiar (px)", "metaSizePx", 12, 8, 20],
    ["excerptSection", "Liczba linii", "excerptLines", 3, 1, 10],
    ["bookmark", "Rozmiar (px)", "bookmarkSizePx", 16, 10, 32],
    ["columnsSection", "Komputer", "columnsDesktop", 1, 1, 6],
    ["columnsSection", "Tablet", "columnsTablet", 1, 1, 6],
    ["columnsSection", "Telefon", "columnsMobile", 1, 1, 3],
    ["columnsSection", "Odstęp kolumn (px)", "columnGapPx", 24, 0, 120],
    ["columnsSection", "Odstęp wierszy (px)", "rowGapPx", 28, 0, 120],
    ["gridBorders", "Grubość (px)", "gridBorderWidthPx", 1, 0, 8],
    ["scrolling", "Maksymalna wysokość (px)", "scrollMaxHeightPx", 400, 120, 1200],
    ["scrolling", "Pozycji na stronę", "pageSize", 4, 1, 50],
    ["query", "Liczba wpisów", "numberOfPosts", 4, 1, 50],
    ["query", "Pomiń pierwsze wpisy", "postOffset", 0, 0, undefined],
  ] as const)("%s / „%s” (%s): domyślna i zakres strony", (id, label, key, def, min, max) => {
    const base: WidgetContent = {
      source: id === "query" ? "dynamic" : "manual",
      items: [],
      scrollingMode: key === "pageSize" ? "loadmore" : "scroll",
    };
    const { written, last } = renderEditor(base);
    const number = field(section(id), label);
    expect(number.value).toBe(String(def));
    enterNumber(number, "-5");
    // Wartość równa pokazanej nie jest zmianą, więc nie dokłada kroku historii.
    if (def === min) expect(written).toEqual([]);
    else expect(last(key)).toBe(min);
    enterNumber(number, "9999");
    expect(last(key)).toBe(max ?? 9999);
    cleanup();

    const stored = renderEditor({ ...base, [key]: "9999" });
    expect(field(section(id), label).value).toBe(String(max ?? 9999));
    expect(stored.written).toEqual([]);
  });

  it("kolumny na tablecie bez zapisu to najwyżej dwie, zapisana liczba wygrywa", () => {
    renderEditor({ ...MANUAL, columnsDesktop: "4" });
    expect(field(section("columnsSection"), "Tablet").value).toBe("2");
    cleanup();
    renderEditor({ ...MANUAL, columnsDesktop: 4, columnsTablet: 3 });
    expect(field(section("columnsSection"), "Tablet").value).toBe("3");
  });

  it("suwaki pokazują wartość strony i zapisują zero", () => {
    const { last } = renderEditor({ ...MANUAL, rowGapPx: 40, itemPaddingPx: 12 });
    const spacing = section("spacing");
    // Bez własnego odstępu pozycji strona bierze odstęp wierszy.
    for (const [root, label, key] of [
      [section("indexCounter"), "Przezroczystość (18%)", "numberOpacity"],
      [spacing, "Odstęp między pozycjami (px) - 40", "itemSpacingPx"],
      [spacing, "Margines wewnętrzny pozycji (px) - 12", "itemPaddingPx"],
    ] as const) {
      fireEvent.change(field(root, label), { target: { value: "0" } });
      expect(last(key)).toBe(0);
    }
  });

  it.each([
    ["dataSource", "Pokazuj ocenę (paski + liczba)", "showRating", true],
    ["entryCategory", "Pokazuj kategorię nad tytułem", "showCategory", false],
    ["entryCategory", "Wielkie litery", "categoryUppercase", true],
    ["entryMeta", "Pokazuj datę publikacji", "showDate", false],
    ["excerptSection", "Pokazuj zajawkę", "showExcerpt", true],
    ["readMoreSection", "Pokazuj „Czytaj więcej”", "showReadMore", false],
    ["bookmark", "Pokazuj ikonę zakładki", "showBookmark", false],
    ["postFormatIcon", "Pokazuj ikonę formatu (wideo / galeria itd.)", "showPostFormat", false],
  ])("%s / „%s” (%s): domyślnie %s, także z napisu", (id, label, key, def) => {
    const { last } = renderEditor(MANUAL);
    expect(field(section(id), label).checked).toBe(def);
    fireEvent.click(field(section(id), label));
    expect(last(key)).toBe(!def);
    cleanup();
    renderEditor({ ...MANUAL, [key]: String(!def) });
    expect(field(section(id), label).checked).toBe(!def);
  });

  it.each([
    ["indexCounter", "Krój pisma", "numberFont", "display", "serif"],
    ["indexCounter", "Grubość", "numberWeight", "700", "300"],
    ["indexCounter", "Pozycja", "numberPosition", "behind", "top"],
    ["entryCategory", "Grubość", "categoryWeight", "700", "500"],
    ["postTitle", "Grubość", "titleWeight", "700", "400"],
    ["postTitle", "Krój pisma", "titleFont", "display", "mono"],
    ["colorSchemeSection", "Schemat", "colorScheme", "auto", "dark"],
    ["gridBorders", "Tryb", "gridBorders", "none", "between"],
    ["scrolling", "Tryb", "scrollingMode", "none", "carousel"],
    ["query", "Format wpisu", "postFormatFilter", "all", "link"],
    ["query", "Kolejność", "orderBy", "last_published", "random"],
  ])("%s / „%s” (%s): domyślnie %s", (id, label, key, def, pick) => {
    const { last } = renderEditor({ source: id === "query" ? "dynamic" : "manual", items: [] });
    const select = field(section(id), label);
    expect(select.value).toBe(def);
    fireEvent.change(select, { target: { value: pick } });
    expect(select.value).toBe(pick);
    expect(last(key)).toBe(pick);
  });

  it.each([
    ["indexCounter", "Kolor (jasny tryb)", "numberColor"],
    ["indexCounter", "Kolor (ciemny tryb)", "numberColorDark"],
    ["entryCategory", "Kolor tekstu", "categoryColor"],
    ["entryCategory", "Kolor (ciemny tryb)", "categoryColorDark"],
    ["postTitle", "Kolor (jasny tryb)", "titleColor"],
    ["postTitle", "Kolor (ciemny tryb)", "titleColorDark"],
    ["postTitle", "Kolor po najechaniu", "titleHoverColor"],
    ["entryMeta", "Kolor (jasny tryb)", "metaColor"],
    ["entryMeta", "Kolor (ciemny tryb)", "metaColorDark"],
    ["excerptSection", "Kolor (jasny tryb)", "excerptColor"],
    ["excerptSection", "Kolor (ciemny tryb)", "excerptColorDark"],
    ["readMoreSection", "Kolor (jasny tryb)", "readMoreColor"],
    ["readMoreSection", "Kolor (ciemny tryb)", "readMoreColorDark"],
    ["bookmark", "Kolor", "bookmarkColor"],
    ["bookmark", "Kolor (ciemny tryb)", "bookmarkColorDark"],
    ["postFormatIcon", "Kolor ikony", "postFormatColor"],
    ["postFormatIcon", "Kolor (ciemny tryb)", "postFormatColorDark"],
    ["gridBorders", "Kolor", "gridBorderColor"],
  ])("%s / „%s” (%s): bez zapisu puste, wyczyszczone zapisuje pusty napis", (id, label, key) => {
    const { last } = renderEditor(MANUAL);
    const color = field(section(id), label);
    // Kolor motywu nie może wyglądać jak własny.
    expect(color.value).toBe("");
    fireEvent.change(color, { target: { value: "#abcdef" } });
    expect(last(key)).toBe("#abcdef");
    fireEvent.change(color, { target: { value: "" } });
    expect(last(key)).toBe("");
  });

  it("tekst „Czytaj więcej” ma wartość domyślną i klucz edytowanego języka", () => {
    const { last } = renderEditor(MANUAL, "en");
    const text = field(section("readMoreSection"), "Tekst (EN)");
    expect(text.value).toBe("Read more");
    fireEvent.change(text, { target: { value: "Continue" } });
    expect(last("readMoreText_en")).toBe("Continue");
  });

  it.each([
    ["none", []],
    ["carousel", []],
    ["scroll", ["Maksymalna wysokość (px)"]],
    ["loadmore", ["Pozycji na stronę"]],
  ])("przewijanie „%s” pokazuje tylko swoje pola", (scrollingMode, labels) => {
    renderEditor({ ...MANUAL, scrollingMode });
    const numbers = within(section("scrolling")).queryAllByRole("spinbutton");
    expect(numbers).toHaveLength(labels.length);
    for (const label of labels) field(section("scrolling"), label);
  });
});

describe("RatedListEditor - wpisy z serwisu", () => {
  it("wybór źródła zamienia listę i ocenę na pola zapytania", () => {
    const { last } = renderEditor(MANUAL);
    expect(screen.queryByText("Które wpisy pokazać")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Wpisy z serwisu" }));
    expect(last("source")).toBe("dynamic");
    expect(screen.getByText("Które wpisy pokazać")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Pozycje" })).toBeNull();
    // Wpisy nie mają oceny: zamiast martwego przełącznika jest wyjaśnienie.
    expect(screen.queryByText("Pokazuj ocenę (paski + liczba)")).toBeNull();
    expect(screen.getByText(/Ocena jest dostępna tylko dla ręcznej listy/)).toBeInTheDocument();
  });

  it.each([
    ["Tylko z kategorii", "categoriesFilter", "gospodarka"],
    ["Bez kategorii", "excludeCategories", "sport"],
    ["Tylko z tagami", "tagsFilter", "raport"],
    ["Bez tagów", "excludeTags", "archiwum"],
  ])("„%s”: zdjęcie ostatniej pozycji zapisuje pusty %s", async (label, key, slug) => {
    const { last } = renderEditor({ source: "dynamic", [key]: slug });
    const box = screen.getByText(label, { selector: "label" }).parentElement as HTMLElement;
    await waitFor(() => expect(box.querySelector("span button")).not.toBeNull());
    fireEvent.click(box.querySelector("span button") as HTMLElement);
    expect(last(key)).toBe("");
  });

  it("autorzy oraz wybrane i wykluczone wpisy mają własne klucze", () => {
    const { last } = renderEditor({
      source: "dynamic",
      postIdsFilter: "id-1, id-2",
      excludePostIds: "id-3, id-4",
    });
    const query = section("query");
    fireEvent.change(field(query, "Autorzy (po przecinku)"), { target: { value: "Nowa Osoba" } });
    expect(last("authorFilter")).toBe("Nowa Osoba");
    fireEvent.click(within(query).getByRole("button", { name: "Usuń: id-1" }));
    fireEvent.click(within(query).getByRole("button", { name: "Usuń: id-3" }));
    expect(last("postIdsFilter")).toBe("id-2");
    expect(last("excludePostIds")).toBe("id-4");
  });
});

describe("RatedListEditor - własna lista", () => {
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
    const { last } = renderEditor({ source: "manual", items: [item(1), item(2)] }, "en");
    fireEvent.change(field(openItem("Item 2"), label), { target: { value } });
    expect(last("items")).toEqual([item(1), item(2, { [key]: value })]);
  });

  it("format bez zapisu to „standard”", () => {
    renderEditor({ source: "manual", items: [item(1)] });
    expect(field(openItem("Pozycja 1"), "Format wpisu").value).toBe("standard");
  });

  it("ocena przyjmuje ułamki i zero, domyka do 10, a samo wyjście z pola nie zapisuje", () => {
    const { writes } = renderEditor({ source: "manual", items: [item(1, { rating: "15" })] });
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
    const { written, last } = renderEditor({ source: "manual", items: [item(1, { date })] });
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
    const { last } = renderEditor({ source: "manual", items: ["x", null, item(1), item(2)] });
    expect(itemTitles()).toEqual(["Pozycja 1", "Pozycja 2"]);
    fireEvent.click(screen.getByRole("button", { name: "Dodaj" }));
    expect(last("items")).toEqual([
      item(1),
      item(2),
      item(1, { title_pl: "Nowa pozycja", title_en: "New item" }),
    ]);
  });

  it("link wpisany w panelu włącza na stronie „Czytaj więcej”", () => {
    const { last } = renderEditor({ source: "manual", items: [item(1)] });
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
