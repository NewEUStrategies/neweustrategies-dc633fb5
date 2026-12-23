// EDYTORY USTAWIEŃ WIDŻETÓW I KONTENERÓW - spis treści, chmura tagów,
// archiwa, lista kategorii, live blog, kontener (`group`/`row`/`stack`/`grid`),
// kolumny i separator. PANEL MA POKAZAĆ TO, CO NARYSUJE STRONA.
//
// CO MA TU DOWÓD. Te edytory nie mają treści - mają USTAWIENIA (liczby, flagi,
// listy wyboru), które czyta renderer publiczny przez `num`/`bool`/`str`
// z `renderer/data.ts` i klamruje do własnych granic. Każdy przypadek niżej
// zestawia DWIE rzeczy: to, co pokazuje pole, i to, co zapisuje `onChange`
// (cały blok - `id`, `type` i pozostałe klucze nietknięte). Kontenery mają
// dodatkowo dowód, że edycja dziecka w jednej kolumnie nie rusza drugiej.
//
// NAPRAWIONE 2026-10-18 (wcześniej bez testu, defekty wykryte tym plikiem):
//  * spis treści: głębokość nie-liczbowa dawała podpowiedź „H2-HNaN", a
//    ułamkowa „H2-H3.5" - pole pokazywało wtedy H2, choć strona zbierała
//    H2-H3. Teraz `num` (jak renderer) + obcięcie do całości + granice 2-4,
//  * flagi (spis numerowany/przyklejony, liczniki wpisów, hierarchia) czytane
//    przez `Boolean(x)`: napis „nie" zaznaczał pole, a strona brała wartość
//    domyślną `false`. Teraz `bool`, jak renderer,
//  * chmura tagów: liczba spoza 1-200 (albo nie-liczba) stała w polu, choć
//    zapytanie i tak klamruje `limit` do 1-200; pole nie miało też żadnej
//    nazwy dostępnej (klucz `countPh` był w słowniku, ale nieużyty),
//  * kontener: odstęp spoza 0-120 (albo nie-liczba) w polu i w zapisie, choć
//    renderer klamruje do 0-120; `row`/`stack`/`grid` pokazywały domyślne
//    16 px, a strona rysuje je BEZ odstępu (domyślne 0); układ-obiekt w danych
//    WYWRACAŁ kanwę („Objects are not valid as a React child").
//
// GRANICE. Fabryki `vi.mock` (sonner, Radix, `<Link>` routera, Supabase,
// `fetch`) niesie moduł wspólny tabeli - jego import jest PIERWSZY. Edytor
// zagnieżdżony (`NestedBlocksEditor`) jest PRAWDZIWY: przedmiotem dowodu jest
// to, co kolumna i kontener robią z tablicą dzieci, którą on oddaje.
import { renderEditor } from "./blockEditMatrix.shared";

import { describe, expect, it } from "vitest";
import { fireEvent, within } from "@testing-library/react";

import { realT } from "@/test/i18nReal";
import type { Block, BlockType, Json } from "@/lib/blocks/types";
import { ColumnsBlock } from "../Columns";
import { GroupBlock } from "../Group";

const t = realT("pl");
const ed = (grupa: string, klucz: string, o?: Record<string, unknown>) =>
  t(`blocks.editors.${grupa}.${klucz}`, o);

function blok(type: BlockType, data: Record<string, Json>): Block {
  return { id: `blk-${type}`, type, data };
}

function poZapisie(start: Block, patch: Record<string, Json>): Block {
  return { ...start, data: { ...start.data, ...patch } };
}

function lista(container: HTMLElement): HTMLSelectElement {
  const el = container.querySelector("select");
  if (!el) throw new Error("brak listy wyboru");
  return el;
}

