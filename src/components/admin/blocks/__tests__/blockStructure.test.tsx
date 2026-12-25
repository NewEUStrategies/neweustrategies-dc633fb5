// „Struktura” dokumentu bloków: zaznacza to samo co kanwa, a klawisz Delete
// i gesty z Shift/Ctrl działają tu tak jak na stronie.
import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { container, outline, paragraph, separator } from "@/test/blockCanvas";
import { realT } from "@/test/i18nReal";
import type { Block } from "@/lib/blocks/types";
import { BlockEditorProvider } from "../BlockEditorContext";
import { BlockStructure } from "../BlockStructure";
import { useBlockTree } from "../hooks/useBlockTree";

const t = realT("pl");

const DOCUMENT = [
  paragraph("wstęp", "Wstęp do raportu"),
  container("ramka", [paragraph("lewy", "Lewy"), paragraph("prawy", "Prawy")]),
  separator("linia"),
  paragraph("koniec", "Koniec"),
];

function mount(blocks: Block[] = DOCUMENT) {
  const now = {
    blocks,
    active: null as string | null,
    selected: [] as readonly string[],
    /** Zaznaczenie z zewnątrz, np. klikiem na kanwie. */
    select: (_id: string) => {},
  };
  function Host() {
    const [doc, setDoc] = useState({ version: 1 as const, blocks });
    const [active, setActive] = useState<string | null>(null);
    const [selected, setSelected] = useState<readonly string[]>([]);
    const select = (id: string | null) => {
      setActive(id);
      setSelected([]);
    };
    Object.assign(now, {
      blocks: doc.blocks,
      active,
      selected,
      select: (id: string) => act(() => select(id)),
    });
    const { ops } = useBlockTree({ doc, activeId: active, onChange: setDoc, onSelect: select });
    return (
      <BlockEditorProvider lang="pl">
        <BlockStructure
          blocks={doc.blocks}
          activeId={active}
          selectedIds={selected}
          onSelect={select}
          onSelectMany={setSelected}
          ops={ops}
        />
      </BlockEditorProvider>
    );
  }
  render(<Host />);
  return now;
}

const row = (name: RegExp) => screen.getByRole("treeitem", { name });
/** Przyciski wiersza są poza drzewem dostępności: klawiatura ma na to strzałki. */
const eye = (action: "collapseNode" | "hideNode", name: string) =>
  screen.getByRole("button", {
    name: t(`editorPanel.structure.${action}`, { name }),
    hidden: true,
  });

describe("BlockStructure", () => {
  it("wiersz ma nazwę bloku i początek jego treści, a blok w kontenerze ma swój wiersz", () => {
    const now = mount();
    fireEvent.click(row(/Wstęp do raportu/));
    expect(now.active).toBe("wstęp");
    fireEvent.click(row(/Prawy/));
    expect(now.active).toBe("prawy");
    expect(row(/Prawy/)).toHaveAttribute("aria-level", "2");
  });

  it("zwinięty kontener chowa dzieci, a zaznaczenie jednego z nich znów go rozwija", () => {
    const now = mount();
    const name = t("blocks.types.group");
    fireEvent.click(eye("collapseNode", name));
    expect(screen.queryByRole("treeitem", { name: /Lewy/ })).toBeNull();
    now.select("lewy");
    expect(row(/Lewy/)).toHaveAttribute("aria-selected", "true");
  });

  it("Shift zaznacza zakres od kotwicy, także w górę, a Ctrl dokłada i zdejmuje", () => {
    const now = mount();
    fireEvent.click(row(/Koniec/));
    fireEvent.click(row(/Wstęp/), { shiftKey: true });
    expect(now.selected).toEqual(["wstęp", "ramka", "linia", "koniec"]);
    // Kotwicą zostaje „koniec”, choć zakres poszedł w górę.
    fireEvent.click(row(new RegExp(t("blocks.types.separator"))), { shiftKey: true });
    expect(now.selected).toEqual(["linia", "koniec"]);
    fireEvent.click(row(/Wstęp/), { ctrlKey: true });
    fireEvent.click(row(/Koniec/), { ctrlKey: true });
    expect(now.selected).toEqual(["wstęp", "linia"]);
  });

  it("Delete usuwa zaznaczony blok, a zaznaczenie przechodzi na sąsiada", () => {
    const now = mount();
    fireEvent.click(row(/Wstęp/));
    fireEvent.keyDown(row(/Wstęp/), { key: "Delete" });
    expect(outline(now.blocks)).toBe("ramka[lewy prawy] linia koniec");
    expect(now.active).toBe("ramka");
    fireEvent.click(row(/Koniec/));
    fireEvent.keyDown(row(/Koniec/), { key: "Delete" });
    expect(now.active).toBe("linia");
  });

  it("Delete przy wielu zaznaczonych zostawia kanwie, a bez zaznaczenia nie robi nic", () => {
    const now = mount();
    fireEvent.keyDown(row(/Wstęp/), { key: "Delete" });
    fireEvent.click(row(/Wstęp/));
    fireEvent.click(row(/Koniec/), { shiftKey: true });
    const unhandled = fireEvent.keyDown(row(/Koniec/), { key: "Delete" });
    expect(unhandled).toBe(true);
    expect(now.blocks).toBe(DOCUMENT);
  });

  it("oko ukrywa blok na stronie, a pusty dokument mówi, że nie ma czego pokazać", () => {
    const now = mount([separator("linia")]);
    fireEvent.click(eye("hideNode", t("blocks.types.separator")));
    expect(now.blocks[0].style?.hidden).toBe(true);
    fireEvent.click(row(/./));
    fireEvent.keyDown(row(/./), { key: "Backspace" });
    expect(screen.getByText(t("blocks.listView.empty"))).toBeInTheDocument();
  });
});
