// Nagłówek z animacją i tekst zmienny miały dwa wyrównania: własne, które
// układało tylko wiersze, i wspólne „Wyrównanie zawartości”, które do wierszy
// nie docierało. Teraz wybór wspólny obejmuje całość, a dawny zapis działa jak
// dotąd, dopóki redakcja nie ustawi wspólnego.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { renderSimpleWidget } from "../SimpleWidgets";
import { WIDGETS } from "@/lib/builder/registry";
import type { CommonStyle, WidgetContent, WidgetNode } from "@/lib/builder/types";

vi.mock("../lazyWidgets", () => import("@/test/eagerWidgetChunks"));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

afterEach(cleanup);

/** Wyrównanie, które nagłówek narzuca sam; puste = bierze je z ramki. */
function ownAlign(type: "animated-heading" | "text-rotate", content: object, style?: CommonStyle) {
  const defaults = WIDGETS.find((widget) => widget.type === type)!.defaults();
  const node: WidgetNode = {
    id: "w-align",
    kind: "widget",
    type,
    content: { ...defaults, ...content } as WidgetContent,
    ...(style ? { style } : {}),
  };
  const { container } = render(<>{renderSimpleWidget(node, "pl", undefined, false)}</>);
  const heading = container.querySelector<HTMLElement>("h2")!;
  const byClass = /(?:^| )text-(left|center|right)(?: |$)/.exec(heading.className)?.[1];
  const value = heading.style.textAlign || byClass || "";
  cleanup();
  return value === "inherit" ? "" : value;
}

describe.each(["animated-heading", "text-rotate"] as const)("%s", (type) => {
  it("nowy widget nie zapisuje własnego wyrównania", () => {
    expect(WIDGETS.find((widget) => widget.type === type)!.defaults()).not.toHaveProperty("align");
  });

  it("zapisane wcześniej wyrównanie wierszy działa bez zmian", () => {
    expect(ownAlign(type, {})).toBe("left");
    expect(ownAlign(type, { align: "center" })).toBe("center");
    expect(ownAlign(type, { align: "right" })).toBe("right");
  });

  it("wspólne „Wyrównanie zawartości” obejmuje też wiersze", () => {
    const shared: CommonStyle = { align: { desktop: "right", tablet: "right", mobile: "right" } };
    expect(ownAlign(type, {}, shared)).toBe("");
    expect(ownAlign(type, { align: "center" }, shared)).toBe("");
  });
});

// Motyw pomija nagłówki z klasą `text-…`; bez niej wybór wyrównania powiększał napis o połowę.
it("wyrównanie nie zmienia rozmiaru tekstu zmiennego", () => {
  const themed = (style?: CommonStyle) => {
    const node = {
      id: "w-size",
      kind: "widget",
      type: "text-rotate",
      content: WIDGETS.find((widget) => widget.type === "text-rotate")!.defaults(),
      style,
    } as WidgetNode;
    const { container } = render(<>{renderSimpleWidget(node, "pl", undefined, false)}</>);
    return container.querySelector("h2")!.matches(':not([class*="text-"])');
  };
  expect(themed({ align: { desktop: "right" } })).toBe(themed());
});
