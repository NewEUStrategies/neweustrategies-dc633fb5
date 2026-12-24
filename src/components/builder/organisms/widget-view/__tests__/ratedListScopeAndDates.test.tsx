// Lista z ocenami: kolory należą do jednego egzemplarza (wspólny selektor
// `.rl-wrap` przemalowywał wszystkie listy na stronie ostatnią z nich), a data
// pozycji czyta też dawny zapis `DD.MM.RRRR` i nigdy nie pisze „Invalid Date”.
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { WidgetContent } from "@/lib/builder/types";

vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/builder/memoryDb")).memorySupabase,
}));

import "@/test/i18nReal";
import { RatedListView } from "../RatedListView";
import { itemDay } from "@/lib/builder/itemDate";
import { WidgetGateRouter } from "@/test/widgetGateEnvironment";

const ITEM = { title_pl: "Pozycja", title_en: "Item" };
type Instance = { id?: string; c?: WidgetContent };

function renderLists(lists: Instance[], lang: "pl" | "en" = "pl") {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <WidgetGateRouter>
        {lists.map((list, i) => (
          <RatedListView
            key={i}
            widgetId={list.id}
            lang={lang}
            c={{ source: "manual", items: [ITEM], ...list.c }}
          />
        ))}
      </WidgetGateRouter>
    </QueryClientProvider>,
  ).container;
}

const titleColors = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>(".rl-title"), (el) => getComputedStyle(el).color);

afterEach(() => {
  cleanup();
  document.documentElement.classList.remove("dark");
});

describe("kolory listy z ocenami", () => {
  const RED = { titleColor: "#ff0000", titleColorDark: "#00ff00" };
  const BLUE = { titleColor: "#0000ff", titleColorDark: "#ffff00" };

  it.each([
    ["z identyfikatorem widgetu", "a", "b"],
    ["bez niego (podgląd)", undefined, undefined],
  ])("dwie listy %s mają własne kolory w obu motywach", (_name, first, second) => {
    const lists = [
      { id: first, c: RED },
      { id: second, c: BLUE },
    ];
    expect(titleColors(renderLists(lists))).toEqual(["#ff0000", "#0000ff"]);
    cleanup();
    document.documentElement.classList.add("dark");
    expect(titleColors(renderLists(lists))).toEqual(["#00ff00", "#ffff00"]);
  });

  it("schemat automatyczny nie zakłada własnej klasy motywu (cofałaby kolory sekcji)", () => {
    document.documentElement.classList.add("dark");
    const root = renderLists([
      { id: "a", c: RED },
      { id: "b", c: { ...RED, colorScheme: "dark" } },
    ]);
    const classes = Array.from(root.querySelectorAll("[data-rated-list]"), (el) => el.className);
    expect(classes).toEqual(["", "dark"]);
  });

  it("wymuszony schemat nie zależy od motywu strony", () => {
    const lists = [
      { id: "a", c: { ...RED, colorScheme: "light" } },
      { id: "b", c: { ...RED, colorScheme: "dark" } },
    ];
    expect(titleColors(renderLists(lists))).toEqual(["#ff0000", "#00ff00"]);
    cleanup();
    document.documentElement.classList.add("dark");
    expect(titleColors(renderLists(lists))).toEqual(["#ff0000", "#00ff00"]);
  });
});

describe("data pozycji", () => {
  it.each([
    ["2026-01-15", "15.01.2026"],
    ["15.01.2026", "15.01.2026"],
    // Bez tego odczytu 1 lutego stawało się 2 stycznia (zapis amerykański).
    ["01.02.2026", "1.02.2026"],
    ["1.2.2026", "1.02.2026"],
  ])("%s", (date, shown) => {
    expect(
      renderLists([{ c: { items: [{ ...ITEM, date }], showDate: true } }]).textContent,
    ).toContain(shown);
  });

  it.each([["wkrótce"], ["31.02.2026"], ["15/01/2026"], ["2026-13-01"]])(
    "„%s” nie jest datą, więc strona jej nie pokazuje",
    (date) => {
      const root = renderLists([
        { c: { items: [{ ...ITEM, date, author: "Anna" }], showDate: true } },
      ]);
      expect(root.textContent).toContain("Anna");
      expect(root.textContent).not.toMatch(/Invalid|2026|wkrótce|·/);
      expect(itemDay(date)).toBe("");
    },
  );
});
