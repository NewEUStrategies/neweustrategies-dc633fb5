// Formatowanie tekstu na pasku bloku. Test klika w pasek i czyta treść, która
// poszła do dokumentu.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Block } from "@/lib/blocks/types";
import { mountCanvas, paragraph, textField, toolbarButton } from "@/test/blockCanvas";
import { realT } from "@/test/i18nReal";

const promptDialog = vi.hoisted(() =>
  vi.fn<(options: { defaultValue?: string }) => Promise<string | null>>(),
);
vi.mock("@/lib/appDialogs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/appDialogs")>()),
  promptDialog,
}));

const t = realT("pl");
const label = (key: string) => t(`blocks.toolbar.${key}`);

beforeEach(() => promptDialog.mockReset());

/** Akapit z zaznaczonym fragmentem treści (`from`-`to` liczone od 1). */
function mount(block: Block, from: number, to = from) {
  const canvas = mountCanvas([block], { active: block.id });
  const select = (start: number, end = start) =>
    act(() => {
      textField(block.id).editor.commands.setTextSelection({ from: start, to: end });
    });
  select(from, to);
  return {
    select,
    get html() {
      return canvas.blocks[0].data.html ?? canvas.blocks[0].data.text;
    },
    canvas,
  };
}
const click = (key: string) => fireEvent.click(toolbarButton(label(key)));
const fromMore = (key: string) => {
  click("more");
  fireEvent.click(
    within(screen.getByRole("dialog", { name: label("more") })).getByRole("button", {
      name: label(key),
    }),
  );
};
/** „alfa" z „alfa beta". */
const alfa = () => mount(paragraph("p1", "alfa beta"), 1, 5);

describe("formatowanie znaków", () => {
  it.each([
    ["bold", "strong", click],
    ["italic", "em", click],
    ["underline", "u", click],
    ["strike", "s", fromMore],
    ["superscript", "sup", fromMore],
    ["subscript", "sub", fromMore],
    ["inlineCode", "code", fromMore],
  ])("%s zakłada <%s>, a drugi klik go zdejmuje", (key, tag, press) => {
    const text = alfa();
    press(key);
    expect(text.html).toBe(`<p><${tag}>alfa</${tag}> beta</p>`);
    press(key);
    expect(text.html).toBe("<p>alfa beta</p>");
  });

  it("przycisk jest wciśnięty tam, gdzie stoi karetka", () => {
    const text = mount(paragraph("p1", "<strong>alfa</strong> beta"), 2);
    expect(toolbarButton(label("bold"))).toHaveAttribute("aria-pressed", "true");
    text.select(8);
    expect(toolbarButton(label("bold"))).toHaveAttribute("aria-pressed", "false");
  });

  it("gumka zdejmuje całe formatowanie i zostawia tekst", () => {
    const text = mount(paragraph("p1", "<strong><em>alfa</em></strong> beta"), 1, 5);
    fromMore("clearFormatting");
    expect(text.html).toBe("<p>alfa beta</p>");
  });

  it("wciśnięcie przycisku nie zabiera fokusu z tekstu", () => {
    alfa();
    // `fireEvent` oddaje `false`, gdy przeglądarka nie dostanie zdarzenia.
    expect(fireEvent.mouseDown(toolbarButton(label("bold")))).toBe(false);
  });
});

