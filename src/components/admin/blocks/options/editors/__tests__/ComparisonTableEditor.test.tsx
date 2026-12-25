// Tabela porównawcza trzyma kolumny i komórki osobno, połączone tylko
// kolejnością. Zmiana kolumn, która nie rusza komórek, przypisuje cechy
// jednego produktu drugiemu - i widać to dopiero na stronie.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { Block } from "@/lib/blocks/types";
import { realT } from "@/test/i18nReal";
import { ComparisonTableEditor } from "../ComparisonTableEditor";

const t = realT("pl");
const START: Block = {
  id: "b_table",
  type: "comparison-table",
  data: {
    columns: ["Start", "Pro"],
    rows: [{ feature: "Cena", values: ["0 zł", "99 zł"] }],
    featuredIndex: 1,
  },
};

function mountTable(start = START) {
  const saved = { data: start.data };
  function Host() {
    const [block, setBlock] = useState(start);
    saved.data = block.data;
    return <ComparisonTableEditor block={block} onChange={setBlock} />;
  }
  render(<Host />);
  return saved;
}

const columns = () => within(screen.getByRole("group", { name: t("blockForm.tableColumns") }));
const action = (name: string, item: string) =>
  columns().getByRole("button", { name: `${t(`editorPanel.actions.${name}`)}: ${item}` });

describe("ComparisonTableEditor", () => {
  it("przestawiona kolumna zabiera swoje komórki i wyróżnienie", () => {
    const saved = mountTable();
    fireEvent.click(action("moveUp", "Pro"));
    expect(saved.data).toEqual({
      columns: ["Pro", "Start"],
      rows: [{ feature: "Cena", values: ["99 zł", "0 zł"] }],
      featuredIndex: 0,
    });
  });

  it("usunięcie kolumny usuwa jej komórki, a wyróżnienie nie przechodzi na sąsiednią", () => {
    const saved = mountTable();
    fireEvent.click(action("remove", "Pro"));
    expect(saved.data).toEqual({
      columns: ["Start"],
      rows: [{ feature: "Cena", values: ["0 zł"] }],
      featuredIndex: -1,
    });
  });

  it("nowa kolumna dostaje puste komórki w każdym wierszu", () => {
    const saved = mountTable();
    fireEvent.click(columns().getByRole("button", { name: t("common.add") }));
    expect(saved.data).toMatchObject({
      columns: ["Start", "Pro", ""],
      rows: [{ feature: "Cena", values: ["0 zł", "99 zł", ""] }],
      featuredIndex: 1,
    });
  });

  it("wiersz krótszy niż tabela pokazuje wszystkie kolumny pod ich nazwami", () => {
    const saved = mountTable({
      ...START,
      data: { ...START.data, rows: [{ feature: "Wsparcie", values: ["e-mail"] }] },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Pro" }), {
      target: { value: "telefon" },
    });
    expect(saved.data.rows).toEqual([{ feature: "Wsparcie", values: ["e-mail", "telefon"] }]);
  });
});
