// Karuzela z paskiem postępu: proporcje kadru i kolor akcentu. Strona czytała
// oba ustawienia, zanim panel miał dla nich kontrolki.
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Json, WidgetContent } from "@/lib/builder/types";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import { WIDGETS } from "@/lib/builder/registry";
import { ProgressCarouselView } from "@/components/builder/organisms/widget-view/ProgressCarouselView";
import { optionValues, selectWithOption } from "@/test/builder/panels";
import {
  ProgressCarouselEditor,
  PROGRESS_CAROUSEL_EDITOR_HANDLED_KEYS,
} from "../ProgressCarouselEditor";

vi.mock("@/components/ui/select", async () => {
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(await import("react"));
});
vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});

function renderEditor(c: WidgetContent) {
  const setContent = vi.fn<(key: string, value: Json) => void>();
  render(<ProgressCarouselEditor c={c} lang="pl" setContent={setContent} />);
  return setContent;
}

function renderView(c: WidgetContent) {
  const items = [{ value: "s1", img: "https://x/a.jpg", title_pl: "Most" }];
  const { container } = render(<ProgressCarouselView c={{ items, ...c }} lang="pl" paused />);
  const accent = (container.firstElementChild as HTMLElement).style.getPropertyValue(
    "--progress-carousel-accent",
  );
  return { frame: container.querySelector("figure")?.className ?? "", accent };
}

describe("proporcje kadru", () => {
  it("każda proporcja z listy zapisuje się i daje na stronie inny kadr", () => {
    const setContent = renderEditor({ ratio: "21/9" });
    const select = selectWithOption("1/1");
    expect(select.value).toBe("21/9");
    const ratios = optionValues(select);
    expect([...ratios].sort()).toEqual(["1/1", "16/9", "21/9", "3/2", "4/3"]);
    fireEvent.change(select, { target: { value: "1/1" } });
    expect(setContent.mock.calls).toEqual([["ratio", "1/1"]]);
    expect(new Set(ratios.map((ratio) => renderView({ ratio }).frame)).size).toBe(ratios.length);
  });

  it("bez zapisanej wartości panel i strona pokazują 16:9", () => {
    renderEditor({});
    expect(selectWithOption("1/1").value).toBe("16/9");
    expect(renderView({}).frame).toBe(renderView({ ratio: "16/9" }).frame);
  });
});

it("kolor akcentu zapisuje się i trafia na stronę, a pusty zostawia kolor marki", () => {
  const setContent = renderEditor({});
  fireEvent.change(screen.getByLabelText("Kolor akcentu (opcjonalny)", { selector: "input" }), {
    target: { value: "#ff0000" },
  });
  expect(setContent.mock.lastCall).toEqual(["accentColor", "#ff0000"]);
  expect(renderView({ accentColor: "#ff0000" }).accent).toBe("#ff0000");
  expect(renderView({ accentColor: "" }).accent).toBe("");
});

it("edytor rysuje wszystkie pola schematu, a nowy widget ma ich wartości", () => {
  const keys = (WIDGET_SCHEMAS["progress-carousel"] ?? []).map((field) => field.key);
  expect([...keys].sort()).toEqual(["accentColor", "ratio"]);
  expect(keys.filter((key) => !PROGRESS_CAROUSEL_EDITOR_HANDLED_KEYS.has(key))).toEqual([]);
  expect(WIDGETS.find((w) => w.type === "progress-carousel")?.defaults()).toMatchObject({
    ratio: "16/9",
    accentColor: "",
  });
});
