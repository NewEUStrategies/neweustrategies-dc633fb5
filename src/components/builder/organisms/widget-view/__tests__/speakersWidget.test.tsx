// Behaviour coverage for the "speakers" widget: category filter with counts,
// search + highlight, bookmark toggle persisted per-widget in localStorage,
// "saved only" filter, load-more pagination and the clear-filters empty state.
// Renders through the real WidgetView like widgetBehavior.test.tsx.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { WidgetView } from "@/components/builder/organisms/WidgetView";
import type { WidgetNode, WidgetContent } from "@/lib/builder/types";

// Rejestr leniwych widgetow -> lustro eager. Od 2026-08-15 `speakers` jedzie
// przez React.lazy, wiec bez tej podmiany pierwszy render pokazuje fallback
// Suspense i kazda asercja o tresci widgetu pada na pustym drzewie.
vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);

vi.mock("@/integrations/supabase/client", () => {
  type Builder = Record<string, unknown> & { then: (r: (v: unknown) => unknown) => unknown };
  const builder = {} as Builder;
  for (const m of [
    "select",
    "eq",
    "neq",
    "is",
    "in",
    "not",
    "gte",
    "lte",
    "order",
    "range",
    "limit",
    "ilike",
  ]) {
    (builder as Record<string, unknown>)[m] = vi.fn(() => builder);
  }
  builder.then = (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null });
  return {
    supabase: { from: vi.fn(() => builder), rpc: vi.fn(async () => ({ data: [], error: null })) },
  };
});

vi.mock("react-i18next", async () => (await import("@/test/i18nReal")).reactI18nextMock("pl"));

function speaker(i: number, over: Record<string, unknown> = {}) {
  return {
    id: `sp-${i}`,
    photo: "",
    name: `Speaker ${i}`,
    role_pl: `Rola ${i}`,
    role_en: `Role ${i}`,
    category_pl: i % 2 === 0 ? "Nauka" : "Design",
    category_en: i % 2 === 0 ? "Science" : "Design",
    gigs: i,
    rating: 4 + (i % 2 ? 0.5 : 0),
    reviews: i * 10,
    description_pl: `Opis ${i}`,
    description_en: `Description ${i}`,
    href: "",
    ...over,
  };
}

