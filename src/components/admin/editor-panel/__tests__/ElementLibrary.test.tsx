// Wspólne menu elementów obu edytorów: szukanie, kategorie, ostatnio używane,
// miejsce wstawienia i klawiatura.
//
// Reguły, w których błąd odbiera redakcji element albo wstawia nie ten:
//  1. SZUKANIE wybacza diakrytyki i wielkość liter, zna nazwę z drugiego
//     języka i stawia trafienie w nazwę przed trafieniem w skojarzenie.
//  2. PUSTY WYNIK nie jest ślepym zaułkiem - mówi, że pasuje coś w drugiej
//     zakładce.
//  3. KLAWIATURA: siatka jest jednym przystankiem Tab, dalej strzałki.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { ElementLibrary } from "../ElementLibrary";
import type { LibraryElement } from "../types";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

const Icon = ({ className }: { className?: string }) => <svg className={className} />;
const element = (
  id: string,
  label: string,
  category: LibraryElement["category"],
  terms: string[] = [],
): LibraryElement => ({ id, label, category, icon: Icon, terms });

const ELEMENTS: LibraryElement[] = [
  element("text", "Tekst", "basic", ["Text"]),
  element("gallery", "Galeria", "media", ["zdjęcia i podpisy nagłówków"]),
  element("heading", "Nagłówek", "basic", ["Heading"]),
  element("button", "Przycisk", "basic", ["Button"]),
];

function renderLibrary(props: Partial<ComponentProps<typeof ElementLibrary>> = {}) {
  const onPick = vi.fn();
  const view = render(
    <ElementLibrary storageKey="test.library" elements={ELEMENTS} onPick={onPick} {...props} />,
  );
  return { ...view, onPick };
}

const input = () => screen.getByRole("textbox", { name: "editorPanel.library.search" });
const search = (value: string) => fireEvent.change(input(), { target: { value } });
const names = (scope: ParentNode = document) =>
  Array.from(scope.querySelectorAll("[data-element-tile]")).map((node) => node.textContent);
const tile = (name: string) =>
  screen.getAllByRole("button", { name: `editorPanel.library.insert(name=${name})` })[0]!;

beforeEach(() => localStorage.clear());

describe("ElementLibrary - wyszukiwanie", () => {
  it.each(["naglowek", "NAGŁÓWEK", "  nagłówek ", "head"])(
    "„%s” znajduje Nagłówek na pierwszym miejscu",
    (query) => {
      renderLibrary();
      search(query);
      expect(names()[0]).toBe("Nagłówek");
    },
  );

  it("trafienie w nazwę wyprzedza trafienie w skojarzenie", () => {
    renderLibrary();
    search("nagłów");
    // Galeria stoi w rejestrze wcześniej, ale pasuje tylko opisem.
    expect(names()).toEqual(["Nagłówek", "Galeria"]);
  });

  it("Enter w wyszukiwarce wstawia pierwszy wynik, Escape czyści zapytanie", () => {
    const { onPick } = renderLibrary();
    search("przyc");
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "button" }));
    // Obsłużony Escape nie może przy okazji zamknąć okna ani odznaczyć elementu.
    expect(fireEvent.keyDown(input(), { key: "Escape" })).toBe(false);
    expect(input()).toHaveValue("");
    expect(names()).toEqual(expect.arrayContaining(ELEMENTS.map((item) => item.label)));
  });

  it("Enter bez zapytania niczego nie wstawia", () => {
    const { onPick } = renderLibrary();
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onPick).not.toHaveBeenCalled();
  });

  it("brak trafień mówi to wprost i prowadzi do szablonów, gdy tam coś pasuje", () => {
    renderLibrary({
      templates: {
        count: (query) => (query === "cennik" ? 2 : 0),
        render: () => <p>szablony cennika</p>,
      },
    });
    search("zzz");
    expect(screen.getByText("editorPanel.library.noResults(query=zzz)")).toBeInTheDocument();
    expect(screen.queryByText(/inTemplates/)).toBeNull();
    search("cennik");
    fireEvent.click(
      screen.getByRole("button", { name: "editorPanel.library.inTemplates(count=2)" }),
    );
    expect(screen.getByText("szablony cennika")).toBeInTheDocument();
  });

  it("liczbę wyników słyszy też czytnik ekranu", () => {
    renderLibrary();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    search("nagłów");
    expect(screen.getByRole("status")).toHaveTextContent("editorPanel.library.results(count=2)");
  });
});

