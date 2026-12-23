// Edytor tekstu sformatowanego i edytor obrazka.
//
//  1. TEKST SFORMATOWANY - przycisk liczy BLOKI (napis z uszkodzonego zapisu
//     też ma `length`), a zapis edytora bloków wraca jako `doc`.
//  2. OBRAZEK - podgląd jasny/ciemny z zapasem na drugi wariant, wyrównanie.
//
// Granice: Supabase (łańcuch z `@/test/supabaseChain`), atrapy Radix
// Select/Switch, i18n jako echo klucza, tenant i server fny jak w sąsiednich
// testach. Edytor bloków (`PostBlockEditor`, leniwy chunk z własnymi testami)
// jest atrapą - tu liczy się tylko to, co panel mu podaje i co zapisuje.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useState, type ReactNode } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { ok, supabaseFromStub, type SupabaseFromStub } from "@/test/supabaseChain";
import type { Json, WidgetNode } from "@/lib/builder/types";
import type { LocalizedBlocks } from "@/lib/blocks/types";
import { RichTextEditor } from "../RichTextEditor";
import { ImageEditor } from "../ImageEditor";

const db: { current: SupabaseFromStub } = { current: supabaseFromStub() };

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(React);
});
vi.mock("@/components/ui/switch", async () => {
  const React = await import("react");
  const { radixSwitchStub } = await import("@/test/reactStubs");
  return radixSwitchStub(React);
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.current.from(table) },
}));
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const { serverFnStubModule } = await import("@/test/serverFnHarness");
  return { ...actual, ...serverFnStubModule(), useServerFn: () => async () => ({}) };
});
vi.mock("@/hooks/useAuth", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useRequiredTenant: () => "tenant-test",
    useCurrentTenantId: () => "tenant-test",
  };
});
vi.mock("@/components/admin/blocks/PostBlockEditor", () => ({
  PostBlockEditor: ({
    value,
    onChange,
  }: {
    value: LocalizedBlocks;
    onChange: (next: LocalizedBlocks) => void;
  }) => (
    <div data-testid="edytor-blokow">
      <span data-testid="bloki-pl">{value.pl.blocks.length}</span>
      <span data-testid="bloki-en">{value.en.blocks.length}</span>
      <button
        type="button"
        onClick={() =>
          onChange({
            pl: {
              ...value.pl,
              blocks: [{ id: "b1", type: "paragraph", data: { text: "Akapit" } }],
            },
            en: value.en,
          } as LocalizedBlocks)
        }
      >
        dopisz akapit
      </button>
    </div>
  ),
}));

type Editor = (props: {
  c: WidgetNode["content"];
  lang: "pl" | "en";
  setContent: (k: string, v: Json) => void;
}) => ReactNode;

function renderStateful(Editor: Editor, initial: WidgetNode["content"], lang: "pl" | "en" = "pl") {
  const written: Array<[string, Json]> = [];
  function Host() {
    const [content, setContent] = useState<WidgetNode["content"]>(initial);
    return (
      <Editor
        c={content}
        lang={lang}
        setContent={(k, v) => {
          written.push([k, v]);
          setContent((prev) => ({ ...prev, [k]: v }));
        }}
      />
    );
  }
  const view = renderWithQueryClient(<Host />);
  const last = (key: string) => written.filter(([k]) => k === key).at(-1)?.[1];
  return { ...view, written, last };
}

