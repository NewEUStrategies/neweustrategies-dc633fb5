// TimelineEditor: lista mieszana z nagłówków daty i wpisów. Pilnujemy, że każdy
// rodzaj pozycji ma swoje pola i klucze, a źródło ikony idzie za jej typem.
// Kolejność, kopie i usuwanie należą do wspólnej listy (`ItemList.test.tsx`).
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Json, WidgetNode } from "@/lib/builder/types";
import { itemTitles, openItem } from "@/test/editorPanel";
import { TimelineEditor } from "../TimelineEditor";

vi.mock("@/components/ui/select", async () => {
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(await import("react"));
});
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
interface FieldStub {
  label?: string;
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
vi.mock("../ImageSlot", () => ({
  ImageSlot: ({ label, value, onChange }: FieldStub) => (
    <div>
      <label>{label}</label>
      <input value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  ),
}));

type Content = WidgetNode["content"];
type Row = Record<string, Json>;

function renderEditor(entries: Json[], lang: "pl" | "en" = "pl") {
  const doc: { current: Content } = { current: { entries } };
  function Host() {
    const [content, setContent] = useState<Content>(doc.current);
    doc.current = content;
    return (
      <TimelineEditor
        c={content}
        lang={lang}
        setContent={(k, v) => setContent((prev) => ({ ...prev, [k]: v }))}
      />
    );
  }
  render(<Host />);
  return () => doc.current.entries as Row[];
}

const labels = (text: string) => screen.queryAllByText(text, { selector: "label" });
function field(label: string): HTMLInputElement {
  const input = labels(label)
    .at(-1)
    ?.parentElement?.querySelector<HTMLInputElement>("input, textarea, select");
  if (!input) throw new Error(`test: brak pola „${label}”`);
  return input;
}
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });

const HEADING: Row = { type: "heading", date_pl: "Marzec", date_en: "" };
const ENTRY: Row = { type: "item", title_pl: "Start", title_en: "Launch" };

describe("TimelineEditor", () => {
  it("dodaje wpis z kompletem kluczy albo nagłówek daty", () => {
    const entries = renderEditor([]);
    fireEvent.click(screen.getByRole("button", { name: "Dodaj wpis" }));
    fireEvent.click(screen.getByRole("button", { name: "Dodaj datę" }));
    expect(entries()).toEqual([
      {
        type: "item",
        iconType: "avatar",
        avatar: "",
        initials: "?",
        iconName: "FileText",
        titleIconName: "",
        title_pl: "Nowe wydarzenie",
        title_en: "New event",
        desc_pl: "",
        desc_en: "",
        actorName: "",
        actorAvatar: "",
        actorInitials: "",
        actorHref: "",
      },
      { type: "heading", date_pl: "Nowa data", date_en: "New date" },
    ]);
  });

  it("nagłówek daty ma tylko datę, a pozycja bez typu albo z obcym typem jest wpisem", () => {
    const entries = renderEditor(
      [HEADING, { title_pl: "Bez typu" }, { type: "milestone", title_pl: "Obcy" }, null, "x"],
      "en",
    );
    expect(itemTitles()).toEqual(["Nagłówek daty: Marzec", "Bez typu", "Obcy"]);
    openItem("Obcy");
    expect(labels("Tytuł (EN)")).toHaveLength(1);
    openItem(/Marzec/);
    expect(labels("Tytuł (EN)")).toHaveLength(0);
    type("Data (EN)", "March");
    // Uszkodzone wpisy znikają przy pierwszym zapisie; strona i tak ich nie rysuje.
    expect(entries()).toEqual([
      { ...HEADING, date_en: "March" },
      { title_pl: "Bez typu" },
      { type: "milestone", title_pl: "Obcy" },
    ]);
  });

  it.each([
    ["Tytuł (EN)", "title_en"],
    ["Opis (EN)", "desc_en"],
    ["Ikona przy tytule", "titleIconName"],
    ["Imię i nazwisko", "actorName"],
    ["Zdjęcie autora", "actorAvatar"],
    ["Inicjały (1-2 znaki)", "actorInitials"],
    ["Link do autora", "actorHref"],
  ])("„%s” zapisuje %s", (label, key) => {
    const entries = renderEditor([ENTRY], "en");
    type(label, "nowe");
    expect(entries()).toEqual([{ ...ENTRY, [key]: "nowe" }]);
  });

  it("źródło ikony idzie za jej typem; bez typu to zdjęcie, jak na stronie", () => {
    const entries = renderEditor([ENTRY]);
    expect(field("Znak przy wpisie").value).toBe("avatar");
    // „Inicjały" ma też autor wpisu, stąd liczba pól, a nie sama obecność.
    const sources = () =>
      ["Zdjęcie", "Inicjały (1-2 znaki)", "Ikona"].map((label) => labels(label).length);
    expect(sources()).toEqual([1, 1, 0]);
    type("Zdjęcie", "https://cdn.test/a.png");

    type("Znak przy wpisie", "initials");
    expect(sources()).toEqual([0, 2, 0]);
    const [own] = labels("Inicjały (1-2 znaki)");
    fireEvent.change(own!.parentElement!.querySelector("input")!, { target: { value: "JK" } });

    type("Znak przy wpisie", "lucide");
    expect(sources()).toEqual([0, 1, 1]);
    type("Ikona", "bell-ring");
    expect(entries()).toEqual([
      {
        ...ENTRY,
        avatar: "https://cdn.test/a.png",
        initials: "JK",
        iconType: "lucide",
        iconName: "bell-ring",
      },
    ]);
  });

  it("zapis idzie przez `updateContent`, od bieżącej treści widgetu", () => {
    const current: Content = { entries: [{ ...ENTRY, desc_pl: "dopisane w tle" }] };
    const setContent = vi.fn();
    render(
      <TimelineEditor
        c={{ entries: [ENTRY] }}
        lang="pl"
        setContent={setContent}
        updateContent={(change) => change(current)}
      />,
    );
    type("Tytuł (PL)", "Meta");
    expect(current.entries).toEqual([{ ...ENTRY, title_pl: "Meta", desc_pl: "dopisane w tle" }]);
    expect(setContent).not.toHaveBeenCalled();
  });
});
