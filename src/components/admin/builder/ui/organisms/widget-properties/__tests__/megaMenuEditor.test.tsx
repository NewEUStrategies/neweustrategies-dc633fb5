// MegaMenuEditor: kolumny -> linki -> karta wyróżniona. Zapis pola w środku nie
// może zdeptać sąsiadów, a panel pokazuje to, co rysuje `MegaMenu`.
// Samą listę pozycji sprawdza `ItemList.test.tsx`.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { ok, supabaseFromStub, type SupabaseFromStub } from "@/test/supabaseChain";
import { itemAction, itemRow, openItem } from "@/test/editorPanel";
import { enterNumber } from "@/test/numberField";
import type { Json, WidgetContent } from "@/lib/builder/types";
import { MEGA_MENU_ICON_NAMES } from "@/lib/megaMenu/showcaseIcons";
import { MegaMenuEditor } from "../MegaMenuEditor";

const db: { current: SupabaseFromStub } = { current: supabaseFromStub() };

vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(React);
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.current.from(table) },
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

function renderEditor(initial: WidgetContent, lang: "pl" | "en" = "pl") {
  const written: Array<[string, Json]> = [];
  function Host() {
    const [content, setContent] = useState(initial);
    return (
      <MegaMenuEditor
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
  const last = (key: string) => written.filter(([k]) => k === key).at(-1)?.[1];
  const column = () => (last("columns") as Row[])[0];
  return { written, last, column };
}

function field(label: string, root: HTMLElement = document.body): HTMLInputElement {
  const found = within(root)
    .getByText(label, { selector: "label" })
    .parentElement?.querySelector<HTMLInputElement>("input, textarea, select");
  if (!found) throw new Error(`test: brak pola „${label}”`);
  return found;
}

const LINKS: Row[] = [
  { label_pl: "Pierwszy", label_en: "First", href: "/jeden", icon: "book" },
  { label_pl: "Drugi", label_en: "Second", href: "/dwa" },
];
const LINK_COLUMN: Row = { id: "c-1", kind: "links", title_pl: "Usługi", links: LINKS };
const CATEGORY_COLUMN: Row = { id: "c-2", kind: "category", categorySlug: "gospodarka" };
const CARD: Row = { title_pl: "Raport", title_en: "Report", href: "/promo", focalX: 40 };

beforeEach(() => {
  db.current = supabaseFromStub();
  db.current.setResponse(
    "categories",
    ok([
      { slug: "gospodarka", name_pl: "Gospodarka", name_en: "Economy" },
      { slug: "energia", name_pl: "Energia", name_en: "Energy" },
    ]),
  );
  db.current.setResponse("posts", ok([]));
  db.current.setResponse("pages", ok([{ id: "p1", slug: "o-nas", title_pl: "O nas" }]));
});

describe("MegaMenuEditor - ustawienia menu", () => {
  it("tekst zapisuje się w edytowanym języku, link bez języka", () => {
    const { written } = renderEditor({}, "en");
    fireEvent.change(field("Tekst w menu (EN)"), { target: { value: "Solutions" } });
    fireEvent.change(field("Link tekstu"), { target: { value: "/produkty" } });
    expect(written).toEqual([
      ["trigger_en", "Solutions"],
      ["href", "/produkty"],
    ]);
  });

  it.each([
    ["Otwieranie", "triggerOn", "Po najechaniu", "Po kliknięciu", "click"],
    ["Układ", "layout", "Kolumny", "Karty", "showcase"],
  ])("„%s” (%s): domyślnie „%s”", (label, key, def, pick, value) => {
    const { last } = renderEditor({ [key]: "nieznane" });
    const group = screen.getByRole("group", { name: label });
    const button = (name: string) => within(group).getByRole("button", { name });
    expect(button(def)).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button(pick));
    expect(last(key)).toBe(value);
    expect(button(pick)).toHaveAttribute("aria-pressed", "true");
  });

  it("tylko stała szerokość ma pole pikseli; puste wraca do 1140", () => {
    const { last } = renderEditor({ widthPx: "1200" });
    expect(field("Szerokość menu").value).toBe("container");
    expect(screen.queryByText("Szerokość (px)")).toBeNull();
    fireEvent.change(field("Szerokość menu"), { target: { value: "fixed" } });
    const px = field("Szerokość (px)");
    expect(px.value).toBe("1200");
    for (const [typed, saved] of [
      ["100", 320],
      ["5000", 1920],
      // `MegaMenu` nie ma zapasu dla pustej szerokości stałej.
      ["", 1140],
    ] as const) {
      enterNumber(px, typed);
      expect(last("widthPx")).toBe(saved);
    }
  });
});

describe("MegaMenuEditor - kolumny linków", () => {
  it.each([
    ["Nagłówek kolumny (EN)", "title_en", "Services"],
    ["Link nagłówka", "href", "/kontakt"],
  ])("„%s” zapisuje %s i zostawia resztę kolumny", (label, key, value) => {
    const { last } = renderEditor({ columns: [LINK_COLUMN, CATEGORY_COLUMN] }, "en");
    fireEvent.change(field(label, openItem("Usługi")), { target: { value } });
    expect(last("columns")).toEqual([{ ...LINK_COLUMN, [key]: value }, CATEGORY_COLUMN]);
  });

  it.each([
    ["Nazwa (EN)", "label_en", "Changed"],
    ["Link", "href", "/nowy"],
    ["Opis (EN)", "desc_en", "Short"],
    ["Ikona", "icon", MEGA_MENU_ICON_NAMES[0]],
  ])("„%s” linku zapisuje %s tylko w tym linku", (label, key, value) => {
    const { column } = renderEditor({ columns: [LINK_COLUMN] }, "en");
    fireEvent.change(field(label, openItem("Second")), { target: { value } });
    expect(column()).toEqual({ ...LINK_COLUMN, links: [LINKS[0], { ...LINKS[1], [key]: value }] });
  });

  it("ikonę można zdjąć: zapisuje pusty napis", () => {
    const { column } = renderEditor({ columns: [LINK_COLUMN] });
    const icon = field("Ikona", openItem("Pierwszy"));
    expect(icon.value).toBe("book");
    const none = within(icon).getByRole<HTMLOptionElement>("option", { name: "Brak" });
    fireEvent.change(icon, { target: { value: none.value } });
    expect((column().links as Row[])[0].icon).toBe("");
  });

  it("nowa kolumna, link i karta mają teksty w obu językach", () => {
    const { column } = renderEditor({});
    const add = (group: string) => {
      const box = screen.getByRole("group", { name: group });
      fireEvent.click(within(box).getAllByRole("button", { name: "Dodaj" })[0]);
    };
    add("Kolumny");
    add("Linki");
    add("Karta wyróżniona");
    const link = { label_pl: "Nowy link", label_en: "New link", href: "" };
    expect(column()).toEqual({
      title_pl: "Nowa kolumna",
      title_en: "New column",
      links: [link, link],
      featured: { title_pl: "Tytuł", title_en: "Title" },
    });
  });

  it("nieznany rodzaj kolumny to linki, a uszkodzone wpisy nie robią wierszy", () => {
    const broken = {
      title_pl: "Stara",
      kind: "mozaika",
      links: ["x", null, LINKS[0]],
      featured: 7,
    };
    const { column } = renderEditor({ columns: ["x", null, broken] });
    itemRow("Stara");
    itemRow("Pierwszy");
    expect(screen.queryByText(/^Pozycja \d/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Wpisy z kategorii" }));
    expect(column()).toEqual({ ...broken, kind: "category" });
    expect(screen.queryByRole("group", { name: "Linki" })).toBeNull();
  });
});

describe("MegaMenuEditor - karta wyróżniona", () => {
  const withCard = (card: Row = CARD) => ({ columns: [{ ...LINK_COLUMN, featured: card }] });

  it.each([
    ["Tytuł (EN)", "title_en", "Lead"],
    ["Opis (EN)", "excerpt_en", "Short lead"],
    ["Link", "href", "/nowy"],
    ["Tekst przycisku (EN)", "cta_en", "Go"],
    ["Obraz", "image", "https://cdn.test/a.png"],
    ["Proporcje", "aspectRatio", "1/1"],
    ["Tło bez obrazu", "placeholderColor", "#123456"],
  ])("„%s” zapisuje %s i zostawia resztę karty", (label, key, value) => {
    const { column } = renderEditor(withCard(), "en");
    fireEvent.change(field(label, itemRow("Report")), { target: { value } });
    expect(column()).toEqual({ ...LINK_COLUMN, featured: { ...CARD, [key]: value } });
  });

  it("usunięcie zapisuje null, a karta jest najwyżej jedna", () => {
    const { column } = renderEditor(withCard());
    const box = screen.getByRole("group", { name: "Karta wyróżniona" });
    expect(within(box).getByRole("button", { name: "Dodaj" })).toBeDisabled();
    itemAction("Raport", "remove");
    expect(column()).toEqual({ ...LINK_COLUMN, featured: null });
  });

  it("najważniejsze miejsce obrazu: liczby i wskazanie na podglądzie", () => {
    const { column } = renderEditor(withCard({ ...CARD, image: "https://cdn.test/a.png" }));
    const axis = (name: string) =>
      screen.getByRole<HTMLInputElement>("spinbutton", { name: new RegExp(`${name} \\(%\\)`) });
    expect([axis("X").value, axis("Y").value]).toEqual(["40", "50"]);
    enterNumber(axis("X"), "10");
    enterNumber(axis("Y"), "900");
    expect(column().featured).toMatchObject({ ...CARD, focalX: 10, focalY: 100 });

    const canvas = document.querySelector(".cursor-crosshair") as HTMLElement;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
    fireEvent.mouseDown(canvas, { clientX: 150, clientY: 25 });
    expect(column().featured).toMatchObject({ ...CARD, focalX: 75, focalY: 25 });
  });

  it("bez obrazu nie ma czego kadrować", () => {
    renderEditor(withCard());
    expect(screen.queryByText("Najważniejsze miejsce obrazu")).toBeNull();
  });

  it.each([
    ["16/9", "16/9", "aspect-[16/9]"],
    ["4/3", "4/3", "aspect-[4/3]"],
    ["1/1", "1/1", "aspect-square"],
    ["3/4", "3/4", "aspect-[3/4]"],
    ["21/9", "16/10", "aspect-[16/10]"],
  ])("proporcje „%s” pokazują %s i taki sam kadr podglądu", (aspectRatio, shown, cls) => {
    renderEditor(withCard({ ...CARD, image: "https://cdn.test/a.png", aspectRatio }));
    expect(field("Proporcje").value).toBe(shown);
    expect(document.querySelector(".cursor-crosshair")).toHaveClass(cls);
  });
});

describe("MegaMenuEditor - kolumna wpisów z kategorii", () => {
  it("kategoria, liczba wpisów i link „Zobacz wszystkie” zapisują się w kolumnie", async () => {
    const { column } = renderEditor({ columns: [CATEGORY_COLUMN] });
    // Bez nagłówka wiersz nazywa się kategorią.
    itemRow("gospodarka");
    await screen.findByRole("option", { name: "Energia" });
    expect(field("Kategoria").value).toBe("gospodarka");
    fireEvent.change(field("Kategoria"), { target: { value: "energia" } });
    enterNumber(field("Liczba wpisów"), "6");
    const viewAll = field("Link „Zobacz wszystkie”");
    expect(viewAll.placeholder).toBe("/category/energia");
    fireEvent.change(viewAll, { target: { value: "/energia" } });
    const saved = { ...CATEGORY_COLUMN, categorySlug: "energia", viewAllHref: "/energia" };
    expect(column()).toEqual({ ...saved, postCount: 6 });
    fireEvent.change(field("Kategoria"), { target: { value: "__none" } });
    expect(column().categorySlug).toBe("");
  });

  it.each([
    ["brak", undefined, "4"],
    ["napis", "6", "6"],
    ["za duża", 20, "8"],
    ["zero", 0, "4"],
  ])("liczba wpisów (%s) jest taka jak na stronie; puste pole wraca do 4", (_l, stored, shown) => {
    renderEditor({
      columns: [{ ...CATEGORY_COLUMN, ...(stored != null && { postCount: stored }) }],
    });
    const count = field("Liczba wpisów");
    expect(count.value).toBe(shown);
    enterNumber(count, "");
    expect(count.value).toBe("4");
  });

  it("pusta odpowiedź bazy zostawia samo „Brak”", async () => {
    db.current.setResponse("categories", ok(null));
    renderEditor({ columns: [CATEGORY_COLUMN] });
    await vi.waitFor(() => expect(db.current.chainsFor("categories")).toHaveLength(1));
    await Promise.resolve();
    expect(field("Kategoria").querySelectorAll("option")).toHaveLength(1);
  });
});

it("zapis w głębi listy liczy się z bieżącej treści widgetu", () => {
  const beside = { ...LINKS[0], desc_pl: "dopisane obok" };
  const current: WidgetContent = {
    columns: [{ ...LINK_COLUMN, links: [beside], featured: { ...CARD, cta_pl: "obok" } }],
  };
  renderWithQueryClient(
    <MegaMenuEditor
      c={{ columns: [{ ...LINK_COLUMN, links: [LINKS[0]], featured: CARD }] }}
      lang="pl"
      setContent={() => {}}
      updateContent={(change) => change(current)}
    />,
  );
  const box = (name: string) => screen.getByRole("group", { name });
  fireEvent.change(field("Link", box("Linki")), { target: { value: "/a" } });
  fireEvent.change(field("Link", box("Karta wyróżniona")), { target: { value: "/b" } });
  expect(current.columns).toEqual([
    {
      ...LINK_COLUMN,
      links: [{ ...beside, href: "/a" }],
      featured: { ...CARD, cta_pl: "obok", href: "/b" },
    },
  ]);
});
