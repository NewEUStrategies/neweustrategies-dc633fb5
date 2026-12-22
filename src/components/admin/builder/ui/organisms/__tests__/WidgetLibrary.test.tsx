// Biblioteka widgetów „CMS Elementor": to, co builder dokłada do wspólnego menu
// elementów - rejestr widgetów, kontenery, układy sekcji oraz zakładka
// „Szablony" (startowe, zapisane sekcje, widgety globalne najemcy). Wspólna
// część (wyszukiwanie, kategorie, klawiatura) ma testy w
// `editor-panel/__tests__/ElementLibrary.test.tsx`.
//
// Trzy rzeczy, które w tej bibliotece psują się realnie:
//  1. KOMPLETNOŚĆ PALETY. Widget dodany do rejestru MUSI się w niej pojawić,
//     a oznaczony `hiddenInPalette` - nie. Inaczej widget istnieje w kodzie
//     i jest dla redakcji nieosiągalny.
//  2. DANE PRZECIĄGANIA. Kanwa czyta typ z `dataTransfer`
//     (`application/x-widget-type`) oraz osobne typy MIME dla kontenerów
//     i widgetów globalnych. Zła nazwa typu to upuszczenie, po którym nic się
//     nie dzieje.
//  3. SZABLONY to praca redakcji: usunięcie pyta o zgodę, a odmowa bazy nie
//     może wyglądać jak sukces ani jak pusta lista.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, within } from "@testing-library/react";
import { WIDGETS } from "@/lib/builder/registry";
import { WidgetLibrary } from "../WidgetLibrary";

const templates = vi.hoisted(() => ({
  items: [] as Array<{ id: string; name: string; data: unknown; created_at: string }>,
  loading: false,
  error: null as string | null,
  update: vi.fn(async () => true),
  remove: vi.fn(async () => true),
}));
const globals = vi.hoisted(() => ({
  items: [] as Array<{ id: string; name: string; data: { type: string } }>,
  loading: false,
  remove: vi.fn(async () => true),
}));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));
/** Odpowiedź redaktora w oknie potwierdzenia. */
const confirm = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/appDialogs", () => ({ confirmDialog: confirm }));
/** Język panelu - biblioteka czyta go z instancji i18n, nie z propsów. */
const adminLang = vi.hoisted(() => ({ value: "pl" }));

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub(() => adminLang.value);
});
vi.mock("@/lib/builder/templates", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useSectionTemplates: () => ({
      items: templates.items,
      loading: templates.loading,
      error: templates.error,
      reload: vi.fn(),
      save: vi.fn(),
      update: templates.update,
      remove: templates.remove,
    }),
  };
});
vi.mock("@/lib/builder/globalWidgetsAdmin", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useGlobalWidgets: () => ({
      items: globals.items,
      loading: globals.loading,
      remove: globals.remove,
    }),
  };
});
// Historia szablonu to osobny dialog z własnym zapytaniem - tu liczy się tylko
// to, że biblioteka otwiera go dla WŁAŚCIWEGO szablonu.
vi.mock("../TemplateHistoryDialog", () => ({
  TemplateHistoryDialog: ({
    template,
    open,
    onOpenChange,
    onInsert,
    onRestore,
  }: {
    template: { id: string; name: string } | null;
    open: boolean;
    onOpenChange: (o: boolean) => void;
    onInsert: (rev: unknown) => void;
    onRestore: (rev: unknown) => void;
  }) =>
    open && template ? (
      <div data-testid="historia">
        {template.name}
        <button type="button" onClick={() => onOpenChange(false)}>
          zamknij historię
        </button>
        <button
          type="button"
          onClick={() =>
            onInsert({
              template_id: template.id,
              name: "Rewizja",
              data: { id: "s9", kind: "section", children: [] },
              created_at: "2026-02-01",
              created_by: null,
            })
          }
        >
          wstaw rewizję
        </button>
        <button
          type="button"
          onClick={() =>
            onRestore({
              template_id: template.id,
              name: "Rewizja",
              data: { id: "s9", kind: "section", children: [] },
              created_at: "2026-02-01",
              created_by: null,
            })
          }
        >
          przywróć rewizję
        </button>
      </div>
    ) : null,
}));

