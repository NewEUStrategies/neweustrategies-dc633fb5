// Czyj jest klawisz. Skutek pomyłki to utrata pracy: Ctrl+Z w tekście cofało
// jednocześnie krok edytora i cały formularz, a Delete w oknie wyboru obrazu
// usuwał zaznaczony widget.
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  EDITOR_HISTORY_ATTR,
  EDITOR_ROOT_ATTR,
  EDITOR_SHEET_ATTR,
  ownsShortcut,
} from "../shortcutScope";
import { useFormHistoryShortcuts } from "../useFormHistoryShortcuts";

function Page({ undo, redo }: { undo: () => void; redo: () => void }) {
  useFormHistoryShortcuts(undo, redo);
  return (
    <>
      <input aria-label="tytuł wpisu" />
      <div {...{ [EDITOR_ROOT_ATTR]: "" }}>
        <aside data-testid="panel" />
        <input aria-label="pole opcji" />
      </div>
      <div role="dialog" aria-label="wybór obrazu">
        <input aria-label="szukaj obrazu" />
      </div>
      <div role="dialog" aria-label="panel" {...{ [EDITOR_SHEET_ATTR]: "" }}>
        <input aria-label="pole w arkuszu" />
      </div>
      <div role="dialog" aria-label="dane wykresu" {...{ [EDITOR_HISTORY_ATTR]: "undo redo" }}>
        <input aria-label="komórka danych" />
      </div>
      <div data-radix-popper-content-wrapper="">
        <div role="dialog" aria-label="kolor">
          <input aria-label="kod koloru" />
        </div>
      </div>
    </>
  );
}

function setup() {
  const undo = vi.fn();
  const redo = vi.fn();
  render(<Page undo={undo} redo={redo} />);
  return { undo, redo, panel: screen.getByTestId("panel") };
}

const field = (name: string) => screen.getByRole("textbox", { name });

const UNDO = { key: "z", ctrlKey: true };

/** Pyta tak, jak robi to edytor: z nasłuchu na `window`. */
function owned(target: Element, root: Element, { prevented = false, press = UNDO } = {}): boolean {
  let answer = false;
  const listener = (e: Event) => {
    answer = ownsShortcut(e, root);
  };
  const handled = (e: Event) => e.preventDefault();
  if (prevented) target.addEventListener("keydown", handled);
  window.addEventListener("keydown", listener);
  fireEvent.keyDown(target, press);
  window.removeEventListener("keydown", listener);
  target.removeEventListener("keydown", handled);
  return answer;
}

describe("ownsShortcut", () => {
  it.each([
    ["pole opcji", true],
    ["pole w arkuszu", true],
    ["kod koloru", true],
    ["komórka danych", true],
    ["tytuł wpisu", false],
    ["szukaj obrazu", false],
  ])("%s: klawisz edytora = %s", (name, expected) => {
    const { panel } = setup();
    expect(owned(field(name), panel)).toBe(expected);
  });

  it("arkusz danych oddaje edytorowi wymienione działania historii i żaden inny klawisz", () => {
    const { panel } = setup();
    const cell = field("komórka danych");
    const press = (key: string, ctrlKey: boolean) =>
      owned(cell, panel, { press: { key, ctrlKey } });
    expect(press("y", true)).toBe(true);
    expect(press("Delete", false)).toBe(false);
    expect(press("d", true)).toBe(false);
    cell.closest('[role="dialog"]')?.setAttribute(EDITOR_HISTORY_ATTR, "redo");
    expect(press("y", true)).toBe(true);
    expect(press("z", true)).toBe(false);
  });

  it("klawisz bez pola (fokus na stronie) należy do edytora", () => {
    const { panel } = setup();
    expect(owned(document.body, panel)).toBe(true);
  });

  it("klawisza obsłużonego już przez pole tekstu nikt nie obsługuje drugi raz", () => {
    const { panel } = setup();
    expect(owned(field("pole opcji"), panel, { prevented: true })).toBe(false);
  });

  it("otwarte okno wyłącza edytor pod spodem, nawet gdy fokus się zgubił", () => {
    const { panel } = setup();
    panel.parentElement?.setAttribute("aria-hidden", "true");
    expect(owned(document.body, panel)).toBe(false);
  });
});

describe("useFormHistoryShortcuts", () => {
  it("Ctrl+Z w tytule cofa formularz, a w edytorze zostawia cofanie edytorowi", () => {
    const { undo } = setup();
    fireEvent.keyDown(field("pole opcji"), { key: "z", ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();
    fireEvent.keyDown(field("tytuł wpisu"), { key: "z", ctrlKey: true });
    expect(undo).toHaveBeenCalledOnce();
  });

  it("w oknie nad formularzem Ctrl+Z nie cofa pól, których tam nie widać", () => {
    const { undo } = setup();
    // `true` = zdarzenie wolne, więc przeglądarka cofnie sam tekst w tym polu.
    expect(fireEvent.keyDown(field("szukaj obrazu"), UNDO)).toBe(true);
    expect(undo).not.toHaveBeenCalled();
  });

  it("Ctrl+Y ponawia, a zwykłe litery nie robią nic", () => {
    const { undo, redo } = setup();
    fireEvent.keyDown(field("tytuł wpisu"), { key: "y", ctrlKey: true });
    fireEvent.keyDown(field("tytuł wpisu"), { key: "z" });
    expect(redo).toHaveBeenCalledOnce();
    expect(undo).not.toHaveBeenCalled();
  });
});
