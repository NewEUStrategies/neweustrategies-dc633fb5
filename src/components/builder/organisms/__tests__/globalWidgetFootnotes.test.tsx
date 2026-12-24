// Przypisy globalnego widgetu (rekord z bazy zastępuje migawkę po montażu):
// znacznik ma działać z klawiatury i na dotyk tak samo jak przypis treści.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { WidgetNode } from "@/lib/builder/types";

const h = vi.hoisted(() => ({ live: {} as Record<string, unknown> }));

vi.mock("@/integrations/supabase/client", () => {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is"]) b[m] = () => b;
  b.maybeSingle = async () => ({ data: { data: h.live }, error: null });
  return { supabase: { from: () => b } };
});
vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);

import { ChromeWidgetView } from "../ChromeWidgetView";

afterEach(cleanup);

describe("przypisy globalnego widgetu", () => {
  it.each([
    ["text", { html_pl: "Ramka[fn]Nota ramki[/fn]" }],
    ["tabs", { tabs: [{ label_pl: "Dane", html_pl: "Ramka[fn]Nota ramki[/fn]" }] }],
  ] as const)(
    "%s: fokus otwiera dymek z notą, a kliknięcie nie przenosi",
    async (type, content) => {
      h.live = { type, content };
      const node: WidgetNode = {
        id: "g1",
        kind: "widget",
        type,
        globalId: `shared-${type}`,
        content: {},
      };
      render(
        <QueryClientProvider client={new QueryClient()}>
          <ChromeWidgetView node={node} lang="pl" device="desktop" />
        </QueryClientProvider>,
      );

      const marker = await screen.findByText("[1]");
      await vi.waitFor(() => {
        fireEvent.focusIn(marker);
        expect(screen.getByRole("tooltip")).toHaveTextContent("[1]Nota ramki");
      });
      // `false` = domyślne działanie (skok do `#…`) zatrzymane.
      expect(fireEvent.click(marker)).toBe(false);
    },
  );
});