function renderLibrary() {
  const h = {
    onPickWidget: vi.fn(),
    onPickStructure: vi.fn(),
    onPickTemplate: vi.fn(),
    onPickStarter: vi.fn(),
    onPickGlobal: vi.fn(),
    onPickContainer: vi.fn(),
  };
  const view = render(<WidgetLibrary {...h} />);
  return { ...view, h };
}

/** Atrapa `DataTransfer` - happy-dom nie tworzy jej dla zdarzeń syntetycznych. */
const dataTransfer = () => ({ setData: vi.fn(), effectAllowed: "" });

const tile = (label: string) =>
  screen.getByRole("button", { name: `editorPanel.library.insert(name=${label})` });
const tiles = () => Array.from(document.querySelectorAll<HTMLElement>("[data-element-tile]"));
const openTemplates = () =>
  fireEvent.click(screen.getByRole("button", { name: /^editorPanel\.library\.templates/ }));
const search = (value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: "editorPanel.library.search" }), {
    target: { value },
  });
const rowAction = (key: string, name: string) =>
  screen.getByRole("button", { name: `builder.widgetLibrary.${key}: ${name}` });
/** Nagłówek zwijanej sekcji. */
const header = (name: RegExp) => screen.getByRole("button", { name, expanded: true });
const press = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};

beforeEach(() => {
  localStorage.clear();
  adminLang.value = "pl";
  templates.items = [];
  templates.loading = false;
  templates.error = null;
  globals.items = [];
  globals.loading = false;
  templates.update.mockClear();
  templates.remove.mockClear();
  globals.remove.mockClear();
  toastError.mockClear();
  confirm.mockReset();
  confirm.mockResolvedValue(true);
});

const PALETTE = WIDGETS.filter((widget) => !widget.hiddenInPalette);

describe("WidgetLibrary - paleta widgetów", () => {
  it("pokazuje KAŻDY widget rejestru widoczny w palecie", () => {
    renderLibrary();
    const names = tiles().map((node) => node.textContent);
    expect(PALETTE.map((widget) => widget.label).filter((l) => !names.includes(l))).toEqual([]);
  });

  it("nie pokazuje widgetów ukrytych w palecie", () => {
    renderLibrary();
    // Dwa kontenery to jedyne kafelki spoza rejestru.
    expect(tiles()).toHaveLength(PALETTE.length + 2);
  });

  it("klik i Enter dodają widget do dokumentu", () => {
    const { h } = renderLibrary();
    const { label, type } = PALETTE[0]!;
    // `<button>` sam zamienia Enter i spację na kliknięcie.
    expect(tile(label).tagName).toBe("BUTTON");
    fireEvent.click(tile(label));
    expect(h.onPickWidget).toHaveBeenCalledWith(type);
  });

  it("przeciąganie widgetu wpisuje jego typ do danych przenoszenia", () => {
    renderLibrary();
    const { label, type } = PALETTE[0]!;
    const dt = dataTransfer();
    fireEvent.dragStart(tile(label), { dataTransfer: dt });
    expect(dt.setData).toHaveBeenCalledWith("application/x-widget-type", type);
  });

  it("widget znajduje się po nazwie z DRUGIEGO języka i po typie", () => {
    renderLibrary();
    search("heading");
    expect(tiles()[0]).toHaveTextContent("Nagłówek");
  });

  it("angielski język panelu tłumaczy nazwy i nie gubi pozycji", () => {
    adminLang.value = "en";
    renderLibrary();
    expect(tiles()).toHaveLength(PALETTE.length + 2);
    expect(tile("Heading")).toBeInTheDocument();
    // Redaktor pamięta polską nazwę - nadal ją znajdzie.
    search("nagłówek");
    expect(tiles()[0]).toHaveTextContent("Heading");
  });
});

