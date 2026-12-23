// Edycja treści widgetu „Treść (bloki)” w oknie - z PRAWDZIWYM edytorem bloków.
//
// Trzy rzeczy, które psuły się tylko w tym połączeniu:
//  1. Ctrl+Z w tekście cofało krok całej strony i uruchamiało niekończącą się
//     wymianę zapisów między oknem a builderem,
//  2. Escape zamykał okno zamiast menu „/” albo zaznaczenia bloków,
//  3. okno zawsze otwierało wersję polską, więc angielski tekst trafiał do niej.
import { useRef, useState } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { blockRow, paragraph, textField, typeText } from "@/test/blockCanvas";
import { localized } from "@/test/blockEditor";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { toJson, type Json } from "@/lib/builder/types";
import { CurrentPostProvider, type CurrentPostCtx } from "@/lib/content-model/postContext";
import { PLACEHOLDER_POST_CTX } from "@/lib/content-model/postContextPreview";
import type { LocalizedBlocks } from "@/lib/blocks/types";
import { useBuilderShortcuts } from "../../../hooks/useBuilderShortcuts";
import { PageFrame } from "../../../pageFrame";
import { RichTextEditor } from "../RichTextEditor";

beforeEach(() => localStorage.clear());

const START = localized([paragraph("pl1", "Wstęp")], [paragraph("en1", "Intro")]);
const undo = vi.fn();
const noop = () => {};

/** Builder w pigułce: klonuje dokument przy każdym zapisie i słucha skrótów. */
function mount(lang: "pl" | "en", post: CurrentPostCtx | null = null, frame = "article-body") {
  undo.mockClear();
  const now = { doc: START, writes: 0, replace: (_doc: LocalizedBlocks) => {} };
  function Host() {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const [content, setContent] = useState<Record<string, Json>>({ doc: toJson(START) });
    const write = (doc: Json) => setContent({ doc: JSON.parse(JSON.stringify(doc)) as Json });
    now.doc = content.doc as unknown as LocalizedBlocks;
    now.replace = (doc) => act(() => write(toJson(doc)));
    useBuilderShortcuts({
      rootRef,
      undo,
      redo: noop,
      copySelection: noop,
      cutSelection: noop,
      pasteFromClipboard: noop,
      onClearSelection: noop,
      actions: {
        duplicate: noop,
        remove: noop,
        moveUp: noop,
        moveDown: noop,
        canMoveUp: false,
        canMoveDown: false,
      },
    });
    return (
      <div ref={rootRef} data-editor-root="">
        <RichTextEditor
          c={content}
          lang={lang}
          setContent={(_key, doc) => {
            now.writes += 1;
            write(doc);
          }}
        />
      </div>
    );
  }
  renderWithQueryClient(
    <PageFrame.Provider value={frame}>
      <CurrentPostProvider value={post}>
        <Host />
      </CurrentPostProvider>
    </PageFrame.Provider>,
  );
  fireEvent.click(screen.getByRole("button"));
  return now;
}

const textOf = (doc: LocalizedBlocks, lang: "pl" | "en") =>
  doc[lang].blocks.map(({ data }) => String(data.html).replace(/<[^>]+>/g, "")).join(" | ");
const settle = () => act(() => new Promise((done) => setTimeout(done, 60)));

describe("okno edycji treści widgetu", () => {
  it.each([
    ["pl", "pl1"],
    ["en", "en1"],
  ] as const)("w builderze ustawionym na %s otwiera tę wersję", async (lang, id) => {
    mount(lang);
    await waitFor(() => expect(blockRow(id)).toBeInTheDocument());
  });

  it.each([
    ["na stronie", null, "article-body", null],
    ["na stronie głównej", null, "home-body", null],
    ["we wpisie", { ...PLACEHOLDER_POST_CTX, kind: "post" }, "article-body", "article"],
  ] as const)("tekst %s stoi w tej samej obudowie co widget", async (_n, post, frame, reading) => {
    mount("pl", post, frame);
    await waitFor(() => expect(blockRow("pl1")).toBeInTheDocument());
    // Reguły tekstu widgetu (`styles.css`): `.article-body [data-builder-renderer] .prose`.
    const prose = blockRow("pl1").closest(".prose");
    const root = prose?.parentElement?.closest("[data-builder-renderer][data-theme-typography]");
    const body = root?.parentElement?.closest(`.${frame}`);
    expect(body?.getAttribute("data-reading") ?? null).toBe(reading);
    expect(body?.tagName).toBe("ARTICLE");
  });

  it("Ctrl+Z w tekście cofa tekst, a nie krok strony, i niczego nie zapętla", async () => {
    const now = mount("pl");
    await waitFor(() => expect(blockRow("pl1")).toBeInTheDocument());
    fireEvent.click(blockRow("pl1"));
    typeText("pl1", "!");
    await waitFor(() => expect(textOf(now.doc, "pl")).toContain("!"));
    fireEvent.keyDown(textField("pl1"), { key: "z", ctrlKey: true });
    await waitFor(() => expect(textOf(now.doc, "pl")).toBe("Wstęp"));
    expect(undo).not.toHaveBeenCalled();
    const before = now.writes;
    await settle();
    expect(now.writes).toBe(before);
    expect(textOf(now.doc, "en")).toBe("Intro");
  });

  it("wersja podmieniona przez builder pokazuje się w oknie bez wymiany zapisów", async () => {
    const now = mount("pl");
    await waitFor(() => expect(blockRow("pl1")).toBeInTheDocument());
    now.replace(localized([paragraph("nowy", "Przywrócona wersja")]));
    await waitFor(() => expect(blockRow("nowy")).toHaveTextContent("Przywrócona wersja"));
    await settle();
    expect(now.writes).toBe(0);
  });

  it("Escape na kanwie nie zamyka okna, a poza nią zamyka", async () => {
    mount("pl");
    await waitFor(() => expect(blockRow("pl1")).toBeInTheDocument());
    fireEvent.click(blockRow("pl1"));
    fireEvent.keyDown(textField("pl1"), { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