describe("kolor i zakreślacz", () => {
  const swatches = (menu: string) => {
    click(menu);
    return within(screen.getByRole("dialog", { name: label(menu) }));
  };

  it("próbka koloruje zaznaczony tekst, a „Wyczyść kolor” przywraca domyślny", () => {
    const text = alfa();
    fireEvent.click(swatches("textColor").getByRole("button", { name: label("colorNames.red") }));
    expect(text.html).toMatch(/<span style="color: .+">alfa<\/span> beta/);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(swatches("textColor").getByRole("button", { name: label("colorReset") }));
    expect(text.html).toBe("<p>alfa beta</p>");
  });

  it("zakreślacz zapisuje <mark> z kolorem i daje się zdjąć", () => {
    const text = alfa();
    fireEvent.click(swatches("highlight").getByRole("button", { name: label("colorNames.blue") }));
    expect(text.html).toMatch(/<mark [^>]*background-color: [^>]+>alfa<\/mark> beta/);
    fireEvent.click(swatches("highlight").getByRole("button", { name: label("colorReset") }));
    expect(text.html).toBe("<p>alfa beta</p>");
  });

  it("własny kolor zapisuje się po zatwierdzeniu, nie przy każdym ruchu w próbniku", () => {
    const text = alfa();
    const picker = swatches("textColor").getByLabelText<HTMLInputElement>(label("colorCustom"));
    for (const value of ["#010101", "#020202"]) {
      picker.value = value;
      fireEvent(picker, new Event("input", { bubbles: true }));
    }
    expect(text.html).toBe("<p>alfa beta</p>");
    fireEvent(picker, new Event("change", { bubbles: true }));
    expect(text.html).toMatch(/color: (#020202|rgb\(2, 2, 2\))/);
  });
});

describe("link", () => {
  it.each([
    ["example.org", "https://example.org"],
    ["/kontakt", "/kontakt"],
    ["redakcja@example.org", "mailto:redakcja@example.org"],
  ])("%s zapisuje się jako działający adres %s", async (typed, href) => {
    promptDialog.mockResolvedValue(typed);
    const text = alfa();
    click("link");
    await vi.waitFor(() => expect(text.html).toContain(`href="${href}"`));
    expect(text.html).not.toMatch(/target=|rel=/);
  });

  it("pusty adres i „Usuń link” zdejmują link, a anulowanie go zostawia", async () => {
    const linked = paragraph("p1", '<a href="/a">alfa</a> beta');
    promptDialog.mockResolvedValue(null);
    const text = mount(linked, 2);
    click("link");
    await vi.waitFor(() => expect(promptDialog).toHaveBeenCalledOnce());
    expect(promptDialog.mock.calls[0][0].defaultValue).toBe("/a");
    expect(text.canvas.writes).toEqual([]);

    promptDialog.mockResolvedValue("");
    click("link");
    await vi.waitFor(() => expect(text.html).toBe("<p>alfa beta</p>"));
    expect(screen.queryByRole("button", { name: label("unlink") })).toBeNull();
  });

  it("„Usuń link” obejmuje cały link, choć karetka stoi w jego środku", () => {
    const text = mount(paragraph("p1", '<a href="/a">alfa</a> beta'), 3);
    click("unlink");
    expect(text.html).toBe("<p>alfa beta</p>");
  });
});

describe("przypis", () => {
  it("staje za zaznaczonym słowem, a drugi nie zjada pierwszego", async () => {
    const text = alfa();
    promptDialog.mockResolvedValue(" Nota ");
    click("footnoteInsert");
    await vi.waitFor(() => expect(text.html).toBe("<p>alfa[fn]Nota[/fn] beta</p>"));
    expect(promptDialog.mock.calls[0][0].defaultValue).toBe("alfa");
    text.select(20);
    promptDialog.mockResolvedValue("Druga");
    click("footnoteInsert");
    await vi.waitFor(() => expect(text.html).toContain("[fn]Druga[/fn]"));
    expect(text.html).toContain("alfa[fn]Nota[/fn]");
  });

  it.each([null, "   "])("odpowiedź %j niczego nie wstawia", async (answer) => {
    promptDialog.mockResolvedValue(answer);
    const text = alfa();
    click("footnoteInsert");
    await act(async () => {});
    expect(text.canvas.writes).toEqual([]);
  });
});

describe("nagłówek", () => {
  const heading: Block = { id: "h1", type: "heading", data: { text: "alfa beta", level: 2 } };

  it("ma formatowanie znaków, a bez zakreślacza i przypisów", () => {
    const text = mount(heading, 1, 5);
    click("italic");
    expect(text.html).toBe("<em>alfa</em> beta");
    for (const key of ["highlight", "footnoteInsert"]) {
      expect(screen.queryByRole("button", { name: label(key) })).toBeNull();
    }
  });
});
