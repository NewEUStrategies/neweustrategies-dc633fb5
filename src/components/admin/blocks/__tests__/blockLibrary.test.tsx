// Biblioteka bloków: to, co edytor dokłada do wspólnego menu elementów - lista
// bloków, dane przeciągania i wzorce w języku edytowanej wersji.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { transfer } from "@/test/builder/canvasHarness";
import { realT } from "@/test/i18nReal";
import { BLOCK_PATTERNS } from "@/lib/blocks/patterns";
import { IMPLEMENTED_BLOCKS } from "@/lib/blocks/registry";
import type { Block } from "@/lib/blocks/types";
import { BlockEditorProvider } from "../BlockEditorContext";
import { BlockLibrary } from "../BlockLibrary";
import { BLOCK_DRAG_MIME } from "../hooks/useLibraryDrop";

const t = realT("pl");
const onPickBlock = vi.fn();
const onPickPattern = vi.fn<(blocks: Block[]) => void>();

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

const mount = (lang: "pl" | "en" = "pl") =>
  render(
    <BlockEditorProvider lang={lang}>
      <BlockLibrary onPickBlock={onPickBlock} onPickPattern={onPickPattern} target={null} />
    </BlockEditorProvider>,
  );
const insert = (name: string) => t("editorPanel.library.insert", { name });
const patternName = (key: string) => t(`blocks.patterns.items.${key}.name`);
const search = (value: string) =>
  fireEvent.change(screen.getByRole("textbox"), { target: { value } });
const openPatterns = () =>
  fireEvent.click(
    screen.getByRole("button", { name: new RegExp(t("editorPanel.library.templates")) }),
  );

describe("BlockLibrary", () => {
  it("ma kafelek każdego bloku, który da się wstawić, i nazywa go po polsku", () => {
    mount();
    for (const type of IMPLEMENTED_BLOCKS) {
      const name = insert(t(`blocks.types.${type}`));
      expect(screen.getAllByRole("button", { name }).length, type).toBeGreaterThan(0);
    }
  });

  it("klik wstawia blok, a przeciągany kafelek niesie jego typ", () => {
    mount();
    const tile = screen.getByRole("button", { name: insert(t("blocks.types.callout")) });
    fireEvent.click(tile);
    expect(onPickBlock).toHaveBeenCalledWith("callout");
    const { dt, data } = transferData();
    fireEvent.dragStart(tile, { dataTransfer: dt });
    expect(data.get(BLOCK_DRAG_MIME)).toBe("callout");
  });

  it("znajduje blok po tym, co robi, choć redaktor nie zna jego nazwy", () => {
    mount();
    search("podpis autora");
    expect(
      screen.getByRole("button", { name: insert(t("blocks.types.quote")) }),
    ).toBeInTheDocument();
  });

  it.each(["pl", "en"] as const)("wzorzec wstawia treść w języku wersji %s", (lang) => {
    mount(lang);
    openPatterns();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(patternName("key-takeaways")) }));
    const [heading] = onPickPattern.mock.calls[0][0];
    const [expected] = BLOCK_PATTERNS.find(({ key }) => key === "key-takeaways")!.create(lang);
    expect(heading.data.text).toBe(expected.data.text);
    expect(heading.id).toMatch(/^b_/);
  });

  it("wyszukiwarka przeszukuje też wzorce", () => {
    mount();
    openPatterns();
    search("ryzyka obok siebie");
    const list = screen.getAllByRole("listitem");
    expect(list).toHaveLength(1);
    expect(within(list[0]).getByText(patternName("two-column-analysis"))).toBeInTheDocument();
  });
});

function transferData() {
  const data = new Map<string, string>();
  const dt = transfer({});
  return {
    data,
    dt: { ...dt, setData: (type: string, value: string) => void data.set(type, value) },
  };
}
