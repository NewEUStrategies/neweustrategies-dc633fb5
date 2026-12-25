// Drugi dokument na stronie: wpis doczytany po przewinięciu, na PRAWDZIWYM
// silniku treści. Dwie reguły:
//   1. przypisy i spis treści doczytanego wpisu prowadzą do niego samego,
//      a identyfikatory wpisu głównego zostają bez zmian (są w udostępnionych
//      linkach),
//   2. bloki pokazujące dane wpisu (autor, data, kategorie…) mają te dane.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block, BlocksDoc } from "@/lib/blocks/types";
import type { NextPostSummary } from "@/lib/queries/nextPost";
import type { PostRelations } from "@/lib/content/currentPostContext";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

const h = vi.hoisted(() => ({ fetchNextPost: vi.fn(), fetchPostRelations: vi.fn() }));

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
  useRouter: () => ({ preloadRoute: vi.fn(), navigate: vi.fn() }),
}));
vi.mock("@/lib/queries/nextPost", () => ({ fetchNextPost: h.fetchNextPost }));
vi.mock("@/lib/analytics/track", () => ({ trackPageView: vi.fn() }));
vi.mock("@/lib/content/currentPostContext", async (original) => ({
  ...(await original<typeof import("@/lib/content/currentPostContext")>()),
  fetchPostRelations: h.fetchPostRelations,
}));

import { BlocksRenderer } from "@/components/blocks/BlocksRenderer";
import { AutoLoadNextPost } from "@/components/post/AutoLoadNextPost";

const block = (id: string, type: Block["type"], data: Block["data"] = {}): Block => ({
  id,
  type,
  data,
});

const doc = (note: string, extra: Block[] = []): BlocksDoc => ({
  version: 1,
  blocks: [
    block("toc", "toc"),
    block("h", "heading", { text: "Wnioski", level: 2 }),
    block("p", "paragraph", { html: `<p>Teza[fn]${note}[/fn] i <a href="#wnioski">wróć</a></p>` }),
    ...extra,
  ],
});

const NEXT: NextPostSummary = {
  id: "0f0f0f0f-1111-4222-8333-444444444444",
  slug: "drugi",
  editor: "blocks",
  title_pl: "Drugi wpis",
  title_en: "Second post",
  excerpt_pl: "Zajawka drugiego",
  excerpt_en: null,
  cover_image_url: null,
  content_pl: null,
  content_en: null,
  builder_data: null,
  blocks_data: {
    pl: doc("Przypis DRUGIEGO wpisu", [
      block("t", "post-title"),
      block("a", "post-author"),
      block("d", "post-date"),
      block("c", "post-terms", { taxonomy: "categories" }),
      block("b", "breadcrumbs"),
      block("r", "reading-time"),
      block("x", "post-excerpt"),
    ]),
  },
  published_at: "2026-07-01T10:00:00Z",
  parent_page_id: "page-1",
  href: "/blog/drugi",
};

const RELATIONS: PostRelations = {
  readMinutes: 7,
  tags: [],
  categories: [{ slug: "energia", name_pl: "Energia", name_en: "Energy" }],
  author: {
    id: "a1",
    slug: "anna-nowak",
    display_name: "Anna Nowak",
    first_name: null,
    last_name: null,
    avatar_url: null,
    bio_pl: null,
    bio_en: null,
    author_profile: null,
  },
  crumbs: [
    { id: "page-1", slug: "blog", title_pl: "Blog", title_en: "Blog", depth: 0, full_path: "blog" },
  ],
};

class InstantObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "";
  readonly scrollMargin = "";
  readonly thresholds = [0];
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element): void {
    if (target.hasAttribute("aria-hidden"))
      this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this);
  }
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", InstantObserver);
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  h.fetchNextPost.mockReset().mockResolvedValueOnce(NEXT).mockResolvedValue(null);
  h.fetchPostRelations.mockReset().mockResolvedValue(RELATIONS);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openPage() {
  const { container } = renderWithQueryClient(
    <>
      <main data-testid="pierwszy">
        <BlocksRenderer doc={doc("Przypis PIERWSZEGO wpisu")} />
      </main>
      <AutoLoadNextPost
        currentPostId="p1"
        parentPageId="page-1"
        currentPublishedAt="2026-08-01T10:00:00Z"
        lang="pl"
      />
    </>,
  );
  await screen.findByText("Przypis DRUGIEGO wpisu");
  // Obsługa kliknięć podpina się w efekcie, tuż po pokazaniu treści.
  await act(async () => {});
  const second = container.querySelector<HTMLElement>("[data-next-post-id]");
  if (!second) throw new Error("brak doczytanego wpisu");
  return { container, first: screen.getByTestId("pierwszy"), second };
}

describe("dwa dokumenty na stronie", () => {
  it("identyfikatory się nie powtarzają, a wpis główny zachowuje dotychczasowe", async () => {
    const { container, first } = await openPage();
    const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["fn-1", "fnref-1", "footnotes-heading", "wnioski"]) {
      expect(first.querySelector(`#${id}`), id).not.toBeNull();
    }
  });

  it.each([
    ["przypis", "[1]", "Przypis DRUGIEGO wpisu"],
    ["spis treści", "Wnioski", "Wnioski"],
    ["link autora do kotwicy", "wróć", "Wnioski"],
  ])("%s w doczytanym wpisie prowadzi do niego samego", async (_label, name, text) => {
    const { second } = await openPage();
    const address = window.location.href;
    const link = [...second.querySelectorAll("a")].find((a) => a.textContent === name);
    if (!link) throw new Error(`brak linku ${name}`);
    fireEvent.click(link);
    expect(second.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.textContent).toContain(text);
    expect(window.location.href).toBe(address);
  });

  it("dwa widgety z edytorem bloków: przypis drugiego nie skacze do pierwszego", () => {
    renderWithQueryClient(
      <>
        <BlocksRenderer doc={doc("Nota A")} />
        <BlocksRenderer doc={doc("Nota B")} />
      </>,
    );
    const second = screen.getAllByRole("article")[1];
    fireEvent.click(within(second).getByRole("doc-noteref"));
    expect(document.activeElement?.textContent).toContain("Nota B");
  });
});

describe("dane wpisu w doczytanym artykule", () => {
  it("tytuł, autor, data, kategorie, okruszki, czas czytania i zajawka są na stronie", async () => {
    const { second } = await openPage();
    await waitFor(() => expect(second.textContent).toContain("Anna Nowak"));
    const body = second.querySelector(".blocks-content")?.textContent ?? "";
    for (const text of ["Drugi wpis", "2026", "Energia", "Blog", "7", "Zajawka drugiego"]) {
      expect(body, text).toContain(text);
    }
    expect(h.fetchPostRelations).toHaveBeenCalledWith(NEXT.id, "page-1");
  });

  it("awaria odczytu danych wpisu nie zabiera treści", async () => {
    h.fetchPostRelations.mockRejectedValue(new Error("baza"));
    const { second } = await openPage();
    expect(second.textContent).toContain("Zajawka drugiego");
  });

  it("przypisy w starszym wpisie HTML są rozwinięte, a nie widoczne jako [fn]", async () => {
    h.fetchNextPost
      .mockReset()
      .mockResolvedValueOnce({
        ...NEXT,
        editor: "richtext",
        blocks_data: null,
        content_pl: "<p>Treść[fn]Przypis DRUGIEGO wpisu[/fn]</p>",
      })
      .mockResolvedValue(null);
    const { second } = await openPage();
    expect(second.textContent).not.toContain("[fn]");
    fireEvent.click(second.querySelector("a[data-fn]") as HTMLElement);
    expect(document.activeElement?.textContent).toContain("Przypis DRUGIEGO wpisu");
  });
});
