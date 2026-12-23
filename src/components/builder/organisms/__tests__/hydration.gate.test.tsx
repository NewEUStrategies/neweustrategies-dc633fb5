// Bramka: pierwszy rysunek w przeglądarce jest taki jak HTML z serwera.
//
// Gdy się różni, React wyrzuca gotowy fragment strony i rysuje go od nowa:
// czytelnik widzi mignięcie, a największy obraz wczytuje się drugi raz. Test
// przechodzi po całych rejestrach, więc obejmie też nowe widgety i bloki.
import { act } from "react";
import type { ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { prerender } from "react-dom/static";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { BlocksRenderer } from "@/components/blocks/BlocksRenderer";
import { BLOCK_SPECS, IMPLEMENTED_BLOCKS } from "@/lib/blocks/registry";
import { WIDGETS } from "@/lib/builder/registry";
import type { WidgetType } from "@/lib/builder/types";
import { geoAssetQueryOptions } from "@/lib/charts/geoQuery";
import type { MapRegion } from "@/lib/charts/types";
import { installWidgetGateFetch, WidgetGateRouter } from "@/test/widgetGateEnvironment";

installWidgetGateFetch();
vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);
vi.mock("@/integrations/supabase/client", () => {
  const empty = { data: [], error: null, count: 0 };
  const query: unknown = new Proxy(
    {},
    {
      get: (_target, method: string) =>
        method === "then"
          ? (resolve: (value: unknown) => unknown) => resolve(empty)
          : method === "single" || method === "maybeSingle"
            ? async () => ({ data: null, error: null })
            : () => query,
    },
  );
  return {
    supabase: {
      from: () => query,
      rpc: async () => empty,
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  };
});
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

import { WidgetView } from "../WidgetView";

const inPage = (client: QueryClient, content: ReactElement) => (
  <QueryClientProvider client={client}>
    <WidgetGateRouter>{content}</WidgetGateRouter>
  </QueryClientProvider>
);

/** Niezgodności zgłoszone przez Reacta przy przejmowaniu HTML-a z serwera. */
async function mismatches(content: ReactElement, browser = new QueryClient()): Promise<string[]> {
  const host = document.createElement("div");
  const { prelude } = await prerender(inPage(new QueryClient(), content));
  host.innerHTML = await new Response(prelude).text();
  document.body.append(host);
  const found: string[] = [];
  const root = await act(async () =>
    hydrateRoot(host, inPage(browser, content), {
      onRecoverableError: (error) => found.push(String(error).slice(0, 160)),
    }),
  );
  await act(async () => root.unmount());
  host.remove();
  browser.clear();
  return found;
}

const widget = (type: WidgetType) => (
  <WidgetView
    node={{
      id: "w1",
      kind: "widget",
      type,
      content: { ...WIDGETS.find((def) => def.type === type)?.defaults() },
    }}
    lang="pl"
    device="desktop"
  />
);

describe("przejmowanie strony przez przeglądarkę", () => {
  it.each(WIDGETS.map((def) => def.type))("widget %s", async (type) => {
    expect(await mismatches(widget(type))).toEqual([]);
  });

  it.each([...IMPLEMENTED_BLOCKS])("blok %s", async (type) => {
    const block = { ...BLOCK_SPECS[type].create(), id: "b1" };
    expect(await mismatches(<BlocksRenderer doc={{ version: 1, blocks: [block] }} />)).toEqual([]);
  });

  // Inna mapa na stronie zdążyła już pobrać kontury, a serwer ich nie ma.
  it.each<[WidgetType, MapRegion]>([
    ["feature-corridor-map", "europe"],
    ["data-map", "europe"],
    ["data-map", "world"],
  ])("%s po innej mapie (%s)", async (type, region) => {
    const browser = new QueryClient();
    await browser.fetchQuery(geoAssetQueryOptions(region));
    expect(await mismatches(widget(type), browser)).toEqual([]);
  });
});
