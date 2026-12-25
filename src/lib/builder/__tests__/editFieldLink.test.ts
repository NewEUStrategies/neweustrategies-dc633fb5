// Link w polu tekstu kreatora: okno zabiera zaznaczenie, a zapis pola potrafi
// w tym czasie odtworzyć jego HTML, więc link musi wrócić na te same znaki.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TFunction } from "i18next";
import { promptDialog } from "@/lib/appDialogs";
import { editFieldLink } from "../editFieldLink";

vi.mock("@/lib/appDialogs", () => ({ promptDialog: vi.fn() }));

const t = ((key: string) => key) as unknown as TFunction;
let field: HTMLElement;
/** Polecenia razem z tekstem, którego dotyczyły. */
let commands: [string, string | undefined, string][];

beforeEach(() => {
  field = document.createElement("div");
  field.tabIndex = -1;
  document.body.append(field);
  commands = [];
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: (command: string, _ui?: boolean, value?: string) => {
      commands.push([command, value, String(getSelection()?.getRangeAt(0))]);
      return true;
    },
  });
});
afterEach(() => field.remove());

const answer = (typed: string | null, meanwhile?: () => void) =>
  vi.mocked(promptDialog).mockImplementation(async () => {
    getSelection()?.removeAllRanges();
    meanwhile?.();
    return typed;
  });
const lastDialog = () => vi.mocked(promptDialog).mock.lastCall?.[0];

function select(from: Node, start: number, to: Node = from, end = start) {
  const range = document.createRange();
  range.setStart(from, start);
  range.setEnd(to, end);
  const selection = getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

describe("editFieldLink", () => {
  it("wraca na zaznaczony tekst, choć pole odtworzyło w tym czasie HTML", async () => {
    field.innerHTML = "<p>Raport <b>roczny</b> 2026</p>";
    const bold = field.querySelector("b")!.firstChild!;
    select(bold, 0, bold, 6);
    answer("example.org/raport", () => {
      field.innerHTML = "<p>Raport <strong>roczny</strong> 2026</p>";
    });
    expect(await editFieldLink(field, t)).toBe(true);
    expect(commands).toEqual([["createLink", "https://example.org/raport", "roczny"]]);
  });

  it("kursor w linku otwiera okno z jego adresem i zmienia cały link", async () => {
    field.innerHTML = '<p>Zobacz <a href="/stary">nasz raport</a>.</p>';
    select(field.querySelector("a")!.firstChild!, 4);
    answer("/nowy");
    await editFieldLink(field, t);
    expect(lastDialog()?.defaultValue).toBe("/stary");
    expect(commands).toEqual([["createLink", "/nowy", "nasz raport"]]);
  });

  it("wyczyszczony adres zdejmuje link", async () => {
    field.innerHTML = '<a href="/stary">raport</a>';
    select(field.querySelector("a")!.firstChild!, 2);
    answer("");
    expect(await editFieldLink(field, t)).toBe(true);
    expect(commands).toEqual([["unlink", undefined, "raport"]]);
  });

  it("bez zaznaczenia wstawia sam adres w miejscu kursora", async () => {
    field.innerHTML = "<p>Raport: </p>";
    select(field.querySelector("p")!.firstChild!, 8);
    answer("example.org");
    await editFieldLink(field, t);
    expect(commands).toEqual([["insertHTML", '<a href="https://example.org">example.org</a>', ""]]);
  });

  it.each([
    ["anulowanie", null],
    ["pusty adres bez linku", " "],
    ["niedozwolony schemat", "javascript:alert(1)"],
  ])("%s niczego nie zmienia", async (_, typed) => {
    field.innerHTML = "<p>Raport</p>";
    const text = field.querySelector("p")!.firstChild!;
    select(text, 0, text, 6);
    answer(typed);
    expect(await editFieldLink(field, t)).toBe(false);
    expect(commands).toEqual([]);
  });

  it("zaznaczenie poza polem nie otwiera okna", async () => {
    vi.mocked(promptDialog).mockClear();
    select(document.body, 0);
    expect(await editFieldLink(field, t)).toBe(false);
    expect(promptDialog).not.toHaveBeenCalled();
  });
});