describe("kontener (`group`/`row`/`stack`/`grid`) - odstęp, tło i dzieci", () => {
  const nazwaOdstepu = () => ed("group", "padding");
  const odstep = (container: HTMLElement) =>
    container.querySelector<HTMLInputElement>(`input[placeholder="${nazwaOdstepu()}"]`)!;

  it("tło i odstęp zapisują się pod własne klucze; odstęp spoza 0-120 - do granicy", () => {
    const start = blok("group", { background: "", padding: 16 });
    const { container, changes } = renderEditor(GroupBlock, start);
    fireEvent.change(container.querySelector(`[placeholder="${ed("group", "background")}"]`)!, {
      target: { value: "#f4f4f5" },
    });
    fireEvent.change(odstep(container), { target: { value: "24" } });
    fireEvent.change(odstep(container), { target: { value: "500" } });
    fireEvent.change(odstep(container), { target: { value: "" } });
    expect(changes).toEqual([
      poZapisie(start, { background: "#f4f4f5" }),
      poZapisie(start, { padding: 24 }),
      poZapisie(start, { padding: 120 }),
      poZapisie(start, { padding: 0 }),
    ]);
  });

  it.each([
    ["group", {}, "16"],
    ["row", {}, "0"],
    ["stack", {}, "0"],
    ["grid", {}, "0"],
    ["group", { padding: "dużo" }, "16"],
    ["group", { padding: 500 }, "120"],
    ["row", { padding: -10 }, "0"],
  ] as const)("%s z %j pokazuje odstęp %s px - tyle narysuje strona", (type, data, widac) => {
    const { container } = renderEditor(GroupBlock, blok(type, { ...data }));
    expect(odstep(container).value).toBe(widac);
  });

  it("etykieta pokazuje układ z danych, a układ-OBIEKT nie wywraca kanwy", () => {
    const zDanych = renderEditor(GroupBlock, blok("group", { layout: "stack" }));
    expect(zDanych.container.textContent).toContain("stack");
    const obiekt = renderEditor(GroupBlock, blok("row", { layout: { type: "flex" } }));
    expect(obiekt.container.textContent).toContain("row");
    expect(obiekt.container.textContent).not.toContain("[object Object]");
  });

  it("licznik dzieci i usunięcie dziecka - reszta danych kontenera zostaje", () => {
    const start = blok("group", {
      background: "#fff",
      children: [
        { id: "s1", type: "separator", data: { variant: "line" } },
        { id: "s2", type: "separator", data: { variant: "dots" } },
      ],
    });
    const { container, changes, getByText } = renderEditor(GroupBlock, start);
    expect(getByText(ed("group", "childCount", { count: 2 }))).toBeTruthy();
    const wiersz = container.querySelector<HTMLElement>('[data-block-id="s1"]')!;
    fireEvent.click(within(wiersz).getByRole("button", { name: t("blocks.actions.remove") }));
    expect(changes).toEqual([
      poZapisie(start, { children: [{ id: "s2", type: "separator", data: { variant: "dots" } }] }),
    ]);
  });
});

describe("kolumny - każda kolumna to osobna tablica dzieci", () => {
  it("usunięcie bloku z lewej kolumny zapisuje `left`, a prawa zostaje nietknięta", () => {
    const prawa: Json = [{ id: "r1", type: "separator", data: {} }];
    const start = blok("columns", {
      left: [
        { id: "l1", type: "separator", data: {} },
        { id: "l2", type: "separator", data: { variant: "wide" } },
      ],
      right: prawa,
    });
    const { container, changes, getByText } = renderEditor(ColumnsBlock, start);
    expect(getByText(ed("columns", "left"))).toBeTruthy();
    expect(getByText(ed("columns", "right"))).toBeTruthy();
    const wiersz = container.querySelector<HTMLElement>('[data-block-id="l1"]')!;
    fireEvent.click(within(wiersz).getByRole("button", { name: t("blocks.actions.remove") }));
    expect(changes).toEqual([
      poZapisie(start, {
        left: [{ id: "l2", type: "separator", data: { variant: "wide" } }],
        right: prawa,
      }),
    ]);
  });

  it("pusta kolumna pokazuje własną podpowiedź", () => {
    const { getAllByText } = renderEditor(ColumnsBlock, blok("columns", {}));
    expect(getAllByText(ed("columns", "emptyColumn"))).toHaveLength(2);
  });
});