describe("WidgetLibrary - kontenery i układ sekcji", () => {
  it("kontener zwykły i z zakładkami mają osobne akcje", () => {
    const { h } = renderLibrary();
    fireEvent.click(tile("builder.widgetLibrary.container"));
    expect(h.onPickContainer).toHaveBeenLastCalledWith(false);
    fireEvent.click(tile("builder.widgetLibrary.containerTabs"));
    expect(h.onPickContainer).toHaveBeenLastCalledWith(true);
    expect(h.onPickWidget).not.toHaveBeenCalled();
  });

  it.each([
    ["container", false],
    ["containerTabs", true],
  ] as const)("przeciąganie „%s” niesie własny typ MIME i flagę zakładek", (key, withTabs) => {
    renderLibrary();
    const dt = dataTransfer();
    fireEvent.dragStart(tile(`builder.widgetLibrary.${key}`), { dataTransfer: dt });
    // Kanwa rozpoznaje kontener po WŁASNYM typie MIME i z JSON-a czyta, czy ma
    // mieć zakładki. Literał, a nie import: ta wartość jest kontraktem między
    // dwoma modułami.
    expect(dt.setData).toHaveBeenCalledWith(
      "application/x-container",
      JSON.stringify({ withTabs }),
    );
    expect(dt.setData.mock.calls.map(([mime]) => mime)).not.toContain("application/x-widget-type");
  });

  it("wybór układu sekcji przekazuje rozpiętości kolumn", () => {
    const { h } = renderLibrary();
    const section = screen.getByText("builder.widgetLibrary.newSection").parentElement!;
    fireEvent.click(within(section).getAllByRole("button")[0]!);
    // Z tablicy rozpiętości (np. [6,6]) powstaje sekcja o tym podziale kolumn.
    expect(h.onPickStructure).toHaveBeenCalledWith(expect.arrayContaining([expect.any(Number)]));
  });

  it("układ sekcji znajduje się przez wyszukiwarkę", () => {
    renderLibrary();
    search("kolumny");
    expect(screen.getByText("builder.widgetLibrary.newSection")).toBeInTheDocument();
  });

  it("bez obsługi kontenerów nie ma ich w palecie", () => {
    render(
      <WidgetLibrary onPickWidget={vi.fn()} onPickStructure={vi.fn()} onPickTemplate={vi.fn()} />,
    );
    expect(tiles()).toHaveLength(PALETTE.length);
  });
});

