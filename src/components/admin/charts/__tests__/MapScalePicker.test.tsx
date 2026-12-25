// WYBÓR SCHEMATU BARW MAPY (`MapScalePicker`) - wspólny dla obu edytorów.
//
//   * schemat to grupa przycisków radiowych, a każda opcja ma PRAWDZIWE próbki
//     (klasy policzone modelem skali mapy, na tokenach - bez hexa) i nazwę
//     kanoniczną: kolor nigdy nie jest jedynym nośnikiem wyboru;
//   * pod wyborem stoi legenda czytelnika policzona na AKTUALNYCH danych.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "@/lib/i18n-map-editor";
import { FieldLabelContext } from "@/components/ui/fieldLabel";
import { parseDataMapConfig } from "@/lib/charts/parse";
import { MAP_SCHEMES, type MapScheme } from "@/lib/charts/types";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { installWidgetGateFetch } from "@/test/widgetGateEnvironment";
import { MapScalePicker } from "../MapScalePicker";

installWidgetGateFetch();

const CODES = ["PL", "DE", "FR", "IT", "ES", "CZ", "SK", "HU", "RO", "BG"];

function mount(data: Parameters<typeof parseDataMapConfig>[0] = {}) {
  const onChange = vi.fn<(scheme: MapScheme) => void>();
  const config = parseDataMapConfig({
    region: "europe",
    classes: 5,
    unit: "%",
    values: CODES.map((id, i) => ({ id, value: i + 1 })),
    ...data,
  });
  const { container } = renderWithQueryClient(
    <>
      <span id="field">Schemat barw</span>
      <FieldLabelContext.Provider value="field">
        <MapScalePicker config={config} onChange={onChange} docLang="pl" />
      </FieldLabelContext.Provider>
    </>,
  );
  const preview = () => container.querySelector("[data-map-legend-preview]");
  return { onChange, container, preview };
}

describe("schemat - grupa radiowa z próbkami i nazwą", () => {
  it("cztery schematy z nazwami kanonicznymi; zaznaczony jest bieżący", () => {
    mount({ scheme: "slate" });
    const group = screen.getByRole("radiogroup", { name: "Schemat barw" });
    expect(within(group).getAllByRole("radio")).toHaveLength(MAP_SCHEMES.length);
    expect(within(group).getByRole("radio", { name: /łupkowy/ })).toBeChecked();
    for (const name of [
      "niebieski",
      "łupkowy",
      "pomarańczowy (akcent)",
      "rozbieżny (spadek - wzrost)",
    ]) {
      expect(within(group).getByText(name)).toBeInTheDocument();
    }
  });

  it("próbki to klasy na tokenach mapy - bez jednego hexa", () => {
    const { container } = mount();
    const swatches = (scheme: MapScheme) =>
      Array.from(
        container.querySelectorAll<HTMLElement>(`[data-map-scheme="${scheme}"] .neh-map-swatch`),
        (el) => el.style.getPropertyValue("--neh-map-swatch"),
      );
    for (const scheme of MAP_SCHEMES) {
      expect(swatches(scheme), scheme).toHaveLength(5);
      for (const paint of swatches(scheme)) {
        expect(paint, scheme).toMatch(/var\(--chart-/);
        expect(paint, scheme).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      }
    }
    // Rozbieżny: środkowa próbka to neutralny środek skali.
    expect(swatches("diverging")[2]).toBe("var(--chart-map-div-mid)");
  });

  it("wybór oddaje sam schemat", () => {
    const { onChange } = mount();
    fireEvent.click(screen.getByRole("radio", { name: /pomarańczowy/ }));
    expect(onChange.mock.calls).toEqual([["accent"]]);
  });
});

describe("legenda czytelnika na aktualnych danych", () => {
  it("pięć klas kwantylowych z przedziałami w jednostce", async () => {
    const { preview } = mount();
    await waitFor(() => expect(preview()?.querySelectorAll("[data-map-class]")).toHaveLength(5));
    expect(preview()?.textContent).toMatch(/%/);
    expect(preview()?.textContent).toMatch(/kwantyle/);
  });

  it("skala ciągła: gradient zamiast klas", () => {
    const { container } = mount({ classes: 0 });
    expect(container.querySelector(".neh-map-legend")?.getAttribute("data-scale")).toBe(
      "continuous",
    );
  });

  it("liczą się tylko kraje, które rysuje region", async () => {
    const { preview } = mount({
      region: "south-america",
      values: [
        { id: "PL", value: 1 },
        { id: "BR", value: 7 },
      ],
    });
    await waitFor(() => expect(preview()?.querySelectorAll("[data-map-class]")).toHaveLength(1));
    expect(preview()?.textContent).toMatch(/brak danych/);
  });
});
