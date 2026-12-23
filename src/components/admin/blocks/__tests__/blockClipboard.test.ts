// „Kopiuj" i „Wklej" z menu - bez klawiatury i bez utraty bloków, gdy
// przeglądarka blokuje odczyt schowka albo gubi komentarze w HTML.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block } from "@/lib/blocks/types";

const BLOCKS: Block[] = [
  { id: "b_1", type: "paragraph", data: { html: "<p>Raport</p>" } },
  { id: "b_2", type: "separator", data: { variant: "dots" } },
];

/** Świeży moduł: ostatnia kopia jest jego stanem i przeszłaby do kolejnego testu. */
const load = async () => {
  vi.resetModules();
  return import("../blockClipboard");
};

/** Schowek systemowy: `execCommand("copy")` rozsyła zdarzenie, jak przeglądarka. */
let system: Map<string, string>;

const reading = (read: () => Promise<unknown>) =>
  vi.stubGlobal("navigator", { ...navigator, clipboard: { read } });
const itemOf = (content: Map<string, string>) => ({
  types: [...content.keys()],
  getType: async (type: string) => new Blob([content.get(type) ?? ""]),
});

beforeEach(() => {
  system = new Map();
  document.execCommand = vi.fn(() => {
    const event = new Event("copy", { bubbles: true, cancelable: true });
    const data = { setData: (type: string, value: string) => system.set(type, value) };
    Object.defineProperty(event, "clipboardData", { value: data });
    document.dispatchEvent(event);
    return true;
  });
});
afterEach(() => vi.unstubAllGlobals());

const contentOf = (blocks: Block[] | null) => blocks?.map(({ type, data }) => ({ type, data }));

describe("schowek z menu bloku", () => {
  it("kopiuje bloki i wkleja je z nowymi identyfikatorami", async () => {
    const { copyBlocks, readClipboardBlocks } = await load();
    expect(copyBlocks(BLOCKS)).toBe(true);
    reading(async () => [itemOf(system)]);
    const pasted = await readClipboardBlocks();
    expect(contentOf(pasted)).toEqual(contentOf(BLOCKS));
    expect(pasted?.map(({ id }) => id)).not.toContain("b_1");
    expect(document.querySelector("body > span")).toBeNull();
  });

  it("HTML bez komentarzy ze schowka nie gubi typu ani ustawień bloku", async () => {
    const { copyBlocks, readClipboardBlocks } = await load();
    copyBlocks(BLOCKS);
    const cleaned = new Map(system).set("text/html", "<p>Raport</p><hr>");
    reading(async () => [itemOf(cleaned)]);
    expect(contentOf(await readClipboardBlocks())).toEqual(contentOf(BLOCKS));
  });

  it("treść skopiowana gdzie indziej ma pierwszeństwo przed ostatnią kopią", async () => {
    const { copyBlocks, readClipboardBlocks } = await load();
    copyBlocks(BLOCKS);
    reading(async () => [itemOf(new Map([["text/plain", "Notatka\n\nDruga"]]))]);
    expect((await readClipboardBlocks())?.map(({ type }) => type)).toEqual([
      "paragraph",
      "paragraph",
    ]);
  });

  it("zablokowany odczyt oddaje ostatnią kopię, a bez niej `null`", async () => {
    const { copyBlocks, readClipboardBlocks } = await load();
    reading(() => Promise.reject(new DOMException("NotAllowedError")));
    expect(await readClipboardBlocks()).toBeNull();
    copyBlocks(BLOCKS);
    expect(contentOf(await readClipboardBlocks())).toEqual(contentOf(BLOCKS));
  });

  it("gdy przeglądarka nie wyśle zdarzenia, kopiowanie zgłasza niepowodzenie", async () => {
    const { copyBlocks } = await load();
    document.execCommand = vi.fn(() => false);
    expect(copyBlocks(BLOCKS)).toBe(false);
  });
});
