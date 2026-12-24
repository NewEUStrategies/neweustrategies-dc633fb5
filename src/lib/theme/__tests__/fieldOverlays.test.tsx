// Ikona albo napis, który LEŻY na jasnym polu, w sekcji z własnym kolorem
// tekstu brał kolor sekcji - biały na białym. Znacznik `data-own-surface`
// przywraca mu kolory strony, więc musi obejmować i pole, i to, co na nim leży.
import { cleanup } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { DynamicTagWidget } from "@/components/builder/organisms/widget-view/DynamicTagWidgets";
import { WorldMap } from "@/components/maps/WorldMap";
import { DateInput } from "@/components/ui/date-input";
import { DateTimePicker } from "@/components/ui/datetime-picker";
import { TimeInput } from "@/components/ui/time-input";
import { globalColorsToCss } from "@/lib/builder/globalColors";
import type { WidgetNode } from "@/lib/builder/types";
import { parseCssRules } from "@/test/cssRules";
import { renderWithQueryClient as render } from "@/test/renderWithQueryClient";

afterEach(cleanup);

const searchForm: WidgetNode = { id: "w", kind: "widget", type: "search-form", content: {} };
const city = (label: string, lat: number, lng: number) => ({ label, lat, lng });

describe("nakładki na polach w sekcji z własnym kolorem", () => {
  it.each<[string, ReactElement, string, string]>([
    ["data", <DateInput type="date" aria-label="d" />, "input", "svg"],
    ["godzina", <TimeInput aria-label="g" />, "input", "svg"],
    [
      "data z godziną",
      <DateTimePicker value="2026-12-24T10:00:00Z" onChange={() => {}} lang="pl" />,
      "button",
      "button + button svg",
    ],
    ["szukaj", <DynamicTagWidget node={searchForm} lang="pl" />, "input", "svg"],
    [
      "mapa",
      <WorldMap
        dots={[{ start: city("Bruksela", 50.85, 4.35), end: city("Warszawa", 52.23, 21) }]}
      />,
      ".nes-map-chip",
      ".nes-map-chip__name",
    ],
  ])("%s: nakładka wraca do kolorów strony razem z polem", (_name, element, field, overlay) => {
    const { container } = render(element);
    const surface = container.querySelector(overlay)?.closest("[data-own-surface]");
    expect(surface).toBeTruthy();
    expect(surface?.contains(container.querySelector(field))).toBe(true);
  });
});

it("kolor ikon i menu nagłówka strony nie schodzi do <header> w treści", () => {
  document.body.innerHTML = `
    <header data-site-header><a href="/"><svg id="strona"></svg></a></header>
    <main><header><a href="/"><svg id="tresc"></svg></a></header></main>`;
  const selectors = parseCssRules(globalColorsToCss({}))
    .filter((rule) => rule.declarations.get("color")?.includes("--gc-header-icon"))
    // happy-dom nie dopasowuje złożonego selektora w `:where()`.
    .flatMap((rule) => rule.selectors.map((s) => s.replace(/^:where\((.*)\)$/, "$1")));
  const hit = (id: string) => selectors.filter((s) => document.getElementById(id)?.matches(s));
  expect(hit("strona")).not.toEqual([]);
  expect(hit("tresc")).toEqual([]);
});
