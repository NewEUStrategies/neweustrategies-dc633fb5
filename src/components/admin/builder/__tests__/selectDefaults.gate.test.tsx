// BRAMKA WARTOŚCI DOMYŚLNYCH: na świeżym widgecie żadna widoczna lista nie jest
// pusta, a to, co lista, przełącznik i pole liczby pokazują przy braku zapisu,
// jest tym, co widzi czytelnik.
//
// Druga część jest ważniejsza od pierwszej: `default` wpisany „żeby coś było"
// okłamałby redaktora równie skutecznie jak pusta lista. Dlatego zapisujemy
// pokazaną wartość jawnie i wymagamy identycznej strony publicznej.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Json, WidgetContent, WidgetType } from "@/lib/builder/types";
import { buildRegistrationFieldsApi } from "@/lib/auth/registrationFields";
import { registerFormFields } from "@/lib/builder/formSchemas";
import { WIDGETS } from "@/lib/builder/registry";
import { WIDGET_SCHEMAS, type SchemaField } from "@/lib/builder/schemas";
import { storedNumber, withInherited } from "@/lib/builder/schemaFieldValue";
import { shownOption } from "@/lib/builder/shownOption";
import { contentProbes } from "@/lib/builder/ci/settingsFidelity";
import { WIDGET_PROBE_STATES } from "@/lib/builder/ci/settingsFidelityGate";
import { CurrentPostProvider, type CurrentPostCtx } from "@/lib/content-model/postContext";
import { installWidgetGateFetch, WidgetGateRouter } from "@/test/widgetGateEnvironment";

installWidgetGateFetch();

vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);

const VIEWER = vi.hoisted(() => ({ signedIn: false }));

vi.mock("@/hooks/useAuth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useAuth")>()),
  useRequiredTenant: () => "tenant-gate",
  useAuth: () => ({
    session: VIEWER.signedIn ? { access_token: "gate", user: { id: "viewer" } } : null,
    user: VIEWER.signedIn ? { id: "viewer", email: "v@example.org", user_metadata: {} } : null,
    roles: [],
    tenantId: "tenant-gate",
    loading: false,
    isStaff: false,
    isAdmin: false,
    isSuperAdmin: false,
    signOut: async () => {},
  }),
}));

