// BRAMKA ŚWIEŻEGO WIDGETU: widget wstawiony z domyślną treścią (albo z samymi
// pustymi polami) nie publikuje czytelnikowi instrukcji dla redaktora ani
// martwego linku. Nowy typ widgetu wchodzi tu sam, z rejestru.
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/test/i18nReal";
import "@/lib/i18n-builder";
import type { WidgetContent, WidgetType } from "@/lib/builder/types";
import { WIDGETS, makeWidget } from "@/lib/builder/registry";
import { installWidgetGateFetch, WidgetGateRouter } from "@/test/widgetGateEnvironment";

installWidgetGateFetch();

vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const stub = supabaseFromStub();
  const channel: Record<string, unknown> = {};
  channel.on = () => channel;
  channel.subscribe = () => channel;
  return {
    supabase: {
      from: stub.from,
      rpc: async () => ({ data: [], error: null }),
      channel: () => channel,
      removeChannel: async () => "ok",
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        getUser: async () => ({ data: { user: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  };
});

vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

import { WidgetView } from "@/components/builder/organisms/WidgetView";

/** Zwroty, które mają sens tylko dla kogoś z dostępem do panelu. */
const EDITOR_TEXT =
  /(panelu (widgetu|admina|administracyjnym)|ustawieniach widgetu|Skonfiguruj|Admin\s*[→>]|widget (panel|settings)|in the (admin )?panel|Configure the|brak obrazka)/i;

/** Te same pola, ale wyczyszczone - tak wygląda widget opróżniony w panelu. */
function emptied(content: WidgetContent): WidgetContent {
  return Object.fromEntries(
    Object.entries(content).map(([key, value]) => [
      key,
      typeof value === "string" && /_(pl|en)$|^(href|src|slug|clubSlug|slotId)$/.test(key)
        ? ""
        : value,
    ]),
  );
}

async function publicProblems(
  type: WidgetType,
  lang: "pl" | "en",
  empty: boolean,
): Promise<string[]> {
  const node = makeWidget(type);
  if (empty) node.content = emptied(node.content);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(
    <QueryClientProvider client={client}>
      <WidgetGateRouter>
        <WidgetView node={node} lang={lang} device="desktop" />
      </WidgetGateRouter>
    </QueryClientProvider>,
  );
  // Dopiero po odpowiedzi bazy widać stan „pusto", w którym siedziały podpowiedzi.
  // `waitFor`, nie `act`: karuzela z autoodtwarzaniem ciągle planuje kolejną
  // klatkę i na obciążonej maszynie `act` nigdy by się nie skończył.
  await waitFor(() => expect(client.isFetching()).toBe(0));
  const problems: string[] = [];
  const copy = container.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("style, script").forEach((el) => el.remove());
  if (container.querySelector("[data-canvas-hint]")) problems.push("podpowiedź kanwy");
  const text = EDITOR_TEXT.exec(copy.textContent ?? "");
  if (text) problems.push(`instrukcja dla redaktora: "${text[0]}"`);
  for (const link of container.querySelectorAll("a")) {
    if (link.getAttribute("href") === "#") problems.push(`martwy link "${link.textContent}"`);
    const named =
      link.textContent?.trim() ||
      link.getAttribute("aria-label") ||
      link.getAttribute("title") ||
      link.getAttribute("aria-hidden") ||
      link.querySelector("img[alt]:not([alt='']), svg[aria-label], svg title");
    if (!named) problems.push(`link bez nazwy: ${link.outerHTML.slice(0, 120)}`);
  }
  cleanup();
  client.clear();
  return problems;
}

afterEach(cleanup);

describe("świeży widget na stronie publicznej", () => {
  for (const { type } of WIDGETS) {
    it(`${type}: bez instrukcji dla redaktora i martwych linków`, async () => {
      for (const lang of ["pl", "en"] as const) {
        expect(await publicProblems(type, lang, false), `treść domyślna, ${lang}`).toEqual([]);
        expect(await publicProblems(type, lang, true), `puste pola, ${lang}`).toEqual([]);
      }
    });
  }
});
