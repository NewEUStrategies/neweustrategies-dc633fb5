// `ContentAreaStyle` - typografia treści z `post_layout_settings`, montowana
// raz w korzeniu (`routes/__root.tsx`).
//
// CO TEN PLIK DOWODZI (P3.8, poprawka #3). Korzeń zasiewa klucz
// `["post-layout-settings"]` domyślnymi z `updatedAt: 0`, więc zwykły
// `refetchOnMount` wysyłał GET `post_layout_settings` + preflight w efekcie
// hydratacji KAŻDEJ trasy bez własnej rozgrzewki - także `/`, gdzie żaden
// selektor tego arkusza nie ma elementu. Od P3.8:
//   - zapytanie jest włączone dopiero od otwarcia zatrzasku „pierwsza
//     interakcja ALBO punkt ciszy" - do tej chwili czyta cache bez sieci;
//   - otwarcie zatrzasku dociąga wartości najemcy (wpis nieświeży), raz;
//   - wiersz już świeży (rozgrzany przez `$.tsx`) nie idzie do sieci wcale;
//   - po otwarciu zatrzasku zapis w panelu (inwalidacja) odświeża od razu.
//
// ATRAPUJEMY WYŁĄCZNIE GRANICE: klienta Supabase (sieć) i detektor ciszy (czas
// przeglądarki). Zapytanie, zatrzask i `StyleSink` biegną prawdziwe.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const stubs = vi.hoisted(() => ({ from: null as unknown }));
vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const from = supabaseFromStub();
  stubs.from = from;
  return { supabase: { from: from.from } };
});
vi.mock("@/lib/performance/whenQuiescent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/performance/whenQuiescent")>()),
  onQuiescent: () => () => {},
}));

import { ContentAreaStyle } from "@/components/ContentAreaStyle";
import { defaultPostLayoutSettings } from "@/lib/postLayouts";
import {
  __openInteractionOrQuietForTests,
  __resetInteractionOrQuietForTests,
} from "@/lib/performance/interactionOrQuiet";
import { ok, type SupabaseFromStub } from "@/test/supabaseChain";

const from = () => stubs.from as SupabaseFromStub;
const KEY = ["post-layout-settings"] as const;
const TENANT_ROW = { ...defaultPostLayoutSettings(), paragraph_spacing_rem: 2.25 };

function mount(client: QueryClient) {
  return render(
    <QueryClientProvider client={client}>
      <ContentAreaStyle />
    </QueryClientProvider>,
  );
}

const css = () => document.querySelector("style[data-content-area]")?.textContent ?? "";
const fetches = () => from().chainsFor("post_layout_settings").length;

async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

let client: QueryClient;
beforeEach(() => {
  from().reset();
  from().setResponse("post_layout_settings", ok(TENANT_ROW));
  __resetInteractionOrQuietForTests();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
  cleanup();
  __resetInteractionOrQuietForTests();
});