// Dane niepuste: widget listowy na pustej bazie nie rysuje tego, co ustawiamy.
vi.mock("@/integrations/supabase/client", async () => {
  const { UNIVERSAL_ROW, UNIVERSAL_ROWS } = await import("@/test/widgetDataStub");
  const rows = { data: UNIVERSAL_ROWS, error: null, count: UNIVERSAL_ROWS.length };
  const query: Record<string, unknown> = new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === "then") return (resolve: (v: unknown) => unknown) => resolve(rows);
        if (name === "single" || name === "maybeSingle")
          return async () => ({ data: UNIVERSAL_ROW, error: null });
        return () => query;
      },
    },
  );
  const channel: Record<string, unknown> = {};
  channel.on = () => channel;
  channel.subscribe = () => channel;
  return {
    supabase: {
      from: () => query,
      rpc: async () => rows,
      channel: () => channel,
      removeChannel: async () => "ok",
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        getUser: async () => ({ data: { user: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  };
});

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());

vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

// Przeglądarka przy nieznanej wartości zaznacza pierwszą opcję, a prawdziwa
// lista jest wtedy pusta - dlatego atrapa zapisuje wartość wprost.
vi.mock("@/components/ui/select", async () => {
  const react = await import("react");
  const stub = (await import("@/test/reactStubs")).radixSelectStub(react);
  const Select = stub.Select as React.FC<{ value?: string }>;
  return {
    ...stub,
    Select: (props: { value?: string }) =>
      react.createElement(
        "div",
        { "data-shown": props.value ?? "" },
        react.createElement(Select, props),
      ),
  };
});

import { WidgetView } from "@/components/builder/organisms/WidgetView";
import { WidgetContentFields } from "../WidgetProperties";

const POST: CurrentPostCtx = {
  kind: "post",
  id: "gate-post",
  slug: "gate-post",
  title_pl: "Wpis bramki",
  title_en: "Gate post",
  excerpt_pl: "Zajawka bramki.",
  excerpt_en: "Gate excerpt.",
  coverUrl: "https://example.org/cover.jpg",
  publishedAt: "2026-01-02T10:00:00.000Z",
  updatedAt: "2026-01-03T10:00:00.000Z",
  readingTimeMin: 7,
  viewCount: 42,
  categories: [{ slug: "gate-cat", name: "Kategoria" }],
  tags: [{ slug: "gate-tag", name: "Tag" }],
  breadcrumbs: [{ label: "Start", href: "/" }, { label: "Wpis bramki" }],
  archive: { type: "category", label: "Archiwum", description: "Opis", count: 9 },
};

/** Publiczny wynik widgetu: HTML i zapytania, o które poprosił. */
async function publicOutput(type: WidgetType, content: WidgetContent): Promise<string> {
  let output = "";
  for (const signedIn of [false, true]) {
    VIEWER.signedIn = signedIn;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <WidgetGateRouter>
          <CurrentPostProvider value={POST}>
            <WidgetView
              node={{ id: "w", kind: "widget", type, content }}
              lang="pl"
              device="desktop"
            />
          </CurrentPostProvider>
        </WidgetGateRouter>
      </QueryClientProvider>,
    );
    // Bez `act`: karuzela z pętlą klatek nigdy by się w nim nie skończyła.
    for (let pass = 0; pass < 6; pass += 1) await new Promise((r) => setTimeout(r, 0));
    output += container.innerHTML.replace(/_r_[0-9a-z]+_|:r[0-9a-z]+:/g, "ID");
    output += JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((q) => q.queryKey),
    );
    cleanup();
    client.clear();
  }
  return output;
}

/**
 * Czy obie treści dają tę samą stronę. Pojedynczy render bywa stanem
 * przejściowym (mapa dociąga geometrię), więc różnica liczy się dopiero, gdy
 * się powtarza.
 */
async function sameOutput(type: WidgetType, a: WidgetContent, b: WidgetContent): Promise<boolean> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if ((await publicOutput(type, a)) === (await publicOutput(type, b))) return true;
  }
  return false;
}

const isVisible = (field: SchemaField, content: WidgetContent): boolean =>
  !field.visibleWhen || field.visibleWhen(content);

