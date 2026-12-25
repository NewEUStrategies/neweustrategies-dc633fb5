import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { BlocksDoc } from "@/lib/blocks/types";
import * as schema from "@/lib/blocks/schema";
import { toJson } from "@/lib/content-model/json";
import * as footnotes from "../renderer/footnotes";
import { BlocksRenderer } from "../BlocksRenderer";

const documentWithNote = (text: string): BlocksDoc => ({
  version: 1,
  blocks: [{ id: "p1", type: "paragraph", data: { html: `<p>Claim[fn]${text}[/fn]</p>` } }],
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("document preparation", () => {
  it("reuses parsing and footnotes while updating presentation props", () => {
    const parse = vi.spyOn(schema, "safeParseBlocks");
    const prepare = vi.spyOn(footnotes, "precomputeFootnotes");
    const doc = documentWithNote("First source");
    const { rerender, container } = render(<BlocksRenderer doc={doc} lang="pl" />);
    parse.mockClear();
    prepare.mockClear();
    rerender(<BlocksRenderer doc={doc} lang="en" tenantHost="example.org" />);
    expect(parse).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
    expect(container.querySelector("article")).toHaveAttribute("lang", "en");
    expect(container.querySelector("article")).toHaveAttribute("data-tenant-scope", "example.org");
    expect(container.querySelectorAll("[data-footnotes-list] li")).toHaveLength(1);
    expect(container.textContent).toContain("First source");

    rerender(<BlocksRenderer doc={documentWithNote("Replaced source")} lang="en" />);
    expect(parse).toHaveBeenCalledOnce();
    expect(prepare).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("Replaced source");
    expect(container.textContent).not.toContain("First source");
    expect(container.querySelectorAll("[data-footnotes-list] li")).toHaveLength(1);
  });

  it("handles empty -> populated -> empty documents without changing hook order", () => {
    const { rerender, container } = render(<BlocksRenderer doc={null} />);
    expect(container.innerHTML).toBe("");
    rerender(<BlocksRenderer doc={documentWithNote("Loaded source")} />);
    expect(container.textContent).toContain("Loaded source");
    rerender(<BlocksRenderer doc={undefined} />);
    expect(container.innerHTML).toBe("");
  });

  it("leaves no footnote behind when its block is hidden, also inside a container", () => {
    const [note] = documentWithNote("Hidden source").blocks;
    const doc: BlocksDoc = {
      version: 1,
      blocks: [
        { ...note, style: { hidden: true } },
        {
          id: "g",
          type: "group",
          data: { children: toJson([{ ...note, id: "p2", style: { hidden: true } }]) },
        },
        ...documentWithNote("Shown source").blocks.map((block) => ({ ...block, id: "p3" })),
      ],
    };
    const { container } = render(<BlocksRenderer doc={doc} />);
    const notes = container.querySelectorAll("[data-footnotes-list] li");
    expect(Array.from(notes, (item) => item.id)).toEqual(["fn-1"]);
    expect(container.textContent).toContain("Shown source");
    expect(container.textContent).not.toContain("Hidden source");
  });

  it("loses only the damaged block of a container, not the container or the article", () => {
    const doc: BlocksDoc = {
      version: 1,
      blocks: [
        {
          id: "g",
          type: "group",
          data: {
            children: [
              { id: "a", type: "paragraph", data: { html: "<p>Before</p>" } },
              { id: "b", type: "from-a-newer-deploy", data: {} },
              { id: "c", type: "paragraph" },
              { id: "d", type: "paragraph", data: { html: "<p>After</p>" } },
            ],
          },
        },
        { id: "z", type: "paragraph", data: { html: "<p>Rest</p>" } },
      ],
    };
    const { container } = render(<BlocksRenderer doc={doc} />);
    for (const text of ["Before", "After", "Rest"]) expect(container.textContent).toContain(text);
  });

  it("does not share prepared notes between renderer instances", () => {
    const { container } = render(
      <>
        <BlocksRenderer doc={documentWithNote("Tenant one")} />
        <BlocksRenderer doc={documentWithNote("Tenant two")} />
      </>,
    );
    const articles = container.querySelectorAll("article");
    expect(articles[0]?.textContent).toContain("Tenant one");
    expect(articles[0]?.textContent).not.toContain("Tenant two");
    expect(articles[1]?.textContent).toContain("Tenant two");
  });
});
