// Każdy wariant listy i karuzeli wpisów wygląda inaczej, a każde pole, które
// panel przy nim pokazuje, coś w nim zmienia. Bramka czyta mapę
// `postListVariants`, więc nowy wariant bez własnego wyglądu nie przejdzie.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { WidgetContent } from "@/lib/builder/types";

vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/builder/memoryDb")).memorySupabase,
}));

import "@/test/i18nReal";
import { memoryDb, memoryPosts } from "@/test/builder/memoryDb";
import { PostListView } from "@/components/builder/organisms/widget-view/PostListView";
import { PostListEditor } from "@/components/admin/builder/ui/organisms/widget-properties/PostListEditor";
import {
  POST_LIST_VARIANTS,
  postListVariantUses,
  postListVariants,
  type PostListField,
  type PostListVariant,
  type PostListWidgetType,
} from "@/lib/builder/postListVariants";
import { postListInput } from "@/lib/builder/postListQuery";
import { WidgetGateRouter } from "@/test/widgetGateEnvironment";

const WIDGETS: readonly PostListWidgetType[] = ["post-list", "carousel"];

async function html(widget: PostListWidgetType, c: WidgetContent): Promise<string> {
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <WidgetGateRouter>
        <PostListView c={{ limit: 3, ...c }} lang="pl" carousel={widget === "carousel"} />
      </WidgetGateRouter>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(view.container.querySelector("a[href]")).not.toBeNull());
  const out = view.container.innerHTML;
  cleanup();
  return out;
}

beforeEach(() => {
  memoryDb.reset();
  memoryDb.tables.posts = memoryPosts(4);
});
afterEach(cleanup);

/** Dwie różne wartości ustawienia - pole działa, gdy zmieniają wynik. */
const PROBES: Record<PostListField, [WidgetContent, WidgetContent]> = {
  columns: [{ columns: 2 }, { columns: 3 }],
  mobileScroll: [{ mobileHorizontalScroll: false }, { mobileHorizontalScroll: true }],
  imageAspect: [{ imageAspect: "4/3" }, { imageAspect: "1/1" }],
  cover: [{ showCover: "1" }, { showCover: "0" }],
  excerpt: [{ showExcerpt: "1" }, { showExcerpt: "0" }],
  numbering: [{ indexSizePx: 40 }, { indexSizePx: 90 }],
};

describe.each(WIDGETS)("%s", (widget) => {
  it("dwa oferowane warianty nigdy nie wyglądają tak samo", async () => {
    const seen = new Map<string, PostListVariant>();
    for (const variant of postListVariants(widget)) {
      const out = await html(widget, { variant });
      expect(seen.get(out), `${variant} wygląda jak ${seen.get(out)}`).toBeUndefined();
      seen.set(out, variant);
    }
  });

  it.each(postListVariants(widget).map((v) => [v] as const))(
    "%s: panel pokazuje tylko pola, które działają",
    async (variant) => {
      // Zajawkę nakładki widać na wpisie bez okładki.
      memoryDb.tables.posts = memoryPosts(4, (i) => (i === 2 ? { cover_image_url: null } : {}));
      for (const field of Object.keys(PROBES) as PostListField[]) {
        const [a, b] = PROBES[field];
        const works =
          (await html(widget, { variant, ...a })) !== (await html(widget, { variant, ...b }));
        expect(postListVariantUses(widget, variant, field), field).toBe(works);
      }
    },
  );
});

describe("stare karuzele z wariantem listy", () => {
  it.each(POST_LIST_VARIANTS.filter((v) => !postListVariants("carousel").includes(v)))(
    "%s rysuje się dalej jako karty, a panel nie zostawia pustego wyboru",
    async (variant) => {
      expect(await html("carousel", { variant })).toBe(await html("carousel", { variant: "card" }));
      expect(postListInput({ variant }, "pl", "carousel").variant).toBe("card");
      render(
        <QueryClientProvider client={new QueryClient()}>
          <PostListEditor
            c={{ variant }}
            lang="pl"
            widgetType="carousel"
            setContent={() => undefined}
          />
        </QueryClientProvider>,
      );
      expect(screen.getByText("Karty (grid)")).toBeInTheDocument();
      expect(screen.queryByText("Kolumny")).toBeNull();
      expect(screen.queryByText(/Numeracja/)).toBeNull();
    },
  );
});

describe("wyczyszczone pola liczbowe", () => {
  it.each([[null], [""], [undefined]])("%s znaczy wartość domyślną, nie zero", async (empty) => {
    memoryDb.tables.posts = memoryPosts(9);
    const cleared = { limit: empty, columns: empty, indexSizePx: empty, indexOpacity: empty };
    for (const variant of ["card", "ranked", "numbered"])
      expect(await html("post-list", { ...cleared, variant } as WidgetContent)).toBe(
        await html("post-list", { variant, limit: 6 }),
      );
  });

  it("liczba zapisana jako tekst działa tak, jak pokazuje ją panel", async () => {
    memoryDb.tables.posts = memoryPosts(9);
    expect(await html("post-list", { limit: "4", columns: "2" })).toBe(
      await html("post-list", { limit: 4, columns: 2 }),
    );
  });
});
