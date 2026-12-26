// Bramka: każda opcja sekcji, sekcji wewnętrznej i kolumny ZMIENIA publiczny HTML.
//
// Widgety pilnuje `settingsFidelity.gate`. Kontenery nie miały takiej bramki,
// więc panel kolumny latami oferował odstępy i animację, których strona nie
// czytała. Lista opcji nie jest tu spisana: test klika to, co panel pokazuje,
// więc nowe pole bez odbicia na stronie zapali go bez żadnego dopisku.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import type {
  AdvancedSettings,
  BuilderDocument,
  ColumnNode,
  Device,
  InnerSectionNode,
  SectionNode,
} from "@/lib/builder/types";
import type { AccessContext } from "@/lib/builder/accessControl";
import {
  column,
  doc,
  innerSection,
  section,
  widget,
} from "@/components/builder/organisms/__tests__/builderRendererFixtures";
import { BuilderRenderer } from "@/components/builder/organisms/BuilderRenderer";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { SectionProperties } from "../ui/organisms/section-properties/SectionProperties";
import { InnerSectionProperties } from "../ui/organisms/section-properties/InnerSectionProperties";
import { ColumnProperties } from "../ui/organisms/ColumnProperties";

const viewer = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock("@/lib/builder/accessControl", async (original) => ({
  ...(await original<typeof import("@/lib/builder/accessControl")>()),
  useAccessContext: () => viewer.current,
}));
vi.mock("@/hooks/useAuth", async (original) => ({
  ...(await original<typeof import("@/hooks/useAuth")>()),
  useRequiredTenant: () => "tenant-test",
}));
vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});
vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});
vi.mock("@/components/ui/select", async () => {
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(await import("react"));
});
vi.mock("@/components/ui/switch", async () => {
  const { radixSwitchStub } = await import("@/test/reactStubs");
  return radixSwitchStub(await import("react"));
});
vi.mock("@/components/ui/tabs", async () => {
  const { radixTabsStub } = await import("@/test/builder/panels");
  return radixTabsStub(await import("react"));
});

/** Opcje, które działają, ale nie w samym HTML-u strony. */
const OUTSIDE_HTML: Record<string, string> = {
  "builder.motion.playOnce": "powtarzanie widać dopiero przy przewijaniu",
};

const VIEWERS: AccessContext[] = [
  { isAuthenticated: false, roles: [] },
  { isAuthenticated: true, roles: [] },
  { isAuthenticated: true, roles: ["editor"] },
  { isAuthenticated: true, roles: ["admin"] },
  { isAuthenticated: true, roles: ["author"] },
];
/** Wymóg roli i tak wpuszcza tylko zalogowanych, więc „zalogowani" nic nie dodaje. */
const impliedByRoles = (node: { advanced?: AdvancedSettings }, label: string) =>
  label === "builder.access.authUser" && !!node.advanced?.access?.roles?.length;
const DEVICES: Device[] = ["desktop", "tablet", "mobile"];

/** Kolumna przypisana do zakładki różni się dopiero po jej otwarciu. */
function openedTabs(document: BuilderDocument): BuilderDocument[] {
  const [first] = document.sections;
  const variants = (first?.tabs?.items ?? []).map((item) =>
    doc([{ ...first, tabs: { ...first.tabs!, defaultTabId: item.id } }]),
  );
  return [document, ...variants];
}

/** Strona po kolei dla każdego czytelnika i urządzenia. */
function* publicHtml(document: BuilderDocument): Generator<string> {
  for (const who of VIEWERS) {
    for (const device of DEVICES) {
      viewer.current = who;
      yield renderToString(
        <QueryClientProvider client={new QueryClient()}>
          {openedTabs(document).map((variant, i) => (
            <BuilderRenderer key={i} doc={variant} lang="pl" device={device} />
          ))}
          <BuilderRenderer doc={document} lang="en" device={device} />
        </QueryClientProvider>,
      );
    }
  }
}

/** Pierwsza różnica wystarcza; opcję martwą potwierdza dopiero komplet widoków. */
function differs(document: BuilderDocument, before: readonly string[]): boolean {
  let i = 0;
  for (const html of publicHtml(document)) if (html !== before[i++]) return true;
  return false;
}

const nameOf = (el: Element): string => {
  const ids = el.getAttribute("aria-labelledby")?.split(" ") ?? [];
  const own = ids.map((id) => el.ownerDocument.getElementById(id)?.textContent).join(" ");
  return (
    own.trim() ||
    el.getAttribute("aria-label") ||
    el.closest("label")?.textContent?.trim() ||
    el.getAttribute("placeholder") ||
    el.textContent?.trim() ||
    el.tagName
  );
};

/** Wartości, z których przynajmniej jedna ma sens dla dowolnego pola tekstowego. */
const TEXT_PROBES = [
  "37",
  "150",
  "#123456",
  "https://example.org/plik.mp4",
  ".a { color: red; }",
  "kotwica",
];