describe("ContentAreaStyle: bez pobrania w hydratacji (P3.8 #3)", () => {
  it("zasiew korzenia (`updatedAt: 0`) NIE idzie do sieci przy montażu", async () => {
    client.setQueryData(KEY, defaultPostLayoutSettings(), { updatedAt: 0 });

    mount(client);
    await settle();

    expect(fetches()).toBe(0);
    // Pierwsze malowanie: blok z domyślnych, ten sam co w SSR.
    expect(css()).toContain("margin-bottom: 1.5rem");
  });

  it("zatrzask interakcji/ciszy dociąga wartości najemcy - raz", async () => {
    client.setQueryData(KEY, defaultPostLayoutSettings(), { updatedAt: 0 });
    mount(client);
    await settle();

    act(() => __openInteractionOrQuietForTests());

    await waitFor(() => expect(css()).toContain("margin-bottom: 2.25rem"));
    expect(fetches()).toBe(1);
  });

  it("wiersz świeży (rozgrzany przez trasę wpisu) nie idzie do sieci ani przy montażu, ani przy zatrzasku", async () => {
    client.setQueryData(KEY, TENANT_ROW, { updatedAt: Date.now() });
    mount(client);
    act(() => __openInteractionOrQuietForTests());
    await settle();

    expect(fetches()).toBe(0);
    expect(css()).toContain("margin-bottom: 2.25rem");
  });

  it("bez wpisu w cache'u też czeka na zatrzask (korzeń zawsze zasiewa ten klucz)", async () => {
    mount(client);
    await settle();
    expect(fetches()).toBe(0);
    // Pierwsze malowanie z domyślnych - ten sam blok, który wypisałby SSR.
    expect(css()).toContain("margin-bottom: 1.5rem");

    act(() => __openInteractionOrQuietForTests());

    await waitFor(() => expect(css()).toContain("margin-bottom: 2.25rem"));
    expect(fetches()).toBe(1);
  });

  it("po otwarciu zatrzasku zapis w panelu (inwalidacja) odświeża od razu", async () => {
    client.setQueryData(KEY, TENANT_ROW, { updatedAt: Date.now() });
    __openInteractionOrQuietForTests();
    mount(client);
    await settle();
    expect(fetches()).toBe(0);

    from().setResponse("post_layout_settings", ok({ ...TENANT_ROW, paragraph_spacing_rem: 3 }));
    await act(() => client.invalidateQueries({ queryKey: KEY }));

    expect(fetches()).toBe(1);
    await waitFor(() => expect(css()).toContain("margin-bottom: 3rem"));
  });

  it("inwalidacja PRZED zatrzaskiem nie idzie do sieci; zatrzask dociąga wpis raz", async () => {
    client.setQueryData(KEY, defaultPostLayoutSettings(), { updatedAt: 0 });
    mount(client);
    await settle();

    await act(() => client.invalidateQueries({ queryKey: KEY }));
    expect(fetches()).toBe(0);

    act(() => __openInteractionOrQuietForTests());
    await waitFor(() => expect(css()).toContain("margin-bottom: 2.25rem"));
    expect(fetches()).toBe(1);
  });
});

describe("style tekstu artykułu a bloki", () => {
  /** Reguły obu arkuszy (globalnego i z ustawień treści) dla podanych znaczników. */
  const rulesFor = (tags: string) => {
    mount(client);
    const sheet = `${readFileSync("src/styles.css", "utf8")}${css()}`.replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    return sheet.match(new RegExp(`[^{}]*\\b(?:${tags})\\b[^{}]*\\{[^{}]*\\}`, "g")) ?? [];
  };

  // Kroki, FAQ, oś czasu i cennik to listy bloków (`role="list"`). Wcięcie i
  // punktory z tekstu ściskały ich treść do kilkudziesięciu pikseli.
  it("punktory i wcięcia z tekstu nie wchodzą w listy bloków", () => {
    const rules = rulesFor("ul|ol");
    const indenting = rules.filter(
      (rule) =>
        /\.(?:blocks-content|cms-rich-content)/.test(rule) &&
        /[{;]\s*(?:padding|padding-left|padding-inline-start|display)\s*:(?!\s*none)/.test(rule),
    );
    expect(indenting.length).toBeGreaterThan(3);
    for (const rule of indenting) expect(rule).toContain('[role="list"]');
  });

  // Awatar opinii był spłaszczony, a lewy obraz „przed/po” pomniejszony do
  // połowy ramki, bo wysokość obrazów z tekstu wygrywała z klasami bloku.
  it("rozmiar obrazów z tekstu nie zmienia obrazów, które wypełniają ramkę bloku", () => {
    const sizing = rulesFor("img|\\*").filter(
      (rule) =>
        /^[^{]*\.(?:blocks-content|post-content)/.test(rule) &&
        /[{;]\s*(?:max-width|height|max-height)\s*:\s*(?:100%|auto|50vh)/.test(rule),
    );
    expect(sizing.length).toBeGreaterThan(2);
    for (const rule of sizing) expect(rule).toContain('[class*="object-"]');
  });
});
