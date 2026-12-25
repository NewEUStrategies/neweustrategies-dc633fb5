// Adres pusty albo „#" to brak linku (nie martwy odnośnik), a brak obrazka albo
// adres filmu w widgecie obrazu widzi tylko redaktor.
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "i18next";
import "@/test/i18nReal";
import "@/lib/i18n-builder";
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

describe("link do strony partnera", () => {
  const PARTNER = "https://partner.example.org/";
  it.each<[WidgetType, WidgetContent]>([
    ["heading", { text_pl: "Napis", href: PARTNER }],
    ["cta", { title_pl: "Tytuł", cta_pl: "Napis", href: PARTNER }],
  ])("%s: partner widzi, skąd przyszedł czytelnik", (type, content) => {
    show(type, content);
    expect(screen.getByRole("link", { name: /Napis/ }).getAttribute("rel")).toBeNull();
  });

  it("w nowej karcie obca strona nie dostaje uchwytu do tej", () => {
    show("heading", { text_pl: "Napis", href: PARTNER, target: "blank" });
    expect(screen.getByRole("link", { name: /Napis/ }).getAttribute("rel")).toContain("noopener");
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
