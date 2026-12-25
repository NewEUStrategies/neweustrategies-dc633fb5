// Atomy „opakowujące": etykieta pola (`PropField`, `Row`). Wyglądają trywialnie,
// ale to one decydują o dostępności paneli - dlatego test pilnuje, że podpowiedź
// jest renderowana tylko wtedy, gdy ma treść.
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PropField } from "../PropField";
import { Row } from "../Row";

describe("PropField", () => {
  it("rysuje etykietę, treść i podpowiedź", () => {
    render(
      <PropField label="Wysokość" hint="Puste = auto">
        <input aria-label="pole" />
      </PropField>,
    );
    expect(screen.getByText("Wysokość")).toBeInTheDocument();
    expect(screen.getByLabelText("pole")).toBeInTheDocument();
    expect(screen.getByText("Puste = auto")).toBeInTheDocument();
  });

  it("bez podpowiedzi nie rysuje pustego akapitu", () => {
    const { container } = render(
      <PropField label="Wysokość">
        <input aria-label="pole" />
      </PropField>,
    );
    expect(container.querySelector("p")).toBeNull();
  });

  it("tryb inline układa etykietę i kontrolkę w jednym rzędzie", () => {
    const { container, rerender } = render(
      <PropField label="Widoczne" inline>
        <input aria-label="pole" />
      </PropField>,
    );
    // Podpowiedź stoi pod wierszem, więc `flex` ma wiersz, a nie całe pole.
    const row = () => container.querySelector("label")?.parentElement;
    expect(row()?.className).toContain("flex");
    rerender(
      <PropField label="Widoczne">
        <input aria-label="pole" />
      </PropField>,
    );
    expect(row()?.className).toContain("space-y-1");
    expect(row()?.className).not.toContain("flex");
  });

  it("etykieta może być węzłem, nie tylko napisem", () => {
    render(
      <PropField label={<strong>Kolor tła</strong>}>
        <input aria-label="pole" />
      </PropField>,
    );
    // Panele wstawiają w etykietę znaczniki („dziedziczone", ikona pomocy),
    // więc typ `ReactNode` jest tu kontraktem, nie luźnym typowaniem.
    expect(screen.getByText("Kolor tła").tagName).toBe("STRONG");
  });
});

describe("Row", () => {
  it("rysuje etykietę, treść i podpowiedź", () => {
    render(
      <Row label="Odstęp" hint="w pikselach">
        <input aria-label="pole" />
      </Row>,
    );
    expect(screen.getByText("Odstęp")).toBeInTheDocument();
    expect(screen.getByLabelText("pole")).toBeInTheDocument();
    expect(screen.getByText("w pikselach")).toBeInTheDocument();
  });

  it("bez podpowiedzi nie rysuje pustego akapitu", () => {
    const { container } = render(
      <Row label="Odstęp">
        <input aria-label="pole" />
      </Row>,
    );
    expect(container.querySelector("p")).toBeNull();
  });
});