const without = (content: WidgetContent, fields: ReadonlyArray<SchemaField>): WidgetContent => {
  const dropped = new Set(fields.flatMap((f) => [f.key, ...(f.legacyKeys ?? [])]));
  return Object.fromEntries(Object.entries(content).filter(([key]) => !dropped.has(key)));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-01T10:00:00Z") });
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  // Klatki animacji zależą od zegara, więc dwa rendery nigdy nie byłyby równe.
  vi.spyOn(window, "requestAnimationFrame").mockReturnValue(0);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Skrót „wybierz kraj" uzupełnia współrzędne i sam niczego nie zapisuje. */
const SHORTCUT = /id="wm-\d+-(start|end)-country"/;

/**
 * Kontrolki we własnym `<label>`, które mimo to noszą nazwę całego pola -
 * czytnik ekranu czytał wtedy cztery przełączniki pod jedną nazwą.
 */
function misnamedControls(panel: HTMLElement): string[] {
  return [...panel.querySelectorAll<HTMLElement>("label [aria-labelledby]")]
    .filter((control) => {
      const own = control.closest("label");
      const name = control.getAttribute("aria-labelledby") ?? "";
      return !own?.contains(panel.ownerDocument.getElementById(name));
    })
    .map((control) => `cudza nazwa: ${control.closest("label")?.textContent}`);
}

/** Listy bez wybranej opcji i kontrolki z cudzą nazwą. */
function panelProblems(type: WidgetType, content: WidgetContent): string[] {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(
    <QueryClientProvider client={client}>
      <WidgetGateRouter>
        <WidgetContentFields
          widget={{ id: "w", kind: "widget", type, content }}
          lang="pl"
          setContent={() => {}}
        />
      </WidgetGateRouter>
    </QueryClientProvider>,
  );
  const blank = [...container.querySelectorAll<HTMLElement>("[data-shown]")]
    .filter((list) => {
      const options = [...list.querySelectorAll("option")];
      const shown = options.find((o) => o.value === list.dataset.shown);
      return options.length > 0 && !shown?.textContent?.trim() && !SHORTCUT.test(list.innerHTML);
    })
    .map((list) => `${list.dataset.shown}: ${list.innerHTML.slice(0, 160)}`);
  const problems = [...blank, ...misnamedControls(container)];
  cleanup();
  client.clear();
  return problems;
}

/** Pola widgetu; rejestracja dziedziczy ustawienia z konfiguracji całej witryny. */
const schemaOf = (type: WidgetType): ReadonlyArray<SchemaField> =>
  type === "register-form"
    ? registerFormFields(buildRegistrationFieldsApi(undefined, "pl"))
    : (WIDGET_SCHEMAS[type] ?? []);

/** Wartość, którą panel pokazuje przy braku zapisu; `undefined` = pole stoi puste. */
function shownDefault(field: SchemaField): Json | undefined {
  if (field.type === "select") return shownOption(field, undefined);
  if (field.type === "bool") return field.default === true;
  if (field.type === "number" && typeof field.default === "number") {
    return storedNumber(field, field.default);
  }
  return undefined;
}

describe("wartości domyślne w panelu widgetu", () => {
  for (const def of WIDGETS) {
    const schema = schemaOf(def.type);
    const selects = schema.filter((f) => f.type === "select");

    it(`${def.type}: żadna widoczna lista nie jest pusta, a kontrolki mają własne nazwy`, () => {
      const unset = without(def.defaults(), selects);
      for (const content of [def.defaults(), unset]) {
        const blank = selects
          .filter((f) => isVisible(f, content))
          .filter((f) => {
            const shown = shownOption(withInherited(f, content), content[f.key]);
            return !f.options?.some((o) => o.value === shown);
          })
          .map((f) => f.key);
        expect(blank).toEqual([]);
        expect(panelProblems(def.type, content)).toEqual([]);
      }
    });

    const answered = schema.filter((f) => shownDefault(f) !== undefined || f.inherited);
    if (answered.length === 0) continue;
    it(`${def.type}: pokazana wartość to ta, którą widzi czytelnik`, async () => {
      const states = WIDGET_PROBE_STATES[def.type] ?? [];
      const probes = contentProbes(def.defaults(), schema, "renderer", states).map(
        (p) => p.content,
      );
      const lies: string[] = [];
      for (const content of [without(def.defaults(), answered), ...probes]) {
        const unset = answered
          .filter((f) => isVisible(f, content) && !(f.key in content))
          .map((f) => withInherited(f, content))
          .filter((f) => shownDefault(f) !== undefined);
        if (unset.length === 0) continue;
        const written = (fields: ReadonlyArray<SchemaField>): WidgetContent => ({
          ...content,
          ...Object.fromEntries(fields.map((f) => [f.key, shownDefault(f) ?? ""])),
        });
        if (await sameOutput(def.type, content, written(unset))) continue;
        for (const field of unset) {
          if (!(await sameOutput(def.type, content, written([field])))) {
            lies.push(`${field.key}="${shownDefault(field)}"`);
          }
        }
        if (lies.length === 0) lies.push("kilka pól naraz");
        break;
      }
      expect(lies).toEqual([]);
    }, 120_000);
  }
});
