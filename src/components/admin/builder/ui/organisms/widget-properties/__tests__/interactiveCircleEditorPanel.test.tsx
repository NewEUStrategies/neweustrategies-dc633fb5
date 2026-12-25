// InteractiveCircleEditor: ustawienia koła, tekst nad kołem i pozycje.
//
// Listy wyboru mają pokazywać to, co RYSUJE `InteractiveCircleWidget`: brak
// układu to półokrąg, a obrót działa tylko dla pełnego koła. Pola liczbowe mają
// własny plik (`interactiveCircleEditorRendererRange`), a kolejność, kopie
// i usuwanie pozycji - `ItemList.test.tsx`.
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Json, WidgetNode } from "@/lib/builder/types";
import { optionValues } from "@/test/builder/panels";
import { itemTitles, openItem } from "@/test/editorPanel";
import { InteractiveCircleEditor } from "../InteractiveCircleEditor";

vi.mock("@/components/admin/editor-panel/panelSections", async () =>
  (await import("@/test/editorPanel")).openPanelSectionsStub(),
);
vi.mock("@/components/ui/select", async () => {
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(await import("react"));
});
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
interface FieldStub {
  value?: string;
  onChange: (value: string) => void;
}
vi.mock("../../../molecules/LucideIconPicker", () => ({
  LucideIconPicker: ({ value, onChange }: FieldStub) => (
    <input value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("../../../molecules/PageUrlAutocomplete", () => ({
  PageUrlAutocomplete: ({ value, onChange }: FieldStub) => (
    <input value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("../../../molecules/RichHtmlField", () => ({
  RichHtmlField: ({ value, onChange }: FieldStub) => (
    <textarea value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

type Content = WidgetNode["content"];

function renderEditor(initial: Content, lang: "pl" | "en" = "pl") {
  const doc: { current: Content } = { current: initial };
  function Host() {
    const [content, setContent] = useState<Content>(initial);
    doc.current = content;
    return (
      <InteractiveCircleEditor
        c={content}
        lang={lang}
        setContent={(k, v) => setContent((prev) => ({ ...prev, [k]: v }))}
      />
    );
  }
  render(<Host />);
  return doc;
}

function field<T extends HTMLElement = HTMLInputElement>(label: string): T {
  const input = screen
    .getByText(label, { selector: "label" })
    .parentElement?.querySelector<T>("input, textarea, select");
  if (!input) throw new Error(`test: brak pola „${label}”`);
  return input;
}
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });

const item = (n: number): Record<string, Json> => ({
  label_pl: `Etap ${n}`,
  label_en: `Step ${n}`,
});

describe("InteractiveCircleEditor - ustawienia", () => {
  it.each([
    ["brak układu", {}, "semi", ["none", "pulse"], "none"],
    ["półokrąg z obrotem", { animation: "rotate" }, "semi", ["none", "pulse"], "none"],
    [
      "pełne koło z obrotem",
      { layout: "full", animation: "rotate" },
      "full",
      ["none", "rotate", "pulse"],
      "rotate",
    ],
  ])("%s: listy pokazują to, co rysuje strona", (_name, content, layout, animations, shown) => {
    renderEditor(content);
    const animation = field<HTMLSelectElement>("Animacja łuku");
    expect(field("Układ").value).toBe(layout);
    expect(optionValues(animation)).toEqual(animations);
    expect(animation.value).toBe(shown);
    expect(field("Zmiana pozycji").value).toBe("hover");
    expect(field("Autoodtwarzanie").value).toBe("off");
  });

  it.each([
    ["Układ", "layout", "semi"],
    ["Zmiana pozycji", "trigger", "click"],
    ["Animacja łuku", "animation", "rotate"],
    ["Autoodtwarzanie", "autoplay", "on"],
    ["Kolor łuku", "circleColor", "#7c3aed"],
    ["Tło pozycji", "itemBg", "#7c3aed"],
    ["Kolor ikony i nazwy", "itemColor", "#7c3aed"],
    ["Tło aktywnej pozycji", "activeBg", "#7c3aed"],
    ["Kolor na aktywnym tle", "activeColor", ""],
    ["Nagłówek (EN)", "title_en", "Our model"],
    ["Wstęp (EN)", "desc_en", "Four steps"],
  ])("„%s” zapisuje %s", (label, key, value) => {
    const before: Content = { layout: "full", title_pl: "Model", activeColor: "#101010" };
    const doc = renderEditor(before, "en");
    type(label, value);
    expect(doc.current).toEqual({ ...before, [key]: value });
  });

  it("czas pozycji jest tylko przy włączonym autoodtwarzaniu", () => {
    renderEditor({});
    expect(screen.queryByText("Czas pozycji (ms)")).toBeNull();
    type("Autoodtwarzanie", "on");
    expect(field("Czas pozycji (ms)").value).toBe("4000");
  });
});

describe("InteractiveCircleEditor - pozycje", () => {
  it("nowa pozycja ma komplet kluczy i kolejny numer, a lista kończy się na ośmiu", () => {
    const seven = Array.from({ length: 7 }, (_, i) => item(i + 1));
    const doc = renderEditor({ items: seven });
    const add = screen.getByRole<HTMLButtonElement>("button", { name: "Dodaj" });
    fireEvent.click(add);
    expect(doc.current.items).toEqual([
      ...seven,
      {
        icon: "Star",
        label_pl: "Pozycja 8",
        label_en: "Item 8",
        title_pl: "Pozycja 8",
        title_en: "Item 8",
        desc_pl: "",
        desc_en: "",
        href: "",
      },
    ]);
    expect(add.disabled).toBe(true);
  });

  it.each([
    ["Nazwa na kole (EN)", "label_en", "Plan"],
    ["Ikona", "icon", "heart"],
    ["Tytuł w środku koła (EN)", "title_en", "Planning"],
    ["Opis w środku koła (EN)", "desc_en", "We <b>plan</b>."],
    ["Link", "href", "/plan"],
  ])("„%s” zapisuje %s tylko w otwartej pozycji", (label, key, value) => {
    const doc = renderEditor({ items: [item(1), item(2)] }, "en");
    openItem("Step 2");
    type(label, value);
    expect(doc.current.items).toEqual([item(1), { ...item(2), [key]: value }]);
  });

  it("pozycja bez tłumaczenia pokazuje polską nazwę, a uszkodzone wpisy nie mają wierszy", () => {
    renderEditor({ items: [null, "x", item(1), { ...item(2), label_en: "" }, {}] }, "en");
    expect(itemTitles()).toEqual(["Step 1", "Etap 2", "Pozycja 3"]);
  });

  it("zapis idzie przez `updateContent`, od bieżącej treści widgetu", () => {
    const current: Content = { items: [{ ...item(1), href: "/w-tle" }] };
    const setContent = vi.fn();
    render(
      <InteractiveCircleEditor
        c={{ items: [item(1)] }}
        lang="pl"
        setContent={setContent}
        updateContent={(change) => change(current)}
      />,
    );
    type("Nazwa na kole (PL)", "Start");
    expect(current.items).toEqual([{ ...item(1), label_pl: "Start", href: "/w-tle" }]);
    expect(setContent).not.toHaveBeenCalled();
  });
});
