// SliderEditor: co panel zapisuje do dokumentu i co pokazuje bez zapisu.
// Rysunek slajdu ma własne testy (`src/lib/builder/__tests__/slider*.test.tsx`),
// a lista pozycji - `ItemList.test.tsx`.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ok, supabaseFromStub, type SupabaseFromStub } from "@/test/supabaseChain";
import { itemTitles, openItem } from "@/test/editorPanel";
import { enterNumber } from "@/test/numberField";
import type { Json, WidgetContent } from "@/lib/builder/types";
import {
  NAV_ARROW_VARIANT_VALUES,
  NAV_BG_STYLES,
  NAV_POSITIONS,
  SLIDER_RATIOS,
  SLIDER_ROUNDED_VALUES,
  SLIDER_VARIANTS,
} from "@/lib/builder/sliderOptions";
import { CAROUSEL_DEFAULTS } from "@/lib/theme/carouselDefaults";
import { SliderEditor } from "../SliderEditor";

const db: { current: SupabaseFromStub } = { current: supabaseFromStub() };

vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});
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
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => db.current.from(table),
    rpc: async () => ({ data: [], error: null }),
  },
}));
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
vi.mock("../ImageSlot", () => ({
  ImageSlot: (p: { label: string; value: string; onChange: (url: string) => void }) => (
    <div>
      <label>{p.label}</label>
      <input value={p.value} onChange={(e) => p.onChange(e.target.value)} />
    </div>
  ),
}));

type Row = Record<string, Json>;

function renderEditor(
  initial: WidgetContent,
  { lang = "pl", theme = {} }: { lang?: "pl" | "en"; theme?: object } = {},
) {
  const written: Array<[string, Json]> = [];
  function Host() {
    const [content, setContent] = useState(initial);
    return (
      <SliderEditor
        c={content}
        lang={lang}
        setContent={(key, value) => {
          written.push([key, value]);
          setContent((prev) => ({ ...prev, [key]: value }));
        }}
      />
    );
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["site_settings", "carousel_defaults"], { ...CAROUSEL_DEFAULTS, ...theme });
  const view = render(
    <QueryClientProvider client={client}>
      <Host />
    </QueryClientProvider>,
  );
  const last = (key: string) => written.filter(([k]) => k === key).at(-1)?.[1];
  return { ...view, written, last };
}

/** Pole po etykiecie; suwaki mają w niej bieżącą wartość, stąd wzorzec. */
function field(label: string | RegExp, root: HTMLElement = document.body): HTMLInputElement {
  const found = within(root)
    .getByText(label, { selector: "label" })
    .parentElement?.querySelector<HTMLInputElement>("input, textarea, select");
  if (!found) throw new Error(`test: brak pola „${String(label)}”`);
  return found;
}

const SLIDE_A: Row = {
  image: "https://cdn.test/a.jpg",
  title_pl: "Pierwszy",
  title_en: "First",
  // Bez pól w panelu (z dawnego podpięcia wpisu), ale edycja ich nie gubi.
  authorAvatar: "https://cdn.test/anna.png",
  authorSlug: "anna-nowak",
};
const SLIDE_B: Row = { image: "https://cdn.test/b.jpg", title_pl: "Drugi", title_en: "Second" };
const MANUAL: WidgetContent = { source: "manual", items: [SLIDE_A, SLIDE_B] };

beforeEach(() => {
  db.current = supabaseFromStub();
  db.current.setResponse(
    "posts",
    ok([{ id: "p-1", slug: "raport", title_pl: "Raport roczny", title_en: "Annual report" }]),
  );
  db.current.setResponse(
    "categories",
    ok([{ id: "c-1", slug: "gospodarka", name_pl: "Gospodarka" }]),
  );
  db.current.setResponse("tags", ok([{ id: "t-1", slug: "ue", name: "UE" }]));
  for (const table of ["pages", "post_categories", "post_tags"]) {
    db.current.setResponse(table, ok([]));
  }
});

