// Style linków i ikon z ustawień globalnych są silniejsze niż klasy bloku.
// Bez wyłączenia napis „Facebook” na niebieskim tle miał kolor linku, a ikona
// na czarnym przycisku była czarna.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});
vi.mock("@tanstack/react-router", async () => {
  const { RouterLinkStub } = await import("@/test/routerLinkStub");
  return { Link: RouterLinkStub, useRouter: () => ({ navigate: () => undefined }) };
});

import { globalColorsToCss } from "@/lib/builder/globalColors";
import { BannerImageView } from "../ConversionViews";
import { HeroView } from "../MarketingViews";
import { ShareButtonsView } from "../PostUtilityViews";

const css = globalColorsToCss({});

/** Selektory (bez `:where()`), które nadają linkom w artykule kolor globalny. */
const linkSelectors = [...css.matchAll(/:where\(([^{}]*\ba:not\(\.btn[,)][^{}]*)\)\{color:/g)].map(
  (match) => match[1],
);

afterEach(cleanup);

const inArticle = (node: React.ReactNode) =>
  render(<article className="article-body prose">{node}</article>).container;

describe("kolor aktywnej ikony", () => {
  const [, active] = /:where\(([^{}]*)\)\{color:var\(--gc-icon-active/.exec(css)!;
  const icon = (node: React.ReactNode) => render(node).container.querySelector("svg")!;

  it("dotyczy przycisku zakładki i przełącznika, nie treści otwartej zakładki", () => {
    const tab = icon(
      <button role="tab" data-state="active">
        <svg />
      </button>,
    );
    const panel = icon(
      <div role="tabpanel" data-state="active">
        <svg />
      </div>,
    );
    expect([tab.matches(active), panel.matches(active)]).toEqual([true, false]);
  });
});

describe("przyciski bloków a kolor linków w artykule", () => {
  it("zwykły link dostaje kolor globalny", () => {
    const link = inArticle(<a href="/x">Tekst</a>).querySelector("a");
    expect(linkSelectors.length).toBeGreaterThan(0);
    expect(linkSelectors.some((selector) => link?.matches(selector))).toBe(true);
  });

  it.each([
    ["udostępnianie", <ShareButtonsView key="s" networks={["facebook", "x"]} />],
    ["banner na zdjęciu", <BannerImageView key="b" title="T" ctaLabel="Czytaj" ctaHref="/x" />],
    ["drugi przycisk bannera", <HeroView key="h" secondaryLabel="Więcej" secondaryHref="/x" />],
  ])("%s zachowuje własny kolor napisu", (_name, node) => {
    const links = [...inArticle(node).querySelectorAll("a")];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(linkSelectors.filter((selector) => link.matches(selector))).toEqual([]);
    }
  });

  it("ikona udostępniania ma kolor napisu", () => {
    expect(css).toMatch(/\[data-icon-inherit\] svg\)\{color:inherit;\}/);
    const icons = inArticle(<ShareButtonsView networks={["facebook", "x", "copy"]} />);
    expect(icons.querySelectorAll("a, button")).toHaveLength(3);
    for (const control of icons.querySelectorAll("a, button")) {
      expect(control).toHaveAttribute("data-icon-inherit");
    }
  });
});
