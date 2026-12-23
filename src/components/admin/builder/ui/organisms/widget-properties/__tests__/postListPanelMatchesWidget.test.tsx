// Panel listy wpisów mówi dokładnie to, co pokazuje widget: licznik i podgląd
// idą przez zapytanie widgetu, a awaria bazy nie udaje „zero wpisów”.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { WidgetContent } from "@/lib/builder/types";

vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/builder/memoryDb")).memorySupabase,
}));
vi.mock("@/components/admin/editor-panel/panelSections", async () =>
  (await import("@/test/editorPanel")).openPanelSectionsStub(),
);

import "@/test/i18nReal";
import { memoryDb, memoryPosts } from "@/test/builder/memoryDb";
import { PostListView } from "@/components/builder/organisms/widget-view/PostListView";
import { WidgetGateRouter } from "@/test/widgetGateEnvironment";
import { PostListEditor } from "../PostListEditor";

function renderBoth(c: WidgetContent) {
  return renderWithQueryClient(
    <WidgetGateRouter>
      <div data-testid="widget">
        <PostListView c={c} lang="pl" />
      </div>
      <div data-testid="panel">
        <PostListEditor c={{ ...c, variant: "ranked" }} lang="pl" setContent={() => undefined} />
      </div>
    </WidgetGateRouter>,
  );
}

const openPreview = () => fireEvent.click(screen.getByRole("button", { name: /Podgląd rankingu/ }));

const numbers = (id: string): string[] => {
  const root = screen.getByTestId(id);
  const nodes = root.querySelectorAll(id === "panel" ? ".line-clamp-2" : "h3");
  return Array.from(nodes, (el) => /Wpis \d+/.exec(el.textContent ?? "")?.[0] ?? "").filter(
    Boolean,
  );
};

beforeEach(() => {
  memoryDb.reset();
  memoryDb.tables = {
    posts: memoryPosts(30, (i) => ({ author_id: i % 2 ? "a1" : null })),
    profiles_public: [{ id: "a1", display_name: "Anna", slug: "anna", avatar_url: null }],
    categories: [{ id: "c1", slug: "energia", name_pl: "Energia" }],
    post_categories: [
      { post_id: "p4", category_id: "c1" },
      { post_id: "p7", category_id: "c1" },
    ],
  };
  memoryDb.rpc.popular_post_ids = ["p9", "p2", "p5"].map((post_id) => ({ post_id }));
});

describe("panel listy wpisów a widget", () => {
  it.each<[string, WidgetContent, number, string[] | null]>([
    ["kategoria", { categoriesCsv: "energia" }, 2, ["Wpis 4", "Wpis 7"]],
    ["popularne", { orderBy: "popular", limit: 2 }, 30, ["Wpis 9", "Wpis 2"]],
    ["wybrane", { includeIdsCsv: "p8,p3,p5" }, 3, ["Wpis 8", "Wpis 3", "Wpis 5"]],
    ["losowe", { orderBy: "random", limit: 4 }, 30, null],
  ])("%s: te same wpisy i zgodny licznik", async (_name, content, count, expected) => {
    // Ten sam wariant po obu stronach, żeby klucz zapytania był wspólny.
    renderBoth({ ...content, variant: "ranked" });
    openPreview();
    await screen.findByText(new RegExp(`Pasujących wpisów: ${count} `));
    await waitFor(() => expect(numbers("widget").length).toBeGreaterThan(0));
    expect(numbers("panel")).toEqual(numbers("widget"));
    if (expected) expect(numbers("panel")).toEqual(expected);
  });

  it("awaria bazy: komunikat i ponowienie, a nie „0 wpisów”", async () => {
    memoryDb.failing.add("posts");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    renderBoth({ variant: "ranked" });
    openPreview();
    await screen.findByText(/Nie udało się policzyć/);
    await screen.findByText(/Nie udało się wczytać wpisów/);
    expect(screen.getByTestId("panel").textContent).not.toMatch(/Pasujących wpisów: 0|Brak wpisów/);

    memoryDb.failing.clear();
    for (const retry of screen.getAllByRole("button", { name: "Spróbuj ponownie" }))
      fireEvent.click(retry);
    await screen.findByText(/Pasujących wpisów: 30 /);
    await waitFor(() => expect(numbers("panel")).toHaveLength(6));
  });
});

describe("losowa kolejność", () => {
  it("losuje z całej puli, nie z najnowszych", async () => {
    const { postListQueryOptions } = await import("@/lib/builder/postListQuery");
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    const rows = await new QueryClient().fetchQuery(
      postListQueryOptions({ orderBy: "random", limit: 2 }, "pl", "list"),
    );
    // Pula idzie rosnąco po identyfikatorze, więc jej koniec to „p9”.
    expect(rows.map((row) => row.id)).toEqual(["p9", "p1"]);
    vi.restoreAllMocks();
  });
});