describe("SliderEditor - opcje", () => {
  it.each([
    ["Proporcje", "ratio", "16/9", SLIDER_RATIOS],
    ["Zaokrąglenie", "rounded", "md", SLIDER_ROUNDED_VALUES],
    ["Pozycja", "navPosition", "mid", NAV_POSITIONS],
    ["Kształt strzałki", "navArrowVariant", "chevron", NAV_ARROW_VARIANT_VALUES],
    ["Tło strzałki", "navBgStyle", "glass", NAV_BG_STYLES],
    ["Sortowanie", "orderBy", "newest", ["newest", "oldest", "title"]],
  ])("„%s” (%s): domyślnie %s, wybór z całego katalogu", (label, key, def, values) => {
    const { last } = renderEditor({ source: "posts" });
    const select = field(label);
    expect(select.value).toBe(def);
    const options = Array.from(select.querySelectorAll("option"));
    expect(options.map((o) => o.value)).toEqual(values);
    // Brakujące tłumaczenie pokazałoby sam klucz.
    for (const option of options) expect(option.textContent).not.toContain("builder.");
    fireEvent.change(select, { target: { value: values.at(-1) } });
    expect(last(key)).toBe(values.at(-1));
  });

  it.each([
    ["Liczba slajdów", "limit", 5, 1, 20, "7"],
    ["Kolumny na komputerze", "columns", 3, 1, 4, "2"],
    ["Czas slajdu (ms)", "intervalMs", 4500, 1500, 20000, "6000"],
    ["Przyciemnienie zdjęcia", "overlayOpacity", 0.45, 0, 1, "0.25"],
  ])("„%s” (%s): domyślna, zakres i liczba z napisu", (label, key, def, min, max, text) => {
    const base: WidgetContent = { source: "posts", variant: "multi-card" };
    const { last } = renderEditor(base);
    expect(field(label).value).toBe(String(def));
    enterNumber(field(label), "99999");
    expect(last(key)).toBe(max);
    enterNumber(field(label), "0");
    expect(last(key)).toBe(min);
    // Puste pole wraca do wartości domyślnej.
    enterNumber(field(label), "");
    expect(field(label).value).toBe(String(def));
    cleanup();
    renderEditor({ ...base, [key]: text });
    expect(field(label).value).toBe(text);
  });

  it("bez zapisu przewijanie idzie za karuzelami motywu", () => {
    renderEditor(MANUAL, { theme: { autoplay: false, intervalMs: 8000 } });
    expect(field("Przewijaj samoczynnie").checked).toBe(false);
    expect(field("Czas slajdu (ms)").value).toBe("8000");
  });

  it.each([
    ["Zdjęcie", "showCover"],
    ["Tytuł", "showTitle"],
    ["Opis", "showExcerpt"],
    ["Przewijaj samoczynnie", "autoplay"],
  ])("„%s” (%s) jest domyślnie włączone, a napis „0” je wyłącza", (label, key) => {
    const { last } = renderEditor({ source: "posts" });
    expect(field(label).checked).toBe(true);
    fireEvent.click(field(label));
    expect(last(key)).toBe(false);
    cleanup();
    renderEditor({ source: "posts", [key]: "0" });
    expect(field(label).checked).toBe(false);
  });

  it("autor ma wspólną kontrolkę", () => {
    const { last } = renderEditor({ source: "posts" });
    enterNumber(screen.getByRole("spinbutton", { name: "Rozmiar zdjęcia autora (px)" }), "36");
    expect(last("authorAvatarSizePx")).toBe(36);
  });

  it.each([
    [/^Rozmiar \(/, "navSizePx", { "10": 28, "40": 40, "500": 96 }],
    // Koniec skali to koło (999), a nie 64 px.
    [/^Zaokrąglenie \(/, "navRoundedPx", { "8": 8, "64": 999 }],
    [/^Grubość linii/, "navArrowStroke", { "0.25": 0.5, "3": 3, "9": 4 }],
  ] as const)("suwak %s zapisuje %s w zakresie strony", (label, key, cases) => {
    const { last } = renderEditor({ source: "posts" });
    for (const [typed, saved] of Object.entries(cases)) {
      fireEvent.change(field(label), { target: { value: typed } });
      expect(last(key)).toBe(saved);
    }
  });

  it.each([
    ["Kolor tła", "navBgColor"],
    ["Kolor strzałki", "navArrowColor"],
  ])("„%s” zapisuje %s, a wyczyszczony - pusty napis", (label, key) => {
    const { last } = renderEditor({ source: "posts" });
    fireEvent.change(field(label), { target: { value: "#123456" } });
    expect(last(key)).toBe("#123456");
    fireEvent.change(field(label), { target: { value: "" } });
    expect(last(key)).toBe("");
  });
});

describe("SliderEditor - warianty", () => {
  it("każdy wariant z katalogu da się wybrać, a wybrany jest zaznaczony", () => {
    const { container, last } = renderEditor(MANUAL);
    const tiles = () =>
      Array.from(
        container.querySelectorAll<HTMLElement>(
          '[data-panel-section="content.slider.variant"] button[aria-pressed]',
        ),
      ).filter((button) => !button.closest("[inert]"));
    expect(tiles()).toHaveLength(SLIDER_VARIANTS.length);
    SLIDER_VARIANTS.forEach(({ value }, index) => {
      fireEvent.click(tiles()[index]);
      expect(last("variant")).toBe(value);
      expect(tiles().map((tile) => tile.getAttribute("aria-pressed") === "true")).toEqual(
        SLIDER_VARIANTS.map((v) => v.value === value),
      );
      // Liczbę kolumn czyta tylko karuzela kart.
      expect(screen.queryAllByText("Kolumny na komputerze")).toHaveLength(
        value === "multi-card" ? 1 : 0,
      );
    });
  });

  it("miniatury pokazują własne slajdy, a bez nich ostatnie wpisy z serwisu", async () => {
    const own = renderEditor(MANUAL);
    const previews = (root: HTMLElement) =>
      Array.from(root.querySelectorAll("[inert]"), (el) => el.textContent).join(" ");
    expect(previews(own.container)).toContain("Pierwszy");
    cleanup();

    const empty = { slug: "x", cover_image_url: null, title_pl: null, excerpt_pl: null };
    const cover = "https://cdn.test/c.png";
    db.current.setResponse(
      "posts",
      ok([{ slug: "raport", cover_image_url: cover, title_pl: "Raport 2026" }, empty]),
    );
    const { container } = renderEditor({ source: "posts", items: [] });
    await waitFor(() => expect(previews(container)).toContain("Raport 2026"));
    expect(previews(container)).not.toMatch(/null|undefined/);
  });
});

describe("SliderEditor - źródło slajdów", () => {
  it("wpisy z serwisu zastępują listę slajdów filtrami", () => {
    const { last } = renderEditor(MANUAL);
    expect(screen.queryByText("Liczba slajdów")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Wpisy z serwisu" }));
    expect(last("source")).toBe("posts");
    expect(screen.getByText("Liczba slajdów")).toBeInTheDocument();
    expect(itemTitles()).toEqual([]);
  });

  it("kategorie, tagi i wykluczone wpisy dają się zdjąć", async () => {
    const { last } = renderEditor({
      source: "posts",
      categorySlugs: "gospodarka",
      tagSlugs: "ue",
      excludeIds: "id-1, id-2",
    });
    for (const [label, key] of [
      ["Kategorie", "categorySlugs"],
      ["Tagi", "tagSlugs"],
    ]) {
      const box = screen.getByText(label, { selector: "label" }).parentElement as HTMLElement;
      await waitFor(() => expect(box.querySelector("span button")).not.toBeNull());
      fireEvent.click(box.querySelector("span button") as HTMLElement);
      expect(last(key)).toBe("");
    }
    fireEvent.click(screen.getByRole("button", { name: "Usuń: id-1" }));
    expect(last("excludeIds")).toBe("id-2");
  });
});

describe("SliderEditor - własne slajdy", () => {
  it.each([
    ["Obraz", "image", "https://cdn.test/c.jpg"],
    ["Tytuł (EN)", "title_en", "Opening"],
    ["Podtytuł (EN)", "subtitle_en", "Lead"],
    ["Link", "href", "/post/x"],
    ["Kategoria (EN)", "category_en", "Energy"],
    ["Kolor kategorii", "categoryColor", "#123456"],
    ["Autor", "author", "Jan Kowalski"],
    ["Czas czytania", "readTime", "5 min"],
  ])("„%s” zapisuje %s w otwartym slajdzie i niczego nie gubi", (label, key, value) => {
    const { written, last } = renderEditor(MANUAL, { lang: "en" });
    expect(written).toEqual([]);
    fireEvent.change(field(label, openItem("First")), { target: { value } });
    expect(last("items")).toEqual([{ ...SLIDE_A, [key]: value }, SLIDE_B]);
  });

  it("nowy slajd jest pusty, a uszkodzone wpisy nie robią wierszy", () => {
    const { last } = renderEditor({ source: "manual", items: ["x", null, SLIDE_A, SLIDE_B] });
    expect(itemTitles()).toEqual(["Pierwszy", "Drugi"]);
    fireEvent.click(screen.getByRole("button", { name: "Dodaj" }));
    expect(last("items")).toEqual([
      SLIDE_A,
      SLIDE_B,
      { image: "", title_pl: "", title_en: "", subtitle_pl: "", subtitle_en: "", href: "" },
    ]);
  });

  it("wpis podpina się identyfikatorem, a obraz staje się wyjątkiem od okładki", async () => {
    const { last } = renderEditor(MANUAL);
    const row = openItem("Drugi");
    fireEvent.focus(within(row).getByPlaceholderText(/Szukaj/));
    fireEvent.click(await within(row).findByRole("option", { name: "Raport roczny" }));
    expect((last("items") as Row[])[1]).toEqual({ ...SLIDE_B, postId: "p-1" });
    field("Inny obraz niż okładka wpisu", row);

    fireEvent.click(within(row).getByRole("button", { name: "Odepnij wpis" }));
    expect((last("items") as Row[])[1]).toEqual({ ...SLIDE_B, postId: "" });
    field("Obraz", row);
  });

  it("zapis listy liczy się z bieżącej treści widgetu", () => {
    const current: WidgetContent = { items: [{ ...SLIDE_A, readTime: "dopisane obok" }] };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SliderEditor
          c={{ source: "manual", items: [SLIDE_A] }}
          lang="pl"
          setContent={() => {}}
          updateContent={(change) => change(current)}
        />
      </QueryClientProvider>,
    );
    fireEvent.change(field("Link", openItem("Pierwszy")), { target: { value: "/a" } });
    expect(current.items).toEqual([{ ...SLIDE_A, readTime: "dopisane obok", href: "/a" }]);
  });
});
