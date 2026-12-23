// Wysyłka obrazu trwa sekundy, a redaktor w tym czasie pracuje dalej. Wynik ma
// trafić do widgetu i slajdu, przy którym wysłano plik, i nie może cofnąć
// niczego, co w dokumencie zmieniono w międzyczasie.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { WidgetContent, WidgetNode } from "@/lib/builder/types";

const upload = vi.hoisted(() => ({ finish: [] as Array<(url: string) => void> }));

vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});
vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});
vi.mock("@/lib/media/upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/media/upload")>()),
  uploadAndRegisterMedia: () =>
    new Promise((resolve) => {
      upload.finish.push((publicUrl) => resolve({ mediaId: "m-1", publicUrl }));
    }),
}));
vi.mock("@/lib/media/measureIntrinsicSize", () => ({
  measureIntrinsicSize: async () => ({ size: "", noRatio: false }),
}));
vi.mock("@/lib/media.functions", () => ({
  bulkMoveMedia: async () => ({}),
  bulkDeleteMedia: async () => ({}),
  createMediaFolder: async () => ({}),
  registerMediaUpload: async () => ({}),
  updateMediaMeta: async () => ({}),
}));
vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const db = supabaseFromStub();
  return {
    supabase: {
      from: (table: string) => db.from(table),
      auth: {
        getSession: async () => ({ data: { session: { user: { id: "u-1" } } }, error: null }),
      },
    },
  };
});
vi.mock("@/hooks/useAuth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useAuth")>()),
  useRequiredTenant: () => "tenant-test",
  useCurrentTenantId: () => "tenant-test",
}));
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const { serverFnStubModule } = await import("@/test/serverFnHarness");
  return { ...actual, ...serverFnStubModule(), useServerFn: () => async () => ({}) };
});
vi.mock("../ui/organisms/WidgetLivePreview", () => ({ WidgetLivePreview: () => null }));

import { ElementOptions } from "../ui/organisms/ElementOptions";

const widget = (id: string, type: WidgetNode["type"], content: WidgetContent): WidgetNode => ({
  id,
  kind: "widget",
  type,
  content,
});

/** Panel opcji nad listą widgetów - zapis idzie do bieżącego dokumentu, jak w edytorze. */
function renderOptions(initial: WidgetNode[]) {
  const current = { widgets: initial, select: (_id: string) => {} };
  const noop = () => {};
  function Host() {
    const [selected, setSelected] = useState(initial[0].id);
    const [widgets, setWidgets] = useState(initial);
    const doc = useRef(initial);
    current.select = setSelected;
    const active = widgets.find((w) => w.id === selected);
    return (
      <ElementOptions
        path={active ? [{ kind: "widget", node: active, n: 1 }] : []}
        lang="pl"
        device="desktop"
        mode="light"
        onModeChange={noop}
        tab="content"
        onTabChange={noop}
        actions={[]}
        onSelect={noop}
        operations={{
          updateWidget: (id, mut) => {
            const next = structuredClone(doc.current);
            const target = next.find((w) => w.id === id);
            if (target) mut(target);
            doc.current = next;
            current.widgets = next;
            setWidgets(next);
            return true;
          },
          updateSection: () => true,
          updateInnerSection: () => true,
          updateColumn: () => true,
        }}
      />
    );
  }
  renderWithQueryClient(<Host />);
  return {
    select: (id: string) => act(async () => current.select(id)),
    content: (id: string) => current.widgets.find((w) => w.id === id)?.content ?? {},
  };
}

const sendFile = () =>
  act(async () => {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("test: brak pola pliku");
    fireEvent.change(input, {
      target: { files: [new File(["x"], "nowe.png", { type: "image/png" })] },
    });
  });

/** Lista slajdów pokazuje formularz otwartej pozycji. */
const open = (title: string) => {
  const row = Array.from(document.querySelectorAll("li button[aria-expanded]")).find(
    (button) => button.textContent === title,
  );
  if (!row) throw new Error(`test: brak pozycji ${title}`);
  if (row.getAttribute("aria-expanded") !== "true") fireEvent.click(row);
};
const press = (action: string) => {
  const button = document.querySelector(`[data-item-action="${action}"]:not([disabled])`);
  if (!button) throw new Error(`test: brak przycisku ${action}`);
  fireEvent.click(button);
};

const NEW = "https://cdn.test/nowe.png";
const finish = () => act(async () => upload.finish.shift()?.(NEW));

const slide = (n: number) => ({ image: `https://cdn.test/${n}.jpg`, title_pl: `Slajd ${n}` });
const slides = (content: WidgetContent) =>
  (content.items as Array<{ image: string; title_pl: string }>).map((it) => [
    it.title_pl,
    it.image,
  ]);

beforeEach(() => {
  upload.finish.length = 0;
});

describe("wysyłka obrazu a dalsza praca redaktora", () => {
  it("obraz trafia do widgetu, przy którym go wysłano, choć zaznaczono już inny", async () => {
    const panel = renderOptions([
      widget("a", "image", { src: "https://cdn.test/a.jpg" }),
      widget("b", "image", { src: "https://cdn.test/b.jpg" }),
    ]);
    await sendFile();
    await panel.select("b");
    await finish();
    expect(panel.content("a").src).toBe(NEW);
    expect(panel.content("b").src).toBe("https://cdn.test/b.jpg");
  });

  it("obraz slajdu nie cofa tekstów wpisanych w trakcie wysyłki", async () => {
    const panel = renderOptions([
      widget("s", "slider", { source: "manual", items: [slide(1), slide(2)] }),
    ]);
    open("Slajd 1");
    await sendFile();
    open("Slajd 2");
    fireEvent.change(screen.getByDisplayValue("Slajd 2"), { target: { value: "Zmieniony" } });
    await finish();
    expect(slides(panel.content("s"))).toEqual([
      ["Slajd 1", NEW],
      ["Zmieniony", "https://cdn.test/2.jpg"],
    ]);
  });

  it("obraz slajdu nie cofa tekstów także po zamknięciu i ponownym otwarciu panelu", async () => {
    const panel = renderOptions([
      widget("s", "slider", { source: "manual", items: [slide(1), slide(2)] }),
      widget("b", "image", {}),
    ]);
    open("Slajd 1");
    await sendFile();
    await panel.select("b");
    await panel.select("s");
    open("Slajd 2");
    fireEvent.change(screen.getByDisplayValue("Slajd 2"), { target: { value: "Zmieniony" } });
    await finish();
    expect(slides(panel.content("s"))).toEqual([
      ["Slajd 1", NEW],
      ["Zmieniony", "https://cdn.test/2.jpg"],
    ]);
  });

  it("obraz idzie za przestawionym slajdem", async () => {
    const panel = renderOptions([
      widget("s", "slider", { source: "manual", items: [slide(1), slide(2)] }),
    ]);
    open("Slajd 1");
    await sendFile();
    press("moveDown");
    await finish();
    expect(slides(panel.content("s"))).toEqual([
      ["Slajd 2", "https://cdn.test/2.jpg"],
      ["Slajd 1", NEW],
    ]);
  });

  it("obraz usuniętego slajdu nie zastępuje obrazu sąsiada", async () => {
    const panel = renderOptions([
      widget("s", "slider", { source: "manual", items: [slide(1), slide(2)] }),
    ]);
    open("Slajd 1");
    await sendFile();
    press("remove");
    await finish();
    expect(slides(panel.content("s"))).toEqual([["Slajd 2", "https://cdn.test/2.jpg"]]);
  });
});
