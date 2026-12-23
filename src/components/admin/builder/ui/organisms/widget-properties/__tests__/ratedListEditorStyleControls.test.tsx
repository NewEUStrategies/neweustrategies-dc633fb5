// RatedListEditor: sekcje stylu, układu i pozycje listy ręcznej.
//
// Plik-brat `ratedListEditor.test.tsx` pilnuje źródła danych, linku pozycji,
// kolumn tabletu i trybów przewijania. Tutaj stoi reszta panelu - każda
// kontrolka ma JEDEN klucz w treści i JEDNĄ wartość domyślną, a obie muszą
// zgadzać się z rendererem (`RatedListView`):
//  1. przełącznik bez zapisanej wartości stoi tak, jak renderer go stosuje,
//     a starsza treść z wartością logiczną zapisaną napisem jest czytana,
//  2. pole liczbowe (wspólny atom `ClampedNumberInput`) zapisuje liczbę
//     z zakresu renderera; pusty szkic nie jest zapisem (wyjście z pola
//     przywraca wartość dokumentu), a zero jest zapisem tam, gdzie mieści się
//     w zakresie (odstęp, grubość ramki), i domyka się do minimum tam, gdzie
//     nie jest rozmiarem,
//  3. pozycja listy ręcznej przyjmuje edycję pod kluczem edytowanej wersji
//     językowej, nie ruszając pozostałych pozycji.
//
// Atrapy: Radix Select (happy-dom nie otwiera warstwy) i Supabase (podpowiedzi
// taksonomii trybu dynamicznego). Słownik jest PRAWDZIWY - asercje mierzą
// napisy, które widzi redakcja.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { ok, supabaseFromStub, type SupabaseFromStub } from "@/test/supabaseChain";
import type { Json, WidgetContent } from "@/lib/builder/types";
import { RatedListEditor } from "../RatedListEditor";

const db: { current: SupabaseFromStub } = { current: supabaseFromStub() };

vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.current.from(table) },
}));
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(React);
});

type Row = Record<string, Json>;

function renderEditor(content: WidgetContent, lang: "pl" | "en" = "pl") {
  const calls: Array<[string, Json]> = [];
  renderWithQueryClient(
    <RatedListEditor c={content} lang={lang} setContent={(k, v) => void calls.push([k, v])} />,
  );
  const last = (key: string): Json | undefined => calls.filter(([k]) => k === key).at(-1)?.[1];
  const items = (): Row[] => (last("items") ?? []) as Row[];
  return { calls, last, items };
}

/**
 * Sekcja panelu po fragmencie tytułu. Zwinięta sekcja jest rozwijana - pola
 * o tej samej etykiecie („Kolor (light)", „Rozmiar (px)") powtarzają się
 * w kilku sekcjach, więc każda asercja patrzy tylko w swoją.
 */
function section(title: RegExp): HTMLElement {
  const toggle = screen
    .getAllByRole("button")
    .find((b) => b.hasAttribute("aria-expanded") && title.test(b.textContent ?? ""));
  if (!toggle) throw new Error(`test: brak sekcji ${String(title)}`);
  if (toggle.getAttribute("aria-expanded") === "false") fireEvent.click(toggle);
  return toggle.closest("[data-panel-section]") as HTMLElement;
}

function fieldIn(box: HTMLElement, label: string): HTMLInputElement & HTMLSelectElement {
  const node = within(box).getByText(label, { selector: "label" });
  const field = node.parentElement?.querySelector("input, select");
  if (!field) throw new Error(`test: brak pola pod „${label}"`);
  return field as HTMLInputElement & HTMLSelectElement;
}

beforeEach(() => {
  db.current = supabaseFromStub();
  for (const table of ["categories", "tags", "post_categories", "post_tags"]) {
    db.current.setResponse(table, ok([]));
  }
});
afterEach(cleanup);

