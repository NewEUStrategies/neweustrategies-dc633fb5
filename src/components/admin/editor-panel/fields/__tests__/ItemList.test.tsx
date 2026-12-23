// Lista pozycji (pytania, slajdy, osoby): otwarta zostaje TA pozycja, którą
// redaktor edytuje, także gdy lista się przestawi albo skróci.
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ItemList } from "../ItemList";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

function Questions({ initial, max }: { initial: readonly string[]; max?: number }) {
  const [items, setItems] = useState(initial);
  return (
    <ItemList
      label="Pytania"
      items={items}
      onChange={setItems}
      titleOf={(item) => item}
      create={() => ""}
      max={max}
    >
      {(item, change) => (
        <input aria-label="treść" value={item} onChange={(e) => change(e.target.value)} />
      )}
    </ItemList>
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const field = () => screen.getByRole("textbox", { name: "treść" });
const titles = () => screen.getAllByRole("listitem").map((li) => li.textContent);

describe("ItemList", () => {
  it("jedyna pozycja jest od razu otwarta, z wielu żadna", () => {
    const one = render(<Questions initial={["A"]} />);
    expect(field()).toHaveValue("A");
    one.unmount();
    render(<Questions initial={["A", "B"]} />);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("przestawienie i usunięcie sąsiada nie podmienia edytowanej pozycji", () => {
    render(<Questions initial={["A", "B", "C"]} />);
    fireEvent.click(button("C"));
    fireEvent.click(button("editorPanel.actions.moveUp: C"));
    expect(titles()).toEqual(["A", "C", "B"]);
    expect(field()).toHaveValue("C");
    fireEvent.click(button("editorPanel.actions.remove: A"));
    expect(field()).toHaveValue("C");
    fireEvent.change(field(), { target: { value: "C2" } });
    expect(titles()).toEqual(["C2", "B"]);
  });

  it("nowa pozycja otwiera się i ma nazwę, dopóki jest pusta", () => {
    render(<Questions initial={[]} />);
    expect(screen.getByText("editorPanel.list.empty")).toBeInTheDocument();
    fireEvent.click(button("common.add"));
    expect(field()).toHaveValue("");
    expect(button("editorPanel.list.item(n=1)")).toHaveAttribute("aria-expanded", "true");
  });

  it("skrajnych pozycji nie da się przesunąć poza listę, a pełnej wydłużyć", () => {
    render(<Questions initial={["A", "B"]} max={2} />);
    expect(button("editorPanel.actions.moveUp: A")).toBeDisabled();
    expect(button("editorPanel.actions.moveDown: B")).toBeDisabled();
    expect(button("common.add")).toBeDisabled();
  });
});
