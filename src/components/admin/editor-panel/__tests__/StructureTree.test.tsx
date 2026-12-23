// Drzewo „Struktura”: jeden przystanek Tab, dalej strzałki (wzorzec WAI-ARIA
// „Tree View”), a usuwanie nigdy nie dotyczy innego wiersza niż widać.
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { StructureRow, StructureTree } from "../StructureTree";
import { useTreeExpansion } from "../useTreeExpansion";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

const Icon = ({ className }: { className?: string }) => <svg className={className} />;
const NODES = [
  { id: "sekcja", level: 1, parents: [], branch: true },
  { id: "kolumna", level: 2, parents: ["sekcja"], branch: true },
  { id: "tekst", level: 3, parents: ["sekcja", "kolumna"], branch: false },
  { id: "stopka", level: 1, parents: [], branch: false },
] as const;

const onToggleHidden = vi.fn();
const onDelete = vi.fn();

function Tree({ initial = null }: { initial?: string | null }) {
  const [selected, setSelected] = useState<string | null>(initial);
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const node = NODES.find((n) => n.id === selected);
  const { isOpen, toggle } = useTreeExpansion(node?.parents ?? []);
  const rows = NODES.filter((n) => !removed.includes(n.id) && n.parents.every(isOpen));
  const focusable = rows.some((n) => n.id === selected) ? selected : rows[0]?.id;
  return (
    <div onKeyDown={(e) => e.key === "Delete" && onDelete(selected)}>
      <button type="button" onClick={() => setSelected("tekst")}>
        klik na kanwie
      </button>
      <button type="button" onClick={() => setRemoved(["stopka"])}>
        usuń stopkę
      </button>
      <StructureTree label="Struktura">
        {rows.map((n) => (
          <StructureRow
            key={n.id}
            id={n.id}
            level={n.level}
            icon={Icon}
            label={n.id}
            selected={n.id === selected}
            focusable={n.id === focusable}
            expanded={n.branch ? isOpen(n.id) : undefined}
            onToggle={() => toggle(n.id)}
            onSelect={() => setSelected(n.id)}
            onToggleHidden={() => onToggleHidden(n.id)}
          />
        ))}
      </StructureTree>
    </div>
  );
}

const row = (name: string) => screen.getByRole("treeitem", { name });
const names = () => screen.getAllByRole("treeitem").map((r) => r.getAttribute("aria-label"));
const press = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });

describe("StructureTree", () => {
  it("ma jeden przystanek Tab, a po wierszach chodzą strzałki", () => {
    render(<Tree />);
    const stops = screen.getAllByRole("treeitem").filter((r) => r.tabIndex === 0);
    expect(stops).toEqual([row("sekcja")]);
    row("sekcja").focus();
    press("ArrowDown");
    expect(row("kolumna")).toHaveFocus();
    press("End");
    expect(row("stopka")).toHaveFocus();
    press("ArrowUp");
    expect(row("tekst")).toHaveFocus();
    press("Home");
    expect(row("sekcja")).toHaveFocus();
  });

  it("strzałka w lewo zwija gałąź albo idzie do rodzica, w prawo rozwija", () => {
    render(<Tree />);
    row("tekst").focus();
    press("ArrowLeft");
    expect(row("kolumna")).toHaveFocus();
    press("ArrowLeft");
    expect(names()).toEqual(["sekcja", "kolumna", "stopka"]);
    press("ArrowRight");
    expect(names()).toContain("tekst");
    press("ArrowRight");
    expect(row("tekst")).toHaveFocus();
  });

  it("Enter zaznacza wiersz z fokusem, a na przycisku „oka” zostawia go przyciskowi", () => {
    render(<Tree />);
    row("kolumna").focus();
    press("Enter");
    expect(row("kolumna")).toHaveAttribute("aria-selected", "true");
    const eye = screen.getByRole("button", { name: "editorPanel.structure.hideNode(name=tekst)" });
    eye.focus();
    press("Enter");
    expect(row("kolumna")).toHaveAttribute("aria-selected", "true");
  });

  it("Delete na niezaznaczonym wierszu najpierw go zaznacza, zamiast usuwać inny element", () => {
    render(<Tree initial="sekcja" />);
    onDelete.mockClear();
    row("stopka").focus();
    press("Delete");
    expect(onDelete).not.toHaveBeenCalled();
    expect(row("stopka")).toHaveAttribute("aria-selected", "true");
    press("Delete");
    expect(onDelete).toHaveBeenCalledWith("stopka");
  });

  it("usunięty wiersz oddaje fokus drzewu, więc następny klawisz ma adresata", () => {
    render(<Tree />);
    row("stopka").focus();
    fireEvent.click(screen.getByRole("button", { name: "usuń stopkę" }));
    expect(row("sekcja")).toHaveFocus();
  });

  it("klik na kanwie rozwija zwiniętych przodków zaznaczonego elementu", () => {
    render(<Tree />);
    row("sekcja").focus();
    press("ArrowLeft");
    expect(names()).toEqual(["sekcja", "stopka"]);
    fireEvent.click(screen.getByRole("button", { name: "klik na kanwie" }));
    expect(row("tekst")).toHaveAttribute("aria-selected", "true");
  });
});
