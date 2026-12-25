// Edycja zbiorcza tytułów i opisów na ZAMONTOWANEJ trasie `/admin/seo/content`.
//
// Montujemy trasę, a nie sam edytor, bo główna obietnica leży na ich styku:
// zmiany trzyma trasa, wiersz pisany pod filtrem „brak opisu" ma na liście
// zostać, a odrzucony zapis ma zostać przy wierszu z powodem. Reguły zmian
// i pliku mają własne testy (`seoBulkEdit`, `seoBulkCsv`), zapis - swój
// (`contentFunctions.seoBulk`).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderRoute } from "@/test/routeHarness";
import { DEFAULT_SEO_SETTINGS } from "@/lib/seo/settings";
import { SEO_BULK_BATCH } from "@/lib/seo/limits";
import { Route } from "@/routes/admin.seo.content";

type Saved = { data: { items: Array<{ kind: string; id: string; fields: object }> } };

const h = vi.hoisted(() => ({
  posts: [] as Array<Record<string, unknown>>,
  pages: [] as Array<Record<string, unknown>>,
  settings: null as unknown,
  reading: { homepage_mode: "latest_posts", homepage_page_id: "", homepage_page_slug: "" },
  save: vi.fn(),
  download: vi.fn(),
  confirm: vi.fn(),
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("@/hooks/useAuth", () => ({ useRequiredTenant: () => "t-1" }));
vi.mock("@/lib/admin/useSettings", () => ({
  useSettings: (key: string) => ({ query: { data: key === "reading" ? h.reading : h.settings } }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: "posts" | "pages") => {
      const link: Record<string, unknown> = {};
      for (const method of ["select", "eq", "is", "order", "limit"]) link[method] = () => link;
      link.then = (resolve: (value: unknown) => unknown) =>
        resolve({ data: h[table], error: null, count: h[table].length });
      return link;
    },
  },
}));
vi.mock("@/lib/content.functions", () => ({ bulkUpdateSeo: h.save }));
vi.mock("@/lib/files/downloadBlob", () => ({ downloadTextFile: h.download }));
vi.mock("@/lib/appDialogs", () => ({ confirmDialog: h.confirm }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

const V1 = "2026-12-01T10:00:00+00:00";
const V2 = "2026-12-02T10:00:00+00:00";

const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  slug: `wpis-${id}`,
  title_pl: `Tytuł ${id}`,
  title_en: `Title ${id}`,
  excerpt_pl: null,
  excerpt_en: null,
  status: "published",
  seo_title_pl: null,
  seo_title_en: null,
  seo_description_pl: null,
  seo_description_en: null,
  seo_noindex: false,
  updated_at: V1,
  published_at: V1,
  ...over,
});

const allSaved = ({ data }: Saved) =>
  Promise.resolve({
    results: data.items.map(({ kind, id }) => ({ kind, id, status: "saved", updatedAt: V2 })),
  });

beforeEach(() => {
  vi.clearAllMocks();
  h.settings = DEFAULT_SEO_SETTINGS;
  h.posts = [row("p1"), row("p2")];
  h.pages = [];
  h.save.mockImplementation(allSaved);
});
afterEach(cleanup);

async function openEditor() {
  const view = renderRoute({
    route: Route,
    path: "/admin/seo/content",
    initialEntry: "/admin/seo/content",
  });
  await screen.findAllByText("Tytuł p1");
  fireEvent.click(screen.getByRole("button", { name: "adminSeoHub.bulkEdit" }));
  await screen.findByRole("group", { name: "adminSeoBulk.language" });
  return view;
}

const bulkRow = (id: string) =>
  within(document.querySelector<HTMLElement>(`[data-seo-bulk-row="${id}"]`)!);
const field = (id: string, name: "title" | "description", lang = "PL") =>
  bulkRow(id).getByLabelText<HTMLInputElement>(new RegExp(`admin\\.seo\\.${name}Label ${lang}`));
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const saveButton = () => screen.getByRole("button", { name: "adminSeoBulk.save" });

function importFile(text: string) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [new File([text], "seo.csv")] } });
}

