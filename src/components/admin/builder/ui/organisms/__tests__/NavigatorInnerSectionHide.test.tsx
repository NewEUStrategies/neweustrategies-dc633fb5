// Nawigator warstw: SEKCJA WEWNĘTRZNA i zwijanie niższych poziomów drzewa.
//
// NAPRAWIONE 2026-10-18: wiersz sekcji wewnętrznej miał „oko" bez działania
// (`onToggleHidden={() => {}}`) i zawsze `hidden={false}` - choć dokument
// i operacja `toggleHidden` obsługują rodzaj "inner-section" (kanwa ukrywa ją
// z menu kontekstowego). Redakcja klikała „Ukryj" w nawigatorze i nic się nie
// działo, a sekcja ukryta z kanwy wyglądała w drzewie na widoczną. Ten plik
// przypina kontrakt: wiersz zgłasza (id, "inner-section") i pokazuje stan
// ukrycia na BIEŻĄCYM urządzeniu.
//
// Przy okazji: zwijanie sekcji wewnętrznej i kolumny chowa ich dzieci, a stan
// strzałki jest dostępny jako `aria-expanded`. Słownik przez `i18nStub`
// (napis = klucz), dokument budowany ręcznie - bez innych atrap.
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { BuilderDocument, ColumnNode, WidgetNode } from "@/lib/builder/types";
import { Navigator } from "../Navigator";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

const widget = (id: string): WidgetNode => ({ id, kind: "widget", type: "text", content: {} });
const column = (id: string, children: WidgetNode[] = []): ColumnNode => ({
  id,
  kind: "column",
  span: { desktop: 6 },
  children,
});

function doc(hideOn?: { desktop?: boolean; mobile?: boolean }): BuilderDocument {
  return {
    version: 1,
    sections: [
      {
        id: "s1",
        kind: "section",
        children: [
          {
            id: "i1",
            kind: "inner-section",
            ...(hideOn ? { advanced: { hideOn } } : {}),
            columns: [column("ic1", [widget("w1")]), column("ic2")],
          },
        ],
      },
    ],
  };
}

function renderNavigator(d: BuilderDocument, device: "desktop" | "mobile" = "desktop") {
  const onSelect = vi.fn();
  const onToggleHidden = vi.fn();
  render(
    <Navigator
      doc={d}
      selection={{ kind: null, id: null }}
      device={device}
      lang="pl"
      onSelect={onSelect}
      onToggleHidden={onToggleHidden}
    />,
  );
  return { onSelect, onToggleHidden };
}

const row = (name: string) => screen.getByRole("treeitem", { name });
const inner = () => row("builder.navigator.innerSection(n=1)");
const eye = (of: HTMLElement) =>
  within(of).getByRole("button", { name: /editorPanel\.structure\.(hide|show)Node/ });
const ids = () =>
  screen.getAllByRole("treeitem").map((item) => item.getAttribute("data-structure-row"));

describe("Navigator - ukrywanie sekcji wewnętrznej", () => {
  it("„oko” sekcji wewnętrznej zgłasza jej id i rodzaj, bez zmiany zaznaczenia", () => {
    const { onToggleHidden, onSelect } = renderNavigator(doc());
    fireEvent.click(eye(inner()));
    expect(onToggleHidden).toHaveBeenCalledWith("i1", "inner-section");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each([
    ["na bieżącym urządzeniu - „Pokaż”", { desktop: true }, "showNode", "true"],
    ["na INNYM urządzeniu - stan bez zmian", { mobile: true }, "hideNode", "false"],
  ] as const)("ukrycie %s", (_label, hideOn, key, pressed) => {
    renderNavigator(doc(hideOn), "desktop");
    expect(eye(inner())).toHaveAttribute("aria-pressed", pressed);
    expect(eye(inner()).title).toContain(`editorPanel.structure.${key}`);
  });

  it("„oko” widgetu w sekcji wewnętrznej zgłasza rodzaj widgetu", () => {
    const { onToggleHidden } = renderNavigator(doc());
    fireEvent.click(eye(row("Tekst")));
    expect(onToggleHidden).toHaveBeenCalledWith("w1", "widget");
  });
});

describe("Navigator - zwijanie niższych poziomów", () => {
  it("zwinięcie sekcji wewnętrznej chowa jej kolumny", () => {
    renderNavigator(doc());
    expect(ids()).toEqual(["s1", "i1", "ic1", "w1", "ic2"]);
    fireEvent.click(within(inner()).getByRole("button", { name: /collapseNode/ }));
    expect(inner()).toHaveAttribute("aria-expanded", "false");
    expect(ids()).toEqual(["s1", "i1"]);
  });

  it("zwinięcie kolumny chowa jej widgety, sąsiednia kolumna zostaje", () => {
    renderNavigator(doc());
    const firstColumn = row("builder.navigator.column(n=1,span=6)");
    fireEvent.click(within(firstColumn).getByRole("button", { name: /collapseNode/ }));
    expect(ids()).toEqual(["s1", "i1", "ic1", "ic2"]);
  });

  it("pusta kolumna nie udaje, że ma co rozwijać", () => {
    renderNavigator(doc());
    const empty = row("builder.navigator.column(n=2,span=6)");
    expect(empty).not.toHaveAttribute("aria-expanded");
    expect(within(empty).getAllByRole("button")).toEqual([eye(empty)]);
  });
});
