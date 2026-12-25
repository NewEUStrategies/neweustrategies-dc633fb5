// Grupy opcji: zwinięcie dotyczy sposobu pracy, więc obowiązuje dla każdego
// elementu i przeżywa przeładowanie, ale nie może ukryć zmienionych ustawień.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PanelSection } from "../PanelSection";
import { resetPanelSections, setPanelSectionOpen } from "../panelSections";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

const section = (props: { defaultOpen?: boolean; modified?: boolean } = {}) => (
  <PanelSection id="spacing" title="Odstępy" {...props}>
    <p>pola odstępów</p>
  </PanelSection>
);
const header = () => screen.getByRole("button", { name: /Odstępy/ });
const body = () => screen.queryByText("pola odstępów");

beforeEach(() => {
  localStorage.clear();
  resetPanelSections();
});

describe("PanelSection", () => {
  it("zwinięta grupa nie ma pól ani w panelu, ani w kolejności Tab", () => {
    render(section());
    expect(header()).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(header());
    expect(header()).toHaveAttribute("aria-expanded", "false");
    expect(header()).not.toHaveAttribute("aria-controls");
    expect(body()).toBeNull();
  });

  it("wybór redaktora obowiązuje także przy następnym elemencie i po przeładowaniu", () => {
    const first = render(section({ defaultOpen: false }));
    fireEvent.click(header());
    first.unmount();
    resetPanelSections();
    render(section({ defaultOpen: false }));
    expect(body()).toBeInTheDocument();
  });

  it("skok do pola z kanwy rozwija grupę, zanim redaktor ją zobaczy", () => {
    render(section({ defaultOpen: false }));
    act(() => setPanelSectionOpen("spacing", true));
    expect(body()).toBeInTheDocument();
  });

  it("zwinięta grupa mówi, że w środku jest zmienione ustawienie", () => {
    render(section({ defaultOpen: false, modified: true }));
    expect(screen.getByRole("img", { name: "editorPanel.options.modified" })).toBeInTheDocument();
  });

  it("uszkodzony zapis w przeglądarce daje stan domyślny", () => {
    localStorage.setItem("editor.options.sections", '["spacing"');
    resetPanelSections();
    render(section());
    expect(body()).toBeInTheDocument();
  });
});