beforeEach(() => {
  db.current = supabaseFromStub();
  db.current.setResponse("pages", ok([]));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("RichTextEditor - dokument bloków", () => {
  const doc = (pl: unknown, en: unknown): Json =>
    ({
      pl: { version: 1, blocks: pl },
      en: { version: 1, blocks: en },
    }) as unknown as Json;

  it("przycisk pokazuje liczbę bloków obu wersji", () => {
    renderStateful(RichTextEditor as Editor, { doc: doc([{}, {}], [{}]) });
    expect(
      screen.getByRole("button", { name: "builder.richTextEditor.edit(en=1,pl=2)" }),
    ).toBeInTheDocument();
  });

  it("napis zamiast listy bloków liczy się jako zero, nie liczba znaków", () => {
    renderStateful(RichTextEditor as Editor, { doc: doc("uszkodzone", null) });
    expect(
      screen.getByRole("button", { name: "builder.richTextEditor.edit(en=0,pl=0)" }),
    ).toBeInTheDocument();
  });

  it("dokument, który nie jest obiektem, otwiera pusty edytor obu wersji", async () => {
    renderStateful(RichTextEditor as Editor, { doc: ["nie", "obiekt"] });
    fireEvent.click(screen.getByRole("button", { name: /builder\.richTextEditor\.edit/ }));
    expect(await screen.findByTestId("edytor-blokow")).toBeInTheDocument();
    expect(screen.getByTestId("bloki-pl").textContent).toBe("0");
    expect(screen.getByTestId("bloki-en").textContent).toBe("0");
  });

  it("zapis edytora bloków wraca do treści widgetu jako `doc`", async () => {
    const { written } = renderStateful(RichTextEditor as Editor, {});
    fireEvent.click(screen.getByRole("button", { name: /builder\.richTextEditor\.edit/ }));
    fireEvent.click(await screen.findByRole("button", { name: "dopisz akapit" }));
    expect(written).toHaveLength(1);
    const [key, value] = written[0]!;
    expect(key).toBe("doc");
    const saved = value as unknown as LocalizedBlocks;
    expect(saved.pl.blocks).toEqual([{ id: "b1", type: "paragraph", data: { text: "Akapit" } }]);
    expect(saved.en.blocks).toEqual([]);
    // Otwarte okno ukrywa resztę strony przed czytnikiem (`aria-hidden`),
    // dlatego przycisk pod spodem szukamy z `hidden: true`.
    expect(
      screen.getByRole("button", { name: "builder.richTextEditor.edit(en=0,pl=1)", hidden: true }),
    ).toBeInTheDocument();
  });
});

describe("ImageEditor - podgląd i wyrównanie", () => {
  /** Obraz w ramce podglądu (sloty niżej mają własne miniatury). */
  const preview = (): HTMLImageElement | null =>
    screen
      .getByText("builder.imageEditor.preview")
      .parentElement?.parentElement?.querySelector("img") ?? null;

  it("podgląd jasny pokazuje obraz jasny, ciemny - wariant ciemny", () => {
    renderStateful(ImageEditor, {
      src: "https://cdn.test/l.png",
      srcDark: "https://cdn.test/d.png",
    });
    expect(preview()?.getAttribute("src")).toBe("https://cdn.test/l.png");
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(preview()?.getAttribute("src")).toBe("https://cdn.test/d.png");
    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(preview()?.getAttribute("src")).toBe("https://cdn.test/l.png");
  });

  it("bez wariantu ciemnego podgląd ciemny pokazuje obraz jasny", () => {
    renderStateful(ImageEditor, { src: "https://cdn.test/l.png" });
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(preview()?.getAttribute("src")).toBe("https://cdn.test/l.png");
  });

  it("bez żadnego obrazu podgląd mówi, że obrazu brak", () => {
    renderStateful(ImageEditor, {});
    expect(screen.getByText("builder.imageEditor.noImage")).toBeInTheDocument();
  });

  it.each([
    ["builder.common.left", "left"],
    ["builder.common.right", "right"],
  ] as const)("przycisk %s zapisuje wyrównanie", (name, saved) => {
    const { written } = renderStateful(ImageEditor, {});
    fireEvent.click(screen.getByRole("button", { name }));
    expect(written).toEqual([["align", saved]]);
  });

  it("suwaki szerokości i wysokości zapisują wartość krokiem z klawiatury", () => {
    const { written } = renderStateful(ImageEditor, { widthPx: 300, heightPx: 100 });
    const [width, height] = screen.getAllByRole("slider");
    fireEvent.keyDown(width!, { key: "ArrowRight" });
    fireEvent.keyDown(height!, { key: "ArrowLeft" });
    expect(written).toEqual([
      ["widthPx", 310],
      ["heightPx", 98],
    ]);
  });
});
