// Panel listy i karuzeli wpisów. Same ustawienia sprawdzają bramki schematów;
// tutaj jest to, co wymaga danych: licznik, miniatury i sekcja autora.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { WidgetContent } from "@/lib/builder/types";

vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/builder/memoryDb")).memorySupabase,
}));
vi.mock("@/components/admin/editor-panel/panelSections", async () =>
  (await import("@/test/editorPanel")).openPanelSectionsStub(),
);
vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);
// Wysyłka obrazu wymaga najemcy i serwera; liczy się adres, który oddaje slot.
vi.mock("../ImageSlot", () => ({
  ImageSlot: ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value: string;
    onChange: (url: string) => void;
  }) => <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />,
}));

import "@/test/i18nReal";
import { renderWidgetEditor } from "@/test/builder/editorHost";
import { memoryDb, memoryPosts } from "@/test/builder/memoryDb";
import { enterNumber } from "@/test/numberField";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { WidgetGateRouter } from "@/test/widgetGateEnvironment";
import { PostListView } from "@/components/builder/organisms/widget-view/PostListView";
import { PostListEditor } from "../PostListEditor";

const mount = (
  c: WidgetContent,
  widgetType: "post-list" | "carousel" = "post-list",
  lang: "pl" | "en" = "pl",
) => renderWidgetEditor((props) => <PostListEditor {...props} widgetType={widgetType} />, c, lang);

const section = (id: string) => document.querySelector<HTMLElement>(`[data-panel-section="${id}"]`);
const matches = (count: number) => screen.findByText(new RegExp(`Pasujących wpisów: ${count}\\b`));