describe("ElementLibrary - kategorie", () => {
  it("elementy są pogrupowane, a nagłówek podaje ich liczbę", () => {
    renderLibrary();
    const basic = screen.getByRole("button", { name: /categories\.basic/ });
    expect(basic).toHaveTextContent("3");
    expect(names(basic.closest("section")!)).toEqual(["Tekst", "Nagłówek", "Przycisk"]);
  });

  it("zwinięcie kategorii przeżywa przeładowanie", () => {
    const view = renderLibrary();
    fireEvent.click(screen.getByRole("button", { name: /categories\.basic/ }));
    expect(names()).toEqual(["Galeria"]);
    view.unmount();
    renderLibrary();
    expect(names()).toEqual(["Galeria"]);
    // Szukanie zagląda też do zwiniętych kategorii.
    search("tekst");
    expect(names()).toEqual(["Tekst"]);
  });

  it("uszkodzony zapis w pamięci przeglądarki niczego nie psuje", () => {
    localStorage.setItem("test.library.collapsed", "{to nie jest json");
    localStorage.setItem("test.library.recent", '{"nie":"lista"}');
    renderLibrary();
    expect(names()).toHaveLength(ELEMENTS.length);
  });

  it("zablokowana pamięć przeglądarki nie blokuje zwijania", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage zablokowany");
    });
    renderLibrary();
    fireEvent.click(screen.getByRole("button", { name: /categories\.basic/ }));
    expect(names()).toEqual(["Galeria"]);
    setItem.mockRestore();
  });
});

describe("ElementLibrary - ostatnio używane", () => {
  const recent = () => screen.queryByRole("toolbar", { name: "editorPanel.library.recent" });

  it("wstawione elementy trafiają na początek, bez powtórzeń", () => {
    const view = renderLibrary();
    expect(recent()).toBeNull();
    fireEvent.click(tile("Tekst"));
    fireEvent.click(tile("Przycisk"));
    fireEvent.click(tile("Tekst"));
    expect(names(recent()!)).toEqual(["Tekst", "Przycisk"]);
    view.unmount();
    renderLibrary();
    expect(names(recent()!)).toEqual(["Tekst", "Przycisk"]);
  });

  it("element usunięty z rejestru znika z ostatnio używanych", () => {
    localStorage.setItem("test.library.recent", JSON.stringify(["dawny-typ", "text"]));
    renderLibrary();
    expect(names(recent()!)).toEqual(["Tekst"]);
  });
});

describe("ElementLibrary - miejsce wstawienia", () => {
  it("mówi, dokąd trafi element, i pozwala z tego zrezygnować", () => {
    const onClear = vi.fn();
    renderLibrary({ target: { place: "za Nagłówkiem", onClear } });
    expect(screen.getByText("editorPanel.library.target(place=za Nagłówkiem)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "editorPanel.library.targetClear" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});

describe("ElementLibrary - klawiatura", () => {
  it("siatka jest jednym przystankiem Tab, strzałki chodzą po kafelkach", () => {
    renderLibrary();
    const grid = screen.getByRole("toolbar", { name: "editorPanel.categories.basic" });
    const buttons = within(grid).getAllByRole("button");
    expect(buttons.map((node) => node.tabIndex)).toEqual([0, -1, -1]);
    buttons[0]!.focus();
    fireEvent.keyDown(buttons[0]!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(buttons[1]);
    expect(buttons.map((node) => node.tabIndex)).toEqual([-1, 0, -1]);
    fireEvent.keyDown(buttons[1]!, { key: "End" });
    expect(document.activeElement).toBe(buttons[2]);
    fireEvent.keyDown(buttons[2]!, { key: "Home" });
    expect(document.activeElement).toBe(buttons[0]);
  });

  it("strzałka w dół w wyszukiwarce wchodzi do wyników", () => {
    renderLibrary();
    search("nagłów");
    input().focus();
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(document.activeElement).toBe(tile("Nagłówek"));
  });
});
