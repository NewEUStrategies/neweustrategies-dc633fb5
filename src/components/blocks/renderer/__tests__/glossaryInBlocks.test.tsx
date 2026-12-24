// Słowniczek wstawia oznaczenia w tekst bloków, którym rządzi React. Skan może wyprzedzić
// hydratację, a po zmianie języka React dostaje inny napis - w obu przypadkach blok ma
// zostać cały, z jednym tekstem.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import type { Block } from "@/lib/blocks/types";
import { markFirstOccurrences } from "@/lib/post/glossaryHighlight";
import { BlocksRenderer } from "../../BlocksRenderer";

const TEXT = { pl: "Rola UE rośnie", en: "The EU grows" };

const BLOCKS: [string, (text: string) => Record<string, unknown>][] = [
  ["paragraph", (text) => ({ html: `<p>${text}</p>` })],
  ["list", (text) => ({ items: [text] })],
  ["quote", (text) => ({ text })],
  ["callout", (text) => ({ text })],
  ["table", (text) => ({ rows: [[text]] })],
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("hasło słowniczka w blokach tekstowych", () => {
  it.each(BLOCKS)(
    "blok „%s”: oznaczenie przeżywa hydratację, a zmiana języka nie skleja tekstów",
    async (type, data) => {
      const page = (lang: "pl" | "en") => (
        <BlocksRenderer
          doc={{ version: 1, blocks: [{ id: "b", type, data: data(TEXT[lang]) } as Block] }}
          lang={lang}
        />
      );
      const container = document.createElement("div");
      document.body.append(container);
      container.innerHTML = renderToString(page("pl"));
      expect(markFirstOccurrences(container, [{ slug: "ue", label: "UE" }])).toEqual(["ue"]);

      const onRecoverableError = vi.fn();
      const root = await act(async () =>
        hydrateRoot(container, page("pl"), { onRecoverableError }),
      );
      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(container.querySelector("[data-glossary-term]")).toHaveTextContent("UE");

      await act(async () => root.render(page("en")));
      expect(container).toHaveTextContent(new RegExp(`^${TEXT.en}$`));
      await act(async () => root.unmount());
    },
  );
});