interface Subject<T> {
  node: T;
  wrap: (node: T) => BuilderDocument;
  panel: (node: T, onChange: (mut: (draft: T) => void) => void, tab: string) => ReactElement;
  tabs: readonly string[];
}

/** Zapis bez pustych obiektów: „brak reguły" i „pusta grupa" to ten sam dokument. */
const stored = (node: object): string =>
  JSON.stringify(JSON.parse(JSON.stringify(node)), (_key, value: unknown) =>
    value && typeof value === "object" && !Object.keys(value).length ? undefined : value,
  );

const hoverTab = (root: ParentNode) =>
  Array.from(root.querySelectorAll('[role="tab"]')).find((el) =>
    el.textContent?.includes("stylePane.hover"),
  );

const fieldCount = (root: ParentNode) => root.querySelectorAll("select, input, textarea").length;

/** Nazwy opcji, które panel zapisał, a strona ich nie pokazała. */
function deadSettings<T extends { advanced?: AdvancedSettings }>({
  node,
  wrap,
  panel,
  tabs,
}: Subject<T>): {
  dead: string[];
  written: number;
} {
  const before = [...publicHtml(wrap(node))];
  const untouched = JSON.stringify(node);
  const dead = new Set<string>();
  let written = 0;
  // Panel zostaje na wartości wyjściowej: każda zmiana liczy się od niej osobno.
  let draft: T | null = null;
  const capture = (mut: (d: T) => void) => {
    const next = JSON.parse(untouched) as T;
    mut(next);
    if (stored(next) !== stored(node)) draft = next;
  };
  // „Tło klasyczne" samo nic nie rysuje, ale odsłania pola, które już rysują.
  const revealsFields = (next: T, tab: string, shown: number): boolean => {
    const view = renderWithQueryClient(panel(next, () => {}, tab));
    const pane = hoverPane && hoverTab(view.container);
    if (pane) fireEvent.click(pane);
    const more = fieldCount(view.container) > shown;
    view.unmount();
    return more;
  };
  let openTab = "";
  let shownFields = 0;
  let hoverPane = false;
  const changed = (): boolean | null => {
    if (!draft) return null;
    const next = draft;
    draft = null;
    return differs(wrap(next), before) || revealsFields(next, openTab, shownFields);
  };
  const check = (label: string, attempts: Array<() => void>, everyAttempt: boolean) => {
    const results: boolean[] = [];
    for (const attempt of attempts) {
      attempt();
      const outcome = changed();
      if (outcome === null) continue;
      results.push(outcome);
      if (outcome && !everyAttempt) break;
      if (!outcome && everyAttempt) break;
    }
    if (!results.length) return;
    written += 1;
    const alive = everyAttempt ? results.every(Boolean) : results.some(Boolean);
    if (!alive && !OUTSIDE_HTML[label] && !impliedByRoles(node, label)) dead.add(label);
  };

  for (const tab of tabs) {
    const { container } = renderWithQueryClient(panel(node, capture, tab));
    openTab = tab;
    const hover = hoverTab(container);
    for (const view of hover ? [null, hover] : [null]) {
      if (view) fireEvent.click(view);
      hoverPane = !!view;
      shownFields = fieldCount(container);
      const prefix = view ? "hover: " : "";
      for (const select of container.querySelectorAll("select")) {
        const current = select.value;
        for (const option of Array.from(select.options).filter((o) => o.value !== current)) {
          check(
            `${prefix}lista ${current} -> ${option.value}`,
            [() => fireEvent.change(select, { target: { value: option.value } })],
            true,
          );
        }
      }
      for (const field of container.querySelectorAll<HTMLInputElement>(
        'input:not([type="file"]), textarea',
      )) {
        if (field.type === "checkbox") {
          check(`${prefix}${nameOf(field)}`, [() => fireEvent.click(field)], true);
          continue;
        }
        const type = (value: string) => () => {
          fireEvent.change(field, { target: { value } });
          fireEvent.blur(field);
        };
        check(`${prefix}${nameOf(field)}`, TEXT_PROBES.map(type), false);
      }
      for (const button of container.querySelectorAll<HTMLButtonElement>(
        'button:not([role="tab"]):not([aria-expanded]):not([aria-haspopup])',
      )) {
        const chosen =
          button.getAttribute("aria-pressed") === "true" &&
          !!button.closest(".editor-panel-segments");
        // Strzałki pola liczbowego zapisują to samo co wpisana liczba wyżej.
        const stepper = nameOf(button).startsWith("builder.stepper.");
        if (button.disabled || chosen || stepper) continue;
        check(`${prefix}${nameOf(button)}`, [() => fireEvent.click(button)], true);
      }
    }
    cleanup();
  }
  return { dead: [...dead], written };
}

const text = (id: string) => widget(id, "heading");
const access: AdvancedSettings = { access: { roles: ["editor", "admin"] } };
const motion: AdvancedSettings = { animation: "slide-up", animationDistance: 80 };
const image = { type: "classic", color: "#fff", imageUrl: "https://example.org/a.jpg" } as const;
const line = { style: "solid", width: { top: 1 } } as const;

