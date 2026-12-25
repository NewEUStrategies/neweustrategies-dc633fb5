// JEDEN PODZIAŁ ZAKŁADEK w obu edytorach: „Treść” mówi, co element pokazuje
// i jak działa, „Styl” - jak wygląda. Bez tej bramki każdy nowy edytor widgetu
// odkładał kolory i kolumny po swojemu, a to samo ustawienie stało w CMS
// Elementor w innej zakładce niż w CMS Gutenberg.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { installWidgetGateFetch, WidgetGateRouter } from "@/test/widgetGateEnvironment";

installWidgetGateFetch();

vi.mock("@/components/admin/editor-panel/panelSections", async () =>
  (await import("@/test/editorPanel")).openPanelSectionsStub(),
);
vi.mock("@/hooks/useAuth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useAuth")>()),
  useRequiredTenant: () => "tenant-gate",
}));
vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/builder/memoryDb")).memorySupabase,
}));

import "@/test/i18nReal";
import { WidgetContentFields } from "@/components/admin/builder/WidgetProperties";
import type { BlockField } from "@/components/admin/blocks/options/blockFields";
import { BLOCK_FIELDS } from "@/components/admin/blocks/options/blockForms";
import { contentProbes } from "@/lib/builder/ci/settingsFidelity";
import { WIDGET_PROBE_STATES } from "@/lib/builder/ci/settingsFidelityGate";
import { formSizeKeys } from "@/lib/builder/editTargets";
import { WIDGETS, WIDGET_MAP } from "@/lib/builder/registry";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import type { WidgetContent, WidgetType } from "@/lib/builder/types";
import { blockFormPl } from "@/lib/i18n-block-forms";
import { ELEMENT_PAIRS } from "@/test/elementPairs";

type Tab = "content" | "style" | "advanced";
type Labels = Record<Tab, Set<string>>;
const noLabels = (): Labels => ({ content: new Set(), style: new Set(), advanced: new Set() });

/** Etykiety pól po kolei; dopisek języka treści nie jest częścią nazwy. */
function drawnLabels(type: WidgetType, part: "all" | "content" | "style", content: WidgetContent) {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <WidgetGateRouter>
        <WidgetContentFields
          part={part}
          widget={{ id: "w", kind: "widget", type, content }}
          lang="pl"
          setContent={() => {}}
        />
      </WidgetGateRouter>
    </QueryClientProvider>,
  );
  return Array.from(html.matchAll(/data-slot="form-label"[^>]*>(.*?)<\/label>/g), ([, label]) =>
    label
      .replace(/<[^>]*>/g, "")
      .replace(/ \(PL\)$/, "")
      .trim(),
  );
}

/** Stany, w których widget pokazuje każde ze swoich ustawień. */
const probes = (type: WidgetType) =>
  contentProbes(
    WIDGET_MAP[type].defaults(),
    WIDGET_SCHEMAS[type] ?? [],
    "panel",
    WIDGET_PROBE_STATES[type],
  ).map(({ content }) => content);

const widgetLabels = new Map<WidgetType, Labels>();
function labelsOfWidget(type: WidgetType): Labels {
  const known = widgetLabels.get(type);
  if (known) return known;
  const labels = noLabels();
  for (const content of probes(type)) {
    for (const tab of ["content", "style"] as const) {
      for (const label of drawnLabels(type, tab, content)) labels[tab].add(label);
    }
  }
  widgetLabels.set(type, labels);
  return labels;
}

function labelsOfBlock(fields: readonly BlockField[]): Labels {
  const labels = noLabels();
  const add = (list: readonly BlockField[], inherited: Tab) => {
    for (const field of list) {
      const tab = field.tab ?? inherited;
      labels[tab].add(blockFormPl.blockForm[field.label]);
      if ("fields" in field) add(field.fields, tab);
    }
  };
  add(fields, "content");
  return labels;
}

/** Nazwy ustawień wyglądu; „Szerokość geograficzna” i „Strona wyników” nimi nie są. */
const LOOK =
  /^(Kolor|Tło|Gradient|Rozmiar|Odstęp|Proporcje|Liczba kolumn|Wariant|Wyrównanie|Grubość|Krój|Zaokrąglenie|Cień|Układ|Szerokość(?! geo)|Wysokość|Krycie|Animacja|Animuj|Kształt|Pozycja ikony|Szare|Rozmyte)/;

/** Ustawienia wyglądu, które świadomie stoją w „Treści”. */
const LOOK_IN_CONTENT: Record<string, string> = {
  "buttons: Wariant": "wygląd jednego przycisku, w wierszu tego przycisku",
  "rated-list: Wysokość ramki (px)": "dopowiada wybór „przewijana w ramce” tuż obok",
  "social-icons: Kolor ikony": "kolor jednej własnej ikony, w wierszu tej ikony",
};

describe("podział na zakładki", () => {
  it.each(ELEMENT_PAIRS)("%s i %s: to samo ustawienie w tej samej zakładce", (block, widget) => {
    const inBlock = labelsOfBlock(BLOCK_FIELDS[block] ?? []);
    const inWidget = labelsOfWidget(widget);
    const tabsOf = (labels: Labels, name: string) =>
      (["content", "style", "advanced"] as const).filter((tab) => labels[tab].has(name));
    const names = new Set([...inBlock.content, ...inBlock.style, ...inBlock.advanced]);
    const apart = [...names].flatMap((name) => {
      const [a, b] = [tabsOf(inBlock, name), tabsOf(inWidget, name)];
      return b.length > 0 && !a.some((tab) => b.includes(tab)) ? [`${name}: ${a} / ${b}`] : [];
    });
    expect(apart).toEqual([]);
  });

  it("ustawienia wyglądu stoją w „Stylu”, poza opisanymi wyjątkami", () => {
    const misplaced = [
      ...WIDGETS.flatMap(({ type }) =>
        [...labelsOfWidget(type).content].map((name) => [type, name] as const),
      ),
      ...Object.entries(BLOCK_FIELDS).flatMap(([type, fields]) =>
        [...labelsOfBlock(fields).content].map((name) => [type, name] as const),
      ),
    ].flatMap(([type, name]) => (LOOK.test(name) ? [`${type}: ${name}`] : []));
    expect([...new Set(misplaced)].sort()).toEqual(Object.keys(LOOK_IN_CONTENT).sort());
  });

  it.each(WIDGETS.map(({ type }) => type))("%s: zakładki razem dają cały formularz", (type) => {
    const sizes = formSizeKeys(type);
    for (const content of probes(type)) {
      const split = [
        ...drawnLabels(type, "content", content),
        ...drawnLabels(type, "style", content),
        // Rozmiary tekstu formularza rysuje w „Stylu” sam panel, razem
        // z rozmiarem zmierzonym na kanwie.
        ...(WIDGET_SCHEMAS[type] ?? []).flatMap((field) =>
          sizes.has(field.key) && (field.visibleWhen?.(content) ?? true) ? [field.label] : [],
        ),
      ];
      expect(split.sort()).toEqual(drawnLabels(type, "all", content).sort());
    }
  });
});
