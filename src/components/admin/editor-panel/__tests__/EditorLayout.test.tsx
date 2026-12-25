// Budowa wspólnego lewego panelu: te same zakładki, pasek ikon, struktura
// i skróty w „CMS Elementor” i „CMS Gutenberg”.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorLayout } from "../EditorLayout";
import { PANEL_WIDTH, useEditorPanel } from "../useEditorPanel";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

function Editor({
  selected = null,
  withDocument = false,
  withReview = false,
}: {
  selected?: string | null;
  withDocument?: boolean;
  withReview?: boolean;
}) {
  const panel = useEditorPanel({
    selectionId: selected,
    hasDocument: withDocument,
    hasReview: withReview,
  });
  return (
    <>
      <input aria-label="Tytuł wpisu" />
      <EditorLayout
        panel={panel}
        library={<p>biblioteka</p>}
        options={selected ? <p>opcje: {selected}</p> : null}
        selectionLabel={selected}
        documentPane={withDocument ? <p>ustawienia wpisu</p> : undefined}
        reviewPane={withReview ? <p>ocena tekstu</p> : undefined}
        structure={<p>drzewo</p>}
        tourAnchor="palette"
      >
        <p>kanwa</p>
      </EditorLayout>
    </>
  );
}

const panel = () => screen.getByRole("complementary", { name: "editorPanel.label" });
const button = (name: string) => screen.getByRole("button", { name });
const tabs = () => screen.getAllByRole("tab").map((tab) => tab.textContent);
const pressStructure = (target: Element | Window = window) =>
  fireEvent.keyDown(target, { code: "KeyO", key: "Ø", shiftKey: true, altKey: true });

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("zakładki", () => {
  it("„Dokument” pojawia się tylko w edytorze, który ma ustawienia dokumentu", () => {
    const view = render(<Editor />);
    expect(tabs()).toEqual(["editorPanel.tabs.library", "editorPanel.tabs.options"]);
    view.rerender(<Editor withDocument />);
    expect(tabs()).toEqual([
      "editorPanel.tabs.library",
      "editorPanel.tabs.options",
      "editorPanel.tabs.document",
    ]);
  });

  it("otwarta „Ocena” zostaje przy klikaniu w tekst i po odznaczeniu", () => {
    const view = render(<Editor withDocument withReview />);
    expect(tabs()).toHaveLength(4);
    expect(screen.queryByText("ocena tekstu")).toBeNull();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "editorPanel.tabs.review" }));
    expect(screen.getByText("ocena tekstu")).toBeInTheDocument();
    view.rerender(<Editor withDocument withReview selected="akapit" />);
    expect(screen.getByText("ocena tekstu")).toBeInTheDocument();
    view.rerender(<Editor withDocument withReview />);
    expect(screen.getByText("ocena tekstu")).toBeInTheDocument();
  });

  it("wybór „Oceny” nie zostawia pustego panelu w edytorze, który jej nie ma", () => {
    localStorage.setItem("editor.panel.resting", "review");
    render(<Editor />);
    expect(screen.getByText("biblioteka")).toBeInTheDocument();
  });

  it("„Opcje” bez zaznaczenia mówią, co zrobić, i odsyłają do biblioteki", () => {
    render(<Editor />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "editorPanel.tabs.options" }));
    expect(screen.getByText("editorPanel.options.emptyTitle")).toBeInTheDocument();
    fireEvent.click(button("editorPanel.options.toLibrary"));
    expect(screen.getByText("biblioteka")).toBeInTheDocument();
  });

  it("zaznaczenie na kanwie pokazuje opcje tego elementu", () => {
    const view = render(<Editor />);
    view.rerender(<Editor selected="Nagłówek" />);
    expect(screen.getByText("opcje: Nagłówek")).toBeInTheDocument();
  });
});

describe("zwinięty panel", () => {
  it("jest paskiem nazwanych ikon i mówi, co jest zaznaczone", () => {
    render(<Editor selected="Nagłówek" />);
    fireEvent.click(button("editorPanel.collapse"));
    expect(screen.queryByText("opcje: Nagłówek")).toBeNull();
    expect(within(panel()).getAllByRole("button")).toHaveLength(4);
    fireEvent.click(button("editorPanel.tabs.options. editorPanel.selectionMark(name=Nagłówek)"));
    expect(screen.getByText("opcje: Nagłówek")).toBeInTheDocument();
  });

  it("ikona struktury otwiera panel od razu z drzewem", () => {
    render(<Editor />);
    fireEvent.click(button("editorPanel.collapse"));
    fireEvent.click(button("editorPanel.structure.title"));
    expect(screen.getByText("drzewo")).toBeInTheDocument();
    expect(screen.getByText("biblioteka")).toBeInTheDocument();
  });
});

describe("skrót struktury", () => {
  it("otwiera i zamyka drzewo", () => {
    render(<Editor />);
    pressStructure();
    expect(screen.getByText("drzewo")).toBeInTheDocument();
    pressStructure();
    expect(screen.queryByText("drzewo")).toBeNull();
  });

  it("nie działa, gdy redaktor pisze poza edytorem", () => {
    render(<Editor />);
    pressStructure(screen.getByRole("textbox", { name: "Tytuł wpisu" }));
    expect(screen.queryByText("drzewo")).toBeNull();
  });
});

describe("szerokość panelu", () => {
  const handle = () => screen.getByRole("separator", { name: "editorPanel.resize" });
  const width = () => Number(handle().getAttribute("aria-valuenow"));

  it.each([
    ["ArrowRight", PANEL_WIDTH.initial + PANEL_WIDTH.step],
    ["ArrowLeft", PANEL_WIDTH.initial - PANEL_WIDTH.step],
    ["Home", PANEL_WIDTH.min],
    ["End", PANEL_WIDTH.max],
  ])("klawisz %s ustawia %i px", (key, expected) => {
    render(<Editor />);
    fireEvent.keyDown(handle(), { key });
    expect(width()).toBe(expected);
  });

  it("dwuklik przywraca szerokość domyślną", () => {
    render(<Editor />);
    fireEvent.keyDown(handle(), { key: "End" });
    fireEvent.doubleClick(handle());
    expect(width()).toBe(PANEL_WIDTH.initial);
  });
});

it("na wąskim ekranie treść panelu otwiera się jako okno z nazwą", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  render(<Editor selected="Nagłówek" />);
  expect(screen.queryByText("opcje: Nagłówek")).toBeNull();
  fireEvent.click(button("editorPanel.expand"));
  const sheet = screen.getByRole("dialog", { name: "editorPanel.label" });
  expect(within(sheet).getByText("opcje: Nagłówek")).toBeInTheDocument();
});
