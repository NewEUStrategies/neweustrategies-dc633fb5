// LISTA W KANWIE - pozycje to `contenteditable`, więc przejazd tabeli edytorów
// ich nie rusza, a właśnie klawiatura listy zmienia LICZBĘ pozycji, czyli może
// zgubić punkt bez śladu:
//  * Enter dodaje pozycję DOKŁADNIE pod bieżącą i na jej poziomie,
//  * Tab wcina, ale NIE GŁĘBIEJ niż o jeden poziom od poprzedniczki,
//  * Backspace usuwa pozycję PUSTĄ, a z treścią - nie,
//  * numeracja liczy się W OBRĘBIE POZIOMU (1., 1.1., 2.).
//
// Fabryki `vi.mock` niesie moduł wspólny tabeli; i18n jest prawdziwe.
import { describe, expect, it } from "vitest";
import { fireEvent } from "@testing-library/react";

import { renderEditor } from "./blockEditMatrix.shared";
import type { Block, Json } from "@/lib/blocks/types";
import { ListBlockEdit } from "../ListBlock";

function lista(items: string[], extra: Record<string, Json> = {}): Block {
  return { id: "l1", type: "list", data: { items, ...extra } };
}

/** Pozycje listy - `contenteditable`, w które realnie pisze redaktor. */
function pozycje(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-field="list-item"]'));
}

function ostatniZapis(changes: Block[]): Block {
  expect(changes.length, "edytor nie zapisał niczego").toBeGreaterThan(0);
  return changes[changes.length - 1];
}

function itemsOf(block: Block): string[] {
  const raw = block.data.items;
  expect(Array.isArray(raw), "`items` musi zostać TABLICĄ").toBe(true);
  return (raw as Json[]).map((x) => String(x));
}

