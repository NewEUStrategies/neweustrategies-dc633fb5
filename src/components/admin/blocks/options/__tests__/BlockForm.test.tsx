// Pola opcji bloku: CO zapisują. Że każde pole zmienia stronę, pilnuje bramka
// `blockOptionsFidelity`; tu są reguły zapisu, których z HTML-a nie widać.
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { mountForm } from "@/test/blockForm";
import { itemAction } from "@/test/editorPanel";
import { realT } from "@/test/i18nReal";
import { enterNumber } from "@/test/numberField";
import type { BlockField } from "../blockFields";

vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));

const t = realT("pl");

const label = (key: string) => t(`blockForm.${key}`);

describe("BlockForm", () => {
  it("pole dwujęzyczne pisze pod kluczem edytowanej wersji językowej", () => {
    const fields: BlockField[] = [
      { type: "text", key: "title_{lang}", label: "title" },
      { type: "text", key: "name{Lang}", label: "name" },
    ];
    const saved = mountForm(fields, { title_pl: "Tytuł" }, "en");
    const title = screen.getByRole("textbox", { name: label("title") });
    expect(title).toHaveValue("");
    fireEvent.change(title, { target: { value: "Title" } });
    fireEvent.change(screen.getByRole("textbox", { name: label("name") }), {
      target: { value: "Name" },
    });
    expect(saved.data).toEqual({ title_pl: "Tytuł", title_en: "Title", nameEn: "Name" });
  });

  it("dawna treść bez formatowania pokazuje w polu te same akapity co strona", () => {
    const start = { html: "Pierwszy\nwiersz\n\nDrugi" };
    const saved = mountForm([{ type: "richtext", key: "html", label: "hiddenText" }], start);
    expect(screen.getByRole("textbox", { name: label("hiddenText") }).innerHTML).toBe(
      "<p>Pierwszy<br>wiersz</p><p>Drugi</p>",
    );
    // Samo otwarcie panelu niczego nie zapisuje.
    expect(saved.data).toEqual(start);
  });

  it("pole zależne od innego pojawia się dopiero, gdy ma sens", () => {
    mountForm([
      { type: "switch", key: "ordered", label: "showDate", default: false },
      {
        type: "text",
        key: "start",
        label: "title",
        when: (data) => data.ordered === true,
      },
    ]);
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: label("showDate") }));
    expect(screen.getByRole("textbox", { name: label("title") })).toBeInTheDocument();
  });

  it("liczba w sekundach zapisuje milisekundy, a jej górną granicę wyznacza reszta bloku", () => {
    const saved = mountForm(
      [
        { type: "number", key: "delay", label: "columns", min: 0, per: 1000, default: 3000 },
        {
          type: "number",
          key: "score",
          label: "overlay",
          min: 0,
          max: (data) => Number(data.scale),
          default: 1,
        },
      ],
      { scale: 5 },
    );
    const delay = screen.getByRole("spinbutton", { name: label("columns") });
    expect(delay).toHaveValue("3");
    enterNumber(delay, "7");
    enterNumber(screen.getByRole("spinbutton", { name: label("overlay") }), "9");
    expect(saved.data).toEqual({ scale: 5, delay: 7000, score: 5 });
  });

  it("lista bez zapisanej albo z nieznaną wartością pokazuje domyślną, a zapisuje jej typ", () => {
    const field: BlockField = {
      type: "select",
      key: "level",
      label: "arrangement",
      default: 2,
      options: [
        { value: 2, name: "H2" },
        { value: 3, name: "H3" },
      ],
    };
    const saved = mountForm([field], { level: 9 });
    const select = screen.getByRole("combobox");
    expect(select).toHaveValue("2");
    fireEvent.change(select, { target: { value: "3" } });
    expect(saved.data.level).toBe(3);
  });

  it("nowa wartość usuwa starszy zapis, który by ją przesłonił", () => {
    const saved = mountForm(
      [{ type: "text", key: "layout", label: "title", clears: ["legacy", "never"] }],
      { legacy: "karty" },
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "lista" } });
    expect(saved.data).toEqual({ legacy: null, layout: "lista" });
  });

  it("z zestawu opcji nie da się zdjąć ostatniej, bo strona czyta pusty jako domyślny", () => {
    const saved = mountForm([
      {
        type: "checks",
        key: "networks",
        label: "title",
        default: ["x", "linkedin"],
        options: [
          { value: "x", name: "X" },
          { value: "linkedin", name: "LinkedIn" },
        ],
      },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "X" }));
    expect(saved.data.networks).toEqual(["linkedin"]);
    expect(screen.getByRole("button", { name: "LinkedIn" })).toBeDisabled();
  });

  it("numer liczony w dokumencie od zera redaktor widzi i wpisuje od jednego", () => {
    const saved = mountForm(
      [{ type: "number", key: "from", label: "columns", offset: 1, min: 1, max: 3 }],
      { from: 1 },
    );
    const field = screen.getByRole("spinbutton", { name: label("columns") });
    expect(field).toHaveValue("2");
    enterNumber(field, "9");
    expect(field).toHaveValue("4");
    expect(saved.data.from).toBe(3);
    enterNumber(field, "");
    expect(saved.data.from).toBeNull();
  });

  it("procent z ułamka nie pokazuje reszty z arytmetyki binarnej", () => {
    const saved = mountForm(
      [{ type: "number", key: "bend", label: "columns", per: 0.01, min: 0, max: 1, default: 0.55 }],
      { bend: 0.07 },
    );
    const field = screen.getByRole("spinbutton", { name: label("columns") });
    expect(field).toHaveValue("7");
    enterNumber(field, "29");
    expect(saved.data.bend).toBe(0.29);
  });

  it("uwaga pod polem zależy od danych całego bloku i nie zabiera kursora", () => {
    const field: BlockField = {
      type: "text",
      key: "note",
      label: "title",
      notes: (data) => (data.note ? [] : [{ key: "blockForm.freeDateHint" }]),
    };
    mountForm([field]);
    const hint = label("freeDateHint");
    expect(screen.getByText(hint)).toBeInTheDocument();
    const input = screen.getByRole("textbox", { name: label("title") });
    input.focus();
    fireEvent.change(input, { target: { value: "x" } });
    expect(screen.queryByText(hint)).toBeNull();
    expect(input).toHaveFocus();
  });

  it("„Duplikuj” wstawia kopię pozycji zaraz pod nią, z własnym identyfikatorem", () => {
    const saved = mountForm(
      [
        {
          type: "list",
          key: "items",
          label: "tableRows",
          hint: "freeDateHint",
          titleKey: "q",
          create: () => ({ q: "" }),
          fields: [{ type: "text", key: "q", label: "title" }],
        },
      ],
      {
        items: [
          { id: "a", q: "Pierwsza" },
          { id: "b", q: "Druga" },
        ],
      },
    );
    expect(screen.getByText(label("freeDateHint"))).toBeInTheDocument();
    itemAction("Pierwsza", "duplicate");
    const items = saved.data.items as { id: string; q: string }[];
    expect(items.map((item) => item.q)).toEqual(["Pierwsza", "Pierwsza", "Druga"]);
    expect(new Set(items.map((item) => item.id)).size).toBe(3);
  });

  it("adres bez schematu domyka się po wyjściu z pola, a nie w trakcie pisania", () => {
    const saved = mountForm([{ type: "file", key: "url", label: "title" }]);
    const field = screen.getByRole("textbox", { name: label("title") });
    fireEvent.change(field, { target: { value: "example.org/raport.pdf" } });
    expect(saved.data.url).toBe("example.org/raport.pdf");
    fireEvent.blur(field);
    expect(saved.data.url).toBe("https://example.org/raport.pdf");
  });

  it("pola obiektu i pozycji listy zostawiają resztę ich danych bez zmian", () => {
    const saved = mountForm(
      [
        {
          type: "object",
          key: "link",
          label: "name",
          fields: [{ type: "text", key: "text", label: "name" }],
        },
        {
          type: "list",
          key: "items",
          label: "tableRows",
          titleKey: "q",
          create: () => ({ q: "" }),
          fields: [{ type: "text", key: "q", label: "title" }],
        },
      ],
      { link: { text: "A", href: "/a" }, items: [{ q: "Pytanie", a: "Odpowiedź" }] },
    );
    fireEvent.change(screen.getByRole("textbox", { name: label("name") }), {
      target: { value: "B" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: label("title") }), {
      target: { value: "Pytanie?" },
    });
    expect(saved.data).toEqual({
      link: { text: "B", href: "/a" },
      items: [{ q: "Pytanie?", a: "Odpowiedź" }],
    });
  });
});
