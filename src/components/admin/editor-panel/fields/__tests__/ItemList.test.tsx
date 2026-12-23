// Lista pozycji (pytania, slajdy, osoby): otwarta zostaje TA pozycja, którą
// redaktor edytuje, także gdy lista się przestawi albo skróci.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { DndContextProps } from "@dnd-kit/core";
import { ItemList, type ItemKind } from "../ItemList";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

// happy-dom nie zna wymiarów, więc przeciągnięcie kończymy sami; ruch myszy
// i trafianie w wiersz to sprawa `@dnd-kit`.
type DragEnd = NonNullable<DndContextProps["onDragEnd"]>;
const dnd = vi.hoisted(() => ({ end: null as unknown }));
vi.mock("@dnd-kit/core", async (load) => ({
  ...(await load<typeof import("@dnd-kit/core")>()),
  DndContext: ({ children, onDragEnd }: DndContextProps) => {
    dnd.end = onDragEnd;
    return children;
  },
}));
/** Numer wiersza dostaje pozycja, nie miejsce na liście: A = 0, B = 1… */
const drag = (from: number, to: number) =>
  act(() =>
    (dnd.end as DragEnd)({
      active: { id: `pozycja-${from}` },
      over: { id: `pozycja-${to}` },
    } as Parameters<DragEnd>[0]),
  );

type Change = (next: string | ((current: string) => string)) => void;
/** Zmiana pozycji przechwycona z formularza: tak kończy się wysyłka obrazu. */
let upload: Change;

function Questions({
  initial,
  max,
  create = () => "",
  onSave,
}: {
  initial: readonly string[];
  max?: number;
  create?: (() => string) | readonly ItemKind<string>[];
  onSave?: (change: (items: readonly string[]) => string[]) => void;
}) {
  const [items, setItems] = useState(initial);
  return (
    <ItemList
      label="Pytania"
      items={items}
      onChange={(next, change) => {
        setItems(next);
        onSave?.(change);
      }}
      titleOf={(item) => item}
      create={create}
      duplicate={(item) => `${item} (kopia)`}
      max={max}
    >
      {(item, change) => (
        <>
          <input aria-label="treść" value={item} onChange={(e) => change(e.target.value)} />
          <button type="button" onClick={() => (upload = change)}>
            Wyślij obraz
          </button>
        </>
      )}
    </ItemList>
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const field = () => screen.getByRole("textbox", { name: "treść" });
const titles = () =>
  screen.getAllByRole("listitem").map((li) => li.querySelector("[aria-expanded]")?.textContent);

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

  it("druga strzałka przesuwa tę samą pozycję dalej, a na końcu fokus zostaje w jej wierszu", () => {
    render(<Questions initial={["A", "B", "C"]} />);
    button("editorPanel.actions.moveUp: C").focus();
    fireEvent.click(document.activeElement!);
    expect(button("editorPanel.actions.moveUp: C")).toHaveFocus();
    fireEvent.click(document.activeElement!);
    expect(titles()).toEqual(["C", "A", "B"]);
    // Pierwszej pozycji nie da się już przesunąć wyżej - strzałka jest nieczynna.
    expect(button("C")).toHaveFocus();
  });

  it("przeciągnięcie wstawia pozycję w nowe miejsce, a edytowana zostaje otwarta", () => {
    render(<Questions initial={["A", "B", "C", "D"]} />);
    fireEvent.click(button("B"));
    drag(3, 0);
    expect(titles()).toEqual(["D", "A", "B", "C"]);
    expect(field()).toHaveValue("B");
    drag(1, 2);
    expect(titles()).toEqual(["D", "A", "C", "B"]);
    expect(field()).toHaveValue("B");
  });

  describe("wysyłka obrazu, która kończy się po zmianach na liście", () => {
    const start = (name: string) => {
      fireEvent.click(button(name));
      fireEvent.click(button("Wyślij obraz"));
    };
    const finish = () => act(() => upload((current) => `${current}+obraz`));

    it("trafia do swojej pozycji mimo przestawienia i zwinięcia", () => {
      render(<Questions initial={["A", "B", "C"]} />);
      start("C");
      fireEvent.click(button("editorPanel.actions.moveUp: C"));
      fireEvent.click(button("C"));
      finish();
      expect(titles()).toEqual(["A", "C+obraz", "B"]);
    });

    it("nie cofa tekstu wpisanego w trakcie", () => {
      render(<Questions initial={["A"]} />);
      fireEvent.click(button("Wyślij obraz"));
      fireEvent.change(field(), { target: { value: "Nowy" } });
      finish();
      expect(field()).toHaveValue("Nowy+obraz");
    });

    it("znika razem z usuniętą pozycją, zamiast wejść do sąsiada", () => {
      render(<Questions initial={["A", "B"]} />);
      start("A");
      fireEvent.click(button("editorPanel.actions.remove: A"));
      finish();
      expect(titles()).toEqual(["B"]);
    });

    it("zapis dostaje zmianę, którą da się nałożyć na nowszą listę", () => {
      const onSave = vi.fn();
      render(<Questions initial={["A", "B"]} onSave={onSave} />);
      start("B");
      finish();
      const change = onSave.mock.lastCall?.[0] as (items: readonly string[]) => string[];
      expect(change(["A po cofnięciu", "B po cofnięciu"])).toEqual([
        "A po cofnięciu",
        "B po cofnięciu+obraz",
      ]);
    });
  });

  it("kopia staje pod oryginałem i od razu się otwiera", () => {
    render(<Questions initial={["A", "B"]} />);
    fireEvent.click(button("editorPanel.actions.duplicate: A"));
    expect(titles()).toEqual(["A", "A (kopia)", "B"]);
    expect(field()).toHaveValue("A (kopia)");
  });

  it("nowa pozycja otwiera się i ma nazwę, dopóki jest pusta", () => {
    render(<Questions initial={[]} />);
    expect(screen.getByText("editorPanel.list.empty")).toBeInTheDocument();
    fireEvent.click(button("common.add"));
    expect(field()).toHaveValue("");
    expect(button("editorPanel.list.item(n=1)")).toHaveAttribute("aria-expanded", "true");
  });

  it("lista mieszana ma osobny przycisk na każdy rodzaj pozycji", () => {
    render(
      <Questions
        initial={["A"]}
        create={[
          { label: "Wydarzenie", create: () => "nowe" },
          { label: "Data", create: () => "2026" },
        ]}
      />,
    );
    fireEvent.click(button("Data"));
    expect(titles()).toEqual(["A", "2026"]);
    expect(field()).toHaveValue("2026");
    expect(screen.queryByRole("button", { name: "common.add" })).toBeNull();
  });

  it("jedynej pozycji nie ma dokąd przestawić", () => {
    render(<Questions initial={["A"]} />);
    expect(screen.queryByRole("button", { name: /move(Up|Down)/ })).toBeNull();
  });

  it("skrajnych pozycji nie da się przesunąć poza listę, a pełnej wydłużyć", () => {
    render(<Questions initial={["A", "B"]} max={2} />);
    expect(button("editorPanel.actions.moveUp: A")).toBeDisabled();
    expect(button("editorPanel.actions.moveDown: B")).toBeDisabled();
    expect(button("common.add")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /duplicate/ })).toBeNull();
  });
});
