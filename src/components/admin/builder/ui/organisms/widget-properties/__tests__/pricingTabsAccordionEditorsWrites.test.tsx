// Cennik, zakładki i akordeon: który klucz zapisuje pole pozycji, w jakim
// języku, i co panel pokazuje, gdy treść jest pusta albo uszkodzona.
//
// Atrapy: i18n (echo klucza) oraz pola, które potrzebują sieci albo pełnego
// katalogu ikon - liczy się tylko to, co edytor zapisuje po ich zmianie.
import { describe, it, expect, vi } from "vitest";
import { useState, type ComponentType } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Json, WidgetContent } from "@/lib/builder/types";
import { openItem } from "@/test/editorPanel";
import { optionValues, selectWithOption } from "@/test/builder/panels";
import { enterNumber } from "@/test/numberField";
import { PricingEditor } from "../PricingEditor";
import { TabsEditor } from "../TabsEditor";
import { AccordionEditor } from "../AccordionEditor";
import type { EditorProps, UpdateContent } from "../shared";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});
vi.mock("@/components/ui/select", async () => {
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(await import("react"));
});
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
vi.mock("@/components/admin/builder/ui/molecules/PageUrlAutocomplete", () => ({
  PageUrlAutocomplete: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="link" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("@/components/admin/builder/ui/molecules/RichHtmlField", () => ({
  RichHtmlField: (p: { value: string; onChange: (v: string) => void; ariaLabel?: string }) => (
    <textarea
      aria-label={p.ariaLabel}
      value={p.value}
      onChange={(e) => p.onChange(e.target.value)}
    />
  ),
}));
vi.mock("@/components/admin/builder/ui/molecules/LucideIconPicker", () => ({
  LucideIconPicker: ({ value, onChange }: { value: string; onChange: (v?: string) => void }) => (
    <input
      aria-label="ikona"
      value={value}
      onChange={(e) => onChange(e.target.value || undefined)}
    />
  ),
}));

function renderStateful(
  Editor: ComponentType<EditorProps>,
  initial: WidgetContent,
  lang: "pl" | "en" = "pl",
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
  return { written, last: () => written.at(-1) };
}

const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const add = () => fireEvent.click(screen.getByRole("button", { name: "common.add" }));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

const PLAN = {
  name_pl: "Podstawowy",
  name_en: "Basic",
  price: "49",
  currency: "zł",
  features_pl: ["Raporty"],
  features_en: ["Reports"],
  featured: false,
};
const TABS = [
  { label_pl: "Opis", label_en: "About", html_pl: "<p>PL</p>", html_en: "<p>EN</p>" },
  { label_pl: "Mapa", label_en: "Map", html_pl: "<p>Mapa</p>", html_en: "<p>Map</p>" },
];
const FAQ = [
  { q_pl: "Ile kosztuje?", q_en: "How much?", a_pl: "<p>Nic</p>", a_en: "<p>Free</p>" },
  { q_pl: "Kiedy?", q_en: "When?", a_pl: "<p>Jutro</p>", a_en: "<p>Tomorrow</p>" },
];

const pricing = (key: string) => `builder.pricingEditor.${key}(lang=EN)`;

/** Pole (etykieta), wpisana wartość i klucz, pod którym ma stanąć. */
const LISTS = [
  {
    name: "cennik",
    Editor: PricingEditor,
    key: "plans",
    items: [{ ...PLAN, name_en: "Free" }, PLAN],
    title: "Basic",
    fields: [
      [`${pricing("name")} (EN)`, "Pro", "name_en"],
      [pricing("price"), "99", "price"],
      [pricing("currency"), "€", "currency"],
      [`${pricing("period")} (EN)`, "/year", "period_en"],
      [`${pricing("cta")} (EN)`, "Buy", "cta_en"],
      ["link", "/kup", "href"],
    ],
    added: {
      name_pl: "Plan",
      name_en: "Plan",
      price: "0",
      currency: "zł",
      period_pl: "/mies.",
      period_en: "/mo",
      features_pl: ["Funkcja 1"],
      features_en: ["Feature 1"],
      cta_pl: "Wybierz",
      cta_en: "Choose",
      href: "",
      featured: false,
    },
  },
  {
    name: "zakładki",
    Editor: TabsEditor,
    key: "tabs",
    items: TABS,
    title: "Map",
    fields: [
      ["builder.tabsEditor.label (EN)", "Where", "label_en"],
      ["builder.tabsEditor.html (EN)", "<p>Brussels</p>", "html_en"],
      ["ikona", "star", "icon"],
      ["ikona", "", "icon"],
    ],
    added: {
      label_pl: "Nowa",
      label_en: "New",
      html_pl: "<p>Treść…</p>",
      html_en: "<p>Content…</p>",
    },
  },
  {
    name: "akordeon",
    Editor: AccordionEditor,
    key: "items",
    items: FAQ,
    title: "When?",
    fields: [
      ["builder.accordionEditor.question (EN)", "When exactly?", "q_en"],
      ["builder.accordionEditor.answer (EN)", "<p>Monday</p>", "a_en"],
    ],
    added: {
      q_pl: "builder.accordionEditor.defaultQuestion(lng=pl)",
      q_en: "builder.accordionEditor.defaultQuestion(lng=en)",
      a_pl: "builder.accordionEditor.defaultAnswer(lng=pl)",
      a_en: "builder.accordionEditor.defaultAnswer(lng=en)",
    },
  },
] as const;

describe.each(LISTS)("$name - pozycje", ({ Editor, key, items, title, fields, added }) => {
  const content = { [key]: items } as unknown as WidgetContent;

  it("pole zapisuje swój klucz w edytowanym języku i nie rusza reszty", () => {
    const { last } = renderStateful(Editor, content, "en");
    openItem(title);
    const edited: Record<string, unknown> = { ...items[1] };
    for (const [label, value, target] of fields) {
      type(label, value);
      edited[target] = value;
      expect(last()).toEqual([key, [items[0], edited]]);
    }
  });

  it("nowa pozycja ma treść w obu językach", () => {
    const { written } = renderStateful(Editor, content, "en");
    add();
    expect(written).toEqual([[key, [...items, added]]]);
  });

  it("zapis idzie przez zmianę bieżącej treści, gdy panel ją podaje", () => {
    const current = { [key]: [items[0]] } as unknown as WidgetContent;
    const updateContent: UpdateContent = (change) => change(current);
    const setContent = vi.fn();
    render(<Editor c={content} lang="en" setContent={setContent} updateContent={updateContent} />);
    add();
    expect(setContent).not.toHaveBeenCalled();
    // Druga pozycja zniknęła z dokumentu po renderze i nie może wrócić.
    expect(current[key]).toEqual([items[0], added]);
  });

  it("uszkodzone pozycje nie wywracają panelu", () => {
    const broken = Object.fromEntries(
      Object.keys(added).map((k) => [k, k.startsWith("features") ? 3 : { x: 1 }]),
    );
    renderStateful(Editor, { [key]: [null, "tekst", broken] } as unknown as WidgetContent, "en");
    // Jedyna prawidłowa pozycja jest od razu otwarta.
    for (const [label] of fields) expect(field(label).value).toBe("");
  });
});

describe("PricingEditor", () => {
  const FEATURES = "builder.pricingEditor.features(lang=PL) (PL)";

  it("cechy planu: jedna na linię, z pominięciem wartości, które nie są tekstem", () => {
    const { written, last } = renderStateful(PricingEditor, {
      plans: [{ ...PLAN, features_pl: ["Raporty", 3, null] }],
    });
    expect(field(FEATURES).value).toBe("Raporty");
    type(FEATURES, "Raporty\n");
    expect(field(FEATURES).value).toBe("Raporty\n");
    expect(written).toEqual([]);
    type(FEATURES, "Raporty\nDostęp do archiwum");
    expect(last()).toEqual([
      "plans",
      [{ ...PLAN, features_pl: ["Raporty", "Dostęp do archiwum"] }],
    ]);
  });

  it("wyróżnienie planu zapisuje wartość logiczną", () => {
    const { last } = renderStateful(PricingEditor, { plans: [PLAN] });
    fireEvent.click(screen.getByRole("switch"));
    expect(last()).toEqual(["plans", [{ ...PLAN, featured: true }]]);
  });

  it("cena zapisana liczbą jest widoczna w polu, jak na stronie", () => {
    renderStateful(PricingEditor, { plans: [{ ...PLAN, price: 49 }] });
    expect(field("builder.pricingEditor.price(lang=PL)").value).toBe("49");
  });

  it("plany serwisu zamiast listy kart mają okres, poziomy, limit i tekst przycisku", () => {
    const { written } = renderStateful(PricingEditor, { plans: [PLAN] }, "en");
    press(pricing("plans"));
    expect(screen.queryByRole("button", { name: "common.add" })).toBeNull();

    const interval = selectWithOption("quarter");
    expect(interval.value).toBe("all");
    expect(optionValues(interval)).toEqual([
      "all",
      "two_weeks",
      "month",
      "quarter",
      "year",
      "one_time",
    ]);
    fireEvent.change(interval, { target: { value: "year" } });
    type(pricing("tierKeys"), "plus,pro");
    type(pricing("catalogCta"), "Subscribe");
    expect(written).toEqual([
      ["source", "plans"],
      ["planInterval", "year"],
      ["tierKeysCsv", "plus,pro"],
      ["cta_en", "Subscribe"],
    ]);
  });

  it.each([
    ["-3", 0],
    ["", 0],
    ["4", 4],
  ])("limit kart wpisany jako „%s” zapisuje się jako %d", (typed, saved) => {
    const { written } = renderStateful(PricingEditor, { source: "plans", planLimit: 9 }, "en");
    enterNumber(field(pricing("planLimit")), typed);
    expect(written).toEqual([["planLimit", saved]]);
  });

  it("ujemny limit z dokumentu to brak limitu (0), jak na stronie", () => {
    renderStateful(PricingEditor, { source: "plans", planLimit: -5 }, "en");
    expect(field(pricing("planLimit")).value).toBe("0");
  });
});

describe("TabsEditor - układ", () => {
  const pressed = () => screen.getAllByRole("button", { pressed: true }).map((b) => b.textContent);
  const tabs = (key: string) => `builder.tabsEditor.${key}`;

  it("wartości spoza listy pokazują to, co rysuje strona", () => {
    renderStateful(TabsEditor, { orientation: "skos", tabAlign: "diagonal" });
    expect(pressed()).toEqual([tabs("horizontal"), tabs("left")]);
  });

  it("położenie zakładek dotyczy tylko układu poziomego", () => {
    const { written } = renderStateful(TabsEditor, {});
    for (const align of ["center", "right", "justify", "left"]) press(tabs(align));
    press(tabs("vertical"));
    expect(written).toEqual([
      ["tabAlign", "center"],
      ["tabAlign", "right"],
      ["tabAlign", "justify"],
      ["tabAlign", "left"],
      ["orientation", "vertical"],
    ]);
    expect(screen.queryByRole("group", { name: tabs("align") })).toBeNull();
  });
});
