// Zakładki sekcji: lista, przydział kolumn i wygląd paska. Reguły, których
// złamanie widać dopiero na stronie: kolumna usuniętej zakładki nie znika,
// a brak ustawienia nie zostawia w dokumencie pustego napisu.
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SectionChild, SectionNode, SectionTabsConfig } from "@/lib/builder/types";
import { selectWithOption } from "@/test/builder/panels";
import { itemAction, openItem } from "@/test/editorPanel";
import { realT } from "@/test/i18nReal";
import { enterNumber, numberFields } from "@/test/numberField";
import { TabsPane } from "../TabsPane";

vi.mock("@/components/ui/select", async () => {
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(await import("react"));
});
vi.mock("../../../molecules/LucideIconPicker", () => ({
  LucideIconPicker: ({ value, onChange }: { value: string; onChange: (v?: string) => void }) => (
    <input
      aria-label="ikona"
      value={value}
      onChange={(e) => onChange(e.target.value || undefined)}
    />
  ),
}));
vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});

const t = realT("pl");
const text = (key: string, options?: Record<string, unknown>) =>
  t(`builder.tabsPane.${key}`, options);
const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => fireEvent.click(button(name));

const TABS: SectionTabsConfig = {
  enabled: true,
  items: [
    { id: "t1", label_pl: "Pierwsza", label_en: "First" },
    { id: "t2", label_pl: "Druga", label_en: "Second" },
  ],
};
const column = (id: string, tabId?: string): SectionChild => ({
  id,
  kind: "column",
  span: { desktop: 6 },
  children: [],
  ...(tabId ? { tabId } : {}),
});

function mount(section: Partial<SectionNode>, lang: "pl" | "en" = "pl") {
  let current: SectionNode = { id: "s1", kind: "section", children: [], ...section };
  function Host() {
    const [node, setNode] = useState(current);
    current = node;
    return (
      <TabsPane
        section={node}
        lang={lang}
        onChange={(change) => {
          const next = structuredClone(node);
          change(next);
          setNode(next);
        }}
      />
    );
  }
  render(<Host />);
  return {
    get tabs() {
      return current.tabs;
    },
    get ids() {
      return current.tabs?.items.map((tab) => tab.id);
    },
    get owners() {
      return current.children.map((child) => child.tabId);
    },
  };
}

describe("włączenie zakładek", () => {
  it("zakłada dwie i daje pierwszej kolumny, które nie mają jeszcze przydziału", () => {
    const section = mount({ children: [column("c1"), column("c2", "obca")] });
    expect(screen.queryByText(text("list"))).toBeNull();
    fireEvent.click(screen.getByRole("switch"));
    const [first, second] = section.ids ?? [];
    expect(first).not.toBe(second);
    expect(section.tabs?.defaultTabId).toBe(first);
    expect(section.owners).toEqual([first, "obca"]);
  });

  it("zostawia listę, która już była, i znosi sekcję bez kolumn", () => {
    const section = mount({ tabs: { ...TABS, enabled: false }, children: undefined });
    fireEvent.click(screen.getByRole("switch"));
    expect(section.ids).toEqual(["t1", "t2"]);
    expect(screen.getByText(text("noColumns"))).toBeInTheDocument();
  });
});

describe("lista zakładek", () => {
  it.each([
    ["pl", "Druga", { label_pl: "Nowa", label_en: "Second" }],
    ["en", "Second", { label_pl: "Druga", label_en: "Nowa" }],
  ] as const)("nazwa w wersji %s nie rusza drugiego języka", (lang, title, expected) => {
    const section = mount({ tabs: TABS }, lang);
    fireEvent.change(within(openItem(title)).getByDisplayValue(title), {
      target: { value: "Nowa" },
    });
    expect(section.tabs?.items[1]).toMatchObject({ id: "t2", ...expected });
  });

  it("nowa i powielona zakładka mają własne identyfikatory", () => {
    const section = mount({ tabs: TABS });
    press(t("common.add"));
    itemAction("Pierwsza", "duplicate");
    expect(section.ids).toHaveLength(4);
    expect(new Set(section.ids).size).toBe(4);
  });

  it("dziesiąta zakładka jest ostatnią", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ id: `t${i}`, label_pl: `Z${i}` }));
    mount({ tabs: { enabled: true, items } });
    expect(button(t("common.add"))).toBeDisabled();
  });

  it("ikona i kolor zapisują się przy swojej zakładce, a wyczyszczone znikają", () => {
    const section = mount({ tabs: TABS });
    const row = within(openItem("Druga"));
    fireEvent.change(row.getByLabelText("ikona"), { target: { value: "star" } });
    fireEvent.change(row.getByRole("textbox", { name: new RegExp(text("tabColor")) }), {
      target: { value: "#00ff00" },
    });
    expect(section.tabs?.items[1]).toMatchObject({ icon: "star", color: "#00ff00" });
    expect(section.tabs?.items[0]).toMatchObject({ icon: undefined, color: undefined });
    fireEvent.change(row.getByLabelText("ikona"), { target: { value: "" } });
    expect(section.tabs?.items[1].icon).toBeUndefined();
  });

  it("przestawienie zachowuje przydział kolumn", () => {
    const section = mount({ tabs: TABS, children: [column("c1", "t1")] });
    itemAction("Pierwsza", "moveDown");
    expect(section.ids).toEqual(["t2", "t1"]);
    expect(section.owners).toEqual(["t1"]);
  });

  it("kolumny usuniętej zakładki przechodzą do pierwszej, inne zostają", () => {
    const section = mount({
      tabs: { ...TABS, defaultTabId: "t2" },
      children: [column("c1", "t2"), column("c2", "t1"), column("c3")],
    });
    itemAction("Druga", "remove");
    expect(section.tabs?.defaultTabId).toBe("t1");
    expect(section.owners).toEqual(["t1", "t1", undefined]);
    itemAction("Pierwsza", "remove");
    // Sekcja bez zakładek pokazuje wszystkie kolumny.
    expect(section.owners).toEqual([undefined, undefined, undefined]);
    expect(screen.queryByText(text("defaultTab"))).toBeNull();
  });
});

