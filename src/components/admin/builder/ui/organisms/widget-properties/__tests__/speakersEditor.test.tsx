// Widget „Prelegenci": własna lista albo profile z bazy i z wydarzenia.
//
// Wspólna lista ma własne testy, więc tu stoi tylko to, co jest prelegentów:
// klucze pól, liczby na karcie, podpowiedzi kategorii, pola zależne od źródła
// oraz zgodność panelu z widokiem.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { itemAction, itemTitles, openItem } from "@/test/editorPanel";
import { selectWithOption } from "@/test/builder/panels";
import { enterNumber } from "@/test/numberField";
import type { Json, WidgetContent } from "@/lib/builder/types";
import { WIDGETS } from "@/lib/builder/registry";
import { speakersInput } from "@/lib/builder/speakersQuery";
import { SpeakersWidget } from "@/components/builder/organisms/widget-view/SpeakersWidget";
import { SpeakersEditor } from "../SpeakersEditor";
import type { UpdateContent } from "../shared";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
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
vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
interface FieldStub {
  label?: string;
  value: string;
  onChange: (value: string) => void;
}
vi.mock("../ImageSlot", () => ({
  ImageSlot: ({ label, value, onChange }: FieldStub) => (
    <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("../../../molecules/PageUrlAutocomplete", async () => {
  const { Input } = await import("@/components/ui/input");
  return {
    PageUrlAutocomplete: ({ value, onChange }: FieldStub) => (
      <Input value={value} onChange={(e) => onChange(e.target.value)} />
    ),
  };
});
vi.mock("../EventPicker", async () => {
  const { Input } = await import("@/components/ui/input");
  return {
    EventPicker: ({ value, onChange }: FieldStub) => (
      <Input value={value} onChange={(e) => onChange(e.target.value)} />
    ),
  };
});

type Row = Record<string, Json>;
const T = "builder.speakersEditor.";

const speaker = (over: Row = {}): Row => ({
  id: "sp-1",
  photo: "",
  name: "Anna Nowak",
  organization: "",
  role_pl: "",
  role_en: "",
  category_pl: "",
  category_en: "",
  gigs: 0,
  rating: 0,
  reviews: 0,
  description_pl: "",
  description_en: "",
  href: "",
  ...over,
});

function renderEditor(initial: WidgetContent, lang: "pl" | "en" = "pl") {
  const written: Array<[string, Json]> = [];
  function Host() {
    const [content, setContent] = useState(initial);
    return (
      <SpeakersEditor
        c={content}
        lang={lang}
        setContent={(key, value) => {
          written.push([key, value]);
          setContent((prev) => ({ ...prev, [key]: value }));
        }}
      />
    );
  }
  const view = renderWithQueryClient(<Host />);
  const last = (key: string) => written.filter(([k]) => k === key).at(-1)?.[1];
  return { ...view, written, last };
}

const renderPage = (content: WidgetContent) =>
  renderWithQueryClient(
    <SpeakersWidget node={{ id: "w", kind: "widget", type: "speakers", content }} lang="pl" />,
  );

/** Pole po nazwie; pole z listą podpowiedzi ma rolę `combobox`. */
const field = (key: string) =>
  screen.getByLabelText<HTMLInputElement>(T + key, { selector: "input" });
const number = (key: string) => screen.getByRole<HTMLInputElement>("spinbutton", { name: T + key });
const change = (key: string, value: string) => fireEvent.change(field(key), { target: { value } });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("SpeakersEditor - prelegent z własnej listy", () => {
  const PL = [
    ["photo", "photo", "/anna.jpg"],
    ["name", "name", "Anna Kowalska"],
    // Jedno pole bez języka: baza prelegentów też ma jedną kolumnę z firmą.
    ["organization", "organization", "Instytut Alfa"],
    ["role (PL)", "role_pl", "Moderatorka"],
    ["description (PL)", "description_pl", "Ekspertka"],
    ["category (PL)", "category_pl", "Energetyka"],
    ["link", "href", "/author/anna"],
  ] as const;

  it.each([
    ...PL.map((row) => ["pl", ...row] as const),
    ["en", "organization", "organization", "Alpha Institute"],
    ["en", "role (EN)", "role_en", "Moderator"],
    ["en", "description (EN)", "description_en", "Expert"],
    ["en", "category (EN)", "category_en", "Energy"],
  ] as const)("%s: pole %s zapisuje tylko %s drugiej osoby", (lang, label, key, value) => {
    const rows = (over: Row = {}) => [speaker(), speaker({ id: "sp-2", name: "Jan", ...over })];
    const { last } = renderEditor({ speakers: rows() }, lang);
    openItem("Jan");
    // `Textarea` opisu nie jest `input`, więc szuka się go po roli.
    fireEvent.change(screen.getByLabelText(T + label, { selector: "input, textarea" }), {
      target: { value },
    });
    expect(last("speakers")).toEqual(rows({ [key]: value }));
  });

  it.each([
    ["gigs", "14", 14],
    ["rating", "4.7", 4.7],
    ["reviews", "30", 30],
  ])("%s zapisuje liczbę, a puste pole pokazuje znów 0", (key, typed, saved) => {
    const { last, written } = renderEditor({ speakers: [speaker({ [key]: 2 })] });
    enterNumber(number(key), "1e999");
    expect(written).toEqual([]);
    enterNumber(number(key), typed);
    expect(last("speakers")).toEqual([speaker({ [key]: saved })]);
    enterNumber(number(key), "");
    expect(number(key)).toHaveValue("0");
  });

  it("liczby zapisane napisem i uszkodzone pokazują się tak, jak na karcie", () => {
    renderEditor({ speakers: [speaker({ gigs: "12", rating: "abc", reviews: null })] });
    expect(["gigs", "rating", "reviews"].map((key) => number(key).value)).toEqual(["12", "0", "0"]);
  });

  it("liczba spoza skali zapisuje się dosłownie, z uwagą pod polem", () => {
    const { last } = renderEditor({ speakers: [speaker()] });
    expect(screen.queryAllByRole("note")).toHaveLength(0);
    enterNumber(number("rating"), "7");
    enterNumber(number("gigs"), "-1");
    enterNumber(number("reviews"), "-2");
    expect(last("speakers")).toEqual([speaker({ rating: 7, gigs: -1, reviews: -2 })]);
    expect(screen.getAllByRole("note").map((note) => note.textContent)).toEqual([
      `${T}negativeValue`,
      `${T}ratingRange`,
      `${T}negativeValue`,
    ]);
  });

  it("podpowiedzi kategorii: przycięte, bez powtórek, z edytowanego języka", () => {
    const speakers = [
      speaker({ category_pl: " Energetyka ", category_en: "Energy" }),
      speaker({ id: "sp-2", category_pl: "Energetyka" }),
      speaker({ id: "sp-3", name: "Jan", category_pl: "Finanse", category_en: "Finance" }),
    ];
    const suggestions = (key: string) => {
      openItem("Jan");
      const options = document.getElementById(field(key).getAttribute("list") ?? "")?.children;
      return Array.from(options ?? [], (option) => option.getAttribute("value"));
    };
    const pl = renderEditor({ speakers });
    expect(suggestions("category (PL)")).toEqual(["Energetyka", "Finanse"]);
    pl.unmount();
    renderEditor({ speakers }, "en");
    expect(suggestions("category (EN)")).toEqual(["Energy", "Finance"]);
  });

  it("nowa osoba ma komplet pól, także w widgecie prosto z biblioteki", () => {
    const { last } = renderEditor({ speakers: [] });
    fireEvent.click(screen.getByRole("button", { name: "common.add" }));
    const id = expect.stringMatching(/^sp-./);
    expect(last("speakers")).toEqual([speaker({ id, name: "" })]);
    const seeded = WIDGETS.find((widget) => widget.type === "speakers")?.defaults().speakers;
    expect(seeded).toEqual([expect.objectContaining({ organization: "" })]);
  });

  it("kopia ma własny identyfikator - po nim strona pamięta zapisanych", () => {
    const { last } = renderEditor({ speakers: [speaker()] });
    itemAction("Anna Nowak", "duplicate");
    const [first, copy] = last("speakers") as Row[];
    expect(first).toEqual(speaker());
    expect(copy).toEqual(speaker({ id: copy!.id! }));
    expect(copy!.id).not.toBe("sp-1");
  });

  it("śmieci w liście nie dają wierszy", () => {
    renderEditor({ speakers: [null, "x", speaker()] });
    expect(itemTitles()).toEqual(["Anna Nowak"]);
  });

  it("zapisana organizacja jest na karcie", () => {
    const { last } = renderEditor({ speakers: [speaker()] });
    change("organization", "Instytut Beta");
    renderPage({ speakers: last("speakers")! });
    expect(screen.getByText("Instytut Beta")).toBeInTheDocument();
  });

  it("zapis przez `updateContent` liczy zmianę z bieżącej treści", () => {
    const setContent = vi.fn();
    const current: WidgetContent = { speakers: [speaker({ photo: "/nowe.png" })] };
    const updateContent: UpdateContent = (mut) => mut(current);
    renderWithQueryClient(
      <SpeakersEditor
        c={{ speakers: [speaker()] }}
        lang="pl"
        setContent={setContent}
        updateContent={updateContent}
      />,
    );
    change("name", "Ewa");
    expect(current.speakers).toEqual([speaker({ photo: "/nowe.png", name: "Ewa" })]);
    expect(setContent).not.toHaveBeenCalled();
  });
});

describe("SpeakersEditor - źródło prelegentów", () => {
  it.each([
    ["manual", { list: true, limit: false, event: false, openProfile: false }],
    ["directory", { list: false, limit: true, event: false, openProfile: true }],
    ["event", { list: false, limit: false, event: true, openProfile: true }],
  ])("%s pokazuje tylko pola, które na nie działają", (source, shown) => {
    renderEditor({ source, speakers: [speaker()] });
    const has = (key: string) => screen.queryAllByLabelText(T + key).length > 0;
    expect({
      list: has("speakers"),
      limit: has("limit"),
      event: has("event"),
      openProfile: has("openProfile"),
    }).toEqual(shown);
  });

  it("brak i nieznana wartość znaczą własną listę, a wybór się zapisuje", () => {
    const first = renderEditor({ source: "stare" });
    expect(selectWithOption("directory")).toHaveValue("manual");
    first.unmount();
    const { written } = renderEditor({});
    fireEvent.change(selectWithOption("directory"), { target: { value: "event" } });
    change("event", "ev-1");
    fireEvent.click(screen.getByRole("switch", { name: `${T}openProfile` }));
    expect(written).toEqual([
      ["source", "event"],
      ["eventId", "ev-1"],
      ["openProfile", false],
    ]);
  });

  it.each([undefined, 0, 7.6, 900, "30", "abc"])(
    "liczba %j: panel pokazuje tyle, ile pobiera strona",
    (limit) => {
      const content: WidgetContent = {
        source: "directory",
        ...(limit === undefined ? {} : { limit }),
      };
      const { written } = renderEditor(content);
      expect(number("limit")).toHaveValue(String(speakersInput(content).limit));
      expect(written).toEqual([]);
    },
  );

  it.each([
    ["150", [["limit", 150]]],
    ["500", [["limit", 200]]],
    ["-3", [["limit", 1]]],
    ["", []],
  ])("wpis „%s” w liczbie prelegentów zapisuje %j", (typed, saved) => {
    const { written } = renderEditor({ source: "directory", limit: 24 });
    enterNumber(number("limit"), typed);
    expect(written).toEqual(saved);
  });
});

describe("SpeakersEditor - ustawienia listy", () => {
  it("nagłówek zapisuje klucz języka, a wyczyszczony akcent - pusty napis", () => {
    const { written } = renderEditor({ heading_pl: "Prelegenci", accentColor: "#123123" }, "en");
    change("heading (EN)", "Speakers");
    fireEvent.change(screen.getByRole("textbox", { name: `${T}accent` }), {
      target: { value: "" },
    });
    expect(written).toEqual([
      ["heading_en", "Speakers"],
      ["accentColor", ""],
    ]);
  });

  it.each([undefined, 1, 2, 3.4, 4, 9, "4", "abc"])(
    "kolumny %j: panel pokazuje układ strony",
    (stored) => {
      const content: WidgetContent = {
        speakers: [speaker()],
        ...(stored === undefined ? {} : { columns: stored }),
      };
      const page = renderPage(content);
      const grid = page.container.querySelector("[data-widget-grid]");
      const columns = grid?.getAttribute("data-widget-grid");
      page.unmount();

      const { last } = renderEditor(content);
      const group = within(screen.getByRole("group", { name: `${T}columns` }));
      const pressed = group.getByRole("button", { pressed: true }).textContent;
      expect(pressed).toBe(columns);
      const other = pressed === "4" ? 3 : 4;
      fireEvent.click(group.getByRole("button", { name: String(other) }));
      expect(last("columns")).toBe(other);
    },
  );

  it.each([
    ["search", "enableSearch"],
    ["sorting", "enableSort"],
  ])("%s jest domyślnie włączone i zapisuje wyłączenie", (label, key) => {
    const { written } = renderEditor({});
    const toggle = screen.getByRole("switch", { name: T + label });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(written).toEqual([[key, false]]);
  });

  it("prelegenci na stronie: ułamek po zaokrągleniu widoku, ujemna to 0", () => {
    const { written } = renderEditor({ pageSize: 6.6 });
    expect(number("pageSize")).toHaveValue("7");
    enterNumber(number("pageSize"), "-5");
    expect(written).toEqual([["pageSize", 0]]);
  });

  it("sposób pokazywania kolejnych istnieje dopiero przy podziale na strony", () => {
    const { written } = renderEditor({ pageSize: 0 });
    expect(() => selectWithOption("scroll")).toThrow();
    enterNumber(number("pageSize"), "6");
    expect(selectWithOption("scroll")).toHaveValue("button");
    fireEvent.change(selectWithOption("scroll"), { target: { value: "scroll" } });
    expect(written.at(-1)).toEqual(["pageMode", "scroll"]);
  });
});