let realRandom: typeof Math.random;
beforeAll(() => {
  realRandom = Math.random;
  Math.random = () => 0.5;
});
afterAll(() => {
  Math.random = realRandom;
});

// Każdy przypadek zmienia po kolei wszystkie opcje i za każdym razem rysuje
// stronę. Na obciążonej maszynie domyślne 20 s nie wystarcza.
vi.setConfig({ testTimeout: 60_000 });

describe("każda opcja sekcji zmienia stronę", () => {
  const cases: Array<[string, Partial<SectionNode>]> = [
    ["nowa sekcja", {}],
    [
      "odstęp i szerokość własne",
      { layout: { columnsGap: "custom", columnsGapCustom: 7, width: 900 } },
    ],
    ["wysokość ekranu", { layout: { height: "fit-screen", contentWidth: "full" } }],
    ["wysokość minimalna", { layout: { height: "min-height" } }],
    ["wysokość stała", { layout: { height: "fixed" } }],
    ["obraz", { background: image, backgroundHover: image, overlay: image, border: line }],
    [
      "gradient",
      {
        background: { type: "gradient", gradientColor2: "#222" },
        backgroundHover: { type: "gradient", gradientColor2: "#222" },
        overlay: { type: "gradient", gradientColor2: "#222" },
      },
    ],
    [
      "gradient promienisty",
      {
        background: { type: "gradient", gradientType: "radial", gradientColor2: "#222" },
        backgroundHover: { type: "gradient", gradientType: "radial", gradientColor2: "#222" },
      },
    ],
    ["film", { background: { type: "video", videoUrl: "https://example.org/a.mp4" } }],
    ["przerywniki", { shapeDividerTop: { type: "waves" }, shapeDividerBottom: { type: "tilt" } }],
    ["animacja", { advanced: motion }],
    ["role", { advanced: access }],
    [
      "zakładki poziome",
      {
        tabs: {
          enabled: true,
          defaultTabId: "t1",
          items: [
            { id: "t1", label_pl: "A", label_en: "A", icon: "star" },
            { id: "t2", label_pl: "B", label_en: "B", icon: "star" },
          ],
        },
      },
    ],
    [
      "zakładki pionowe",
      {
        tabs: {
          enabled: true,
          orientation: "vertical",
          defaultTabId: "t1",
          items: [
            { id: "t1", label_pl: "A", label_en: "A", icon: "star" },
            { id: "t2", label_pl: "B", label_en: "B", icon: "star" },
          ],
        },
      },
    ],
  ];

  it.each(cases)("%s", (_name, extra) => {
    const { dead, written } = deadSettings<SectionNode>({
      node: section("s", [column("c1", [text("w1")]), column("c2", [text("w2")])], extra),
      wrap: (node) => doc([node]),
      panel: (node, onChange, tab) => (
        <SectionProperties
          section={node}
          lang="pl"
          device="desktop"
          onChange={onChange}
          tab={tab}
        />
      ),
      tabs: ["layout", "style", "tabs", "advanced"],
    });
    expect(dead).toEqual([]);
    expect(written).toBeGreaterThan(40);
  });
});

describe("każda opcja sekcji wewnętrznej zmienia stronę", () => {
  const cases: Array<[string, Partial<InnerSectionNode>]> = [
    ["nowa", {}],
    ["obraz i ramka", { background: image, border: line, layout: { height: "fixed" } }],
    [
      "gradient",
      {
        background: { type: "gradient", gradientColor2: "#222" },
        layout: { columnsGap: "custom", columnsGapCustom: 7 },
      },
    ],
    ["animacja", { advanced: motion }],
    ["role", { advanced: access }],
  ];

  it.each(cases)("%s", (_name, extra) => {
    const { dead, written } = deadSettings<InnerSectionNode>({
      node: innerSection("i", [column("c1", [text("w1")]), column("c2", [text("w2")])], extra),
      wrap: (node) => doc([section("s", [node])]),
      panel: (node, onChange, tab) => (
        <InnerSectionProperties section={node} onChange={onChange} tab={tab} />
      ),
      tabs: ["layout", "style", "advanced"],
    });
    expect(dead).toEqual([]);
    expect(written).toBeGreaterThan(20);
  });
});

describe("każda opcja kolumny zmienia stronę", () => {
  const cases: Array<[string, Partial<ColumnNode>]> = [
    ["nowa", {}],
    ["odstępy", { style: { padding: { desktop: "10px" }, margin: { desktop: "4px" } } }],
    ["animacja", { advanced: motion }],
    ["role", { advanced: access }],
  ];

  it.each(cases)("%s", (_name, extra) => {
    const { dead, written } = deadSettings<ColumnNode>({
      node: column("c", [text("w1")], extra),
      wrap: (node) => doc([section("s", [node])]),
      panel: (node, onChange, tab) => (
        <ColumnProperties column={node} device="desktop" onChange={onChange} tab={tab} />
      ),
      tabs: ["layout", "style", "advanced"],
    });
    expect(dead).toEqual([]);
    expect(written).toBeGreaterThan(15);
  });
});
