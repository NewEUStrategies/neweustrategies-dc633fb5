// Editable-canvas coverage for WidgetView: the inline <Editable> commit
// callbacks, ResizableBox sizing, and the editable branches of heading / text /
// button / nav-link / cta / dark-featured-card / newsletter that the read-only
// tests never reach.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CANVAS_TOOLS } from "@/components/admin/builder/ui/organisms/builder/canvasTools";
import { InlineEditProvider } from "@/components/builder/inlineEditContext";
import { WidgetView } from "@/components/builder/organisms/WidgetView";
import type { Device, WidgetNode, WidgetType, WidgetContent } from "@/lib/builder/types";

// Podział kodu (React.lazy) zamieniony na importy statyczne - bez tego pierwszy
// render leniwych widgetów pokazuje fallback Suspense i synchroniczne asercje
// widzą pustkę tam, gdzie w produkcji SSR wypełnia boundary. Lustro eager jest
// kontraktowo identyczne z rejestrem (src/lib/builder/ci/__tests__/eagerWidgetChunks.test.ts).
vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);

vi.mock("@/integrations/supabase/client", () => {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "in", "not", "order", "range", "limit"]) b[m] = () => b;
  b.then = (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null });
  // Realtime no-op: widgety zainteresowan (JoinUsForm / InterestsCustomizer
  // przez useInterests) subskrybuja postgres_changes przy montowaniu.
  const channel: Record<string, unknown> = {};
  channel.on = vi.fn(() => channel);
  channel.subscribe = vi.fn(() => channel);
  return {
    supabase: {
      from: () => b,
      rpc: async () => ({ data: [], error: null }),
      channel: vi.fn(() => channel),
      removeChannel: vi.fn(async () => "ok"),
    },
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: { defaultValue?: string }) => o?.defaultValue ?? k,
    i18n: { language: "pl" },
  }),
  // lib/i18n.ts (reached via the widget import graph) calls
  // `i18n.use(initReactI18next)` at module import - a full-module mock must
  // export a functional 3rd-party plugin stub or importing the suite throws.
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

let nextId = 0;
function renderEditable(type: WidgetType, content: WidgetContent, device: Device = "desktop") {
  const onContentChange = vi.fn();
  const node: WidgetNode = { id: `e-${nextId++}`, kind: "widget", type, content };
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const utils = render(
    <QueryClientProvider client={qc}>
      <InlineEditProvider onContentChange={onContentChange} tools={CANVAS_TOOLS}>
        <WidgetView
          node={node}
          lang="pl"
          device={device}
          editable
          onContentChange={onContentChange}
        />
      </InlineEditProvider>
    </QueryClientProvider>,
  );
  return { ...utils, onContentChange };
}

/** Edit the n-th contenteditable node and blur to fire its commit. */
function editAndBlur(container: HTMLElement, text: string, index = 0) {
  const editables = container.querySelectorAll<HTMLElement>("[contenteditable]");
  const el = editables[index];
  el.textContent = text;
  fireEvent.blur(el);
  return el;
}

afterEach(cleanup);

describe("WidgetView editable commits", () => {
  it("heading commits edited title text", () => {
    const { container, onContentChange } = renderEditable("heading", {
      text_pl: "Stary",
      tag: "h2",
    });
    editAndBlur(container, "Nowy nagłówek");
    expect(onContentChange).toHaveBeenCalledWith("text_pl", "Nowy nagłówek");
  });

  it("text commits sanitized html", () => {
    const { container, onContentChange } = renderEditable("text", { html_pl: "<p>stare</p>" });
    const el = container.querySelector<HTMLElement>("[contenteditable]")!;
    el.innerHTML = "<p>nowe</p>";
    fireEvent.blur(el);
    expect(onContentChange).toHaveBeenCalledWith("html_pl", expect.stringContaining("nowe"));
  });

  it("button renders an editable label inside a resizable box and commits", () => {
    const { container, onContentChange } = renderEditable("button", {
      label_pl: "Klik",
      widthPx: 120,
      heightPx: 40,
    });
    expect(container.querySelector('[role="slider"]')).toBeTruthy();
    editAndBlur(container, "Nowy");
    expect(onContentChange).toHaveBeenCalledWith("label_pl", "Nowy");
  });

  it("nav-link commits its edited label", () => {
    const { container, onContentChange } = renderEditable("nav-link", {
      label_pl: "Menu",
      variant: "primary",
      iconName: "Star",
    });
    editAndBlur(container, "Nawigacja");
    expect(onContentChange).toHaveBeenCalledWith("label_pl", "Nawigacja");
  });

  it.each([
    ["/kontakt", "A"],
    ["", "SPAN"],
  ])("nav-link with address '%s' keeps the page's tag, never an address", (href, tag) => {
    const { container } = renderEditable("nav-link", { label_pl: "Menu", href });
    const holder = container.querySelector("[contenteditable]")?.parentElement;
    expect(holder?.tagName).toBe(tag);
    expect(holder).not.toHaveAttribute("href");
  });

  it("cta commits both title and action edits", () => {
    const { container, onContentChange } = renderEditable("cta", {
      title_pl: "Tytuł",
      cta_pl: "Akcja",
      variant: "split",
      ctaWidthPx: 100,
      ctaHeightPx: 40,
    });
    const editables = container.querySelectorAll<HTMLElement>("[contenteditable]");
    editables[0].textContent = "Nowy tytuł";
    fireEvent.blur(editables[0]);
    editables[1].textContent = "Nowa akcja";
    fireEvent.blur(editables[1]);
    expect(onContentChange).toHaveBeenCalledWith("title_pl", "Nowy tytuł");
    expect(onContentChange).toHaveBeenCalledWith("cta_pl", "Nowa akcja");
  });

  it("cta w podglądzie telefonu ma przycisk na cały wiersz, jak na stronie", () => {
    const width = (device: Device) => {
      const { container } = renderEditable("cta", { title_pl: "Tytuł", cta_pl: "Akcja" }, device);
      return container.querySelector<HTMLElement>('[role="slider"]')?.parentElement?.style.width;
    };
    expect([width("mobile"), width("desktop")]).toEqual(["100%", "auto"]);
  });

  it("dark-featured-card commits its edited badge", () => {
    const { container, onContentChange } = renderEditable("dark-featured-card", {
      badge_pl: "WYRÓŻNIONE",
      title_pl: "Tytuł",
      image: "https://cdn.example.com/c.jpg",
    });
    editAndBlur(container, "NOWE");
    expect(onContentChange).toHaveBeenCalledWith("badge_pl", "NOWE");
  });

  it("renders editable newsletter previews for every variant", () => {
    for (const variant of ["inline", "card", "minimal", "icon-only", "icon"]) {
      expect(() => renderEditable("newsletter", { title_pl: "Newsletter", variant })).not.toThrow();
    }
  });
});

describe("WidgetView unknown widget", () => {
  it("renders nothing for an unhandled widget type", () => {
    const { container } = renderEditable("totally-unknown" as WidgetType, {});
    expect(container.firstChild).toBeNull();
  });
});