describe("RatedListEditor - przełączniki widoczności", () => {
  it.each([
    [/Kategoria nad tytułem/, "Pokazuj kategorię nad tytułem", "showCategory", false],
    [/Kategoria nad tytułem/, "Wielkie litery", "categoryUppercase", true],
    [/Autor i data/, "Pokazuj datę publikacji", "showDate", false],
    [/Zajawka/, "Pokazuj zajawkę", "showExcerpt", true],
    [/Czytaj więcej/, "Pokazuj „Czytaj więcej”", "showReadMore", false],
    [/Zakładka/, "Pokazuj ikonę zakładki", "showBookmark", false],
    [/Ikona formatu/, "Pokazuj ikonę formatu (wideo / galeria itd.)", "showPostFormat", false],
  ])(
    "„%s / %s” bez zapisu stoi jak w rendererze i zapisuje odwrotność",
    (title, label, key, def) => {
      const { last } = renderEditor({ source: "manual", items: [] });
      const box = section(title);
      const toggle = within(box).getByLabelText(label) as HTMLInputElement;
      expect(toggle.checked).toBe(def);
      fireEvent.click(toggle);
      expect(last(key)).toBe(!def);
    },
  );

  it("ocena listy ręcznej jest domyślnie włączona i zapisuje wyłączenie", () => {
    const { last } = renderEditor({ source: "manual", items: [] });
    const toggle = screen.getByLabelText("Pokazuj ocenę (paski + liczba)") as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    expect(last("showRating")).toBe(false);
  });

  it("wartość logiczna zapisana napisem w starszej treści jest czytana jak w rendererze", () => {
    renderEditor({ source: "manual", items: [], showExcerpt: "false", showDate: "true" });
    expect(
      (within(section(/Zajawka/)).getByLabelText("Pokazuj zajawkę") as HTMLInputElement).checked,
    ).toBe(false);
    expect(
      (
        within(section(/Autor i data/)).getByLabelText(
          "Pokazuj datę publikacji",
        ) as HTMLInputElement
      ).checked,
    ).toBe(true);
  });
});

describe("RatedListEditor - pola liczbowe sekcji stylu i układu", () => {
  // [sekcja, etykieta, klucz, zapis (w zakresie renderera), wpis, zero ->]
  // Ostatnia kolumna: co zapisuje „0" - zero tam, gdzie mieści się w zakresie
  // (odstęp 0 px i ramka bez grubości to świadomy wybór), minimum renderera
  // tam, gdzie zero nie jest rozmiarem.
  const FIELDS = [
    [/Numeracja/, "Rozmiar (px)", "numberSizePx", 60, "80", 80, 12],
    [/Kategoria nad tytułem/, "Rozmiar (px)", "categorySizePx", 12, "14", 14, 8],
    [/Autor i data/, "Rozmiar (px)", "metaSizePx", 10, "13", 13, 8],
    [/Zajawka/, "Liczba linii", "excerptLines", 4, "5", 5, 1],
    [/Zakładka/, "Rozmiar (px)", "bookmarkSizePx", 18, "20", 20, 10],
    [/Kolumny/, "Komputer", "columnsDesktop", 4, "3", 3, 1],
    [/Kolumny/, "Tablet", "columnsTablet", 3, "2", 2, 1],
    [/Kolumny/, "Telefon", "columnsMobile", 2, "3", 3, 1],
    [/Kolumny/, "Odstęp kolumn (px)", "columnGapPx", 7, "32", 32, 0],
    [/Kolumny/, "Odstęp wierszy (px)", "rowGapPx", 7, "40", 40, 0],
    [/Linie między pozycjami/, "Grubość (px)", "gridBorderWidthPx", 7, "2", 2, 0],
  ] as const;

  it.each(FIELDS)(
    "%s / „%s” zapisuje liczbę pod %s; pusty szkic przywraca zapis dokumentu",
    (title, label, key, stored, typed, expected) => {
      const { calls, last } = renderEditor({ source: "manual", items: [], [key]: stored });
      const field = fieldIn(section(title), label);
      expect(field.value).toBe(String(stored));
      fireEvent.focus(field);
      fireEvent.change(field, { target: { value: typed } });
      expect(last(key)).toBe(expected);
      const writes = calls.length;
      fireEvent.change(field, { target: { value: "" } });
      fireEvent.blur(field);
      // Panel testowy nie odświeża treści, więc „dokument" to wciąż `stored`.
      expect(calls).toHaveLength(writes);
      expect(field.value).toBe(String(stored));
    },
  );

  it.each(FIELDS)(
    "%s / „%s”: wpis „0” pod %s ląduje jako %s",
    (title, label, key, stored, _typed, _expected, onZero) => {
      const { last } = renderEditor({ source: "manual", items: [], [key]: stored });
      const field = fieldIn(section(title), label);
      fireEvent.focus(field);
      fireEvent.change(field, { target: { value: "0" } });
      fireEvent.blur(field);
      expect(last(key)).toBe(onZero);
    },
  );

  it("bez zapisu pola pokazują wartości domyślne renderera", () => {
    renderEditor({ source: "manual", items: [] });
    expect(fieldIn(section(/Numeracja/), "Rozmiar (px)").value).toBe("52");
    expect(fieldIn(section(/Kategoria nad tytułem/), "Rozmiar (px)").value).toBe("11");
    expect(fieldIn(section(/Kolumny/), "Odstęp kolumn (px)").value).toBe("24");
    expect(fieldIn(section(/Kolumny/), "Odstęp wierszy (px)").value).toBe("28");
    expect(fieldIn(section(/Linie między pozycjami/), "Grubość (px)").value).toBe("1");
  });

  it("etykieta przezroczystości pokazuje procent bieżącej wartości", () => {
    renderEditor({ source: "manual", items: [], numberOpacity: 0.35 });
    expect(within(section(/Numeracja/)).getByText("Przezroczystość (35%)")).toBeTruthy();
  });

  it("etykiety suwaków odstępu i wypełnienia pokazują bieżącą wartość", () => {
    renderEditor({ source: "manual", items: [], itemSpacingPx: 12 });
    const box = section(/Odstępy/);
    expect(within(box).getByText("Odstęp między pozycjami (px) - 12")).toBeTruthy();
    expect(within(box).getByText("Margines wewnętrzny pozycji (px) - 0")).toBeTruthy();
  });
});

