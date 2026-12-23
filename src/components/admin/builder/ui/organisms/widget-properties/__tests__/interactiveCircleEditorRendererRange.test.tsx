// InteractiveCircleEditor: pola liczbowe pokazują i zapisują to, co RYSUJE
// `InteractiveCircleWidget`, który domyka każdą liczbę do własnego zakresu.
// Panel pokazujący średnicę 5000 nad kołem 900 px to defekt, którego pilnujemy.
// Samo pisanie (szkic, pustka, strzałki) ma testy przy `ClampedNumberInput`.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Json } from "@/lib/builder/types";
import { enterNumber } from "@/test/numberField";
import { InteractiveCircleEditor } from "../InteractiveCircleEditor";

vi.mock("@/components/admin/editor-panel/panelSections", async () =>
  (await import("@/test/editorPanel")).openPanelSectionsStub(),
);

function renderField(label: string, key: string, stored?: Json) {
  const setContent = vi.fn();
  const content = { autoplay: "on", ...(stored === undefined ? {} : { [key]: stored }) };
  render(<InteractiveCircleEditor c={content} lang="pl" setContent={setContent} />);
  return { setContent, input: screen.getByRole<HTMLInputElement>("spinbutton", { name: label }) };
}

describe.each([
  // [etykieta, klucz, domyślna, minimum, maksimum, poprawny wpis] - jak w rendererze
  ["Średnica (px)", "size", 480, 280, 900, 640],
  ["Rozmiar pozycji (px)", "itemSize", 72, 40, 140, 90],
  ["Grubość łuku (px)", "circleThickness", 2, 1, 8, 4],
  ["Skala aktywnej", "activeScale", 1.15, 1, 1.6, 1.35],
  ["Czas pozycji (ms)", "intervalMs", 4000, 1500, 15000, 6000],
])("InteractiveCircleEditor - %s", (label, key, fallback, min, max, valid) => {
  it.each([
    ["brak wartości", undefined, fallback],
    ["liczba zapisana napisem", String(valid), fallback],
    ["poniżej zakresu", 0, min],
    ["powyżej zakresu", 99999, max],
  ])("%s: pole pokazuje to, co strona, i niczego nie zapisuje", (_name, stored, shown) => {
    const { input, setContent } = renderField(label, key, stored);
    expect(input.value).toBe(String(shown));
    expect(setContent).not.toHaveBeenCalled();
  });

  it.each([
    [String(valid), valid],
    ["0", min],
    ["99999", max],
  ])("wpis %s zapisuje %s", (typed, saved) => {
    const { input, setContent } = renderField(label, key);
    enterNumber(input, typed);
    expect(setContent.mock.calls).toEqual([[key, saved]]);
  });

  it("pusty wpis wraca do wartości z dokumentu", () => {
    const { input, setContent } = renderField(label, key, valid);
    enterNumber(input, "");
    expect(input.value).toBe(String(valid));
    expect(setContent).not.toHaveBeenCalled();
  });
});
