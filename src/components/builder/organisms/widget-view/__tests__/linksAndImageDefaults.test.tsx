// Adres pusty albo „#" to brak linku (nie martwy odnośnik), a brak obrazka albo
// adres filmu w widgecie obrazu widzi tylko redaktor.
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "i18next";
import "@/test/i18nReal";
import "@/lib/i18n-builder";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import type { WidgetContent, WidgetNode, WidgetType } from "@/lib/builder/types";
import { BuilderModeProvider } from "@/lib/content-model/editorCanvas";

vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);

import { WidgetView } from "@/components/builder/organisms/WidgetView";

function show(type: WidgetType, content: WidgetContent, canvas = false) {
  const node: WidgetNode = { id: "w1", kind: "widget", type, content };
  const view = <WidgetView node={node} lang="pl" device="desktop" />;
  return render(
    <QueryClientProvider client={new QueryClient()}>
      {canvas ? <BuilderModeProvider mode="light">{view}</BuilderModeProvider> : view}
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe("widgety z linkiem", () => {
  const CASES: ReadonlyArray<[WidgetType, (href: string) => WidgetContent]> = [
    ["heading", (href) => ({ text_pl: "Napis", href })],
    ["button", (href) => ({ label_pl: "Napis", href })],
    ["cta", (href) => ({ title_pl: "Tytuł", cta_pl: "Napis", href })],
    ["pricing", (href) => ({ plans: [{ name_pl: "Plan", cta_pl: "Napis", href }] })],
  ];
  it.each(CASES)("%s: „#” i pusty adres zostawiają sam napis", (type, content) => {
    for (const href of ["", "#"]) {
      const { container, unmount } = show(type, content(href));
      expect(container.textContent).toContain("Napis");
      expect(container.querySelector("a")).toBeNull();
      unmount();
    }
    show(type, content("/o-nas"));
    expect(screen.getByRole("link", { name: /Napis/ }).getAttribute("href")).toBe("/o-nas");
  });
});

describe("widget obrazu", () => {
  it.each([
    ["", "builder.canvasHint.imagePick"],
    ["https://cdn.example.com/film.mp4?v=1", "builder.canvasHint.imageIsVideo"],
  ])("adres %j: publicznie nic, w kanwie powód", (src, key) => {
    const page = show("image", { src });
    expect(page.container.querySelector("img")).toBeNull();
    expect(page.container.textContent).toBe("");
    page.unmount();
    show("image", { src }, true);
    expect(screen.getByText(i18n.t(key))).toBeTruthy();
  });
});

describe("panel nie pokazuje pól, które w tym układzie nic nie robią", () => {
  const visible = (type: WidgetType, key: string, content: WidgetContent) => {
    const field = WIDGET_SCHEMAS[type]?.find((f) => f.key === key);
    if (!field) throw new Error(`brak pola ${type}.${key}`);
    return field.visibleWhen ? field.visibleWhen(content) : true;
  };
  it.each<[WidgetType, string, WidgetContent, WidgetContent]>([
    ["podcast-latest", "columns", {}, { variant: "featured" }],
    ["podcast-latest", "showPlayer", { variant: "featured" }, { variant: "list" }],
    ["post-author-card", "showSocial", {}, { variant: "inline" }],
  ])("%s.%s", (type, key, on, off) => {
    expect(visible(type, key, on)).toBe(true);
    expect(visible(type, key, off)).toBe(false);
  });
});
