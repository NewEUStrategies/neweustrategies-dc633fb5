// Karetka w liście: podział pozycji, wyjście z listy i przechodzenie między
// pozycjami. Bez tego redaktor nie mógł klawiaturą ani skończyć listy, ani jej
// opuścić (Tab był zawsze przechwycony).
import { describe, expect, it, vi } from "vitest";
import { createEvent, fireEvent, render, waitFor } from "@testing-library/react";
import type { Block, Json } from "@/lib/blocks/types";
import { ListBlockEdit } from "../ListBlock";
import type { BlockEditorProps } from "../textEditing";

function mount(items: string[], data: Record<string, Json> = {}) {
  const block: Block = { id: "l1", type: "list", data: { items, ...data } };
  const props = {
    block,
    isActive: true,
    onChange: vi.fn<BlockEditorProps["onChange"]>(),
    onTransform: vi.fn<BlockEditorProps["onTransform"]>(),
    onInsertAfter: vi.fn<BlockEditorProps["onInsertAfter"]>(),
    onDeleteEmpty: vi.fn<BlockEditorProps["onDeleteEmpty"]>(),
    onMergeWithPrevious: vi.fn(() => true),
    onFocusPrevious: vi.fn(() => true),
    onFocusNext: vi.fn(() => true),
    onSelectAllBlocks: vi.fn<BlockEditorProps["onSelectAllBlocks"]>(),
    onExtendBlockSelection: vi.fn(() => true),
  } satisfies BlockEditorProps;
  const { container } = render(<ListBlockEdit {...props} />);
  const fields = Array.from(container.querySelectorAll<HTMLElement>('[data-field="list-item"]'));
  return { ...props, fields };
}

/** Zaznaczenie od znaku `from` do `to` w pierwszym węźle tekstu z `text`. */
function select(field: HTMLElement, text: string, from: number, to = from) {
  field.focus();
  const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node && !node.nodeValue?.includes(text)) node = walker.nextNode();
  if (!node) throw new Error(`brak tekstu „${text}"`);
  const range = document.createRange();
  range.setStart(node, from);
  range.setEnd(node, to);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** `true`, gdy pole zatrzymało klawisz dla siebie. */
function press(field: HTMLElement, init: KeyboardEventInit): boolean {
  const event = createEvent.keyDown(field, init);
  fireEvent(field, event);
  return event.defaultPrevented;
}

describe("Enter w pozycji listy", () => {
  it("dzieli pozycję w miejscu karetki i zachowuje formatowanie obu części", () => {
    const { fields, onChange } = mount(["raz <strong>alfa beta</strong> dwa", "gamma"], {
      levels: [1, 2],
    });
    select(fields[0], "alfa beta", 5);
    press(fields[0], { key: "Enter" });
    expect(onChange.mock.lastCall?.[0].data).toMatchObject({
      items: ["raz <strong>alfa </strong>", "<strong>beta</strong> dwa", "gamma"],
      levels: [1, 1, 2],
    });
  });

  it("zastępuje zaznaczony tekst", () => {
    const { fields, onChange } = mount(["alfa beta gamma"]);
    select(fields[0], "alfa", 4, 10);
    press(fields[0], { key: "Enter" });
    expect(onChange.mock.lastCall?.[0].data.items).toEqual(["alfa", "gamma"]);
  });

  it("na końcu pogrubionej pozycji daje pustą, bez resztek znaczników", () => {
    const { fields, onChange } = mount(["<strong>alfa</strong>"]);
    select(fields[0], "alfa", 4);
    press(fields[0], { key: "Enter" });
    expect(onChange.mock.lastCall?.[0].data.items).toEqual(["<strong>alfa</strong>", ""]);
  });

  it("na pustej ostatniej pozycji kończy listę nowym akapitem", () => {
    const { fields, onTransform, onChange } = mount(["alfa", "<br>"], { levels: [1, 2] });
    press(fields[1], { key: "Enter" });
    const [blocks, caret] = onTransform.mock.lastCall ?? [];
    expect(blocks).toMatchObject([
      { id: "l1", type: "list", data: { items: ["alfa"] } },
      { type: "paragraph", data: { html: "" } },
    ]);
    expect(caret).toEqual({ id: blocks?.[1].id, at: "start" });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("na pustej pozycji w środku zostawia dalsze punkty pod akapitem", () => {
    const { fields, onTransform } = mount(["alfa", "", "beta", "gamma"], {
      ordered: true,
      start: 3,
      levels: [1, 1, 2, 3],
      itemsOrdered: [true, true, false, true],
    });
    press(fields[1], { key: "Enter" });
    const [head, , tail] = onTransform.mock.lastCall?.[0] ?? [];
    expect(head).toMatchObject({
      data: { items: ["alfa"], start: 3, itemsOrdered: [true] },
    });
    expect(tail.data).toEqual({
      ordered: true,
      items: ["beta", "gamma"],
      levels: [1, 2],
      itemsOrdered: [false, true],
    });
    expect(tail.id).not.toBe("l1");
  });

  it("na jedynej pustej pozycji zamienia listę w akapit", () => {
    const { fields, onTransform } = mount([""]);
    press(fields[0], { key: "Enter" });
    expect(onTransform.mock.lastCall?.[0]).toMatchObject([{ type: "paragraph" }]);
  });
});

it("kanwa pokazuje wyrównanie listy tak jak strona", () => {
  const block: Block = {
    id: "l1",
    type: "list",
    data: { items: ["a"] },
    style: { align: "right" },
  };
  const { container } = render(<ListBlockEdit block={block} onChange={vi.fn()} />);
  expect(container.querySelector("ul")).toHaveClass("text-right");
});

describe("wyjście z listy klawiaturą", () => {
  it("Tab zostaje w liście tylko wtedy, gdy zmienia poziom", () => {
    const { fields } = mount(["alfa", "beta", "gamma"], { levels: [1, 2, 1] });
    expect(press(fields[0], { key: "Tab" })).toBe(false);
    expect(press(fields[1], { key: "Tab" })).toBe(false);
    expect(press(fields[2], { key: "Tab" })).toBe(true);
    expect(press(fields[0], { key: "Tab", shiftKey: true })).toBe(false);
    expect(press(fields[1], { key: "Tab", shiftKey: true })).toBe(true);
  });

  it("strzałki prowadzą do sąsiedniej pozycji, a z krawędzi do sąsiedniego bloku", async () => {
    const { fields, onFocusNext, onFocusPrevious } = mount(["alfa", "beta"]);
    fields[0].focus();
    expect(press(fields[0], { key: "ArrowDown" })).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(fields[1]));
    press(fields[1], { key: "ArrowDown" });
    expect(onFocusNext).toHaveBeenCalledTimes(1);
    press(fields[1], { key: "ArrowUp" });
    await waitFor(() => expect(document.activeElement).toBe(fields[0]));
    press(fields[0], { key: "ArrowUp" });
    expect(onFocusPrevious).toHaveBeenCalledTimes(1);
  });

  it("strzałka z Shift dalej zaznacza tekst", () => {
    const { fields } = mount(["alfa", "beta"]);
    expect(press(fields[0], { key: "ArrowDown", shiftKey: true })).toBe(false);
  });
});
