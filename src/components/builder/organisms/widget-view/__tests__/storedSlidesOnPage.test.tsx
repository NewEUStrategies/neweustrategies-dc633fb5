// Slajdy ułożone w panelu idą na stronę tą samą drogą co slajdy z wpisów:
// powiązany wpis podaje obraz, tytuł i link, a sekcja „Wyświetlanie” działa.
// Osobne mapowanie w rendererze gubiło jedno i drugie.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { WidgetContent } from "@/lib/builder/types";

vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/builder/memoryDb")).memorySupabase,
}));
vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);

import "@/test/i18nReal";
import { WidgetView } from "@/components/builder/organisms/WidgetView";
import { SLIDER_VARIANT_VALUES } from "@/lib/builder/sliderOptions";
import { memoryDb, memoryPosts } from "@/test/builder/memoryDb";
import { WidgetGateRouter } from "@/test/widgetGateEnvironment";

const OWN = {
  image: "https://example.org/wlasny.jpg",
  title_pl: "Własny tytuł",
  subtitle_pl: "Własny opis",
  category_pl: "RAPORTY",
  author: "Anna Nowak",
  href: "/raport",
};

function renderSlider(content: WidgetContent) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WidgetGateRouter>
        <WidgetView
          node={{ id: "w1", kind: "widget", type: "slider", content }}
          lang="pl"
          device="desktop"
          editable={false}
        />
      </WidgetGateRouter>
    </QueryClientProvider>,
  ).container;
}

beforeEach(() => {
  // happy-dom nie pobiera obrazów i od razu zgłasza je jako uszkodzone, a wtedy
  // slider podstawia obraz zastępczy.
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(false);
  memoryDb.reset();
  // Powiązany wpis przychodzi z bazy funkcją, razem z autorem.
  memoryDb.rpc.get_post_refs = memoryPosts(2).slice(1);
});

describe.each(SLIDER_VARIANT_VALUES.map((v) => [v] as const))("wariant %s", (variant) => {
  it("slajd z samym powiązanym wpisem ma jego tytuł, obraz i link", async () => {
    const root = renderSlider({ variant, items: [{ postId: "p2" }] });
    await waitFor(() => expect(root.textContent).toContain("Wpis 2"));
    expect(root.innerHTML).toContain("https://example.org/2.jpg");
    // Dwa warianty prowadzą do wpisu kliknięciem w cały slajd, bez `<a>`.
    expect(root.querySelector('a[href="/post/wpis-2"], .cursor-pointer')).not.toBeNull();
  });

  it("wyłączone tytuł, opis i autor znikają także z własnych slajdów", async () => {
    const shown = renderSlider({ variant, items: [OWN] });
    await waitFor(() => expect(shown.textContent).toContain("Własny tytuł"));
    const hidden = renderSlider({
      variant,
      items: [OWN],
      showTitle: false,
      showExcerpt: false,
      authorDisplay: "none",
    });
    await waitFor(() => expect(hidden.querySelector(".eh-slider")).not.toBeNull());
    expect(hidden.textContent).not.toMatch(/Własny tytuł|Własny opis|Anna Nowak/);
  });
});