describe("przydział kolumn i zakładka na starcie", () => {
  const optionTexts = (select: Element) =>
    Array.from(select.querySelectorAll("option"), (option) => option.textContent);

  it("zakładki nazywają się tak samo w obu listach, także te bez nazwy", () => {
    const items = [
      { id: "t1", label_pl: "", label_en: "Only English" },
      { id: "t2", label_pl: "" },
    ];
    mount({
      tabs: { enabled: true, items },
      children: [column("c1"), { id: "i1", kind: "inner-section", columns: [] }],
    });
    const names = ["Only English", "Zakładka 2"];
    const [start, first, second] = document.querySelectorAll("select");
    expect(optionTexts(start)).toEqual(names);
    expect(optionTexts(first)).toEqual([text("visibleAll"), ...names]);
    expect(optionTexts(second)).toEqual([text("visibleAll"), ...names]);
    expect(screen.getByText("Kolumna 1")).toBeInTheDocument();
    expect(screen.getByText("Sekcja wewnętrzna 2")).toBeInTheDocument();
  });

  it("„w każdej zakładce” to brak przydziału, a nie pusty napis", () => {
    const section = mount({ tabs: TABS, children: [column("c1", "t1")] });
    const select = selectWithOption("__all__");
    fireEvent.change(select, { target: { value: "t2" } });
    expect(section.owners).toEqual(["t2"]);
    fireEvent.change(select, { target: { value: "__all__" } });
    expect(section.owners).toEqual([undefined]);
  });

  it("zakładka na starcie", () => {
    const section = mount({ tabs: TABS });
    fireEvent.change(selectWithOption("t2"), { target: { value: "t2" } });
    expect(section.tabs?.defaultTabId).toBe("t2");
  });
});

describe("wygląd paska", () => {
  it.each([
    ["tabsEditor.vertical", { orientation: "vertical" }],
    ["tabsEditor.center", { align: "center" }],
    ["tabsPane.mobileWrap", { mobileMode: "wrap" }],
    ["tabsPane.iconTop", { iconPosition: "top" }],
  ])("%s", (option, expected) => {
    const section = mount({ tabs: TABS });
    press(t(`builder.${option}`));
    expect(section.tabs).toEqual({ ...TABS, ...expected });
  });

  it("wariant zapisuje się w konfiguracji", () => {
    const section = mount({ tabs: TABS });
    fireEvent.change(selectWithOption("pills-solid"), { target: { value: "pills-solid" } });
    expect(section.tabs?.variant).toBe("pills-solid");
  });

  it("pionowy pasek nie ma położenia ani zachowania na telefonie", () => {
    mount({ tabs: { ...TABS, orientation: "vertical" } });
    expect(screen.queryByRole("group", { name: t("builder.tabsEditor.align") })).toBeNull();
    expect(screen.queryByRole("group", { name: text("mobile") })).toBeNull();
  });

  it.each([
    ["fontSize", 0, 8, 48, 14],
    ["iconSize", 1, 10, 32, 16],
  ] as const)("%s ma granice, a puste pole wraca do domyślnej", (key, index, min, max, usual) => {
    const section = mount({ tabs: TABS });
    const input = numberFields()[index];
    expect(input).toHaveValue(String(usual));
    enterNumber(input, "100");
    expect(section.tabs?.[key]).toBe(max);
    enterNumber(input, "1");
    expect(section.tabs?.[key]).toBe(min);
    enterNumber(input, "");
    expect(section.tabs?.[key]).toBeUndefined();
    expect(input).toHaveValue(String(usual));
  });
});
