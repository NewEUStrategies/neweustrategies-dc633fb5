// Bramka: każde formatowanie z paska tekstu widać na opublikowanej stronie.
//
// Kolor i zakreślenie zapisywały się jako `style`, które sanitizer strony
// wycinał: redaktor widział efekt tylko w edytorze. Test klika KAŻDY przycisk
// paska (także przyszły), bierze zapisany HTML i przepuszcza go przez oba
// silniki strony.
import { renderEditor } from "../../edit/__tests__/blockEditMatrix.shared";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "@/lib/i18n";
import type { Editor } from "@tiptap/core";
import { sanitizeHtml } from "@/lib/sanitize";
import { ssrSanitizeHtml } from "@/lib/ssrSanitizeHtml";
import type { Block } from "@/lib/blocks/types";
import { HeadingBlock } from "../../edit/Heading";
import { ParagraphBlock } from "../../edit/Paragraph";
import { BlockToolbarSlotProvider } from "../BlockToolbarSlot";
import { HIGHLIGHT_COLORS, TEXT_COLORS } from "../ColorMenu";

vi.mock("@/lib/appDialogs", async (original) => ({
  ...(await original<typeof import("@/lib/appDialogs")>()),
  promptDialog: async () => "example.org/raport",
}));

const PLAIN = "Zwykły tekst";
const paragraph: Block = { id: "p", type: "paragraph", data: { html: `<p>${PLAIN}</p>` } };
const heading: Block = { id: "h", type: "heading", data: { text: PLAIN, level: 2 } };
const BLOCKS = { paragraph, heading } as const;

let slot: HTMLElement;

/** Edytor z paskiem i całą treścią zaznaczoną. */
function mount(block: Block): Editor {
  slot = document.body.appendChild(document.createElement("div"));
  const BlockEditor = block.type === "heading" ? HeadingBlock : ParagraphBlock;
  const { container } = renderEditor(
    (props) => (
      <BlockToolbarSlotProvider value={slot}>
        <BlockEditor {...props} />
      </BlockToolbarSlotProvider>
    ),
    block,
  );
  const field = container.querySelector('[contenteditable="true"]') as unknown as {
    editor: Editor;
  };
  act(() => void field.editor.commands.selectAll());
  return field.editor;
}

const published = (editor: Editor): string => {
  const html = sanitizeHtml(editor.getHTML());
  expect(ssrSanitizeHtml(editor.getHTML())).toBe(html);
  return html;
};

const t = (key: string) => i18n.t(`blocks.toolbar.${key}`);
const open = async (name: string) => {
  fireEvent.click(within(slot).getByRole("button", { name }));
  return screen.findByRole("dialog", { name });
};

/** Przyciski, które tylko COFAJĄ formatowanie, nie mają czego zostawić. */
const REMOVES = () => new Set([t("unlink"), t("clearFormatting")]);
/** Otwierają listę, sprawdzaną osobno niżej. */
const MENUS = () => new Set([t("textColor"), t("highlight"), t("more")]);

beforeAll(() => i18n.changeLanguage("pl"));
afterEach(() => {
  cleanup();
  slot.remove();
});

describe.each(["paragraph", "heading"] as const)("pasek tekstu: %s", (type) => {
  const names = (root: HTMLElement) =>
    within(root)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? b.textContent ?? "");

  it("każdy przycisk paska zostawia ślad na stronie", async () => {
    mount(BLOCKS[type]);
    // Nagłówek ma w tym samym miejscu przyciski poziomu - nie formatują tekstu.
    const buttons = names(slot).filter(
      (n) => !MENUS().has(n) && !REMOVES().has(n) && !/H[1-6]|nagłów/i.test(n),
    );
    expect(buttons).toContain(t("bold"));
    for (const name of buttons) {
      cleanup();
      slot.remove();
      const editor = mount(BLOCKS[type]);
      const before = published(editor);
      fireEvent.click(within(slot).getByRole("button", { name }));
      await waitFor(() => expect(published(editor), name).not.toBe(before));
    }
  });

  it("każde działanie z menu „Więcej” zostawia ślad na stronie", async () => {
    mount(BLOCKS[type]);
    const actions = names(await open(t("more"))).filter((n) => !REMOVES().has(n));
    expect(actions.length).toBeGreaterThan(2);
    for (const name of actions) {
      cleanup();
      slot.remove();
      const editor = mount(BLOCKS[type]);
      const before = published(editor);
      fireEvent.click(within(await open(t("more"))).getByRole("button", { name }));
      await waitFor(() => expect(published(editor), name).not.toBe(before));
    }
  });
});

describe("kolory z paska", () => {
  it.each(TEXT_COLORS)("kolor tekstu: $name", ({ value }) => {
    const editor = mount(paragraph);
    act(() => void editor.chain().setColor(value).run());
    expect(published(editor)).toContain(`<span style="color: ${value}">`);
  });

  it.each(HIGHLIGHT_COLORS)("zakreślenie: $name", ({ value }) => {
    const editor = mount(paragraph);
    act(() => void editor.chain().setHighlight({ color: value }).run());
    expect(published(editor)).toMatch(new RegExp(`<mark [^>]*style="background-color: ${value}"`));
  });

  it("próbka z menu trafia na stronę", async () => {
    const editor = mount(paragraph);
    const menu = await open(t("highlight"));
    fireEvent.click(within(menu).getByRole("button", { name: t("colorNames.blue") }));
    expect(published(editor)).toContain("background-color: #90caf9");
  });

  it("wyrównanie zapisane w dawnym akapicie zostaje", () => {
    expect(sanitizeHtml('<p style="text-align: center">x</p>')).toBe(
      '<p style="text-align: center">x</p>',
    );
  });
});