describe("RatedListEditor - listy wyboru i kolory", () => {
  it.each([
    [/Numeracja/, "Krój pisma", "numberFont", "display", "serif"],
    [/Numeracja/, "Grubość", "numberWeight", "700", "900"],
    [/Numeracja/, "Pozycja", "numberPosition", "behind", "top"],
    [/Kategoria nad tytułem/, "Grubość", "categoryWeight", "700", "500"],
    [/Tytuł wpisu/, "Grubość", "titleWeight", "700", "400"],
    [/Tytuł wpisu/, "Krój pisma", "titleFont", "display", "mono"],
    [/Schemat kolorów/, "Schemat", "colorScheme", "auto", "dark"],
    [/Linie między pozycjami/, "Tryb", "gridBorders", "none", "between"],
    [/Przewijanie/, "Tryb", "scrollingMode", "none", "carousel"],
  ])("%s / „%s” pokazuje %s domyślnie i zapisuje wybór pod %s", (title, label, key, def, pick) => {
    const { last } = renderEditor({ source: "manual", items: [] });
    const select = fieldIn(section(title), label);
    expect(select.value).toBe(def);
    fireEvent.change(select, { target: { value: pick } });
    expect(last(key)).toBe(pick);
  });

  it.each([
    [/Numeracja/, "Kolor (jasny tryb)", "numberColor"],
    [/Numeracja/, "Kolor (ciemny tryb)", "numberColorDark"],
    [/Kategoria nad tytułem/, "Kolor tekstu", "categoryColor"],
    [/Kategoria nad tytułem/, "Kolor (ciemny tryb)", "categoryColorDark"],
    [/Tytuł wpisu/, "Kolor (jasny tryb)", "titleColor"],
    [/Tytuł wpisu/, "Kolor (ciemny tryb)", "titleColorDark"],
    [/Tytuł wpisu/, "Kolor po najechaniu", "titleHoverColor"],
    [/Autor i data/, "Kolor (jasny tryb)", "metaColor"],
    [/Autor i data/, "Kolor (ciemny tryb)", "metaColorDark"],
    [/Zajawka/, "Kolor (jasny tryb)", "excerptColor"],
    [/Zajawka/, "Kolor (ciemny tryb)", "excerptColorDark"],
    [/Czytaj więcej/, "Kolor (jasny tryb)", "readMoreColor"],
    [/Czytaj więcej/, "Kolor (ciemny tryb)", "readMoreColorDark"],
    [/Zakładka/, "Kolor", "bookmarkColor"],
    [/Zakładka/, "Kolor (ciemny tryb)", "bookmarkColorDark"],
    [/Ikona formatu/, "Kolor ikony", "postFormatColor"],
    [/Ikona formatu/, "Kolor (ciemny tryb)", "postFormatColorDark"],
    [/Linie między pozycjami/, "Kolor", "gridBorderColor"],
  ])("%s / „%s” zapisuje kolor pod %s, a wyczyszczony - PUSTY napis", (title, label, key) => {
    const { last } = renderEditor({ source: "manual", items: [], [key]: "#101010" });
    const field = fieldIn(section(title), label);
    expect(field.value).toBe("#101010");
    fireEvent.change(field, { target: { value: "#abcdef" } });
    expect(last(key)).toBe("#abcdef");
    fireEvent.change(field, { target: { value: "" } });
    expect(last(key)).toBe("");
  });

  it("tekst „Czytaj więcej” ma domyślną wartość wersji językowej i zapisuje się pod jej kluczem", () => {
    const { last } = renderEditor({ source: "manual", items: [] }, "en");
    const field = fieldIn(section(/Czytaj więcej/), "Tekst (EN)");
    expect(field.value).toBe("Read more");
    fireEvent.change(field, { target: { value: "Continue" } });
    expect(last("readMoreText_en")).toBe("Continue");
  });

  it("tryb dynamiczny: format wpisów i kolejność zapisują wybraną opcję", () => {
    const { last } = renderEditor({ source: "dynamic" });
    const box = screen
      .getByText("Które wpisy pokazać")
      .closest("[data-panel-section]") as HTMLElement;
    const format = fieldIn(box, "Format wpisu");
    const order = fieldIn(box, "Kolejność");
    expect(format.value).toBe("all");
    expect(order.value).toBe("last_published");
    fireEvent.change(format, { target: { value: "video" } });
    fireEvent.change(order, { target: { value: "random" } });
    expect(last("postFormatFilter")).toBe("video");
    expect(last("orderBy")).toBe("random");
  });

  it("zmiana źródła zapisuje się w dokumencie", () => {
    const { last } = renderEditor({ source: "manual", items: [] });
    fireEvent.change(fieldIn(document.body, "Skąd brać materiały"), {
      target: { value: "dynamic" },
    });
    expect(last("source")).toBe("dynamic");
  });
});