describe("WidgetLibrary - szablony sekcji", () => {
  const TPL = {
    id: "t1",
    name: "Sekcja hero",
    data: { id: "s1", kind: "section", children: [] },
    created_at: "2026-01-01",
  };
  const renderTemplates = () => {
    const view = renderLibrary();
    openTemplates();
    return view;
  };

  it("zapisany szablon wstawia się kliknięciem", () => {
    templates.items = [TPL];
    const { h } = renderTemplates();
    fireEvent.click(screen.getByText("Sekcja hero"));
    expect(h.onPickTemplate).toHaveBeenCalledWith(expect.objectContaining({ id: "t1" }));
  });

  it("historia szablonu otwiera się dla właściwej pozycji i zamyka", () => {
    templates.items = [TPL];
    renderTemplates();
    fireEvent.click(rowAction("versionHistory", "Sekcja hero"));
    expect(screen.getByTestId("historia").textContent).toContain("Sekcja hero");
    fireEvent.click(screen.getByRole("button", { name: "zamknij historię" }));
    expect(screen.queryByTestId("historia")).toBeNull();
  });

  it("wstawienie rewizji dodaje ją jako sekcję i zamyka historię", () => {
    templates.items = [TPL];
    const { h } = renderTemplates();
    fireEvent.click(rowAction("versionHistory", "Sekcja hero"));
    fireEvent.click(screen.getByRole("button", { name: "wstaw rewizję" }));
    // Rewizja wchodzi na kanwę jako sekcja o TREŚCI Z REWIZJI, ale pod
    // identyfikatorem szablonu - dzięki temu dalsze zapisy trafiają do tego
    // samego szablonu.
    expect(h.onPickTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t1", name: "Rewizja" }),
    );
    expect(screen.queryByTestId("historia")).toBeNull();
  });

  it("przywrócenie rewizji nadpisuje szablon i zamyka historię", async () => {
    templates.items = [TPL];
    renderTemplates();
    fireEvent.click(rowAction("versionHistory", "Sekcja hero"));
    await press(screen.getByRole("button", { name: "przywróć rewizję" }));
    expect(templates.update).toHaveBeenCalledWith("t1", {
      section: { id: "s9", kind: "section", children: [] },
      name: "Rewizja",
    });
    expect(screen.queryByTestId("historia")).toBeNull();
  });

  it("nieudane przywrócenie wersji zostawia historię otwartą i mówi o błędzie", async () => {
    templates.items = [TPL];
    templates.update.mockResolvedValueOnce(false);
    renderTemplates();
    fireEvent.click(rowAction("versionHistory", "Sekcja hero"));
    await press(screen.getByRole("button", { name: "przywróć rewizję" }));
    expect(toastError).toHaveBeenCalledWith("builder.widgetLibrary.restoreFailed");
    expect(screen.getByTestId("historia")).toBeInTheDocument();
  });

  it("usunięcie szablonu wymaga potwierdzenia z jego nazwą", async () => {
    templates.items = [TPL];
    confirm.mockResolvedValueOnce(false);
    renderTemplates();
    await press(rowAction("deleteTemplate", "Sekcja hero"));
    // Odmowa w oknie potwierdzenia NIE MOŻE usunąć szablonu - to praca
    // redakcji, nie brudnopis.
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "builder.widgetLibrary.confirmDeleteTemplate(name=Sekcja hero)",
        destructive: true,
      }),
    );
    expect(templates.remove).not.toHaveBeenCalled();
    await press(rowAction("deleteTemplate", "Sekcja hero"));
    expect(templates.remove).toHaveBeenCalledWith("t1");
  });

  it("odmowa usunięcia szablonu mówi o tym redaktorowi", async () => {
    templates.items = [TPL];
    templates.remove.mockResolvedValueOnce(false);
    renderTemplates();
    await press(rowAction("deleteTemplate", "Sekcja hero"));
    expect(toastError).toHaveBeenCalledWith("builder.widgetLibrary.deleteTemplateFailed");
  });

  it("bez zapisanych szablonów mówi, skąd się biorą", () => {
    renderTemplates();
    expect(screen.getByText("builder.widgetLibrary.templatesEmpty")).toBeInTheDocument();
  });

  it("odmowa odczytu szablonów to komunikat błędu, a nie pusta biblioteka", () => {
    templates.error = "permission denied";
    renderTemplates();
    expect(screen.getByRole("alert")).toHaveTextContent("builder.widgetLibrary.templatesLoadError");
    expect(screen.queryByText("builder.widgetLibrary.templatesEmpty")).toBeNull();
  });

  it("szablon startowy wstawia komplet sekcji", () => {
    const { h } = renderTemplates();
    fireEvent.click(screen.getAllByTitle(/builder\.widgetLibrary\.insertStarter/)[0]!);
    expect(h.onPickStarter).toHaveBeenCalledWith(
      expect.objectContaining({ id: expect.any(String) }),
    );
  });

  it("bez obsługi szablonów startowych sekcja nie istnieje", () => {
    render(
      <WidgetLibrary onPickWidget={vi.fn()} onPickStructure={vi.fn()} onPickTemplate={vi.fn()} />,
    );
    openTemplates();
    // Brak obsługi znaczy „nie pokazuj sekcji”, a nie „pokaż martwy przycisk”.
    expect(screen.queryByText("builder.widgetLibrary.starters")).toBeNull();
  });
});