describe("lista - liczba pozycji i poziomy zagnieżdżenia", () => {
  it("puste dane dają JEDNĄ pustą pozycję, a nie listę bez pozycji", () => {
    // Lista bez pozycji nie ma gdzie przyjąć pierwszego znaku - redaktor
    // wstawia blok i nie może pisać.
    const { container } = renderEditor(ListBlockEdit, { id: "l1", type: "list", data: {} });
    expect(pozycje(container)).toHaveLength(1);
  });

  it("Enter dodaje pozycję DOKŁADNIE pod bieżącą", () => {
    const { container, changes } = renderEditor(ListBlockEdit, lista(["alfa", "beta", "gamma"]));
    fireEvent.keyDown(pozycje(container)[0], { key: "Enter" });
    expect(itemsOf(ostatniZapis(changes))).toEqual(["alfa", "", "beta", "gamma"]);
  });

  it("Enter na pozycji WCIĘTEJ dziedziczy jej poziom, a nie wraca na pierwszy", () => {
    const { container, changes } = renderEditor(
      ListBlockEdit,
      lista(["alfa", "beta"], { levels: [1, 2] }),
    );
    fireEvent.keyDown(pozycje(container)[1], { key: "Enter" });
    const next = ostatniZapis(changes);
    expect(itemsOf(next)).toEqual(["alfa", "beta", ""]);
    expect(next.data.levels).toEqual([1, 2, 2]);
  });

  it("Shift+Enter łamie wiersz WEWNĄTRZ pozycji, nie dodając nowej", () => {
    // `document.execCommand` to API PRZEGLĄDARKI, którego happy-dom nie
    // implementuje - bez podstawienia handler RZUCA, a test przechodziłby
    // „bo nic się nie stało". Podstawiamy więc minimalny odpowiednik
    // `insertLineBreak` (wstawia `<br>` do pola z fokusem) i dopiero wtedy
    // asercja mierzy edytor, a nie brak API. To granica środowiska, nie
    // warstwa aplikacji.
    const oryginal = (document as unknown as { execCommand?: unknown }).execCommand;
    const execCommand = vi.fn((cmd: string) => {
      const el = document.activeElement;
      if (cmd === "insertLineBreak" && el instanceof HTMLElement) el.innerHTML += "<br>";
      return true;
    });
    Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true });
    try {
      const { container, changes } = renderEditor(ListBlockEdit, lista(["alfa", "beta"]));
      const pierwsza = pozycje(container)[0];
      pierwsza.focus();
      fireEvent.keyDown(pierwsza, { key: "Enter", shiftKey: true });
      expect(execCommand).toHaveBeenCalledWith("insertLineBreak");
      const next = ostatniZapis(changes);
      // Liczba POZYCJI bez zmian, a łamanie wiersza wchodzi w treść punktu.
      expect(itemsOf(next)).toHaveLength(2);
      expect(itemsOf(next)[0]).toContain("<br>");
    } finally {
      if (oryginal === undefined) {
        delete (document as unknown as { execCommand?: unknown }).execCommand;
      } else {
        Object.defineProperty(document, "execCommand", {
          value: oryginal,
          configurable: true,
        });
      }
    }
  });

  it("Tab wcina pozycję o jeden poziom", () => {
    const { container, changes } = renderEditor(ListBlockEdit, lista(["alfa", "beta"]));
    fireEvent.keyDown(pozycje(container)[1], { key: "Tab" });
    expect(ostatniZapis(changes).data.levels).toEqual([1, 2]);
  });

  it("Tab NIE wcina głębiej niż o jeden poziom od poprzedniczki", () => {
    // Bez tego limitu import z Worda produkuje listę z dziurą w poziomach
    // (1 -> 3), której renderer publiczny nie umie ułożyć.
    const { container, changes } = renderEditor(ListBlockEdit, lista(["alfa", "beta"]));
    const druga = pozycje(container)[1];
    fireEvent.keyDown(druga, { key: "Tab" });
    fireEvent.keyDown(druga, { key: "Tab" });
    fireEvent.keyDown(druga, { key: "Tab" });
    const levels = ostatniZapis(changes).data.levels as number[];
    expect(levels[1]).toBe(2);
  });

  it("Tab na PIERWSZEJ pozycji nie wcina jej wcale - nie ma pod co", () => {
    const { container, changes } = renderEditor(ListBlockEdit, lista(["alfa", "beta"]));
    fireEvent.keyDown(pozycje(container)[0], { key: "Tab" });
    // Poziom 1 jest domyślny, więc `levels` w ogóle nie musi wejść do danych.
    const zapis = changes.at(-1);
    if (zapis) expect(zapis.data.levels ?? [1, 1]).toEqual([1, 1]);
  });

  it("Shift+Tab wysuwa pozycję z powrotem na pierwszy poziom", () => {
    const { container, changes } = renderEditor(
      ListBlockEdit,
      lista(["alfa", "beta"], { levels: [1, 2] }),
    );
    fireEvent.keyDown(pozycje(container)[1], { key: "Tab", shiftKey: true });
    // Poziom wrócił do 1, więc klucz `levels` znika z danych - dokładnie tak
    // działa `commit` (nie trzyma tablicy samych jedynek).
    expect(ostatniZapis(changes).data.levels).toBeUndefined();
  });

  it("Backspace na PUSTEJ pozycji usuwa ją", () => {
    const { container, changes } = renderEditor(ListBlockEdit, lista(["alfa", "", "gamma"]));
    fireEvent.keyDown(pozycje(container)[1], { key: "Backspace" });
    expect(itemsOf(ostatniZapis(changes))).toEqual(["alfa", "gamma"]);
  });

  it("Backspace na pozycji Z TREŚCIĄ nie usuwa pozycji", () => {
    const { container, changes } = renderEditor(ListBlockEdit, lista(["alfa", "beta"]));
    fireEvent.keyDown(pozycje(container)[1], { key: "Backspace" });
    for (const zapis of changes) {
      expect(itemsOf(zapis)).toHaveLength(2);
    }
  });

  it("Backspace na JEDYNEJ pustej pozycji nie opróżnia listy do zera", () => {
    const { container, changes } = renderEditor(ListBlockEdit, lista([""]));
    fireEvent.keyDown(pozycje(container)[0], { key: "Backspace" });
    for (const zapis of changes) {
      expect(itemsOf(zapis).length).toBeGreaterThan(0);
    }
  });

  it("wpisanie treści w pozycję zapisuje ją pod właściwym indeksem", () => {
    const { container, changes } = renderEditor(ListBlockEdit, lista(["alfa", "beta"]));
    const druga = pozycje(container)[1];
    druga.innerHTML = "beta poprawiona";
    fireEvent.input(druga);
    expect(itemsOf(ostatniZapis(changes))).toEqual(["alfa", "beta poprawiona"]);
  });
});

describe("lista - numeracja uporządkowana liczy się w obrębie poziomu", () => {
  it("lista uporządkowana renderuje się jako `ol` i numeruje 1., 1.1., 2.", () => {
    const { container } = renderEditor(
      ListBlockEdit,
      lista(["pierwszy", "podpunkt", "drugi"], { ordered: true, levels: [1, 2, 1] }),
    );
    expect(container.querySelector("ol")).not.toBeNull();
    const numery = Array.from(container.querySelectorAll(".cms-list-number-text")).map(
      (el) => el.textContent,
    );
    // Podpunkt zaczyna WŁASNĄ numerację, a kolejny punkt pierwszego poziomu
    // liczy dalej od jedynki - to jest zachowanie importu wielopoziomowego.
    expect(numery).toEqual(["1", "1", "2"]);
  });

  it("lista nieuporządkowana renderuje się jako `ul` i nie ma numerów", () => {
    const { container } = renderEditor(ListBlockEdit, lista(["alfa", "beta"]));
    expect(container.querySelector("ul")).not.toBeNull();
    expect(container.querySelectorAll(".cms-list-number-text")).toHaveLength(0);
  });
});
