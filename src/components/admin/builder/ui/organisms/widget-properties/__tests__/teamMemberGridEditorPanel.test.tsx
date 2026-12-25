// TeamMemberGridEditor: panel jest jedynym miejscem, w którym redakcja wpisuje
// kartotekę osoby, więc pilnujemy kluczy każdego pola, a układ czytamy tą samą
// funkcją co strona (`teamGridColumns`, `teamGridRadius`). Kolejność i usuwanie
// osób należą do wspólnej listy (`ItemList.test.tsx`).
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { Json, WidgetContent } from "@/lib/builder/types";
import { itemAction, itemTitles, openItem } from "@/test/editorPanel";
import { enterNumber } from "@/test/numberField";
import { TeamMemberGridEditor } from "../TeamMemberGridEditor";

vi.mock("@/components/admin/editor-panel/panelSections", async () =>
  (await import("@/test/editorPanel")).openPanelSectionsStub(),
);
vi.mock("@/components/ui/switch", async () => {
  const { radixSwitchStub } = await import("@/test/reactStubs");
  return radixSwitchStub(await import("react"));
});
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
interface FieldStub {
  label?: string;
  value?: string;
  onChange: (value: string) => void;
}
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
vi.mock("../ImageSlot", () => ({
  ImageSlot: ({ label, value, onChange }: FieldStub) => (
    <div>
      <label>{label}</label>
      <input value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  ),
}));

type Member = Record<string, Json>;

function renderEditor(initial: WidgetContent, lang: "pl" | "en" = "pl") {
  const doc: { current: WidgetContent } = { current: initial };
  function Host() {
    const [content, setContent] = useState(initial);
    doc.current = content;
    return (
      <TeamMemberGridEditor
        c={content}
        lang={lang}
        setContent={(key, value) => setContent((prev) => ({ ...prev, [key]: value }))}
      />
    );
  }
  render(<Host />);
  return doc;
}

function field(label: string): HTMLInputElement {
  const input = screen
    .getByText(label, { selector: "label" })
    .parentElement?.querySelector<HTMLInputElement>("input, textarea");
  if (!input) throw new Error(`test: brak pola „${label}”`);
  return input;
}
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });

const ANNA: Member = { id: "m-anna", name: "Anna Kowalska", role_pl: "Dyrektorka" };
const JAN: Member = { id: "m-jan", name: "Jan Nowak" };

