import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { withCanvas } from "@/components/charts/__tests__/svgLabels";
import { estimateLabelWidth } from "../measureText";
import { useTextWidth } from "../useTextWidth";

function Miara() {
  return <p>{useTextWidth()("1100", 11)}</p>;
}
const SZACUNEK = String(estimateLabelWidth("1100", 11));

describe("useTextWidth", () => {
  it("serwer i pierwszy render szacują tak samo, a po zamontowaniu mierzy kanwa", () => {
    // Jak w zwykłej czcionce: jedynka jest węższa od pozostałych cyfr.
    const miara = (text: string): number =>
      [...text].reduce((sum, znak) => sum + (znak === "1" ? 3 : 6), 0);
    withCanvas(miara, () => {
      const container = document.body.appendChild(document.createElement("div"));
      container.innerHTML = renderToString(<Miara />);
      expect(container.textContent).toBe(SZACUNEK);
      const rozjazd = vi.spyOn(console, "error");
      render(<Miara />, { container, hydrate: true });
      expect(rozjazd).not.toHaveBeenCalled();
      rozjazd.mockRestore();
      // Liczby na osi mają cyfry jednakowej szerokości, więc jedynki też po 6 px.
      expect(container.textContent).toBe("24");
    });
  });

  it("bez kanwy zostaje szacunek", () => {
    expect(render(<Miara />).container.textContent).toBe(SZACUNEK);
  });
});