function renderSpeakers(content: WidgetContent, nodeId = "w-speakers", lang: "pl" | "en" = "pl") {
  const node: WidgetNode = { id: nodeId, kind: "widget", type: "speakers", content };
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <WidgetView node={node} lang={lang} device="desktop" editable={false} />
    </QueryClientProvider>,
  );
}

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("speakers widget", () => {
  it("renders heading, cards and category chips with counts", () => {
    renderSpeakers({
      heading_pl: "Prelegenci",
      speakers: [speaker(1), speaker(2), speaker(3)],
    } as unknown as WidgetContent);
    expect(screen.getByText("Prelegenci")).toBeTruthy();
    expect(screen.getByText("Speaker 1")).toBeTruthy();
    const all = screen.getByRole("tab", { name: /Wszyscy/ });
    expect(all.textContent).toContain("3");
    expect(screen.getByRole("tab", { name: /Design/ }).textContent).toContain("2");
    expect(screen.getByRole("tab", { name: /Nauka/ }).textContent).toContain("1");
  });

  it("filters by category chip and can clear filters from the empty state", () => {
    renderSpeakers({
      speakers: [speaker(1), speaker(2)],
    } as unknown as WidgetContent);
    fireEvent.click(screen.getByRole("tab", { name: /Nauka/ }));
    expect(screen.queryByText("Speaker 1")).toBeNull();
    expect(screen.getByText("Speaker 2")).toBeTruthy();

    // Search for something absent within the category → empty state + reset.
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "brak-takiego" } });
    expect(screen.getByText("Brak wyników wyszukiwania.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Wyczyść filtry" }));
    expect(screen.getByText("Speaker 1")).toBeTruthy();
    expect(screen.getByText("Speaker 2")).toBeTruthy();
  });

  it("highlights the search query in matching cards", () => {
    const { container } = renderSpeakers({
      speakers: [speaker(1), speaker(2)],
    } as unknown as WidgetContent);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "speaker 1" } });
    expect(screen.queryByText("Speaker 2")).toBeNull();
    expect(container.querySelector("mark")?.textContent).toBe("Speaker 1");
  });

  it("persists bookmarks per widget node and exposes the saved-only filter", () => {
    renderSpeakers({ speakers: [speaker(1), speaker(2)] } as unknown as WidgetContent, "node-abc");
    expect(screen.queryByRole("tab", { name: /Zapisani/ })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Dodaj do zakładek" })[0]);
    expect(
      JSON.parse(window.localStorage.getItem("cms:speakers:bookmarks:node-abc") ?? "[]"),
    ).toEqual(["sp-1"]);

    fireEvent.click(screen.getByRole("tab", { name: /Zapisani/ }));
    expect(screen.getByText("Speaker 1")).toBeTruthy();
    expect(screen.queryByText("Speaker 2")).toBeNull();
  });

  it("keeps profile and bookmark buttons separate and independently usable", async () => {
    const { container } = renderSpeakers(
      { speakers: [speaker(1, { user_id: "u-1" })] },
      "node-actions",
    );
    const profile = screen.getByRole("button", { name: "Speaker 1" });
    const bookmark = screen.getByRole("button", { name: "Dodaj do zakładek" });
    expect(profile.contains(bookmark)).toBe(false);
    expect(container.querySelector("button button, a button")).toBeNull();

    fireEvent.click(bookmark);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.localStorage.getItem("cms:speakers:bookmarks:node-actions")).toBe('["sp-1"]');
    expect(
      screen.getByRole("button", { name: "Usuń z zakładek" }).getAttribute("aria-pressed"),
    ).toBe("true");

    fireEvent.click(profile);
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("hydrates the server-rendered card without replacing its DOM", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    const node: WidgetNode = {
      id: "speaker-hydration",
      kind: "widget",
      type: "speakers",
      content: { speakers: [speaker(1, { user_id: "u-1" })] },
    };
    const view = (
      <QueryClientProvider client={client}>
        <WidgetView node={node} lang="pl" device="desktop" editable={false} />
      </QueryClientProvider>
    );
    const host = document.createElement("div");
    host.innerHTML = renderToString(view);
    document.body.append(host);
    const serverCard = host.querySelector("article");
    const errors: unknown[] = [];
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      expect(serverCard).not.toBeNull();
      expect(host.querySelector("button button, a button")).toBeNull();
      await act(async () => {
        root = hydrateRoot(host, view, { onRecoverableError: (error) => errors.push(error) });
      });
      expect(errors).toEqual([]);
      expect(host.querySelector("article")).toBe(serverCard);
    } finally {
      await act(async () => root?.unmount());
      host.remove();
      client.clear();
    }
  });

  it("paginates with the load-more button", () => {
    renderSpeakers({
      pageSize: 2,
      speakers: [speaker(1), speaker(2), speaker(3)],
    } as unknown as WidgetContent);
    expect(screen.getByText("Speaker 1")).toBeTruthy();
    expect(screen.queryByText("Speaker 3")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Pokaż więcej/ }));
    expect(screen.getByText("Speaker 3")).toBeTruthy();
  });

  it("shows the results counter when filtering narrows the list", () => {
    renderSpeakers({
      speakers: [speaker(1), speaker(2), speaker(3)],
    } as unknown as WidgetContent);
    expect(screen.getByText("3 prelegentów")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Design/ }));
    expect(screen.getByText("2 / 3 prelegentów")).toBeTruthy();
  });
});

// ── STEROWALNY INTERSECTION OBSERVER ─────────────────────────────────────────
// happy-dom NIGDY nie woła callbacku obserwatora, więc tryb "infinite scroll"
// (`pageMode: "scroll"`) kończył się na samym wyrenderowaniu wartownika -
// dociąganie kolejnej strony nie miało dowodu wykonawczego.
type IOEntryLite = { isIntersecting: boolean };
type IOCallbackLite = (entries: IOEntryLite[]) => void;

const ioBus = { callbacks: [] as IOCallbackLite[], observed: 0, disconnects: 0 };

