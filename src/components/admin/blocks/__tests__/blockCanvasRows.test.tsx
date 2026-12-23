// Wiersz bloku na kanwie: pasek działań, menu prawego przycisku i klawiatura.
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block } from "@/lib/blocks/types";
import {
  blockRow,
  container,
  mountCanvas,
  openContextMenu,
  paragraph,
  separator,
  textField,
  toolbarButton,
} from "@/test/blockCanvas";
import { realT } from "@/test/i18nReal";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), message: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const t = realT("pl");
const action = (key: string) => t(`editorPanel.actions.${key}`);
const toolbar = () => screen.queryByRole("group", { name: t("blocks.actions.toolbar") });
const variants = () => screen.queryByRole("group", { name: t("blocks.actions.variant") });

const three = () => [paragraph("p1", "alfa"), separator("s1"), paragraph("p2", "beta")];
const quote = (variant: string): Block => ({
  id: "q1",
  type: "quote",
  data: { text: "Europa", variant },
});

beforeEach(() => vi.clearAllMocks());

describe("pasek zaznaczonego bloku", () => {
  it("jest jeden - nad zaznaczonym blokiem, z nazwami przycisków", () => {
    mountCanvas(three());
    expect(toolbar()).toBeNull();
    fireEvent.click(blockRow("s1"));
    expect(toolbar()).toBe(blockRow("s1").querySelector("[data-widget-toolbar]"));
    for (const key of ["moveUp", "moveDown", "duplicate", "hide", "remove"]) {
      expect(toolbarButton(action(key))).toBeEnabled();
    }
  });

  it("na krańcach listy przesuwanie poza nią jest wyłączone", () => {
    mountCanvas(three(), { active: "p1" });
    expect(toolbarButton(action("moveUp"))).toBeDisabled();
    fireEvent.click(blockRow("p2"));
    expect(toolbarButton(action("moveDown"))).toBeDisabled();
  });

  it.each([
    ["moveUp", "s1 p1 p2"],
    ["moveDown", "p1 p2 s1"],
    ["duplicate", "p1 s1 +separator p2"],
    ["remove", "p1 p2"],
  ])("%s to jeden krok historii i zmienia tylko ten blok", (key, outline) => {
    const canvas = mountCanvas(three(), { active: "s1" });
    fireEvent.click(toolbarButton(action(key)));
    expect(canvas.outline).toBe(outline);
    expect(canvas.writes.map((write) => write.immediate)).toEqual([true]);
  });

  it("kopia kontenera ma własne identyfikatory, także w środku", () => {
    const canvas = mountCanvas([container("g1", [paragraph("c1", "a")])], { active: "g1" });
    fireEvent.click(toolbarButton(action("duplicate")));
    expect(canvas.outline).toBe("g1[c1] +group[+paragraph]");
    expect(canvas.activeId).toBe(canvas.blocks[1].id);
  });

  it("ukryty blok zostaje na kanwie z oznaczeniem, a przycisk jest wciśnięty", () => {
    const canvas = mountCanvas(three(), { active: "p1" });
    fireEvent.click(toolbarButton(action("hide")));
    expect(canvas.blocks[0].style).toEqual({ hidden: true });
    expect(blockRow("p1")).toHaveTextContent(t("blocks.selection.hidden"));
    expect(toolbarButton(action("hide"))).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(toolbarButton(action("hide")));
    expect(canvas.blocks[0].style).toEqual({});
  });

  it("po usunięciu bloku klawiatura zostaje na kanwie", () => {
    mountCanvas(three(), { active: "s1" });
    toolbarButton(action("remove")).focus();
    fireEvent.click(toolbarButton(action("remove")));
    expect(document.querySelector("[data-block-canvas]")).toHaveFocus();
  });

  it("klik w tło paska nie zmienia zaznaczenia", () => {
    const canvas = mountCanvas(three(), { active: "s1", selected: ["p1", "s1"] });
    fireEvent.click(toolbar() as HTMLElement);
    expect(canvas.selectedIds).toEqual(["p1", "s1"]);
  });
});