describe("RatedListEditor - pozycje listy ręcznej", () => {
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
  const box = (n: number) =>
    screen.getByText(`Pozycja #${n}`).parentElement?.parentElement as HTMLElement;

  it.each([
    ["Tytuł (EN)", "title_en", "Report"],
    ["Zajawka (EN)", "excerpt_en", "Short lead"],
    ["Kategoria (EN)", "category_en", "Analysis"],
    ["Autor", "author", "Jan Nowak"],
  ])("pole „%s” drugiej pozycji zapisuje %s, nie ruszając pierwszej", (label, key, value) => {
    const { items } = renderEditor({ source: "manual", items: [item(1), item(2)] }, "en");
    const row = box(2);
    const field = within(row)
      .getByText(label, { selector: "label" })
      .parentElement?.querySelector("input, textarea") as HTMLInputElement;
    fireEvent.change(field, { target: { value } });
    expect(items()).toEqual([item(1), item(2, { [key]: value })]);
  });

  it.each([
    ["zapis dawny", "05.09.2026", "5 wrz 2026"],
    ["zapis bieżący", "2026-09-05", "5 wrz 2026"],
    ["coś, co nie jest datą", "marzec", "Wybierz datę"],
  ])("data pozycji: %s w kalendarzu", (_name, date, shown) => {
    const { items } = renderEditor({ source: "manual", items: [item(1, { date })] });
    const field = within(box(1)).getByText("Data", { selector: "label" })
      .parentElement as HTMLElement;
    fireEvent.click(within(field).getByRole("button", { name: shown }));
    expect(items()).toEqual([]);
    fireEvent.click(within(document.body).getByRole("button", { name: /15/ }));
    expect(items()[0]?.date).toMatch(/^\d{4}-\d{2}-15$/);
  });

  it("nieczytelna data mówi redakcji, dlaczego nie ma jej na stronie", () => {
    renderEditor({ source: "manual", items: [item(1, { date: "marzec" })] });
    expect(within(box(1)).getByText(/Nie rozumiemy daty „marzec”/)).toBeInTheDocument();
  });

  it("format pozycji: brak zapisu to „standard”, wybór zapisuje się w pozycji", () => {
    const { items } = renderEditor({ source: "manual", items: [item(1)] });
    const select = fieldIn(box(1), "Format wpisu");
    expect(select.value).toBe("standard");
    fireEvent.change(select, { target: { value: "gallery" } });
    expect(items()[0]).toEqual(item(1, { format: "gallery" }));
  });

  it("ocena wpisana śmieciem nie trafia ani do pola, ani do dokumentu (żadnego NaN)", () => {
    const { calls } = renderEditor({ source: "manual", items: [item(1, { rating: 8 })] });
    const rating = fieldIn(box(1), "Ocena (0–10)");
    fireEvent.focus(rating);
    fireEvent.change(rating, { target: { value: "abc" } });
    fireEvent.blur(rating);
    expect(rating.value).toBe("8");
    expect(calls).toEqual([]);
  });

  it("usunięcie pozycji zostawia pozostałe w kolejności", () => {
    const { items } = renderEditor({ source: "manual", items: [item(1), item(2), item(3)] });
    fireEvent.click(within(box(2)).getByRole("button", { name: "Usuń" }));
    expect(items()).toEqual([item(1), item(3)]);
  });

  it("dodanie seeduje pozycję ze wszystkimi polami listy", () => {
    const { items } = renderEditor({ source: "manual", items: [item(1)] });
    fireEvent.click(
      within(screen.getByText("Pozycje listy").parentElement as HTMLElement).getByRole("button"),
    );
    expect(items()).toEqual([item(1), item(1, { title_pl: "Nowa pozycja", title_en: "New item" })]);
  });
});