describe("TeamMemberGridEditor - sekcja i układ", () => {
  it.each([
    ["Plakietka nad nagłówkiem (EN)", "badge_en", "THE PEOPLE"],
    ["Nagłówek (EN)", "heading_en", "Meet us"],
    ["Wstęp (EN)", "intro_en", "Who we are."],
    ["Kolor akcentu", "accentColor", "#ff0000"],
    ["Kolor akcentu", "accentColor", ""],
  ])("„%s” zapisuje %s", (label, key, value) => {
    const before: WidgetContent = { heading_pl: "Zespół", accentColor: "#123456" };
    const doc = renderEditor(before, "en");
    type(label, value);
    expect(doc.current).toEqual({ ...before, [key]: value });
  });

  it.each([
    ["brak wartości", {}, "3", "6"],
    ["ponad zakres", { columns: 5, radius: 100 }, "4", "48"],
    ["poniżej zakresu", { columns: 1, radius: -4 }, "2", "0"],
    ["napis z importu", { columns: "4", radius: "12" }, "3", "6"],
  ])("%s: panel pokazuje to, co rysuje siatka", (_name, content, columns, radius) => {
    renderEditor(content);
    const group = screen.getByRole("group", { name: "Liczba kolumn" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["2", "3", "4"]);
    expect(within(group).getByRole("button", { pressed: true }).textContent).toBe(columns);
    expect(field("Zaokrąglenie (px)").value).toBe(radius);
  });

  it("kolumny i zaokrąglenie zapisują liczby, a pusty wpis niczego nie zmienia", () => {
    const doc = renderEditor({});
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    enterNumber(field("Zaokrąglenie (px)"), "90");
    enterNumber(field("Zaokrąglenie (px)"), "");
    expect(doc.current).toEqual({ columns: 4, radius: 48 });
  });

  it.each([
    ["Zdjęcia w skali szarości", "grayscale"],
    ["Okno z pełną kartoteką", "openPopup"],
  ])("„%s” jest domyślnie włączone i zapisuje wartość logiczną", (label, key) => {
    const doc = renderEditor({});
    expect(field(label).checked).toBe(true);
    fireEvent.click(field(label));
    expect(doc.current).toEqual({ [key]: false });
    expect(field(label).checked).toBe(false);
  });
});

describe("TeamMemberGridEditor - osoby", () => {
  it("nowa osoba ma własny identyfikator i same puste pola", () => {
    const doc = renderEditor({ members: [ANNA] });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj" }));
    const [first, { id, ...fields }] = doc.current.members as Member[];
    expect(first).toEqual(ANNA);
    expect(id).toMatch(/^tmg-/);
    const i18n = ["role", "department", "bio", "fullBio", "affiliation", "projects"];
    const plain = ["avatar", "name", "email", "phone", "profileHref"];
    const social = ["x", "facebook", "linkedin", "instagram", "youtube", "website"];
    const keys = [...i18n.flatMap((key) => [`${key}_pl`, `${key}_en`]), ...plain, ...social];
    expect(fields).toEqual(Object.fromEntries(keys.map((key) => [key, ""])));
  });

  it("kopia osoby dostaje własny identyfikator", () => {
    const doc = renderEditor({ members: [ANNA, JAN] });
    itemAction("Anna Kowalska", "duplicate");
    const [anna, copy, jan] = doc.current.members as Member[];
    expect([anna, { ...copy, id: ANNA.id }, jan]).toEqual([ANNA, ANNA, JAN]);
    expect(copy.id).toMatch(/^tmg-/);
  });

  it.each([
    ["Zdjęcie", "avatar"],
    ["Imię i nazwisko", "name"],
    ["Rola w New European Strategies (EN)", "role_en"],
    ["Etykieta na kafelku (EN)", "department_en"],
    ["Afiliacja (EN)", "affiliation_en"],
    ["Przynależność projektowa (EN)", "projects_en"],
    ["Skrót biogramu (kafelek) (EN)", "bio_en"],
    ["Pełny biogram (okno) (EN)", "fullBio_en"],
    ["E-mail", "email"],
    ["Telefon", "phone"],
    ["Link do pełnego profilu", "profileHref"],
    ["X", "x"],
    ["Facebook", "facebook"],
    ["LinkedIn", "linkedin"],
    ["Instagram", "instagram"],
    ["YouTube", "youtube"],
    ["Website", "website"],
  ])("„%s” zapisuje %s tylko w otwartej osobie", (label, key) => {
    // Wpisy, które nie są osobami, strona pomija - nie mogą przesunąć zapisu.
    const doc = renderEditor({ members: [null, "x", JAN, ANNA] }, "en");
    expect(itemTitles()).toEqual(["Jan Nowak", "Anna Kowalska"]);
    openItem("Anna Kowalska");
    type(label, "nowe");
    expect(doc.current.members).toEqual([JAN, { ...ANNA, [key]: "nowe" }]);
  });

  it("panel mówi, że osoba bez imienia nie pojawi się w siatce", () => {
    renderEditor({ members: [{ ...ANNA, name: "" }] });
    const hint = /bez niego osoba nie pojawi się w siatce/;
    expect(screen.getByText(hint)).toBeTruthy();
    type("Imię i nazwisko", "Anna");
    expect(screen.queryByText(hint)).toBeNull();
  });

  it.each([
    ["/author/anna", false],
    ["https://example.org/anna", false],
    ["javascript:alert(1)", true],
    ["linkedin.com/in/anna", true],
  ])("adres %s: ostrzeżenie o złym linku %s", (address, warned) => {
    renderEditor({ members: [ANNA] });
    const warnings = () => screen.queryAllByText(/^Link musi zaczynać się/).length;
    expect(warnings()).toBe(0);
    type("Link do pełnego profilu", address);
    type("LinkedIn", address);
    expect(warnings()).toBe(warned ? 2 : 0);
  });

  it("zapis idzie przez `updateContent`, od bieżącej treści widgetu", () => {
    const current: WidgetContent = { members: [{ ...ANNA, phone: "dopisany w tle" }] };
    const setContent = vi.fn();
    render(
      <TeamMemberGridEditor
        c={{ members: [ANNA] }}
        lang="pl"
        setContent={setContent}
        updateContent={(change) => change(current)}
      />,
    );
    type("E-mail", "anna@example.org");
    expect(current.members).toEqual([
      { ...ANNA, phone: "dopisany w tle", email: "anna@example.org" },
    ]);
    expect(setContent).not.toHaveBeenCalled();
  });
});
