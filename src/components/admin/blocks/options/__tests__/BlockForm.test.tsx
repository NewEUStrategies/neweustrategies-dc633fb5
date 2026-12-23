// Pola opcji bloku: CO zapisują. Że każde pole zmienia stronę, pilnuje bramka
// `blockOptionsFidelity`; tu są reguły zapisu, których z HTML-a nie widać.
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { enterNumber } from "@/test/numberField";
import { realT } from "@/test/i18nReal";
import { BlockEditorProvider } from "../../BlockEditorContext";
import { BlockForm } from "../BlockForm";
import type { BlockData, BlockField } from "../blockFields";

vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));

const t = realT("pl");

function mountForm(fields: BlockField[], start: BlockData = {}, lang: "pl" | "en" = "pl") {
  const saved: { data: BlockData } = { data: start };
  function Host() {
    const [data, setData] = useState(start);
    saved.data = data;
    return (
      <BlockEditorProvider lang={lang}>
        <BlockForm fields={fields} data={data} onChange={setData} />
      </BlockEditorProvider>
    );
  }
  render(<Host />);
  return saved;
}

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
