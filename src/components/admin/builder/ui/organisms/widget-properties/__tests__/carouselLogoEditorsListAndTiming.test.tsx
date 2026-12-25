// Karuzela okrężna, karuzela z paskiem postępu i pasek logotypów: klucze pól
// pozycji oraz to, że panel pokazuje te same czasy i przełączniki, co strona -
// także dla treści z importu (50 ms, "false", 0). Wcześniej panel pokazywał
// 50 ms, a strona kręciła co sekundę.
//
// Atrapy: i18n (echo klucza) i pola, które potrzebują sieci (obraz, link).
import { describe, it, expect, vi } from "vitest";
import { useState, type ComponentType } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Json, WidgetContent } from "@/lib/builder/types";
import { parseCircularCarouselItems } from "@/lib/builder/circularCarousel";
import { parseProgressCarouselItems } from "@/lib/builder/progressCarousel";
import { itemAction, openItem } from "@/test/editorPanel";
import { enterNumber } from "@/test/numberField";
import { CircularCarouselEditor } from "../CircularCarouselEditor";
import { ProgressCarouselEditor } from "../ProgressCarouselEditor";
import { LogoCloudEditor } from "../LogoCloudEditor";
import type { EditorProps, UpdateContent } from "../shared";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});
vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
vi.mock("@/components/admin/builder/ui/molecules/PageUrlAutocomplete", () => ({
  PageUrlAutocomplete: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="link" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("../ImageSlot", () => ({
  ImageSlot: (p: { label: string; value: string; onChange: (v: string) => void }) => (
    <input aria-label={p.label} value={p.value} onChange={(e) => p.onChange(e.target.value)} />
  ),
}));

type Row = Record<string, Json>;

function renderStateful(
  Editor: ComponentType<EditorProps>,
  initial: WidgetContent,
  lang: "pl" | "en" = "en",
) {
  const written: Array<[string, Json]> = [];
  function Host() {
    const [content, setContent] = useState(initial);
    return (
      <Editor
        c={content}
        lang={lang}
        setContent={(k, v) => {
          written.push([k, v]);
          setContent((prev) => ({ ...prev, [k]: v }));
        }}
      />
    );
  }
  render(<Host />);
  return { written, rows: () => (written.at(-1)?.[1] ?? []) as Row[] };
}

const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const add = () => fireEvent.click(screen.getByRole("button", { name: "common.add" }));

const EDITORS = [
  {
    name: "karuzela okrężna",
    Editor: CircularCarouselEditor,
    ns: "builder.circularCarouselEditor",
    key: "items",
    items: [
      { id: "a", title_pl: "A", title_en: "A-en" },
      { id: "b", title_pl: "B", title_en: "B-en" },
    ],
    title: "B-en",
    fields: [
      ["tag", "tag_en"],
      ["title", "title_en"],
      ["desc", "desc_en"],
      ["link", "href"],
    ],
    added: {
      id: expect.stringMatching(/^card-/),
      href: "",
      tag_pl: "",
      tag_en: "",
      title_pl: "Karta 3",
      title_en: "Card 3",
      desc_pl: "",
      desc_en: "",
    },
    timing: { key: "autoPlayInterval", label: "interval", fallback: 4000, min: 1000, max: 30000 },
    switches: { autoPlay: true, showCounter: true, showDots: true, showArrows: true },
  },
  {
    name: "karuzela z paskiem postępu",
    Editor: ProgressCarouselEditor,
    ns: "builder.progressCarouselEditor",
    key: "items",
    items: [
      { value: "a", title_pl: "A", title_en: "A-en" },
      { value: "b", title_pl: "B", title_en: "B-en" },
    ],
    title: "B-en",
    fields: [
      ["img", "img"],
      ["title", "title_en"],
      ["desc", "desc_en"],
      ["link", "href"],
    ],
    added: {
      value: expect.stringMatching(/^slide-/),
      img: "",
      href: "",
      title_pl: "Slajd 3",
      title_en: "Slide 3",
      desc_pl: "",
      desc_en: "",
    },
    timing: { key: "duration", label: "duration", fallback: 5000, min: 1000, max: 30000 },
    switches: { vertical: false, showDesc: true },
  },
  {
    name: "pasek logotypów",
    Editor: LogoCloudEditor,
    ns: "builder.logoCloudEditor",
    key: "logos",
    items: [{ label: "Alfa" }, { label: "Beta" }],
    title: "Beta",
    fields: [
      ["label", "label"],
      ["src", "src"],
      ["link", "href"],
      ["alt", "alt"],
    ],
    added: { label: "Logo 3", src: "", href: "", alt: "" },
    timing: { key: "speedSeconds", label: "speed", fallback: 40, min: 8, max: 180 },
    switches: { pauseOnHover: true, fadeEdges: true, grayscale: true },
  },
] as const;

describe.each(EDITORS)("$name", (editor) => {
  const { Editor, ns, key, items, timing } = editor;
  const content = { [key]: items } as unknown as WidgetContent;
  /** Pola dwujęzyczne mają na końcu etykiety język treści. */
  const label = (name: string, target = "") =>
    name === "link" ? name : `${ns}.${name}(lang=EN)${target.endsWith("_en") ? " (EN)" : ""}`;

  it("pole pozycji zapisuje swój klucz w edytowanym języku i nie rusza reszty", () => {
    const { rows } = renderStateful(Editor, content);
    openItem(editor.title);
    const edited: Record<string, unknown> = { ...items[1] };
    for (const [name, target] of editor.fields) {
      fireEvent.change(field(label(name, target)), { target: { value: `/${name}` } });
      edited[target] = `/${name}`;
      expect(rows()).toEqual([items[0], edited]);
    }
  });

  it("nowa pozycja ma komplet kluczy obu języków", () => {
    const { written } = renderStateful(Editor, content);
    add();
    expect(written).toEqual([[key, [...items, editor.added]]]);
  });

  it("zapis idzie przez zmianę bieżącej treści, gdy panel ją podaje", () => {
    const current = { [key]: [items[0]] } as unknown as WidgetContent;
    const updateContent: UpdateContent = (change) => change(current);
    const setContent = vi.fn();
    render(<Editor c={content} lang="en" setContent={setContent} updateContent={updateContent} />);
    add();
    expect(setContent).not.toHaveBeenCalled();
    expect(current[key]).toEqual([items[0], editor.added]);
  });

  it.each([["nie-tablica"], [[null, 7, { title_en: 7, label: {}, img: 3 }]]])(
    "uszkodzona lista %j nie wywraca panelu",
    (stored) => {
      const { written } = renderStateful(Editor, { [key]: stored } as WidgetContent);
      expect(screen.getByRole("button", { name: "common.add" })).toBeInTheDocument();
      expect(written).toEqual([]);
    },
  );

  it("nagłówek zapisuje się w edytowanym języku", () => {
    const { written } = renderStateful(Editor, { heading_pl: "Partnerzy" });
    expect(field(label("heading")).value).toBe("");
    fireEvent.change(field(label("heading")), { target: { value: "Partners" } });
    expect(written).toEqual([["heading_en", "Partners"]]);
  });

  describe("czas", () => {
    const input = () => field(label(timing.label));

    it.each([
      ["brak wartości", undefined, timing.fallback],
      ["wartość za mała", 3, timing.min],
      ["wartość za duża", 99_999, timing.max],
    ])("%s: panel pokazuje to, co strona, i niczego nie zapisuje", (_name, stored, shown) => {
      const { written } = renderStateful(
        Editor,
        stored === undefined ? {} : { [timing.key]: stored },
      );
      expect(input().value).toBe(String(shown));
      expect(written).toEqual([]);
    });

    it("liczba spoza zakresu zapisuje się przycięta, a puste pole nie zapisuje nic", () => {
      const { written } = renderStateful(Editor, {});
      enterNumber(input(), "99999");
      enterNumber(input(), "1");
      enterNumber(input(), "");
      expect(written).toEqual([
        [timing.key, timing.max],
        [timing.key, timing.min],
      ]);
    });
  });

  it("przełącznik startuje jak na stronie i zapisuje wartość logiczną", () => {
    const { written } = renderStateful(Editor, {});
    const switches = Object.entries(editor.switches);
    for (const [name, on] of switches) {
      const toggle = screen.getByRole("switch", { name: label(name) });
      expect(toggle).toHaveAttribute("aria-checked", String(on));
      fireEvent.click(toggle);
    }
    expect(written).toEqual(switches.map(([name, on]) => [name, !on]));
  });
});

it.each([
  [
    CircularCarouselEditor,
    EDITORS[0].ns,
    { autoPlay: "false", showDots: 0, showArrows: "no" },
    false,
  ],
  [ProgressCarouselEditor, EDITORS[1].ns, { showDesc: "0" }, false],
  [ProgressCarouselEditor, EDITORS[1].ns, { vertical: "true" }, true],
] as const)("przełączniki z importu czytane jak na stronie (%#)", (Editor, ns, stored, on) => {
  renderStateful(Editor, stored);
  for (const name of Object.keys(stored)) {
    expect(screen.getByRole("switch", { name: `${ns}.${name}(lang=EN)` })).toHaveAttribute(
      "aria-checked",
      String(on),
    );
  }
});

// Klucz liczony z tytułu zmieniałby się z każdą literą: podgląd wracałby wtedy
// do pierwszego slajdu w trakcie pisania.
it.each([
  ["karta", CircularCarouselEditor, "id", parseCircularCarouselItems, EDITORS[0].items],
  ["slajd", ProgressCarouselEditor, "value", parseProgressCarouselItems, EDITORS[1].items],
] as const)("%s dodana i skopiowana ma własny, stały klucz", (_name, Editor, key, parse, items) => {
  const { rows } = renderStateful(Editor, { items } as unknown as WidgetContent);
  add();
  itemAction("A-en", "duplicate");
  const saved = rows();
  expect(saved).toHaveLength(4);
  const keysOf = (list: Row[]) => parse({ items: list }, "en").map((item) => Object(item)[key]);
  expect(new Set(saved.map((row) => row[key])).size).toBe(4);
  expect(keysOf(saved.map((row) => ({ ...row, title_en: "Nowy tytuł" })))).toEqual(keysOf(saved));
});
