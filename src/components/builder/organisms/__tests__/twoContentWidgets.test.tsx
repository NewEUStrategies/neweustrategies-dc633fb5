// Dwa widgety z treścią na jednej stronie: taki sam nagłówek i przypisy w obu.
// Każdy klik ma prowadzić do miejsca w tym widgecie, w którym stoi odnośnik.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TocWidget } from "@/components/builder/organisms/widget-view/TocWidget";
import { RichTextView } from "@/components/builder/organisms/widget-view/RichTextView";
import { toJson } from "@/lib/builder/types";

const scrolled = vi.hoisted(() => vi.fn<(target: Element) => void>());
vi.mock("@/lib/footnotes/navigation", async (original) => ({
  ...(await original<typeof import("@/lib/footnotes/navigation")>()),
  scrollToAnchor: scrolled,
}));

const content = (prefix: string) => ({
  doc: toJson({
    pl: {
      version: 1,
      blocks: [
        { id: `${prefix}t`, type: "toc", data: { maxLevel: 2 } },
        { id: `${prefix}h`, type: "heading", data: { level: 2, text: "Wnioski" } },
        {
          id: `${prefix}p`,
          type: "paragraph",
          data: { html: `<p>Akapit ${prefix}[fn]Nota ${prefix}[/fn]</p>` },
        },
      ],
    },
  }),
});

function page() {
  return render(
    <main>
      <div className="article-body">
        <div data-testid="a">
          <RichTextView content={content("a")} lang="pl" />
        </div>
        <div data-testid="b">
          <RichTextView content={content("b")} lang="pl" />
        </div>
        <TocWidget content={{ variant: "list" }} lang="pl" />
      </div>
    </main>,
  );
}

const heading = (id: string, name = "Wnioski") =>
  within(screen.getByTestId(id)).getByRole("heading", { name });

beforeEach(() => {
  scrolled.mockClear();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("dwa widgety z treścią na stronie", () => {
  it("spis treści strony obejmuje oba widgety i prowadzi do właściwego z nich", async () => {
    const { container } = page();
    await waitFor(() =>
      expect(container.querySelectorAll("[data-widget-toc] a[href^='#']")).toHaveLength(4),
    );
    const targets = Array.from(
      container.querySelectorAll<HTMLAnchorElement>("[data-widget-toc] a[href^='#']"),
      (link) => document.getElementById(link.hash.slice(1)),
    );
    expect(targets).toEqual([
      heading("a"),
      heading("a", "Przypisy"),
      heading("b"),
      heading("b", "Przypisy"),
    ]);
  });

  it("spis treści i przypis w drugim widgecie prowadzą do drugiego widgetu", async () => {
    const { container } = page();
    await waitFor(() => expect(heading("b").id).toBe("wnioski-2"));
    const second = screen.getByTestId("b");
    const inner = second.querySelector<HTMLAnchorElement>("a[href='#wnioski']");
    if (!inner) throw new Error("brak odnośnika w spisie treści drugiego widgetu");
    act(() => void fireEvent.click(inner));
    expect(scrolled).toHaveBeenLastCalledWith(heading("b"));

    const marker = second.querySelector<HTMLAnchorElement>("a[data-fn='1']");
    if (!marker) throw new Error("brak odsyłacza przypisu w drugim widgecie");
    act(() => void fireEvent.click(marker));
    expect(scrolled.mock.lastCall?.[0].textContent).toContain("Nota b");
    expect(container.querySelectorAll("#wnioski")).toHaveLength(1);
  });
});
