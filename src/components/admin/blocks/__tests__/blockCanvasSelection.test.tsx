// Skróty kanwy: duplikat, zaznaczenie wszystkiego i usuwanie zaznaczonych bloków.
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { container, mountCanvas, paragraph, separator } from "@/test/blockCanvas";

const document_ = () => [
  paragraph("p1", "alfa"),
  container("g1", [paragraph("c1", "w środku")]),
  separator("s1"),
];
const duplicate = (target: Element | Document = document) =>
  fireEvent.keyDown(target, { key: "D", ctrlKey: true, shiftKey: true });

describe("skróty kanwy", () => {
  it("Ctrl+Shift+D powiela zaznaczony blok, także w kontenerze", () => {
    const canvas = mountCanvas(document_(), { active: "c1" });
    duplicate();
    expect(canvas.outline).toBe("p1 g1[c1 +paragraph] s1");
  });

  it("Ctrl+Shift+D powiela całe zaznaczenie i przenosi je na kopie", () => {
    const canvas = mountCanvas(document_(), { selected: ["p1", "g1"] });
    duplicate();
    expect(canvas.outline).toBe("p1 g1[c1] +paragraph +group[+paragraph] s1");
    expect(canvas.selectedIds).toEqual([canvas.blocks[2].id, canvas.blocks[3].id]);
  });

  it.each([undefined, "usunięty"])("Ctrl+Shift+D przy zaznaczeniu %j nic nie robi", (active) => {
    const canvas = mountCanvas(document_(), { active });
    duplicate();
    expect(canvas.writes).toEqual([]);
  });

  it("Ctrl+A poza tekstem zaznacza bloki dokumentu, bez dzieci kontenera", () => {
    const canvas = mountCanvas(document_());
    fireEvent.keyDown(document, { key: "a", ctrlKey: true });
    expect(canvas.selectedIds).toEqual(["p1", "g1", "s1"]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(canvas.selectedIds).toEqual([]);
  });

  it.each(["Delete", "Backspace"])("%s usuwa zaznaczone bloki jednym krokiem", (key) => {
    const canvas = mountCanvas(document_(), { selected: ["p1", "s1"] });
    fireEvent.keyDown(document, { key });
    expect(canvas.outline).toBe("g1[c1]");
    expect(canvas.writes).toHaveLength(1);
    expect(canvas.selectedIds).toEqual([]);
  });

  it("usunięcie wszystkiego zostawia pusty dokument bez zaznaczenia", () => {
    const canvas = mountCanvas(document_(), { active: "p1", selected: ["p1", "g1", "s1"] });
    fireEvent.keyDown(document, { key: "Delete" });
    expect(canvas.blocks).toEqual([]);
    expect(canvas.activeId).toBeNull();
  });

  it("klawisz z otwartego okna i klawisz już obsłużony nie należą do kanwy", () => {
    const canvas = mountCanvas(document_(), { active: "p1", selected: ["p1", "s1"] });
    const { getByRole } = render(
      <div role="dialog" aria-label="Wybór obrazu">
        <button type="button">Wstaw</button>
      </div>,
    );
    const button = getByRole("button", { name: "Wstaw" });
    fireEvent.keyDown(button, { key: "Delete" });
    duplicate(button);
    const handled = (event: Event) => event.preventDefault();
    document.body.addEventListener("keydown", handled);
    fireEvent.keyDown(document.body, { key: "Delete" });
    document.body.removeEventListener("keydown", handled);
    expect(canvas.writes).toEqual([]);
  });
});