describe("WidgetLibrary - widgety globalne", () => {
  const GLOBAL = { id: "g1", name: "Stopka kampanii", data: { type: "text" } };
  const renderGlobals = () => {
    const view = renderLibrary();
    openTemplates();
    return view;
  };

  it("klik wstawia instancję widgetu globalnego", () => {
    globals.items = [GLOBAL];
    const { h } = renderGlobals();
    fireEvent.click(screen.getByText("Stopka kampanii"));
    expect(h.onPickGlobal).toHaveBeenCalledWith(expect.objectContaining({ id: "g1" }));
  });

  it("przeciąganie widgetu globalnego wpisuje DWA typy danych", () => {
    globals.items = [GLOBAL];
    renderGlobals();
    const dt = dataTransfer();
    fireEvent.dragStart(screen.getByText("Stopka kampanii"), { dataTransfer: dt });
    const mimes = dt.setData.mock.calls.map(([m]) => String(m));
    // Typ widgetu jest potrzebny ścieżce zwykłego upuszczenia, a ładunek
    // globalny - ścieżce instancji. Brak jednego psuje jedną z nich.
    expect(mimes.some((m) => m.includes("global"))).toBe(true);
    expect(mimes).toContain("application/x-widget-type");
  });

  it("usunięcie widgetu globalnego wymaga potwierdzenia", async () => {
    globals.items = [GLOBAL];
    confirm.mockResolvedValueOnce(false);
    renderGlobals();
    await press(rowAction("deleteGlobal", "Stopka kampanii"));
    expect(globals.remove).not.toHaveBeenCalled();
    await press(rowAction("deleteGlobal", "Stopka kampanii"));
    expect(globals.remove).toHaveBeenCalledWith("g1");
  });

  it("odmowa usunięcia widgetu globalnego mówi o tym redaktorowi", async () => {
    globals.items = [GLOBAL];
    globals.remove.mockResolvedValueOnce(false);
    renderGlobals();
    await press(rowAction("deleteGlobal", "Stopka kampanii"));
    expect(toastError).toHaveBeenCalledWith("builder.widgetLibrary.deleteGlobalFailed");
  });

  it("bez widgetów globalnych mówi, jak je utworzyć", () => {
    renderGlobals();
    expect(screen.getByText("builder.widgetLibrary.globalsEmpty")).toBeInTheDocument();
  });

  it("widget globalny o NIEZNANYM typie nadal da się wstawić i usunąć", () => {
    globals.items = [{ id: "g1", name: "Stopka klienta", data: { type: "typ-ktorego-nie-ma" } }];
    const { h } = renderGlobals();
    // Typ mógł zostać usunięty z rejestru po zapisaniu widgetu globalnego -
    // pozycja MUSI dalej istnieć, choćby po to, żeby ją usunąć.
    fireEvent.click(screen.getByText("Stopka klienta"));
    expect(h.onPickGlobal).toHaveBeenCalled();
    expect(rowAction("deleteGlobal", "Stopka klienta")).toBeEnabled();
  });
});

describe("WidgetLibrary - szukanie w szablonach", () => {
  beforeEach(() => {
    globals.items = [
      { id: "g1", name: "Stopka kampanii", data: { type: "text" } },
      { id: "g2", name: "Baner cookies", data: { type: "text" } },
    ];
  });

  it("filtr obejmuje widgety globalne, a puste grupy znikają", () => {
    renderLibrary();
    openTemplates();
    expect(screen.getByText("Stopka kampanii")).toBeInTheDocument();
    search("cookies");
    expect(screen.queryByText("Stopka kampanii")).toBeNull();
    expect(screen.getByText("Baner cookies")).toBeInTheDocument();
    expect(screen.queryByText("builder.widgetLibrary.templatesEmpty")).toBeNull();
  });

  it("szukanie w widgetach mówi, że pasujący szablon jest obok", () => {
    renderLibrary();
    search("cookies");
    fireEvent.click(
      screen.getByRole("button", { name: "editorPanel.library.inTemplates(count=1)" }),
    );
    expect(screen.getByText("Baner cookies")).toBeInTheDocument();
  });
});

describe("WidgetLibrary - zwijanie grup szablonów", () => {
  beforeEach(() => {
    templates.items = [{ id: "t1", name: "Hero firmy", data: {}, created_at: "2026-01-01" }];
    globals.items = [{ id: "g1", name: "Stopka kontaktowa", data: { type: "text" } }];
  });

  it.each([
    ["szablony", /^builder\.widgetLibrary\.templates/, "Hero firmy"],
    ["widgety globalne", /^builder\.widgetLibrary\.globals/, "Stopka kontaktowa"],
  ])("%s: stan przeżywa przeładowanie", (_label, name, item) => {
    const view = renderLibrary();
    openTemplates();
    fireEvent.click(header(name));
    expect(screen.queryByText(item)).toBeNull();
    view.unmount();

    renderLibrary();
    openTemplates();
    expect(screen.queryByText(item)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name, expanded: false }));
    expect(screen.getByText(item)).toBeInTheDocument();
  });

  it.each([
    ["szablony sekcji", templates],
    ["widgety globalne", globals],
  ])("%s: wczytywanie nie wygląda jak pusta lista", (_label, source) => {
    source.loading = true;
    source.items = [];
    renderLibrary();
    openTemplates();
    expect(screen.getAllByRole("status").map((node) => node.textContent)).toContain(
      "builder.widgetLibrary.loading",
    );
  });
});
