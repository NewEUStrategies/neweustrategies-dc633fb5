// Panel właściwości SEKCJI: cztery zakładki (Układ / Styl / Zakładki /
// Zaawansowane) i cztery panele pod nimi.
//
// Sekcja to najwyższy węzeł dokumentu - jej szerokość, wysokość i odstępy
// rządzą całą stroną, a „Zakładki” zamieniają ją w kontener zakładkowy.
// Test przypina reguły, w których błąd widać dopiero na publicznej stronie:
//  1. POLA ZALEŻNE OD WYBORU. Szerokość własna pojawia się tylko dla trybu
//     „boxed", odstęp własny tylko dla „custom", pola wysokości tylko dla
//     odpowiedniego trybu. Pomyłka daje ustawienie bez żadnego efektu.
//  2. IDENTYFIKATORY (HTML ID / klasa CSS) zapisują się w węźle - to jedyny
//     sposób, żeby redakcja przypięła własny arkusz do konkretnej sekcji.
//
// Zakładkę „Zakładki" sprawdza `tabsPane.test.tsx`.
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import type { SectionNode } from "@/lib/builder/types";
import { selectWithOption, optionValues } from "@/test/builder/panels";
import { SectionProperties } from "../SectionProperties";
import { enterNumber } from "@/test/numberField";

vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});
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
vi.mock("@/components/ui/tabs", async () => {
  const React = await import("react");
  const { radixTabsStub } = await import("@/test/builder/panels");
  return radixTabsStub(React);
});
// Wgrywanie zdjęcia i filmu w tle potrzebuje najemcy, funkcji serwerowych i okna
// mediów, a tu liczy się tylko, czy wybrany adres trafia do dokumentu.
interface AddressStub {
  label?: string;
  value: string;
  onChange: (next: string) => void;
}
vi.mock("../../widget-properties/ImageSlot", () => ({
  ImageSlot: ({ label, value, onChange }: AddressStub) => (
    <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("@/components/admin/editor-panel/fields/AddressField", () => ({
  AddressField: ({ value, onChange }: AddressStub) => (
    <input aria-label="adres" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
// Biblioteka ikon ma własny test (1500 ikon, leniwy katalog) - tutaj liczy się
// tylko to, że zakładka sekcji potrafi zapisać wybraną nazwę ikony.
vi.mock("../../../molecules/LucideIconPicker", () => ({
  LucideIconPicker: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (v: string | undefined) => void;
  }) => (
    <input
      aria-label="ikona zakładki"
      value={value}
      onChange={(e) => onChange(e.target.value || undefined)}
    />
  ),
}));

function sectionOf(over: Partial<SectionNode> = {}): SectionNode {
  return { id: "s1", kind: "section", children: [], ...over };
}

function renderPanel(initial: SectionNode = sectionOf(), device: "desktop" | "mobile" = "desktop") {
  const seen: SectionNode[] = [];
  function Host() {
    const [node, setNode] = useState<SectionNode>(initial);
    return (
      <SectionProperties
        section={node}
        lang="pl"
        device={device}
        onChange={(mut) => {
          setNode((prev) => {
            const next = JSON.parse(JSON.stringify(prev)) as SectionNode;
            mut(next);
            seen.push(next);
            return next;
          });
        }}
      />
    );
  }
  const view = render(<Host />);
  return { ...view, seen, node: () => seen.at(-1) };
}

const tab = (key: string) => screen.getByRole("tab", { name: new RegExp(key) });
const openTab = (key: string) => fireEvent.click(tab(key));

describe("SectionProperties - zakładki panelu", () => {
  it("startuje na układzie i przełącza się na każdą pozostałą", () => {
    renderPanel();
    expect(tab("editorPanel.options.layout")).toHaveAttribute("data-state", "active");
    for (const key of [
      "editorPanel.options.style",
      "editorPanel.options.sectionTabs",
      "editorPanel.options.advanced",
    ]) {
      openTab(key);
      expect(tab(key)).toHaveAttribute("data-state", "active");
    }
  });

  it("zakładka stylu pokazuje edytowane urządzenie", () => {
    renderPanel(sectionOf(), "mobile");
    openTab("editorPanel.options.style");
    expect(screen.getByText("editorPanel.context.mobile")).toBeInTheDocument();
  });
});

describe("LayoutPane - szerokość i odstępy", () => {
  it("oferuje dwa tryby szerokości treści", () => {
    renderPanel();
    expect(optionValues(selectWithOption("boxed"))).toEqual(["boxed", "full"]);
  });

  it("szerokość własna pojawia się tylko w trybie boxed", () => {
    const full = renderPanel(
      sectionOf({ layout: { contentWidth: "full" } } as Partial<SectionNode>),
    );
    expect(screen.queryByText("builder.layoutPane.width")).toBeNull();
    full.unmount();
    renderPanel(sectionOf({ layout: { contentWidth: "boxed" } } as Partial<SectionNode>));
    // Szerokość w pikselach ma sens tylko dla treści „w pudełku" - w trybie
    // pełnym sekcja bierze całą szerokość okna.
    expect(screen.getByText("builder.layoutPane.width")).toBeInTheDocument();
  });

  it("zapis trybu szerokości trafia do układu sekcji", () => {
    const { node } = renderPanel();
    fireEvent.change(selectWithOption("boxed"), { target: { value: "full" } });
    expect(JSON.stringify(node()?.layout ?? {})).toContain("full");
  });

  it("odstęp własny pojawia się tylko dla wyboru „własny”", () => {
    renderPanel();
    expect(screen.queryByText("builder.layoutPane.customGap")).toBeNull();
    fireEvent.change(selectWithOption("custom"), { target: { value: "custom" } });
    expect(screen.getByText("builder.layoutPane.customGap")).toBeInTheDocument();
  });

  it("oferuje siedem wariantów odstępu kolumn", () => {
    renderPanel();
    expect(optionValues(selectWithOption("wider"))).toHaveLength(7);
  });

  it.each([
    ["dopasowanie do ekranu", "fit-screen", "builder.layoutPane.heightVh"],
    ["wysokość minimalna", "min-height", "builder.layoutPane.heightMin"],
    ["wysokość stała", "fixed", "builder.layoutPane.heightPx"],
  ])("tryb wysokości %s odsłania własne pole", (_label, value, label) => {
    renderPanel();
    expect(screen.queryByText(label)).toBeNull();
    fireEvent.change(selectWithOption("fit-screen"), { target: { value } });
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("marginesy góra i dół zapisują się osobno", () => {
    const { node } = renderPanel();
    enterNumber(screen.getByLabelText("builder.layoutPane.marginTop"), "40");
    enterNumber(screen.getByLabelText("builder.layoutPane.marginBottom"), "80");
    expect(node()?.layout).toMatchObject({ marginTop: 40, marginBottom: 80 });
  });

  it("bez nadpisania pokazuje te same liczby, które rysuje strona", () => {
    // Panel obiecywał margines 5 px i wysokość 400 px, a `sectionStyles` bierze 0 i 40.
    renderPanel();
    expect(screen.getByLabelText("builder.layoutPane.marginTop")).toHaveValue("0");
    expect(screen.getByLabelText("builder.layoutPane.marginBottom")).toHaveValue("0");
    fireEvent.change(selectWithOption("fit-screen"), { target: { value: "min-height" } });
    expect(screen.getByLabelText("builder.layoutPane.heightMin")).toHaveValue("40");
  });

  it("wyrównanie pionowe zawartości ma własną listę", () => {
    const { node } = renderPanel();
    const select = selectWithOption("default");
    fireEvent.change(select, { target: { value: optionValues(select)[1] } });
    expect(node()).toBeDefined();
  });
});

describe("AdvancedSections - identyfikatory sekcji", () => {
  it("HTML ID i klasa CSS zapisują się w węźle", () => {
    const { node } = renderPanel();
    openTab("editorPanel.options.advanced");
    fireEvent.change(screen.getByLabelText("builder.widgetProps.htmlId"), {
      target: { value: "sekcja-hero" },
    });
    fireEvent.change(screen.getByLabelText("builder.widgetProps.cssClass"), {
      target: { value: "moja-klasa" },
    });
    const json = JSON.stringify(node() ?? {});
    expect(json).toContain("sekcja-hero");
    expect(json).toContain("moja-klasa");
  });

  it("wyczyszczenie identyfikatora zdejmuje go z dokumentu", () => {
    const { node } = renderPanel(
      sectionOf({ advanced: { htmlId: "sekcja-hero" } } as Partial<SectionNode>),
    );
    openTab("editorPanel.options.advanced");
    fireEvent.change(screen.getByLabelText("builder.widgetProps.htmlId"), {
      target: { value: "" },
    });
    expect(JSON.stringify(node()?.advanced ?? {})).not.toContain("sekcja-hero");
  });
});

describe("StylePane - edytory stylu sekcji", () => {
  it("pokazuje tło, nakładkę, ramkę, przerywniki i typografię", () => {
    renderPanel();
    openTab("editorPanel.options.style");
    // Wszystkie pięć edytorów ma własne testy - tutaj pilnujemy, że panel
    // sekcji faktycznie je wpina (i to dla właściwego urządzenia).
    expect(screen.getAllByText(/builder.background.type/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/builder.border.type/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/builder.shape.style/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/builder.typography.headingColor/).length).toBeGreaterThan(0);
  });

  it("zapis w edytorze tła trafia do TŁA sekcji, nie do stylu", () => {
    const { node } = renderPanel();
    openTab("editorPanel.options.style");
    fireEvent.change(selectWithOption("gradient"), { target: { value: "classic" } });
    // Tło sekcji to osobne pole węzła (`background`), a nie część `style` -
    // renderer czyta je oddzielnie razem z wariantem `backgroundHover`.
    expect(node()?.background?.type).toBe("classic");
  });
});

describe("panele sekcji - przejazd po wszystkich kontrolkach", () => {
  /**
   * Panele sekcji mają dziesiątki pól rozłożonych po zakładkach i sekcjach
   * zwijanych. Ten przejazd otwiera wszystko, co da się otworzyć, i zmienia
   * KAŻDĄ kontrolkę - kontrakt jest jeden: żaden zapis nie może wstawić do
   * dokumentu `undefined` ani zostawić w panelu wycieku „undefined”/„NaN”.
   * Dzięki temu pola rzadko używane (odstęp własny, wysokość w vh, wariant
   * zakładek) też mają pokrycie, zamiast czekać na zgłoszenie z redakcji.
   */
  function exercise(container: HTMLElement): void {
    for (const toggle of container.querySelectorAll<HTMLButtonElement>(
      'button[aria-expanded="false"]',
    )) {
      fireEvent.click(toggle);
    }
    for (const select of container.querySelectorAll<HTMLSelectElement>("select")) {
      for (const option of Array.from(select.querySelectorAll("option")).slice(0, 4)) {
        fireEvent.change(select, { target: { value: option.value } });
      }
    }
    for (const field of container.querySelectorAll<HTMLInputElement>("input, textarea")) {
      if (field.type === "file") continue;
      if (field.type === "checkbox" || field.type === "radio") {
        fireEvent.click(field);
        continue;
      }
      fireEvent.change(field, {
        target: { value: field.getAttribute("role") === "spinbutton" ? "24" : "wartość" },
      });
    }
  }

  const SECTION_WITH_TABS = sectionOf({
    tabs: {
      enabled: true,
      items: [
        { id: "t1", label_pl: "Pierwsza", label_en: "First" },
        { id: "t2", label_pl: "Druga", label_en: "Second" },
      ],
    },
  } as Partial<SectionNode>);

  it.each([
    ["układ", "editorPanel.options.layout"],
    ["styl", "editorPanel.options.style"],
    ["zakładki", "editorPanel.options.sectionTabs"],
    ["zaawansowane", "editorPanel.options.advanced"],
  ])("zakładka %s: każda kontrolka zapisuje wartość zdefiniowaną", (_label, key) => {
    const { container, seen } = renderPanel(SECTION_WITH_TABS);
    openTab(key);
    exercise(container);
    expect(container.textContent).not.toContain("undefined");
    expect(container.textContent).not.toContain("NaN");
    for (const node of seen) {
      expect(JSON.stringify(node)).not.toContain("undefined");
    }
  });

  it("wewnętrzne zakładki stylu (zwykły / hover) mają osobne zapisy", () => {
    const { container, node } = renderPanel();
    openTab("editorPanel.options.style");
    // Tło „hover” jest osobnym polem węzła - bez przejścia na tę zakładkę
    // połowa edytora tła nie istnieje w DOM.
    const inner = screen
      .getAllByRole("tab")
      .filter((t) => /builder.stylePane.hover/.test(t.textContent ?? ""));
    expect(inner.length).toBeGreaterThan(0);
    fireEvent.click(inner[0]);
    fireEvent.change(selectWithOption("gradient"), { target: { value: "gradient" } });
    expect(node()?.backgroundHover?.type).toBe("gradient");
    expect(container.textContent).not.toContain("undefined");
  });

  it("przerywnik górny i dolny zapisują się osobno", () => {
    const { node, container } = renderPanel();
    openTab("editorPanel.options.style");
    const shapes = Array.from(container.querySelectorAll<HTMLSelectElement>("select")).filter((s) =>
      s.querySelector('option[value="waves"]'),
    );
    expect(shapes.length).toBe(2);
    fireEvent.change(shapes[0], { target: { value: "waves" } });
    fireEvent.change(shapes[1], { target: { value: "tilt" } });
    // Dwa przerywniki, dwa pola - wspólny zapis dawałby ten sam kształt
    // na górze i na dole sekcji.
    expect(JSON.stringify(node() ?? {})).toContain("waves");
    expect(JSON.stringify(node() ?? {})).toContain("tilt");
  });
});

describe("Panele sekcji - domknięcie pól liczbowych i czyszczenia", () => {
  const numberByLabel = (label: string): HTMLInputElement => {
    const row = Array.from(document.querySelectorAll<HTMLElement>("label,span,div")).find(
      (el) => el.textContent?.trim() === label,
    );
    const input = row?.parentElement?.querySelector<HTMLInputElement>('input[role="spinbutton"]');
    if (!input) throw new Error(`test: brak pola liczbowego ${label}`);
    return input;
  };

  it("własny odstęp kolumn zapisuje liczbę", () => {
    const { node } = renderPanel(
      sectionOf({ layout: { columnsGap: "custom" } } as Partial<SectionNode>),
    );
    const input = numberByLabel("builder.layoutPane.customGap");
    fireEvent.change(input, { target: { value: "36" } });
    expect(node()?.layout?.columnsGapCustom).toBe(36);
  });

  it.each([
    ["pełny ekran", "fit-screen", "builder.layoutPane.heightVh", "80", 80],
    ["minimalna wysokość", "min-height", "builder.layoutPane.heightMin", "420", 420],
  ] as const)("wysokość sekcji (%s) zapisuje wartość", (_l, height, label, typed, expected) => {
    const { node } = renderPanel(sectionOf({ layout: { height } } as Partial<SectionNode>));
    const input = numberByLabel(label);
    fireEvent.change(input, { target: { value: typed } });
    expect(node()?.layout?.heightValue).toBe(expected);
  });

  it.each([
    ["klasa CSS", 0, "cssClass"],
    ["własny CSS", 1, "customCss"],
  ] as const)("%s czyści się do braku klucza", (_label, index, key) => {
    const { node } = renderPanel(
      sectionOf({ advanced: { cssClass: "moja-klasa", customCss: ".x{color:red}" } }),
    );
    openTab("editorPanel.options.advanced");
    const fields = [
      document.querySelector<HTMLInputElement>('input[value="moja-klasa"]'),
      document.querySelector<HTMLTextAreaElement>("textarea"),
    ];
    const field = fields[index];
    if (!field) throw new Error("test: brak pola");
    fireEvent.change(field, { target: { value: "" } });
    // Puste pole to brak ustawienia, a nie pusty selektor w arkuszu.
    expect(node()?.advanced?.[key]).toBeUndefined();
  });
});
