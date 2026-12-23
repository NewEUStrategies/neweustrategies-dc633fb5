// ETYKIETA SEKCJI - pola rozmiaru („14px", „1.5rem", puste = auto). Strzałki
// krokują liczbę o 1 i ZACHOWUJĄ jednostkę, trzymają się zakresu pola (odstępy
// do 96, rozmiary do 200, minimum 6), a goła liczba dostaje „px" dopiero przy
// wyjściu z pola - w trakcie pisania pole nie może dopisywać jednostki.
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { Json, WidgetNode } from "@/lib/builder/types";
import { SectionLabelEditor } from "../SectionLabelEditor";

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

function renderSizes(initial: WidgetNode["content"]) {
  const written: Array<[string, Json]> = [];
  function Host() {
    const [content, setContent] = useState<WidgetNode["content"]>(initial);
    return (
      <SectionLabelEditor
        c={content}
        lang="pl"
        setContent={(k: string, v: Json) => {
          written.push([k, v]);
          setContent((prev) => ({ ...prev, [k]: v }));
        }}
      />
    );
  }
  renderWithQueryClient(<Host />);
  return { written };
}

/** Opakowanie pola o danej etykiecie (`PropField` nie wiąże etykiety). */
const wrapperOf = (label: string): HTMLElement => {
  const el = screen.getAllByText(label, { selector: "label" })[0]?.parentElement;
  if (!el) throw new Error(`test: brak pola „${label}"`);
  return el;
};

describe("SectionLabelEditor - pola rozmiaru", () => {
  const sizeField = (label: string) => {
    const box = wrapperOf(label);
    return {
      input: box.querySelector<HTMLInputElement>("input")!,
      up: within(box).getByRole("button", { name: "builder.sectionLabelEditor.increase" }),
      down: within(box).getByRole("button", { name: "builder.sectionLabelEditor.decrease" }),
    };
  };

  it("strzałka w górę dodaje 1 i zachowuje jednostkę px", () => {
    const { written } = renderSizes({ gapX: "14px" });
    fireEvent.click(sizeField("builder.sectionLabelEditor.gapX").up);
    expect(written).toEqual([["gapX", "15px"]]);
  });

  // NAPRAWIONE 2026-10-18: zakres pola (px) był przykładany do każdej
  // jednostki, więc „1.5rem" + 1 dawało „6rem" (minimum 6 jako 6 rem = 96 px),
  // a w dół z „1rem" - też „6rem". Teraz rem/em/% krokują o 1 bez klamry px
  // (tylko nie poniżej zera).
  it.each([
    ["w górę", "1.5rem", "up", "2.5rem"],
    ["w dół", "1rem", "down", "0rem"],
    ["w dół poniżej zera", "0.5em", "down", "0em"],
    ["w górę ponad zakres px", "150%", "up", "151%"],
  ] as const)("jednostka względna: krok %s nie przykłada zakresu px", (_l, start, dir, saved) => {
    const { written } = renderSizes({ gapX: start });
    fireEvent.click(sizeField("builder.sectionLabelEditor.gapX")[dir]);
    expect(written).toEqual([["gapX", saved]]);
  });

  it("bez wartości strzałki liczą od 12 px", () => {
    const { written } = renderSizes({});
    fireEvent.click(sizeField("builder.sectionLabelEditor.gapY").down);
    expect(written).toEqual([["gapY", "11px"]]);
  });

  it.each([
    ["odstęp poziomy", "builder.sectionLabelEditor.gapX", "gapX", "96px", "96px"],
    ["rozmiar etykiety", "builder.sectionLabelEditor.size16", "labelSize", "200px", "200px"],
  ] as const)("%s nie wychodzi ponad maksimum pola", (_l, label, key, start, saved) => {
    const { written } = renderSizes({ [key]: start });
    fireEvent.click(sizeField(label).up);
    expect(written).toEqual([[key, saved]]);
  });

  it('minimum 6: strzałka w dół z „6px" zostaje na 6px', () => {
    const { written } = renderSizes({ actionSize: "6px" });
    fireEvent.click(sizeField("builder.sectionLabelEditor.size12").down);
    expect(written).toEqual([["actionSize", "6px"]]);
  });

  it('goła liczba zapisuje się w trakcie pisania bez jednostki, a „px" dochodzi przy wyjściu', () => {
    const { written } = renderSizes({});
    const { input } = sizeField("builder.sectionLabelEditor.gapX");
    fireEvent.change(input, { target: { value: "14" } });
    expect(written).toEqual([["gapX", "14"]]);
    fireEvent.blur(input);
    expect(written).toEqual([
      ["gapX", "14"],
      ["gapX", "14px"],
    ]);
    expect(input.value).toBe("14px");
  });

  it("wartość z jednostką i puste pole nie są ruszane przy wyjściu", () => {
    const { written } = renderSizes({ gapX: "2rem" });
    const { input } = sizeField("builder.sectionLabelEditor.gapX");
    fireEvent.blur(input);
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(written).toEqual([["gapX", ""]]);
  });
});
