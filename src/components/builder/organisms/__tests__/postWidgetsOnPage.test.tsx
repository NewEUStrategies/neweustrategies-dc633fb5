// Widgety z wpisami NA STRONIE, przez prawdziwy renderer, kanwę i zapytania.
//
// Co pilnujemy:
//  * „Nie powtarzaj wpisów” dotyczy wpisów INNYCH, wcześniejszych widgetów.
//    Lista nie może chować sama siebie przy zmianie języka, przejściu na inną
//    stronę w tym samym rendererze ani po odświeżeniu danych,
//  * kanwa kreatora (osobny renderer na sekcję) pokazuje to samo co strona,
//  * slider i lista z ocenami też zgłaszają pokazane wpisy,
//  * wpis w koszu nie pokazuje się w żadnym widgecie z wpisami, także
//    zalogowanej redakcji, której baza oddaje więcej niż gościowi.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import type { BuilderDocument, WidgetContent, WidgetType } from "@/lib/builder/types";

vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/builder/memoryDb")).memorySupabase,
}));
vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);

import "@/test/i18nReal";
import { BuilderRenderer } from "@/components/builder/organisms/BuilderRenderer";
import { canvasHandlers, column, section, wgt } from "@/test/builder/canvasHarness";
import { VisualCanvas } from "@/components/admin/builder/ui/organisms/builder/VisualCanvas";
import { memoryDb, memoryPosts } from "@/test/builder/memoryDb";
import { WidgetGateRouter } from "@/test/widgetGateEnvironment";

const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });

type Entry = [id: string, type: WidgetType, content: WidgetContent];

/** Dokument: jeden widget na sekcję. */
const page = (...entries: Entry[]): BuilderDocument => ({
  version: 1,
  sections: entries.map(([id, type, content]) =>
    section(`s-${id}`, [column(`c-${id}`, [{ ...wgt(id, type), content }])]),
  ),
});

const inPage = (client: QueryClient, ui: ReactElement) => (
  <QueryClientProvider client={client}>
    <WidgetGateRouter>{ui}</WidgetGateRouter>
  </QueryClientProvider>
);

/** Numery wpisów widoczne w widgecie, w kolejności, bez kopii pętli paska. */
function shown(root: ParentNode, id: string): number[] {
  const widget = root.querySelector(`[data-w-id="${id}"]`);
  const text = Array.from(widget?.querySelectorAll("h3, a, li") ?? [])
    .map((el) => el.textContent ?? "")
    .join(" ");
  return Array.from(
    new Set(Array.from(text.matchAll(/(?:Wpis|Post) (\d+)/g), (m) => Number(m[1]))),
  );
}

const LIST: WidgetContent = { limit: 3, uniqueOnPage: true };

beforeEach(() => {
  memoryDb.reset();
  memoryDb.tables.posts = memoryPosts(12);
});
afterEach(cleanup);

describe("„Nie powtarzaj wpisów” nie chowa wpisów samego widgetu", () => {
  it.each<[WidgetType, WidgetContent]>([
    ["post-list", LIST],
    ["carousel", LIST],
    ["news-ticker", { ...LIST, direction: "horizontal" }],
    ["trending-now", LIST],
  ])("%s: zmiana języka i odświeżenie danych zostawiają te same wpisy", async (type, content) => {
    memoryDb.tables.posts = memoryPosts(4);
    const client = newClient();
    const doc = page(["w1", type, content]);
    const view = render(inPage(client, <BuilderRenderer doc={doc} lang="pl" device="desktop" />));
    await waitFor(() => expect(shown(view.container, "w1")).toEqual([1, 2, 3]));

    view.rerender(inPage(client, <BuilderRenderer doc={doc} lang="en" device="desktop" />));
    await waitFor(() => expect(view.container.textContent).toContain("Post 1"));
    expect(shown(view.container, "w1")).toEqual([1, 2, 3]);

    memoryDb.tables.posts[0].title_en = "Post 1 po korekcie";
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(view.container.textContent).toContain("po korekcie"));
    expect(shown(view.container, "w1")).toEqual([1, 2, 3]);
  });

  it("przejście na inną stronę w tym samym rendererze zaczyna liczenie od nowa", async () => {
    const client = newClient();
    const at = (doc: BuilderDocument) =>
      inPage(client, <BuilderRenderer doc={doc} lang="pl" device="desktop" />);
    const view = render(at(page(["a", "post-list", LIST])));
    await waitFor(() => expect(shown(view.container, "a")).toEqual([1, 2, 3]));
    view.rerender(at(page(["b", "post-list", LIST])));
    await waitFor(() => expect(shown(view.container, "b")).toEqual([1, 2, 3]));
  });
});

describe("kanwa i strona liczą powtórki tak samo", () => {
  const doc = page(
    ["slider", "slider", { source: "posts", limit: 2, variant: "multi-card" }],
    ["lista", "post-list", LIST],
    ["oceny", "rated-list", { source: "dynamic", numberOfPosts: 7 }],
    ["pasek", "trending-now", LIST],
  );
  const canvas = (
    <VisualCanvas
      doc={doc}
      lang="pl"
      device="desktop"
      selection={{ kind: null, id: null }}
      firstLabel="pierwsza"
      lastLabel="ostatnia"
      {...canvasHandlers()}
    />
  );
  it.each([
    ["strona", <BuilderRenderer key="p" doc={doc} lang="pl" device="desktop" />],
    ["kanwa", canvas],
  ])("%s", async (_name, ui) => {
    const view = render(inPage(newClient(), ui));
    await waitFor(() => {
      expect(shown(view.container, "lista")).toEqual([3, 4, 5]);
      expect(shown(view.container, "pasek")).toEqual([8, 9, 10]);
    });
  });
});

describe("wpis w koszu", () => {
  it.each<[WidgetType, WidgetContent]>([
    ["post-list", { limit: 3 }],
    ["carousel", { limit: 3 }],
    ["news-ticker", { limit: 3, direction: "horizontal" }],
    ["trending-now", { limit: 3 }],
    ["slider", { source: "posts", limit: 3, variant: "multi-card" }],
    ["rated-list", { source: "dynamic", numberOfPosts: 3 }],
  ])("%s go nie pokazuje", async (type, content) => {
    memoryDb.tables.posts = memoryPosts(5, (i) => (i === 2 ? { deleted_at: "2026-07-01" } : {}));
    const view = render(
      inPage(
        newClient(),
        <BuilderRenderer doc={page(["w1", type, content])} lang="pl" device="desktop" />,
      ),
    );
    await waitFor(() => expect(shown(view.container, "w1")).toEqual([1, 3, 4]));
  });
});
