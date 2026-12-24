// MegaMenu - smoke + interaction tests (PL/EN, click trigger, mobile accordion)
// + axe (structural a11y of the primary navigation surface).
import { afterEach, describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MegaMenu, type MegaMenuConfig } from "../MegaMenu";
import { axeViolations, summarize } from "@/test/axe";

const config: MegaMenuConfig = {
  trigger_pl: "Tematy",
  trigger_en: "Topics",
  triggerOn: "click",
  width: "container",
  columns: [
    {
      title_pl: "Analizy",
      title_en: "Analyses",
      links: [{ label_pl: "Bezpieczeństwo", label_en: "Security", href: "/security" }],
      featured: null,
    },
    {
      title_pl: "Wyróżnione",
      title_en: "Featured",
      links: [],
      featured: {
        image: "",
        title_pl: "Raport",
        title_en: "Report",
        excerpt_pl: "Opis",
        excerpt_en: "Summary",
        href: "/report",
        cta_pl: "Czytaj",
        cta_en: "Read",
      },
    },
  ],
};

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
});

describe("MegaMenu", () => {
  it("renders trigger label in PL", () => {
    render(<MegaMenu config={config} lang="pl" />);
    expect(screen.getByRole("button", { name: /Tematy/ })).not.toBeNull();
  });

  it("renders trigger label in EN", () => {
    render(<MegaMenu config={config} lang="en" />);
    expect(screen.getByRole("button", { name: /Topics/ })).not.toBeNull();
  });

  it("opens panel on click and shows columns + links + featured CTA", () => {
    render(<MegaMenu config={config} lang="pl" />);
    fireEvent.click(screen.getByRole("button", { name: /Tematy/ }));
    expect(screen.getByText("Analizy")).not.toBeNull();
    const link = screen.getByRole("link", { name: "Bezpieczeństwo" });
    expect(link.getAttribute("href")).toBe("/security");
    expect(screen.getByText("Raport")).not.toBeNull();
    expect(screen.getByText(/Czytaj/)).not.toBeNull();
  });

  it("shows the panel in the top layer, where page containers cannot clip it", () => {
    const shown: HTMLElement[] = [];
    HTMLElement.prototype.showPopover = function (this: HTMLElement) {
      shown.push(this);
    };
    const { container } = render(<MegaMenu config={config} lang="pl" />);
    expect(shown).toEqual([]);
    const trigger = screen.getByRole("button", { name: /Tematy/ });
    fireEvent.click(trigger);
    const panel = document.getElementById(trigger.getAttribute("aria-controls") ?? "");
    expect(shown).toEqual([panel]);
    expect(panel).toHaveAttribute("popover", "manual");
    // Still in place in the document, so Tab moves from the trigger to the links.
    expect(container).toContainElement(panel);
  });

  it.each(["click", "hover"] as const)(
    "returns focus to the trigger on Escape: %s",
    (triggerOn) => {
      render(<MegaMenu config={{ ...config, triggerOn }} lang="pl" />);
      const trigger = screen.getByRole("button", { name: /Tematy/ });
      if (triggerOn === "click") fireEvent.click(trigger);
      else fireEvent.mouseEnter(trigger);
      const link = screen.getByRole("link", { name: "Bezpieczeństwo" });
      link.focus();
      fireEvent.keyDown(link, { key: "Escape" });
      expect(screen.queryByRole("link", { name: "Bezpieczeństwo" })).toBeNull();
      expect(document.activeElement).toBe(trigger);
    },
  );

  it("renders mobile accordion with disclosure", () => {
    const { container } = render(<MegaMenu config={config} lang="en" mobile />);
    expect(container.querySelector("details")).not.toBeNull();
    expect(screen.getByText("Topics")).not.toBeNull();
    expect(screen.getByText("Analyses")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Security" })).not.toBeNull();
  });

  it("falls back to PL label when EN missing", () => {
    const cfg: MegaMenuConfig = { ...config, trigger_en: "" };
    render(<MegaMenu config={cfg} lang="en" />);
    expect(screen.getByRole("button", { name: /Tematy/ })).not.toBeNull();
  });

  it("has no axe violations with the panel open (desktop)", async () => {
    const { container } = render(
      <nav aria-label="Główna nawigacja">
        <MegaMenu config={config} lang="pl" />
      </nav>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Tematy/ }));
    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });

  it("has no axe violations in the mobile accordion", async () => {
    const { container } = render(
      <nav aria-label="Główna nawigacja">
        <MegaMenu config={config} lang="en" mobile />
      </nav>,
    );
    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });
});
