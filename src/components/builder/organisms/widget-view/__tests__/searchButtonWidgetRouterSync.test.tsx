// Synchronizacja pola wyszukiwarki z /search?q=... (most SearchUrlQSync).
// Osobny plik: tutejszy mock routera MA stan lokalizacji (pelny router),
// podczas gdy SearchButtonWidget.test.tsx celowo testuje wariant czesciowego
// routera bez stanu (izolowany render, lustro wylaczone).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";

import { SearchButtonWidget } from "../SearchButtonWidget";

const routerState = vi.hoisted(() => ({
  location: { pathname: "/search", search: { q: "energia" } as Record<string, unknown> },
  listeners: new Set<() => void>(),
  navigate: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async () => ({ data: [], error: null }),
  },
}));

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const { useSyncExternalStore } = await import("react");
  return {
    ...actual,
    useRouter: () => ({
      navigate: routerState.navigate,
      preloadRoute: () => Promise.resolve(),
      state: { location: routerState.location },
    }),
    useRouterState: <T,>(opts?: { select?: (s: { location: unknown }) => T }): T => {
      // Minimalna, subskrybowalna wersja: test podmienia location i emituje.
      const snapshot = useSyncExternalStore(
        (cb: () => void) => {
          routerState.listeners.add(cb);
          return () => routerState.listeners.delete(cb);
        },
        () => routerState.location,
        () => routerState.location,
      );
      const state = { location: snapshot };
      return (opts?.select ? opts.select(state) : (state as unknown)) as T;
    },
  };
});

function setLocation(pathname: string, q?: string): void {
  routerState.location = { pathname, search: q === undefined ? {} : { q } };
  for (const cb of routerState.listeners) cb();
}

const widget = (
  <SearchButtonWidget
    label="Szukaj"
    liveResults={false}
    limit={8}
    lang="pl"
    height={40}
    radius={6}
  />
);
const renderWidget = () => render(widget);

describe("SearchButtonWidget - lustro ?q= z routera", () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    routerState.location = { pathname: "/search", search: { q: "energia" } };
    routerState.listeners.clear();
    routerState.navigate.mockReset();
  });

  it("inicjalizuje pole synchronicznie z /search?q= (bez migniecia pustym inputem)", () => {
    const { container } = renderWidget();
    const input = container.querySelector("input");
    expect(input?.value).toBe("energia");
  });

  it("fraza wpisana przed hydratacja wyspy zostaje takze na stronie wynikow", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(widget);
    const input = container.querySelector("input") as HTMLInputElement;
    input.value = "moje zapytanie";
    const root = await act(async () => hydrateRoot(container, widget));
    expect(input.value).toBe("moje zapytanie");
    act(() => root.unmount());
  });

  it("nawigacja na nowa fraze lustrzy sie do pola, gdy nie jest aktywne", () => {
    const { container } = renderWidget();
    act(() => setLocation("/search", "obronnosc"));
    expect((container.querySelector("input") as HTMLInputElement).value).toBe("obronnosc");
  });

  it("zejscie ze strony wynikow czysci pole (header i strona nigdy sie nie rozjezdzaja)", () => {
    const { container } = renderWidget();
    act(() => setLocation("/analizy/jakis-wpis"));
    expect((container.querySelector("input") as HTMLInputElement).value).toBe("");
  });

  it("nie nadpisuje frazy, ktora uzytkownik wlasnie wpisuje (fokus blokuje lustro)", () => {
    const { container } = renderWidget();
    const input = container.querySelector("input") as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "moje zapytanie" } });
    act(() => setLocation("/search", "cos-innego"));
    expect(input.value).toBe("moje zapytanie");
    expect(screen.getByDisplayValue("moje zapytanie")).toBeInTheDocument();
  });

  it("Escape zamyka sam panel i zostawia frazę, a wyjście z pola przywraca frazę z adresu", () => {
    const { container } = renderWidget();
    const input = container.querySelector("input") as HTMLInputElement;
    act(() => input.focus());
    fireEvent.change(input, { target: { value: "moje zapytanie" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(input.value).toBe("moje zapytanie");
    fireEvent.change(input, { target: { value: "moje" } });
    expect(input).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.blur(input, { relatedTarget: document.body });
    expect(input.value).toBe("energia");
  });

  it("poza strona wynikow wpisana fraza zostaje po wyjsciu z pola, a znika przy przejsciu dalej", () => {
    routerState.location = { pathname: "/analizy", search: {} };
    const { container } = renderWidget();
    const input = container.querySelector("input") as HTMLInputElement;
    act(() => input.focus());
    fireEvent.change(input, { target: { value: "moje zapytanie" } });
    fireEvent.blur(input, { relatedTarget: document.body });
    expect(input.value).toBe("moje zapytanie");
    act(() => setLocation("/analizy/jakis-wpis"));
    expect(input.value).toBe("");
  });

  it("strona wynikow BEZ ?q= czysci pole (adres jest zrodlem prawdy, nie pamiec)", () => {
    const { container } = renderWidget();
    expect((container.querySelector("input") as HTMLInputElement).value).toBe("energia");
    act(() => setLocation("/search"));
    expect((container.querySelector("input") as HTMLInputElement).value).toBe("");
  });

  it("lokalizacja BEZ sciezki nie jest traktowana jak strona wynikow", () => {
    // Router bez `pathname` (czesciowy stan w testach integracyjnych i w SSR
    // przed rozstrzygnieciem trasy) nie moze udawac /search - inaczej widget
    // wpisalby do pola przypadkowe `?q=` z zapytania spoza wyszukiwarki.
    const { container } = renderWidget();
    act(() => {
      routerState.location = { pathname: "", search: { q: "obronnosc" } };
      for (const cb of routerState.listeners) cb();
    });
    expect((container.querySelector("input") as HTMLInputElement).value).toBe("");
  });
});
