// Wysyłka obrazu trwa sekundy, a redaktor w tym czasie pracuje dalej: przechodzi
// do drugiej wersji językowej, zaznacza inny blok, dopisuje tekst. Wynik ma
// trafić tam, gdzie wysłano plik, i nie może cofnąć niczego, co zmieniono
// w międzyczasie. To samo dla CMS Elementor: `builder/__tests__/uploadTarget`.
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Block } from "@/lib/blocks/types";
import { blockRow, paragraph } from "@/test/blockCanvas";
import { localized, mountEditor } from "@/test/blockEditor";
import { realT } from "@/test/i18nReal";

const upload = vi.hoisted(() => ({ finish: [] as Array<(url: string) => void> }));

vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});
vi.mock("@/lib/media/upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/media/upload")>()),
  uploadAndRegisterMedia: () =>
    new Promise((resolve) => {
      upload.finish.push((publicUrl) => resolve({ mediaId: "m-1", publicUrl }));
    }),
}));
vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const db = supabaseFromStub();
  return {
    supabase: {
      from: (table: string) => db.from(table),
      auth: {
        getSession: async () => ({ data: { session: { user: { id: "u-1" } } }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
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

const t = realT("pl");
const NEW = "https://cdn.test/nowe.png";

const cover = (title: string): Block => ({ id: "c", type: "cover", data: { url: "", title } });
const carousel = (...urls: string[]): Block => ({
  id: "k",
  type: "image-carousel",
  data: { items: urls.map((url) => ({ url, caption: `Podpis ${url}` })) },
});

const sendFile = async () => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("test: brak pola pliku");
  fireEvent.change(input, {
    target: { files: [new File(["x"], "nowe.png", { type: "image/png" })] },
  });
  await waitFor(() => expect(upload.finish).toHaveLength(1));
};
const finish = () =>
  act(async () => {
    upload.finish.shift()?.(NEW);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const openLang = (lang: "pl" | "en") =>
  fireEvent.click(screen.getByRole("button", { name: t(`common.lang.${lang}`) }));

beforeEach(() => {
  upload.finish.length = 0;
});

describe("wysyłka obrazu a dalsza praca redaktora (CMS Gutenberg)", () => {
  it("obraz trafia do wersji językowej, przy której go wysłano, choć blok ma to samo id", async () => {
    const editor = mountEditor(localized([cover("Tytuł")], [cover("Title")]));
    fireEvent.click(blockRow("c"));
    await sendFile();
    openLang("en");
    await finish();
    expect(editor.value.pl.blocks[0].data).toMatchObject({ title: "Tytuł", url: NEW });
    expect(editor.value.en.blocks[0].data).toEqual({ title: "Title", url: "" });
  });

  it("obraz nie ginie, gdy druga wersja językowa nie ma tego bloku", async () => {
    const editor = mountEditor(localized([cover("Tytuł")], [paragraph("e", "Text")]));
    fireEvent.click(blockRow("c"));
    await sendFile();
    openLang("en");
    await finish();
    expect(editor.value.pl.blocks[0].data.url).toBe(NEW);
    expect(editor.value.en.blocks).toEqual([paragraph("e", "Text")]);
  });

  it("obraz nie cofa tekstu wpisanego po powrocie do bloku", async () => {
    const editor = mountEditor(localized([cover("Stary"), paragraph("p", "x")]));
    fireEvent.click(blockRow("c"));
    await sendFile();
    fireEvent.click(blockRow("p"));
    fireEvent.click(blockRow("c"));
    fireEvent.change(screen.getByDisplayValue("Stary"), { target: { value: "Nowy" } });
    await finish();
    expect(editor.value.pl.blocks[0].data).toMatchObject({ title: "Nowy", url: NEW });
  });

  it("obraz pozycji listy trafia do niej, a sąsiednie pozycje zachowują nowsze zmiany", async () => {
    const editor = mountEditor(localized([carousel("a", "b"), paragraph("p", "x")]));
    fireEvent.click(blockRow("k"));
    const openItem = (n: number) =>
      fireEvent.click(document.querySelectorAll("li button[aria-expanded]")[n]);
    openItem(0);
    await sendFile();
    fireEvent.click(blockRow("p"));
    fireEvent.click(blockRow("k"));
    openItem(1);
    fireEvent.change(screen.getByDisplayValue("Podpis b"), { target: { value: "Zmieniony" } });
    await finish();
    expect(editor.value.pl.blocks[0].data.items).toMatchObject([
      { url: NEW, caption: "Podpis a" },
      { url: "b", caption: "Zmieniony" },
    ]);
  });

  it("obraz usuniętego w międzyczasie bloku nie zmienia dokumentu", async () => {
    const editor = mountEditor(localized([cover("Tytuł"), paragraph("p", "x")]));
    fireEvent.click(blockRow("c"));
    await sendFile();
    fireEvent.keyDown(blockRow("c"), { key: "Delete" });
    const left = editor.value.pl.blocks;
    expect(left).toEqual([paragraph("p", "x")]);
    await finish();
    expect(editor.value.pl.blocks).toBe(left);
  });
});