class ControlledIntersectionObserver {
  constructor(cb: IntersectionObserverCallback) {
    ioBus.callbacks.push(cb as unknown as IOCallbackLite);
  }
  observe(): void {
    ioBus.observed += 1;
  }
  unobserve(): void {}
  disconnect(): void {
    ioBus.disconnects += 1;
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

function installIO(): void {
  ioBus.callbacks = [];
  ioBus.observed = 0;
  ioBus.disconnects = 0;
  vi.stubGlobal(
    "IntersectionObserver",
    ControlledIntersectionObserver as unknown as typeof IntersectionObserver,
  );
}

function intersect(isIntersecting: boolean): void {
  act(() => {
    for (const cb of [...ioBus.callbacks]) cb([{ isIntersecting }]);
  });
}

describe("speakers widget - warianty językowe i gałęzie odmowy", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("PUSTA lista nie zostawia na stronie szkieletu z komunikatem", () => {
    const { container } = renderSpeakers({ speakers: [] } as unknown as WidgetContent);
    expect(container.querySelector(".cms-speakers")).toBeNull();
    expect(container.textContent).toBe("");
  });

  it("wersja EN nazywa licznik, paginację i plakietkę eksperta po angielsku", () => {
    renderSpeakers(
      {
        pageSize: 1,
        speakers: [speaker(1, { isExpert: true, rating: 4.5, reviews: 12, gigs: 7 }), speaker(2)],
      } as unknown as WidgetContent,
      "w-en",
      "en",
    );
    expect(screen.getByText("2 speakers")).toBeTruthy();
    expect(screen.getByText("Expert")).toBeTruthy();
    expect(screen.getByText(/7 gigs/)).toBeTruthy();
    expect(screen.getByText(/12 reviews/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Load more/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add bookmark" })).toBeTruthy();
  });

  it("wersja EN: brak wyników wyszukiwania i przycisk czyszczenia filtrów", () => {
    renderSpeakers(
      { speakers: [speaker(1), speaker(2)] } as unknown as WidgetContent,
      "w-en-empty",
      "en",
    );
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "brak-takiego" } });
    expect(screen.getByText("No results.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Speaker 1")).toBeTruthy();
  });

  it("ponowne kliknięcie zakładki USUWA prelegenta z zapisanych i pokazuje pusty stan", () => {
    renderSpeakers(
      { speakers: [speaker(1), speaker(2)] } as unknown as WidgetContent,
      "node-toggle",
      "en",
    );
    const add = screen.getAllByRole("button", { name: "Add bookmark" })[0];
    fireEvent.click(add);
    fireEvent.click(screen.getByRole("tab", { name: /Saved/ }));
    expect(screen.getByText("Speaker 1")).toBeTruthy();

    // Drugie kliknięcie tej samej zakładki musi ją ZDJĄĆ - inaczej zapisu nie
    // da się cofnąć, a filtr "Zapisani" zostaje z pozycją na stałe.
    fireEvent.click(screen.getByRole("button", { name: "Remove bookmark" }));
    expect(screen.getByText("You haven't saved any speakers yet.")).toBeTruthy();
    expect(
      JSON.parse(window.localStorage.getItem("cms:speakers:bookmarks:node-toggle") ?? "[]"),
    ).toEqual([]);
  });

  it("filtr 'Zapisani' bez zapisów pokazuje polski komunikat zachęty", () => {
    renderSpeakers(
      { speakers: [speaker(1), speaker(2)] } as unknown as WidgetContent,
      "node-saved-pl",
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Dodaj do zakładek" })[0]);
    fireEvent.click(screen.getByRole("tab", { name: /Zapisani/ }));
    fireEvent.click(screen.getByRole("button", { name: "Usuń z zakładek" }));
    expect(screen.getByText("Nie masz jeszcze zapisanych prelegentów.")).toBeTruthy();
  });

  it.each([
    [2, "sm:grid-cols-2"],
    [4, "sm:grid-cols-2 lg:grid-cols-4"],
  ])("liczba kolumn %s przekłada się na klasy siatki", (columns, expected) => {
    const { container } = renderSpeakers(
      { columns, speakers: [speaker(1)] } as unknown as WidgetContent,
      `w-cols-${columns}`,
    );
    const grid = container.querySelector("div.grid.grid-cols-1");
    expect(grid?.className).toContain(expected);
  });

  it("NIE-tablica w localStorage nie hydratuje zakładek ani nie wywraca widgetu", () => {
    window.localStorage.setItem("cms:speakers:bookmarks:node-bad", JSON.stringify({ a: 1 }));
    renderSpeakers({ speakers: [speaker(1)] } as unknown as WidgetContent, "node-bad");
    expect(screen.getByText("Speaker 1")).toBeTruthy();
    // Brak zakładek -> filtr "Zapisani" w ogóle się nie pojawia.
    expect(screen.queryByRole("tab", { name: /Zapisani/ })).toBeNull();
  });

  it("prelegent BEZ identyfikatora dostaje klucz zastępczy z indeksu", () => {
    renderSpeakers(
      { speakers: [{ name: "Bez ID", role_pl: "Rola" }] } as unknown as WidgetContent,
      "node-noid",
    );
    fireEvent.click(screen.getByRole("button", { name: "Dodaj do zakładek" }));
    expect(
      JSON.parse(window.localStorage.getItem("cms:speakers:bookmarks:node-noid") ?? "[]"),
    ).toEqual(["sp-0"]);
  });

  it("niewypełniony wpis z palety nie daje na stronie pustej karty", () => {
    const { container } = renderSpeakers({
      speakers: [{ id: "sp-1", name: "", photo: "", role_pl: "", role_en: "", gigs: 0 }],
    } as unknown as WidgetContent);
    expect(container.querySelector("article")).toBeNull();
    expect(container.textContent).toBe("");
  });

  it("widget BEZ treści nie wywraca strony i nic na niej nie zostawia", () => {
    const node = { id: "w-nocontent", kind: "widget", type: "speakers" } as unknown as WidgetNode;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <WidgetView node={node} lang="pl" device="desktop" editable={false} />
      </QueryClientProvider>,
    );
    expect(container.textContent).toBe("");
  });

  it("wyłączona wyszukiwarka zostawia samo sortowanie i licznik", () => {
    const { container } = renderSpeakers(
      { enableSearch: false, speakers: [speaker(1), speaker(2)] } as unknown as WidgetContent,
      "w-nosearch",
    );
    expect(container.querySelector('input[type="search"]')).toBeNull();
    expect(screen.getByRole("combobox")).toBeTruthy();
    expect(screen.getByText("2 prelegentów")).toBeTruthy();
  });

  it("zmiana filtru przy WŁĄCZONEJ paginacji wraca na pierwszą stronę", () => {
    renderSpeakers(
      {
        pageSize: 1,
        speakers: [speaker(1), speaker(2), speaker(3)],
      } as unknown as WidgetContent,
      "w-reset",
    );
    fireEvent.click(screen.getByRole("button", { name: /Pokaż więcej/ }));
    expect(screen.getByText("Speaker 2")).toBeTruthy();
    // Powrót do "Wszyscy" musi zresetować licznik widocznych do rozmiaru strony.
    fireEvent.click(screen.getByRole("tab", { name: /Design/ }));
    fireEvent.click(screen.getByRole("tab", { name: /Wszyscy/ }));
    expect(screen.queryByText("Speaker 2")).toBeNull();
  });

  it("tryb 'scroll': wejście wartownika w viewport dociąga kolejną stronę", () => {
    installIO();
    renderSpeakers(
      {
        pageSize: 1,
        pageMode: "scroll",
        speakers: [speaker(1), speaker(2)],
      } as unknown as WidgetContent,
      "w-scroll",
    );
    expect(screen.queryByText("Speaker 2")).toBeNull();
    expect(ioBus.observed).toBe(1);

    // Wartownik POZA viewportem nie dociąga niczego...
    intersect(false);
    expect(screen.queryByText("Speaker 2")).toBeNull();
    // ...a wejście w viewport tak.
    intersect(true);
    expect(screen.getByText("Speaker 2")).toBeTruthy();
  });

  it("BEZ IntersectionObservera tryb 'scroll' zostaje na pierwszej stronie (SSR/crawler)", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    renderSpeakers(
      {
        pageSize: 1,
        pageMode: "scroll",
        speakers: [speaker(1), speaker(2)],
      } as unknown as WidgetContent,
      "w-scroll-noio",
    );
    expect(screen.getByText(/Wczytywanie/)).toBeTruthy();
    expect(screen.queryByText("Speaker 2")).toBeNull();
  });