beforeEach(() => {
  memoryDb.reset();
  memoryDb.tables = {
    posts: memoryPosts(30, (i) => ({
      author_id: i % 2 ? "a1" : null,
      post_format: i <= 3 ? "video" : "standard",
    })),
    profiles_public: [{ id: "a1", display_name: "Anna", slug: "anna", avatar_url: null }],
    categories: [{ id: "c1", slug: "energia", name_pl: "Energia" }],
    tags: [{ id: "t1", slug: "raport", name: "Raport" }],
    post_categories: ["p4", "p7", "p9"].map((post_id) => ({ post_id, category_id: "c1" })),
    post_tags: ["p7", "p9", "p12"].map((post_id) => ({ post_id, tag_id: "t1" })),
  };
  memoryDb.rpc.popular_post_ids = ["p9", "p2", "p5"].map((post_id) => ({ post_id }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("licznik pasujących wpisów", () => {
  it.each<[string, WidgetContent, number]>([
    ["bez filtrów", {}, 30],
    ["kategoria", { categoriesCsv: "energia" }, 3],
    ["kategoria i tag naraz", { categoriesCsv: "energia", tagsCsv: "raport" }, 2],
    ["bez kategorii", { excludeCategoriesCsv: "energia" }, 27],
    ["format", { postFormat: "video" }, 3],
    ["autor", { authorId: "a1" }, 15],
    ["bez wybranych wpisów", { excludeIdsCsv: "p1, p2" }, 28],
    ["tylko wybrane wpisy", { includeIdsCsv: "p8,p3" }, 2],
    // Kategorii już nie ma: licznik nie może wrócić do liczby wszystkich wpisów.
    ["skasowana kategoria", { categoriesCsv: "nieistniejaca" }, 0],
  ])("%s", async (_name, content, count) => {
    mount(content);
    expect(await matches(count)).toBeInTheDocument();
  });

  it("daty obejmują cały dzień końcowy i zapisują się osobno", async () => {
    mount({ dateFrom: "2026-01-01", dateTo: "2026-01-31" });
    await waitFor(() => expect(memoryDb.calls.length).toBeGreaterThan(0));
    const ops = memoryDb.calls.find((call) => call.table === "posts")?.ops ?? [];
    expect(ops).toContainEqual(["gte", "published_at", "2026-01-01T00:00:00Z"]);
    expect(ops).toContainEqual(["lte", "published_at", "2026-01-31T23:59:59Z"]);
  });

  it("awaria bazy: komunikat i ponowienie zamiast „0 wpisów”", async () => {
    memoryDb.failing.add("posts");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mount({});
    await screen.findByText(/Nie udało się policzyć/);
    await screen.findByText(/Nie udało się wczytać wpisów/);
    const alerts = screen.getAllByRole("alert");
    expect(document.body.textContent).not.toMatch(/Pasujących wpisów: 0|Brak wpisów/);

    memoryDb.failing.clear();
    for (const alert of alerts) fireEvent.click(within(alert).getByRole("button"));
    expect(await matches(30)).toBeInTheDocument();
    expect(await screen.findByLabelText("Wpis 1")).toBeInTheDocument();
  });
});

describe("własne miniatury", () => {
  const thumbnails = () =>
    Array.from(section("content.postList.thumbnails")?.querySelectorAll("input") ?? [], (input) =>
      input.getAttribute("aria-label"),
    );

  it.each<[string, WidgetContent, string[]]>([
    ["kategoria", { categoriesCsv: "energia" }, ["Wpis 4", "Wpis 7", "Wpis 9"]],
    ["popularne", { orderBy: "popular", limit: 2 }, ["Wpis 9", "Wpis 2"]],
    ["wybrane", { includeIdsCsv: "p8,p3,p5" }, ["Wpis 8", "Wpis 3", "Wpis 5"]],
  ])("%s: panel wymienia te same wpisy, które pokazuje strona", async (_name, c, expected) => {
    mount(c);
    await waitFor(() => expect(thumbnails()).toEqual(expected));
    cleanup();

    renderWithQueryClient(
      <WidgetGateRouter>
        <PostListView c={c} lang="pl" />
      </WidgetGateRouter>,
    );
    await waitFor(() =>
      expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual(
        expected,
      ),
    );
  });

  it("obraz zapisuje się przy identyfikatorze wpisu i zostawia pozostałe", async () => {
    const { last } = mount({ includeIdsCsv: "p8,p3", thumbnailOverrides: { p8: "/a.jpg" } });
    fireEvent.change(await screen.findByLabelText("Wpis 3"), { target: { value: "/b.jpg" } });
    expect(last("thumbnailOverrides")).toEqual({ p8: "/a.jpg", p3: "/b.jpg" });
    fireEvent.change(screen.getByLabelText("Wpis 8"), { target: { value: "" } });
    expect(last("thumbnailOverrides")).toEqual({ p3: "/b.jpg" });
  });

  it("wysyłka zakończona po innej zmianie nie cofa tej zmiany", async () => {
    const current: WidgetContent = { thumbnailOverrides: { p1: "/dopisana.jpg" } };
    renderWithQueryClient(
      <PostListEditor
        c={{ includeIdsCsv: "p8" }}
        lang="pl"
        widgetType="post-list"
        setContent={() => {}}
        updateContent={(change) => change(current)}
      />,
    );
    fireEvent.change(await screen.findByLabelText("Wpis 8"), { target: { value: "/b.jpg" } });
    expect(current.thumbnailOverrides).toEqual({ p1: "/dopisana.jpg", p8: "/b.jpg" });
  });

  it("lista bez obrazów nie proponuje miniatur", async () => {
    mount({ showCover: "0" });
    await matches(30);
    expect(section("content.postList.thumbnails")).toBeNull();
    cleanup();
    mount({ variant: "ranked" });
    await matches(30);
    expect(section("content.postList.thumbnails")).toBeNull();
  });
});

describe("ustawienia zależne od wariantu", () => {
  it("sekcja autora jest tylko tam, gdzie wariant pisze autora", async () => {
    mount({ variant: "ranked" });
    expect(section("content.author")).not.toBeNull();
    cleanup();
    mount({ variant: "numbered" });
    expect(section("content.author")).toBeNull();
    expect(section("style.author")).toBeNull();
  });

  it("krycie numeru: procenty w panelu, ułamek w zapisie, puste = z motywu", () => {
    const { last } = mount({ variant: "numbered", indexOpacity: 0.18 });
    const opacity = screen.getByLabelText("Krycie (%)");
    expect(opacity).toHaveValue("18");
    enterNumber(opacity, "0");
    expect(last("indexOpacity")).toBe(0);
    enterNumber(opacity, "100");
    expect(last("indexOpacity")).toBe(1);
    enterNumber(opacity, "");
    expect(last("indexOpacity")).toBeNull();
    expect(opacity).toHaveValue("");
    expect(opacity).toHaveAttribute("placeholder", "z motywu");
  });

  it("karuzela nie proponuje numeracji ani liczby kolumn", () => {
    mount({ variant: "card" }, "carousel");
    expect(screen.queryByLabelText("Liczba kolumn")).toBeNull();
    expect(screen.queryByLabelText("Krycie (%)")).toBeNull();
    expect(screen.queryByLabelText("Przewijanie w bok na telefonie")).toBeNull();
  });
});

describe("losowa kolejność", () => {
  it("losuje z całej puli, nie z najnowszych", async () => {
    const { QueryClient } = await import("@tanstack/react-query");
    const { postListQueryOptions } = await import("@/lib/builder/postListQuery");
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    const rows = await new QueryClient().fetchQuery(
      postListQueryOptions({ orderBy: "random", limit: 2 }, "pl", "list"),
    );
    // Pula idzie rosnąco po identyfikatorze, więc jej koniec to „p9”.
    expect(rows.map((row) => row.id)).toEqual(["p9", "p1"]);
  });
});
