// Wygląd „po najechaniu” ustawiony w panelu działa tam, gdzie jest kursor.
//
// Ekran dotykowy zostawia `:hover` na elemencie po dotknięciu, więc przycisk, ikona albo sekcja
// zmieniały kolor i nie wracały do zwykłego, dopóki czytelnik nie dotknął czegoś innego.
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { parseCssRules } from "@/test/cssRules";
import type { SectionNode } from "@/lib/builder/types";
import { BuilderRenderer } from "../BuilderRenderer";
import {
  column,
  doc,
  section,
  simpleSection,
  stubObservers,
  widget,
} from "./builderRendererFixtures";

vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);

let observers: ReturnType<typeof stubObservers>;
beforeEach(() => {
  observers = stubObservers();
});
afterEach(() => {
  cleanup();
  observers.restore();
});

const withWidget = (...args: Parameters<typeof widget>) =>
  section("s", [column("c", [widget(...args)])]);

const cases: [name: string, node: SectionNode][] = [
  ["tło sekcji", simpleSection("s", { backgroundHover: { type: "classic", color: "#123456" } })],
  ["odnośniki sekcji", simpleSection("s", { typography: { linkHoverColor: "#123456" } })],
  [
    "ramka widgetu",
    withWidget("w", "heading", { style: { hover: { bgColor: "#111111", textColor: "#ffffff" } } }),
  ],
  ["ikony widgetu", withWidget("w", "heading", { style: { iconHoverColor: "#123456" } })],
  [
    "ikony społecznościowe",
    withWidget("w", "social-icons", {
      content: { facebook: "https://facebook.com/nes", rowHover: "gradient" },
    }),
  ],
  [
    "tytuły listy z ocenami",
    withWidget("w", "rated-list", {
      content: { items: [{ title_pl: "Raport", href: "/raport" }], titleHoverColor: "#123456" },
    }),
  ],
];

describe("wygląd po najechaniu", () => {
  it.each(cases)("%s: tylko z kursorem", (_name, node) => {
    const { container } = renderWithQueryClient(<BuilderRenderer doc={doc([node])} lang="pl" />);
    const css = [...container.querySelectorAll("style")].map((s) => s.textContent).join("\n");
    const hovers = parseCssRules(css).filter((rule) => rule.selectors.join().includes(":hover"));
    expect(hovers.length).toBeGreaterThan(0);
    for (const { context, selectors } of hovers) {
      expect(context, selectors[0]).toContain("@media (hover: hover)");
    }
  });
});