describe("położenie paska", () => {
  const bar = { width: 200, height: 36 };
  let row = { left: 0, top: 0, width: 600, height: 80 };
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.hasAttribute("data-widget-toolbar")) return new DOMRect(0, 0, bar.width, bar.height);
      return new DOMRect(row.left, row.top, row.width, row.height);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const position = () => {
    const { left, top } = (toolbar() as HTMLElement).style;
    return `${left} ${top}`;
  };

  it.each([
    ["nad blokiem, od jego lewej", { left: 100, top: 300 }, "0px -40px"],
    ["pod blokiem przy górnej krawędzi ekranu", { left: 100, top: 20 }, "0px 84px"],
    ["nie wychodzi za lewą krawędź", { left: -20, top: 300 }, "28px -40px"],
    ["nie wychodzi za prawą krawędź", { left: window.innerWidth - 50, top: 300 }, "-158px -40px"],
  ])("%s", (_name, place, expected) => {
    row = { ...row, ...place };
    mountCanvas(three(), { active: "s1" });
    expect(position()).toBe(expected);
  });

  it("idzie za blokiem przy przewijaniu", () => {
    row = { ...row, left: 100, top: 300 };
    mountCanvas(three(), { active: "s1" });
    row = { ...row, top: 10 };
    fireEvent.scroll(window);
    expect(position()).toBe("0px 84px");
  });
});

describe("przekształcenie i wariant", () => {
  const transformMenu = t("blocks.transform.menuLabel");

  it("„Przekształć w” zamienia blok w miejscu, z treścią i ustawieniami", async () => {
    const styled: Block = { ...paragraph("p1", "alfa"), style: { marginTop: 40 } };
    const canvas = mountCanvas([styled, paragraph("p2", "beta")], { active: "p1" });
    fireEvent.click(toolbarButton(transformMenu));
    const menu = await screen.findByRole("dialog", { name: transformMenu });
    expect(within(menu).queryByRole("button", { name: t("blocks.types.paragraph") })).toBeNull();
    fireEvent.click(within(menu).getByRole("button", { name: t("blocks.types.heading") }));
    expect(canvas.blocks[0]).toMatchObject({
      type: "heading",
      data: { text: "alfa" },
      style: { marginTop: 40 },
    });
    expect(canvas.blocks[1].id).toBe("p2");
    expect(canvas.activeId).toBe(canvas.blocks[0].id);
  });

  it("blok bez przekształceń i wariantów nie ma tych przycisków", () => {
    mountCanvas(three(), { active: "s1" });
    expect(screen.queryByRole("button", { name: transformMenu })).toBeNull();
    fireEvent.click(blockRow("p1"));
    expect(variants()).toBeNull();
  });

  it("wybór wariantu zmienia tylko wariant, a ponowny klik niczego nie zapisuje", () => {
    const canvas = mountCanvas([quote("card")], { active: "q1" });
    const chosen = () =>
      within(variants() as HTMLElement)
        .getAllByRole("button")
        .filter((button) => button.getAttribute("aria-pressed") === "true")
        .map((button) => button.textContent);
    expect(chosen()).toEqual([t("blockForm.card")]);
    fireEvent.click(toolbarButton(t("blockForm.minimal")));
    expect(canvas.blocks[0].data).toEqual({ text: "Europa", variant: "minimal" });
    fireEvent.click(toolbarButton(t("blockForm.minimal")));
    expect(canvas.writes).toHaveLength(1);
  });

  it("długa lista wariantów nie rozpycha paska - zostaje w menu prawego przycisku", async () => {
    mountCanvas([{ id: "w1", type: "chart", data: { kind: "bar", variant: "bar" } }], {
      active: "w1",
    });
    expect(variants()).toBeNull();
    const menu = await openContextMenu("w1");
    expect(
      within(menu).getByRole("menuitem", { name: t("blocks.actions.variant") }),
    ).toBeInTheDocument();
  });
});

