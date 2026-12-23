// Historia edytora bloków i treść, którą trzyma jego rodzic. Rodzic w teście
// zachowuje się jak formularz wpisu albo builder: zapisuje, co dostał, i oddaje
// to edytorowi - czasem w postaci kopii.
import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { replaceDataUrlImages } from "@/lib/blocks/persistImages";
import type { BlocksDoc, LocalizedBlocks } from "@/lib/blocks/types";
import { useLocalizedBlocksHistory } from "../useLocalizedBlocksHistory";

const doc = (html: string): BlocksDoc => ({
  version: 1,
  blocks: [{ id: "b1", type: "paragraph", data: { html } }],
});
const START: LocalizedBlocks = { pl: doc("start"), en: doc("start-en") };
const DATA_URL = "data:image/png;base64,iVBORw0KGgo=";
const FILE_URL = "https://cdn.example.com/posts/wklejony.png";

/** `store` = co rodzic robi z treścią, zanim ją zapisze (kopia, nic). */
function mount(start: LocalizedBlocks | null = START, store = (next: LocalizedBlocks) => next) {
  const writes: LocalizedBlocks[] = [];
  const uploadedImages = new Map<string, string>();
  const { result } = renderHook(() => {
    const [value, setValue] = useState(start);
    const localized = useLocalizedBlocksHistory(
      value,
      (next) => {
        writes.push(next);
        setValue(store(next));
      },
      { uploadedImages },
    );
    return { ...localized, value, setValue };
  });
  return {
    writes,
    uploadedImages,
    get text() {
      return result.current.history.doc.blocks[0]?.data.html;
    },
    get value() {
      return result.current.value;
    },
    get history() {
      return result.current.history;
    },
    edit: (html: string) => act(() => result.current.history.setDoc(doc(html), true)),
    undo: () => act(() => result.current.history.undo()),
    redo: () => act(() => result.current.history.redo()),
    setLang: (lang: "pl" | "en") => act(() => result.current.setLang(lang)),
    replace: (next: LocalizedBlocks | null) => act(() => result.current.setValue(next)),
  };
}

describe.each([
  ["ten sam obiekt", (next: LocalizedBlocks) => next],
  ["kopię (builder klonuje dokument)", (next: LocalizedBlocks) => structuredClone(next)],
])("rodzic oddaje %s", (_name, store) => {
  it("cofanie i ponawianie działają, a każda zmiana to jeden zapis", () => {
    const editor = mount(START, store);
    editor.edit("raz");
    editor.edit("dwa");
    editor.undo();
    expect(editor.text).toBe("raz");
    expect(editor.value?.pl).toEqual(doc("raz"));
    editor.undo();
    expect(editor.text).toBe("start");
    expect(editor.history.canUndo).toBe(false);
    editor.redo();
    editor.redo();
    expect(editor.text).toBe("dwa");
    expect(editor.writes.map((write) => write.pl)).toEqual(
      ["raz", "dwa", "raz", "start", "raz", "dwa"].map(doc),
    );
  });
});

describe("wersje językowe", () => {
  it("sama zmiana języka niczego nie zapisuje", () => {
    const editor = mount();
    editor.setLang("en");
    expect(editor.text).toBe("start-en");
    editor.setLang("pl");
    expect(editor.text).toBe("start");
    expect(editor.writes).toEqual([]);
  });

  it("każda ma własny stos: cofnięcie nie wychodzi poza widoczny język", () => {
    const editor = mount();
    editor.edit("po polsku");
    editor.setLang("en");
    expect(editor.history.canUndo).toBe(false);
    editor.edit("in English");
    editor.setLang("pl");
    editor.undo();
    expect(editor.value).toEqual({ pl: doc("start"), en: doc("in English") });
    editor.setLang("en");
    editor.undo();
    expect(editor.value).toEqual(START);
  });
});

describe("treść podmieniona z zewnątrz", () => {
  it("zaczyna historię od nowa i nie wraca do rodzica", () => {
    const editor = mount();
    editor.edit("raz");
    editor.replace({ pl: doc("przywrócona"), en: START.en });
    expect(editor.text).toBe("przywrócona");
    expect(editor.history.canUndo).toBe(false);
    expect(editor.writes).toHaveLength(1);
  });

  it("brak wartości to pusty dokument", () => {
    const editor = mount(null);
    expect(editor.history.doc.blocks).toEqual([]);
    editor.edit("pierwszy");
    expect(editor.value?.pl).toEqual(doc("pierwszy"));
  });
});

it("autozapis, który wgrał wklejony obraz, nie zabiera cofania", () => {
  const image = (url: string) => `<p>raz <img src="${url}"></p>`;
  const editor = mount();
  editor.edit(image(DATA_URL));
  editor.edit(image(DATA_URL).replace("raz", "dwa"));
  editor.uploadedImages.set(DATA_URL, FILE_URL);
  editor.replace(replaceDataUrlImages(editor.value, editor.uploadedImages));
  expect(editor.text).toBe(image(FILE_URL).replace("raz", "dwa"));
  // Podmiana adresu nie jest zmianą redaktora, więc nie wraca jako zapis.
  expect(editor.writes).toHaveLength(2);
  editor.undo();
  expect(editor.text).toContain("raz");
  editor.redo();
  expect(editor.text).toBe(image(FILE_URL).replace("raz", "dwa"));
});

it("wyrównanie zapisane w HTML-u przechodzi na blok bez zapisu i nie zabiera cofania", () => {
  const editor = mount({ ...START, pl: doc('<p style="text-align: center">start</p>') });
  const [block] = editor.history.doc.blocks;
  expect(block).toMatchObject({ data: { html: "<p>start</p>" }, style: { align: "center" } });
  expect(editor.writes).toEqual([]);

  // Np. wklejone w widoku kodu.
  editor.edit('<p style="text-align: right">raz</p>');
  expect(editor.text).toBe("<p>raz</p>");
  expect(editor.history.doc.blocks[0].style).toEqual({ align: "right" });
  editor.undo();
  expect(editor.text).toBe("<p>start</p>");
});