describe("pisanie", () => {
  it("puste pole podpowiada tekst, którego użyje strona, a pasek zapisu czeka na zmianę", async () => {
    await openEditor();
    expect(field("p1", "title").placeholder).toBe("Tytuł p1");
    expect(screen.queryByRole("button", { name: "adminSeoBulk.save" })).toBeNull();

    type(field("p1", "title"), "Nowy tytuł");
    expect(screen.getByText("adminSeoBulk.changes(n=1)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(field("p1", "title", "EN").placeholder).toBe("Title p1");
    expect(bulkRow("p1").getByText("adminSeoBulk.unsaved(langs=PL)")).toBeTruthy();
  });

  it("wiersz pisany pod filtrem „brak opisu” zostaje na liście, nawet gdy opis dopisał ktoś inny", async () => {
    const view = await openEditor();
    fireEvent.click(screen.getByRole("button", { name: /admin\.seoOverview\.tileMissingDesc/ }));
    type(field("p1", "description"), "Mój opis");
    // Odświeżenie w tle: obie treści przestały pasować do filtra.
    const filled = { seo_description_pl: "Cudzy", seo_description_en: "Other", updated_at: V2 };
    h.posts = [row("p1", filled), row("p2", filled)];
    await act(() => view.queryClient.refetchQueries());
    await waitFor(() => expect(document.querySelectorAll("[data-seo-bulk-row]")).toHaveLength(1));
    expect(field("p1", "description").value).toBe("Mój opis");
  });

  it("wyjście z trybu edycji nie kasuje zmian", async () => {
    await openEditor();
    type(field("p1", "title"), "Nowy tytuł");
    fireEvent.click(screen.getByRole("button", { name: "adminSeoHub.bulkDone" }));
    const back = screen.getByRole("button", { name: /adminSeoHub\.bulkEdit/ });
    expect(back.textContent).toContain("1");
    fireEvent.click(back);
    await waitFor(() => expect(field("p1", "title").value).toBe("Nowy tytuł"));
  });

  it("„Odrzuć” pyta i dopiero po potwierdzeniu cofa wszystko", async () => {
    await openEditor();
    type(field("p1", "title"), "Nowy tytuł");
    h.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "adminSeoBulk.discard" }));
    await waitFor(() => expect(h.confirm).toHaveBeenCalledTimes(1));
    expect(field("p1", "title").value).toBe("Nowy tytuł");
    fireEvent.click(screen.getByRole("button", { name: "adminSeoBulk.discard" }));
    await waitFor(() => expect(field("p1", "title").value).toBe(""));
  });
});

describe("zapis", () => {
  it("częściowa odmowa: zapisane znika ze zmian, konflikt zostaje z powodem i czeka na decyzję", async () => {
    await openEditor();
    type(field("p1", "title"), "Pierwszy");
    type(field("p2", "title"), "Drugi");
    h.save.mockImplementation(({ data }: Saved) => {
      // W bazie stoi już cudza wersja - tę pokaże odświeżona lista.
      h.posts = [
        row("p1", { seo_title_pl: "Pierwszy", updated_at: V2 }),
        row("p2", { seo_title_pl: "Cudzy", updated_at: V2 }),
      ];
      return Promise.resolve({
        results: data.items.map(({ kind, id }) =>
          id === "p1"
            ? { kind, id, status: "saved", updatedAt: V2 }
            : { kind, id, status: "conflict" },
        ),
      });
    });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(h.toast.warning).toHaveBeenCalledWith("adminSeoBulk.savedPartly(saved=1,total=2)"),
    );
    expect(h.save.mock.calls[0][0].data.items).toEqual([
      { kind: "post", id: "p1", baseUpdatedAt: V1, fields: { seo_title_pl: "Pierwszy" } },
      { kind: "post", id: "p2", baseUpdatedAt: V1, fields: { seo_title_pl: "Drugi" } },
    ]);
    expect(screen.getByText("adminSeoBulk.changes(n=1)")).toBeTruthy();
    expect(bulkRow("p1").queryByText("adminSeoBulk.undo")).toBeNull();
    expect(field("p2", "title").value).toBe("Drugi");
    expect(bulkRow("p2").getByText("adminSeoBulk.conflict")).toBeTruthy();
    await waitFor(() => expect(bulkRow("p2").getByText(/Cudzy/)).toBeTruthy());
    // Konfliktu nie da się zapisać bez decyzji.
    expect(saveButton()).toHaveProperty("disabled", true);

    h.save.mockImplementation(allSaved);
    fireEvent.click(bulkRow("p2").getByRole("button", { name: "adminSeoBulk.useMine" }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(h.save.mock.calls[1][0].data.items[0]).toMatchObject({ id: "p2", baseUpdatedAt: V2 });
  });

  it("duży zestaw idzie w porcjach, a redaktor widzi jeden wynik", async () => {
    h.posts = Array.from({ length: SEO_BULK_BATCH + 5 }, (_, index) => row(`p${index + 1}`));
    await openEditor();
    importFile(
      [
        "id,seo_title_pl",
        ...h.posts.map(({ id }) => `${String(id)},Tytuł z pliku ${String(id)}`),
      ].join("\n"),
    );
    await screen.findByText(`adminSeoBulk.changes(n=${SEO_BULK_BATCH + 5})`);
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(h.toast.success).toHaveBeenCalledWith(`adminSeoBulk.saved(n=${SEO_BULK_BATCH + 5})`),
    );
    expect(h.save.mock.calls.map(([{ data }]) => data.items.length)).toEqual([SEO_BULK_BATCH, 5]);
  });

  it("awaria drugiej porcji zostawia w zmianach tylko niezapisane", async () => {
    h.posts = Array.from({ length: SEO_BULK_BATCH + 5 }, (_, index) => row(`p${index + 1}`));
    await openEditor();
    importFile(["id,seo_title_pl", ...h.posts.map(({ id }) => `${String(id)},Z pliku`)].join("\n"));
    await screen.findByText(`adminSeoBulk.changes(n=${SEO_BULK_BATCH + 5})`);
    h.save.mockImplementationOnce(allSaved).mockRejectedValueOnce(new Error("sieć"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.toast.error).toHaveBeenCalled());
    expect(screen.getByText("adminSeoBulk.changes(n=5)")).toBeTruthy();
    expect(saveButton()).toHaveProperty("disabled", false);
  });
});

