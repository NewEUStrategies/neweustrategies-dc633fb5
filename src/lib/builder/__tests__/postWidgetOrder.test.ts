// Kolejność wpisów na bazie, która naprawdę sortuje: opcja z panelu ma dawać
// to, co obiecuje jej nazwa, a wpisy wskazane przez redakcję zostają w jej
// kolejności także wtedy, gdy baza odda je inaczej.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/builder/memoryDb")).memorySupabase,
}));

import { memoryDb, memoryPosts } from "@/test/builder/memoryDb";
import { sliderPostsQueryOptions } from "@/lib/builder/sliderPostsQuery";
import { ratedListQueryOptions } from "@/lib/builder/ratedListQuery";
import { postListQueryOptions } from "@/lib/builder/postListQuery";
import { RANDOM_POOL_SIZE, randomPostIds } from "@/lib/builder/postSelection";

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const TITLES = ["Cele", "Analiza", "Bilans"];

beforeEach(() => {
  memoryDb.reset();
  memoryDb.tables.posts = memoryPosts(3, (i) => ({ title_pl: TITLES[i - 1] }));
});
afterEach(() => vi.restoreAllMocks());

describe("slider z wpisów", () => {
  it.each([
    ["newest", ["p1", "p2", "p3"]],
    ["oldest", ["p3", "p2", "p1"]],
    ["title", ["p2", "p3", "p1"]],
  ])("sortowanie %s", async (orderBy, expected) => {
    const rows = await client().fetchQuery(
      sliderPostsQueryOptions({ source: "posts", orderBy }, "pl"),
    );
    expect(rows.map((row) => row.id)).toEqual(expected);
  });
});

describe("wpisy wskazane przez redakcję", () => {
  it("lista wpisów: kolejność redakcji, a wybrane inne sortowanie ma pierwszeństwo", async () => {
    const read = (extra: Record<string, string>) =>
      client()
        .fetchQuery(postListQueryOptions({ includeIdsCsv: "p3,p1,p2", ...extra }, "pl", "list"))
        .then((rows) => rows.map((row) => row.id));
    expect(await read({})).toEqual(["p3", "p1", "p2"]);
    expect(await read({ orderBy: "title", orderDir: "asc" })).toEqual(["p2", "p3", "p1"]);
  });

  it("lista z ocenami: kolejność redakcji razem z liczbą i pominięciem", async () => {
    const rows = await client().fetchQuery(
      ratedListQueryOptions(
        { source: "dynamic", postIdsFilter: "p3,p1,p2", numberOfPosts: 2, postOffset: 1 },
        "pl",
      ),
    );
    expect(rows.map((row) => row.title)).toEqual(["Cele", "Analiza"]);
  });
});

describe("losowanie z dużego archiwum", () => {
  const page = (from: number) =>
    Array.from({ length: RANDOM_POOL_SIZE }, (_, i) => ({ id: `id-${from + i}` }));

  it("pyta najwyżej dwa razy i losuje z losowego wycinka", async () => {
    const readPage = vi.fn(async (fromId: string | null) => ({
      data: fromId ? page(5000) : page(0),
      error: null,
    }));
    const ids = await randomPostIds(readPage, 5);
    expect(readPage).toHaveBeenCalledTimes(2);
    expect(new Set(ids).size).toBe(5);
    expect(ids.every((id) => Number(id.slice(3)) >= 5000)).toBe(true);
  });

  it("krótki wycinek z końca archiwum dopełnia początkiem", async () => {
    const readPage = async (fromId: string | null) => ({
      data: fromId ? [{ id: "id-9999" }] : page(0),
      error: null,
    });
    expect(await randomPostIds(readPage, 4)).toHaveLength(4);
  });
});
