// AccordionEditor: wariant ramki i nowa pozycja w OBU językach. Pozycja dodana
// przy wersji angielskiej bez polskich kluczy dawała puste pytanie na polskiej
// stronie. Pola pytania i odpowiedzi: `pricingTabsAccordionEditorsWrites`.
import { describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Json, WidgetContent } from "@/lib/builder/types";
import { WIDGETS } from "@/lib/builder/registry";
import { AccordionWidget } from "@/components/builder/organisms/widget-view/AccordionWidget";
import { AccordionEditor } from "../AccordionEditor";

// Edytor formatowania ma własny test.
vi.mock("@/components/admin/builder/ui/molecules/RichHtmlField", () => ({
  RichHtmlField: () => null,
}));

function renderEditor(c: WidgetContent, lang: "pl" | "en" = "pl") {
  const setContent = vi.fn<(key: string, value: Json) => void>();
  render(<AccordionEditor c={c} lang={lang} setContent={setContent} />);
  return setContent;
}

const variantButton = (name: string) => screen.getByRole("button", { name });
const pressed = () => screen.getAllByRole("button", { pressed: true }).map((b) => b.textContent);

describe("AccordionEditor - wariant", () => {
  const items = [{ q_pl: "P", a_pl: "<p>O</p>" }];
  const frameOf = (variant: string) => {
    cleanup();
    const { container } = render(<AccordionWidget content={{ items, variant }} lang="pl" />);
    return (container.firstElementChild as HTMLElement).className;
  };

  it("każdy przycisk zapisuje wariant, który strona rysuje inaczej", () => {
    const setContent = renderEditor({ variant: "minimal" });
    expect(pressed()).toEqual(["Minimalny"]);
    for (const name of ["Ramka", "Osobne karty", "Minimalny"]) fireEvent.click(variantButton(name));
    const saved = setContent.mock.calls.map(([, value]) => String(value));
    expect(setContent.mock.calls.every(([key]) => key === "variant")).toBe(true);
    expect(new Set(saved.map(frameOf)).size).toBe(saved.length);
  });

  it.each<WidgetContent>([{}, { variant: "kosmiczny" }])("%j to ramka, jak na stronie", (c) => {
    renderEditor(c);
    expect(pressed()).toEqual(["Ramka"]);
    expect(frameOf(String(c.variant))).toBe(frameOf("bordered"));
  });

  it("nowy widget z biblioteki ma zapisany wariant", () => {
    expect(WIDGETS.find((w) => w.type === "accordion")?.defaults().variant).toBe("bordered");
  });
});

it.each(["pl", "en"] as const)("pozycja dodana w %s ma treść w obu językach", (lang) => {
  const old = { q_pl: "Stare", q_en: "Old", a_pl: "A", a_en: "A" };
  const setContent = renderEditor({ items: [old] }, lang);
  fireEvent.click(screen.getByRole("button", { name: "Dodaj" }));
  expect(setContent.mock.calls).toEqual([
    [
      "items",
      [old, { q_pl: "Nowe pytanie", q_en: "New question", a_pl: "Odpowiedź…", a_en: "Answer…" }],
    ],
  ]);
});