  // Od 2026-10-18 karta bez osiągalnego profilu NIE renderuje przycisku
  // (wcześniej był to <button>, który po kliknięciu nic nie robił). Bez
  // `user_id` i bez adresu karta nie ma żadnej kontrolki profilu, zostaje
  // tylko zakładka - czytnik ekranu nie ogłasza martwej akcji.
  it("karta BEZ user_id i BEZ adresu nie ma kontrolki profilu ani dialogu", () => {
    renderSpeakers({ speakers: [speaker(1)] } as unknown as WidgetContent, "w-nouser");
    expect(screen.queryByRole("button", { name: "Speaker 1" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Speaker 1" })).toBeNull();
    expect(screen.getByRole("button", { name: "Dodaj do zakładek" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("karta BEZ user_id, ale z adresem, prowadzi odnośnikiem pod ten adres", () => {
    renderSpeakers(
      { speakers: [speaker(1, { href: "/author/jan" })] } as unknown as WidgetContent,
      "w-nouser-href",
    );
    expect(screen.queryByRole("button", { name: "Speaker 1" })).toBeNull();
    expect(screen.getByRole("link", { name: "Speaker 1" }).getAttribute("href")).toBe(
      "/author/jan",
    );
  });

  it("wyłączony dialog profilu: karta z user_id bez adresu nie ma martwego przycisku", () => {
    renderSpeakers(
      {
        openProfile: false,
        speakers: [speaker(1, { user_id: "u-1" })],
      } as unknown as WidgetContent,
      "w-noprofile",
    );
    expect(screen.queryByRole("button", { name: "Speaker 1" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("zakładki zapisane WCZEŚNIEJ hydratują się po montażu widgetu", () => {
    window.localStorage.setItem(
      "cms:speakers:bookmarks:node-hydrate",
      JSON.stringify(["sp-2", 17]),
    );
    renderSpeakers(
      { speakers: [speaker(1), speaker(2)] } as unknown as WidgetContent,
      "node-hydrate",
    );
    // Pozycja nie-tekstowa jest odfiltrowana, zostaje jedna zakładka.
    const saved = screen.getByRole("tab", { name: /Zapisani/ });
    expect(saved.textContent).toContain("1");
    fireEvent.click(saved);
    expect(screen.getByText("Speaker 2")).toBeTruthy();
    expect(screen.queryByText("Speaker 1")).toBeNull();
  });

  it("karta ZE ZDJĘCIEM i BEZ nazwiska nie wypisuje wartości zastępczych", async () => {
    const { container } = renderSpeakers(
      {
        speakers: [
          {
            id: "sp-anon",
            user_id: "u-anon",
            photo: "https://cdn.example/portret.webp",
            name: "",
            role_pl: "",
          },
        ],
      } as unknown as WidgetContent,
      "w-anon",
    );
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("alt")).toBe("");
    const card = container.querySelector("div.grid > article > button") as HTMLButtonElement;
    expect(card.getAttribute("aria-label")).toBeNull();

    // Dialog otwiera się nawet bez danych zastępczych (nazwisko/rola/zdjęcie
    // są opcjonalne - profil dociąga je sam po `user_id`).
    fireEvent.click(card);
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("dialog profilu zamyka się klawiszem Escape i znika z drzewa", async () => {
    renderSpeakers(
      { speakers: [speaker(1, { user_id: "u-1" })] } as unknown as WidgetContent,
      "w-dialog",
    );
    fireEvent.click(screen.getByRole("button", { name: "Speaker 1" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("wersja EN nazywa wartownika doczytywania po angielsku", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    renderSpeakers(
      {
        pageSize: 1,
        pageMode: "scroll",
        speakers: [speaker(1), speaker(2)],
      } as unknown as WidgetContent,
      "w-scroll-en",
      "en",
    );
    expect(screen.getByText(/Loading…/)).toBeTruthy();
  });

  // NAPRAWIONE 2026-10-18 (był `it.fails`): karta prelegenta z adresem przy
  // WYŁĄCZONYM dialogu jest odnośnikiem do profilu.
  //
  // WEJSCIE: widget "speakers" z `openProfile: false` i wpisem z wypełnionym
  //   polem "Adres" (`href: "/author/anna"`), także z `user_id`.
  // KONTRAKT: `SpeakersWidget` przekazuje karcie handler profilu tylko, gdy
  //   dialog jest włączony I pozycja ma `user_id`. W przeciwnym razie karta
  //   spada na gałąź `href` i renderuje <a> pod bezpieczny adres. Wcześniej
  //   handler szedł bezwarunkowo, więc karta była <button> bez żadnego
  //   działania, a pole "Adres" w panelu było martwe.
  it("karta z adresem i WYŁĄCZONYM dialogiem jest odnośnikiem do profilu", () => {
    renderSpeakers(
      {
        openProfile: false,
        speakers: [speaker(1, { href: "/author/anna", user_id: "u-1" })],
      } as unknown as WidgetContent,
      "w-href",
    );
    const link = screen.getByRole("link", { name: "Speaker 1" });
    expect(link.getAttribute("href")).toBe("/author/anna");
    expect(screen.queryByRole("button", { name: "Speaker 1" })).toBeNull();
    fireEvent.click(link);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("niebezpieczny adres karty (javascript:) nie staje się odnośnikiem", () => {
    const { container } = renderSpeakers(
      {
        openProfile: false,
        speakers: [speaker(1, { href: "javascript:alert(1)" })],
      } as unknown as WidgetContent,
      "w-href-xss",
    );
    expect(container.querySelector("a")).toBeNull();
    expect(screen.queryByRole("button", { name: "Speaker 1" })).toBeNull();
  });
});