describe("menu prawego przycisku", () => {
  it("zaznacza blok i ma działania z paska oraz schowek", async () => {
    const canvas = mountCanvas(three(), { active: "p1" });
    const menu = await openContextMenu("s1");
    expect(canvas.activeId).toBe("s1");
    expect(menu).toHaveTextContent(t("blocks.types.separator"));
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual([
      action("moveUp"),
      action("moveDown"),
      action("duplicate"),
      action("hide"),
      action("copy"),
      action("cut"),
      action("paste"),
      t("blocks.actions.copyId"),
      action("remove"),
    ]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: action("moveUp") }));
    expect(canvas.outline).toBe("s1 p1 p2");
  });

  it("w kontenerze otwiera menu bloku, nie kontenera", async () => {
    const canvas = mountCanvas([container("g1", [separator("c1")]), paragraph("p1", "alfa")]);
    const menu = await openContextMenu("c1");
    fireEvent.click(within(menu).getByRole("menuitem", { name: action("remove") }));
    expect(canvas.outline).toBe("g1[] p1");
  });

  it("w tekście zostaje menu przeglądarki z podpowiedziami pisowni", () => {
    mountCanvas(three(), { active: "p1" });
    fireEvent.contextMenu(textField("p1"));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it.each([
    ["zgoda", () => Promise.resolve(), "success", "blocks.actions.copiedId"],
    [
      "odmowa",
      () => Promise.reject(new Error("brak zgody")),
      "error",
      "blocks.clipboard.copyBlocked",
    ],
  ] as const)(
    "kopiowanie identyfikatora mówi, co się stało: %s",
    async (_name, write, kind, key) => {
      const writeText = vi.spyOn(navigator.clipboard, "writeText").mockImplementation(write);
      mountCanvas(three());
      const menu = await openContextMenu("s1");
      fireEvent.click(within(menu).getByRole("menuitem", { name: t("blocks.actions.copyId") }));
      await vi.waitFor(() => expect(toast[kind]).toHaveBeenCalledExactlyOnceWith(t(key)));
      expect(writeText).toHaveBeenCalledWith("s1");
      writeText.mockRestore();
    },
  );
});

describe("klawiatura na bloku bez pola tekstowego", () => {
  const press = (id: string, key: string) => fireEvent.keyDown(blockRow(id), { key });

  it("Tab wchodzi na sam blok, a Enter i spacja go zaznaczają", () => {
    const canvas = mountCanvas(three());
    expect(blockRow("s1")).toHaveAttribute("tabindex", "0");
    expect(blockRow("p1")).toHaveAttribute("tabindex", "-1");
    press("s1", "Enter");
    expect(canvas.activeId).toBe("s1");
    expect(canvas.writes).toEqual([]);
  });

  it("Enter na zaznaczonym zaczyna akapit pod nim", () => {
    const canvas = mountCanvas(three(), { active: "s1" });
    press("s1", "Enter");
    expect(canvas.outline).toBe("p1 s1 +paragraph p2");
    expect(canvas.activeId).toBe(canvas.blocks[2].id);
  });

  it.each(["Delete", "Backspace"])("%s usuwa zaznaczony blok", (key) => {
    const canvas = mountCanvas(three(), { active: "s1" });
    press("s1", key);
    expect(canvas.outline).toBe("p1 p2");
  });

  it("Delete nie rusza niezaznaczonego bloku ani akapitu z treścią", () => {
    const canvas = mountCanvas(three(), { active: "p1" });
    press("s1", "Delete");
    press("p1", "Delete");
    expect(canvas.writes).toEqual([]);
  });

  it("strzałki przechodzą do sąsiedniego tekstu", () => {
    const canvas = mountCanvas(three(), { active: "s1" });
    press("s1", "ArrowUp");
    expect(canvas.activeId).toBe("p1");
    fireEvent.click(blockRow("s1"));
    press("s1", "ArrowDown");
    expect(canvas.activeId).toBe("p2");
  });
});

describe("blok z nowszej wersji edytora", () => {
  const unknown = { id: "x1", type: "widget-z-przyszlosci", data: { a: 1 } } as unknown as Block;

  it("zostaje na kanwie pod surową nazwą i da się go przesunąć", async () => {
    const canvas = mountCanvas([unknown, paragraph("p1", "alfa")], { active: "x1" });
    expect(screen.getByText("[widget-z-przyszlosci]")).toBeInTheDocument();
    const menu = await openContextMenu("x1");
    expect(menu).toHaveTextContent("widget-z-przyszlosci");
    fireEvent.click(within(menu).getByRole("menuitem", { name: action("moveDown") }));
    expect(canvas.blocks.at(-1)).toBe(unknown);
  });
});