describe("CSV", () => {
  it("import wpisuje różnice i podsumowanie, ale niczego nie zapisuje", async () => {
    await openEditor();
    importFile(
      [
        "id;seo_title_pl;seo_description_pl",
        "p1;Tytuł z pliku;",
        "p2;;",
        "obcy;Tytuł;",
        `p2;;${"x".repeat(400)}`,
      ].join("\r\n"),
    );
    await screen.findByText("adminSeoBulk.importDone(file=seo.csv)");
    expect(field("p1", "title").value).toBe("Tytuł z pliku");
    expect(screen.getByText("adminSeoBulk.importUnknown(lines=4)")).toBeTruthy();
    expect(screen.getByText("adminSeoBulk.importTooLong(lines=5)")).toBeTruthy();
    expect(screen.getByText("adminSeoBulk.changes(n=1)")).toBeTruthy();
    // Po imporcie lista pokazuje to, co się zmieniło.
    expect(document.querySelectorAll("[data-seo-bulk-row]")).toHaveLength(1);
    expect(h.save).not.toHaveBeenCalled();
  });

  it("„użyj wersji z pliku” rozstrzyga konflikty z pliku, a nie konflikt z ręcznej edycji", async () => {
    await openEditor();
    type(field("p1", "title"), "Ręczny");
    h.save.mockResolvedValueOnce({ results: [{ kind: "post", id: "p1", status: "conflict" }] });
    fireEvent.click(saveButton());
    await waitFor(() => expect(bulkRow("p1").getByText("adminSeoBulk.conflict")).toBeTruthy());

    importFile("id,seo_title_pl,updated_at\np2,Z pliku,2026-11-01T10:00:00Z");
    await screen.findByText("adminSeoBulk.importStale(n=1)");
    expect(saveButton()).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "adminSeoBulk.importUseFile" }));
    expect(bulkRow("p2").queryByText("adminSeoBulk.conflict")).toBeNull();
    expect(bulkRow("p1").getByText("adminSeoBulk.conflict")).toBeTruthy();
    expect(screen.queryByText(/adminSeoBulk\.importStale/)).toBeNull();
  });

  it("plik bez id i kolumn SEO kończy się komunikatem, nie pustą zmianą", async () => {
    await openEditor();
    importFile("nazwa;cena\nA;1");
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("adminSeoBulk.importWrongFile"));
    expect(screen.queryByRole("button", { name: "adminSeoBulk.save" })).toBeNull();
  });

  it("eksport obejmuje wszystkie wiersze filtra, nie tylko bieżącą stronę", async () => {
    h.posts = Array.from({ length: 130 }, (_, index) => row(`p${index + 1}`));
    await openEditor();
    expect(document.querySelectorAll("[data-seo-bulk-row]")).toHaveLength(50);
    fireEvent.click(screen.getByRole("button", { name: "adminSeoBulk.exportCsv" }));
    await waitFor(() => expect(h.download).toHaveBeenCalled());
    const [text, name, mime, bom] = h.download.mock.calls[0];
    expect(text.trim().split("\n")).toHaveLength(131);
    expect(text.split("\n")[0]).toContain("type;id;path;title;seo_title_pl");
    expect(name).toMatch(/\.csv$/);
    expect(mime).toContain("text/csv");
    expect(bom).toBe(true);
  });
});
