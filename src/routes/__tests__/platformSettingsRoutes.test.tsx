import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DrawerConfig } from "@/lib/mobileDrawer";
import type { ReadingTimeSettings } from "@/lib/readingTime";
import { siteSettingsTable, type SiteSettingsTable } from "@/test/siteSettingsTable";
import { fail, ok, type SupabaseFromStub } from "@/test/supabaseChain";
const h = vi.hoisted(() => ({
  lang: "pl",
  super: true,
  admin: true,
  loading: false,
  dragging: false,
  navigate: vi.fn(),
  upsert: vi.fn(),
  settings: null as unknown,
  success: vi.fn(),
  error: vi.fn(),
  drag: { active: { id: "nav" }, over: { id: "account" } as { id: string } | null },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: h.lang } }),
  initReactI18next: { type: "3rdParty", init() {} },
}));
vi.mock("@/lib/i18n-admin-mobile-drawer", () => ({ ensureI18n() {} }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    isSuperAdmin: h.super,
    isAdmin: h.admin,
    roles: h.admin ? ["admin"] : ["author"],
    loading: h.loading,
  }),
}));
vi.mock("@tanstack/react-router", async (o) => ({
  ...(await o<typeof import("@tanstack/react-router")>()),
  useNavigate: () => h.navigate,
}));
vi.mock("@tanstack/react-start", async (o) => ({
  ...(await o<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/mobileDrawer.functions", () => ({
  upsertMobileDrawerConfig: (...args: unknown[]) => h.upsert(...args),
  getMobileDrawerConfig: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const db = supabaseFromStub();
  h.settings = db;
  return { supabase: { from: db.from } };
});
vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => h.success(...args),
    error: (...args: unknown[]) => h.error(...args),
  },
}));
vi.mock("@/components/ui/select", async () => await import("@/test/platform/nativeControls"));
vi.mock("@dnd-kit/core", () => ({
  DndContext: ({
    children,
    onDragEnd,
  }: {
    children: ReactNode;
    onDragEnd: (event: typeof h.drag) => void;
  }) => (
    <div>
      <button data-testid="drag-boundary" onClick={() => onDragEnd(h.drag)}>
        drag
      </button>
      {children}
    </div>
  ),
  PointerSensor: class {},
  closestCenter: vi.fn(),
  useSensor: vi.fn(),
  useSensors: () => [],
}));
vi.mock("@dnd-kit/sortable", async (o) => ({
  ...(await o<typeof import("@dnd-kit/sortable")>()),
  SortableContext: ({ children }: { children: ReactNode }) => <>{children}</>,
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: h.dragging ? { x: 3, y: 4, scaleX: 1, scaleY: 1 } : null,
    transition: "transform 100ms",
    isDragging: h.dragging,
  }),
}));

import { Route as Reading } from "@/routes/admin.reading-time";
import { Route as Drawer } from "@/routes/admin.super.mobile-drawer";
import { DEFAULT_DRAWER_CONFIG } from "@/lib/mobileDrawer";
import { DEFAULT_READING_TIME_SETTINGS } from "@/lib/readingTime";
import { mobileDrawerConfigQueryOptions } from "@/lib/queries/mobileDrawer";

const READING_KEY = "reading_time";
const db = () => h.settings as SupabaseFromStub;
let qc: QueryClient;
let table: SiteSettingsTable;
beforeEach(() => {
  vi.clearAllMocks();
  h.lang = "pl";
  h.super = true;
  h.loading = false;
  h.dragging = false;
  h.admin = true;
  table = siteSettingsTable({ [READING_KEY]: { ...DEFAULT_READING_TIME_SETTINGS } });
  db().reset();
  db().setResponse("site_settings", table.respond);
  h.upsert.mockImplementation(async ({ data }: { data: DrawerConfig }) => data);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => {
  cleanup();
  qc.clear();
});
function mount(Component: NonNullable<typeof Reading.options.component>) {
  return render(
    <QueryClientProvider client={qc}>
      <Component />
    </QueryClientProvider>,
  );
}
function drawerConfig(): DrawerConfig {
  return {
    ...structuredClone(DEFAULT_DRAWER_CONFIG),
    nav_items: [
      {
        id: "nav-a",
        label_pl: "Analizy",
        label_en: "Analyses",
        href: "/blog",
        icon: "home",
        enabled: true,
      },
      {
        id: "nav-b",
        label_pl: "Kontakt",
        label_en: "Contact",
        href: "/kontakt",
        icon: "home",
        enabled: true,
      },
    ],
  };
}
/** Edytor szuflady po odczycie wiersza z bazy (`null` = najemca bez wiersza). */
async function drawer(config: DrawerConfig | null = drawerConfig()) {
  db().setResponse("mobile_drawer_configs", ok(config));
  const view = mount(Drawer.options.component!);
  if (h.super) await screen.findByRole("button", { name: "mobileDrawer.admin.save" });
  return view;
}
/** Ekran czasu czytania po odczycie wiersza z bazy. */
async function reading() {
  const view = mount(Reading.options.component!);
  await waitFor(() => expect(document.getElementById("rt-wpm-pl")).toBeTruthy());
  return view;
}
const readingValue = (id: string) => (document.getElementById(id) as HTMLInputElement).value;
function change(id: string, value: string) {
  const field = document.getElementById(id);
  expect(field).toBeTruthy();
  fireEvent.change(field!, { target: { value } });
}

describe("reading-time settings route", () => {
  it("marks both settings surfaces as non-indexable", () => {
    for (const route of [Reading, Drawer]) {
      const head = route.options.head as () => { meta: unknown[] };
      expect(head().meta).toContainEqual({ name: "robots", content: "noindex, nofollow" });
    }
  });
  it("saves validated settings and publishes them to the public settings cache", async () => {
    await reading();
    for (const [id, value] of [
      ["rt-wpm-pl", "300"],
      ["rt-wpm-en", "320"],
      ["rt-min", "2"],
      ["rt-img-head", "10"],
      ["rt-img-tail", "2"],
      ["rt-img-count", "5"],
      ["rt-code", "0.5"],
    ])
      change(id, value);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "floor" } });
    fireEvent.click(screen.getByRole("switch"));
    change("rt-sample-pl", "Polski tekst testowy.");
    change("rt-sample-en", "English sample text.");
    change("rt-sample-images", "3");
    fireEvent.click(screen.getByRole("button", { name: "admin.save" }));
    await waitFor(() => expect(h.success).toHaveBeenCalledTimes(1));
    const expected: Partial<ReadingTimeSettings> = {
      wpm_pl: 300,
      wpm_en: 320,
      min_minutes: 2,
      rounding: "floor",
      enabled: false,
    };
    expect(table.value(READING_KEY)).toMatchObject(expected);
    expect(qc.getQueryData(["site_settings_public", "all"])).toMatchObject({
      [READING_KEY]: expected,
    });
  });
  it("starts from the database row, so a save after F5 does not undo the previous one", async () => {
    // Mapa z SSR sprzed ostatniego zapisu.
    qc.setQueryData(["site_settings_public", "all"], {
      [READING_KEY]: { ...DEFAULT_READING_TIME_SETTINGS, wpm_pl: 180 },
    });
    table.put(READING_KEY, { ...DEFAULT_READING_TIME_SETTINGS, wpm_pl: 260 });
    await reading();
    expect(readingValue("rt-wpm-pl")).toBe("260");
    change("rt-wpm-en", "300");
    fireEvent.click(screen.getByRole("button", { name: "admin.save" }));
    await waitFor(() => expect(table.writes).toHaveLength(1));
    expect(table.value(READING_KEY)).toMatchObject({ wpm_pl: 260, wpm_en: 300 });
  });
  it("shows a failed read as an error, not as a form full of defaults", async () => {
    table.readError = "statement timeout";
    mount(Reading.options.component!);
    expect(await screen.findByRole("alert")).toHaveTextContent("adminSettingsGuard.loadError");
    expect(document.getElementById("rt-wpm-pl")).toBeNull();
    expect(screen.queryByRole("button", { name: "admin.save" })).toBeNull();
  });
  it("tells a role without write access why saving is off", async () => {
    h.super = false;
    h.admin = false;
    await reading();
    expect(screen.getByRole("button", { name: "admin.save" })).toBeDisabled();
    expect(screen.getByText("adminSettingsGuard.readOnly.admin")).toBeInTheDocument();
  });
  it("hides advanced controls for ordinary admins and resets the draft", async () => {
    h.super = false;
    await reading();
    expect(document.getElementById("rt-code")).toBeNull();
    change("rt-wpm-pl", "100");
    fireEvent.click(screen.getByRole("button", { name: "admin.readingTime.reset" }));
    expect(readingValue("rt-wpm-pl")).toBe(String(DEFAULT_READING_TIME_SETTINGS.wpm_pl));
  });
  it("disables saving invalid input and keeps the preview usable", async () => {
    await reading();
    change("rt-wpm-pl", "1");
    expect(screen.getByRole("button", { name: "admin.save" })).toBeDisabled();
    expect(table.writes).toEqual([]);
  });
  it("reports a rejected write without claiming success, losing the draft or staying busy", async () => {
    await reading();
    change("rt-wpm-pl", "300");
    table.writeError = "RLS denied";
    fireEvent.click(screen.getByRole("button", { name: "admin.save" }));
    await waitFor(() => expect(h.error).toHaveBeenCalledWith("RLS denied"));
    expect(h.success).not.toHaveBeenCalled();
    expect(readingValue("rt-wpm-pl")).toBe("300");
    await waitFor(() => expect(screen.getByRole("button", { name: "admin.save" })).toBeEnabled());
  });
});

describe("mobile-drawer configuration route", () => {
  it.each([true, false])(
    "redirects unauthorized users only after auth resolves (loading=%s)",
    async (loading) => {
      h.super = false;
      h.loading = loading;
      const view = await drawer();
      expect(view.container.textContent).toBe("");
      expect(h.navigate).toHaveBeenCalledTimes(loading ? 0 : 1);
    },
  );
  it("starts from the DATABASE, so an untouched save keeps the menu", async () => {
    // Do 24.12.2026 edytor startował z domyślnych (`initialData`, zapytanie nie
    // ruszało nigdy), a „Zapisz" bez żadnej zmiany kasował menu do `[]`.
    await drawer();
    fireEvent.click(screen.getByRole("button", { name: "mobileDrawer.admin.save" }));
    await waitFor(() => expect(h.upsert).toHaveBeenCalledTimes(1));
    expect(h.upsert.mock.calls[0][0].data).toEqual(drawerConfig());
  });
  it("a failed read shows the error with a retry instead of the defaults", async () => {
    db().setResponse("mobile_drawer_configs", fail("permission denied"));
    mount(Drawer.options.component!);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "mobileDrawer.admin.save" })).toBeNull();

    db().setResponse("mobile_drawer_configs", ok(drawerConfig()));
    fireEvent.click(screen.getByRole("button", { name: "common.retry" }));
    expect(await screen.findAllByLabelText("mobileDrawer.admin.labelPl")).toHaveLength(2);
  });
  it("a tenant without a row edits the defaults", async () => {
    await drawer(null);
    expect(screen.getByText("mobileDrawer.admin.navEmpty")).toBeTruthy();
  });
  it.each(["pl", "en"])(
    "edits all navigation fields, saves and updates the shared cache in %s",
    async (lang) => {
      h.lang = lang;
      const config = drawerConfig();
      config.nav_items = config.nav_items.slice(0, 2);
      await drawer(config);
      fireEvent.change(screen.getAllByLabelText("mobileDrawer.admin.labelPl")[0], {
        target: { value: "Nowe menu" },
      });
      fireEvent.change(screen.getAllByLabelText("mobileDrawer.admin.labelEn")[0], {
        target: { value: "New menu" },
      });
      fireEvent.change(screen.getAllByLabelText("mobileDrawer.admin.url")[0], {
        target: { value: "/new" },
      });
      fireEvent.change(screen.getAllByLabelText("mobileDrawer.admin.icon")[0], {
        target: { value: "home" },
      });
      fireEvent.click(screen.getAllByLabelText("mobileDrawer.admin.enabled")[0]);
      for (const key of ["toolSearch", "toolTheme", "toolLanguage"])
        fireEvent.click(screen.getByLabelText(`mobileDrawer.admin.${key}`));
      fireEvent.click(screen.getByRole("button", { name: "mobileDrawer.admin.save" }));
      await waitFor(() =>
        expect(screen.getByRole("status").textContent).toBe("mobileDrawer.admin.saved"),
      );
      expect(qc.getQueryData(mobileDrawerConfigQueryOptions.queryKey)).toMatchObject({
        nav_items: [
          expect.objectContaining({
            label_pl: "Nowe menu",
            label_en: "New menu",
            href: "/new",
            icon: "home",
            enabled: false,
          }),
          config.nav_items[1],
        ],
      });
    },
  );
  it("adds and removes items, restores missing sections, and resets defaults", async () => {
    const config = drawerConfig();
    config.nav_items = [];
    config.section_order = ["nav"];
    await drawer(config);
    expect(screen.getByText("mobileDrawer.admin.navEmpty")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "mobileDrawer.admin.add" }));
    expect(screen.getByLabelText("mobileDrawer.admin.labelPl")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "mobileDrawer.admin.remove" }));
    fireEvent.click(screen.getByRole("button", { name: "+ Narzędzia" }));
    fireEvent.click(screen.getByRole("button", { name: "mobileDrawer.admin.save" }));
    await waitFor(() => expect(h.upsert).toHaveBeenCalled());
    expect(h.upsert.mock.calls[0][0].data.section_order).toEqual(["nav", "top_tools"]);
    fireEvent.click(screen.getByRole("button", { name: "mobileDrawer.admin.resetDefaults" }));
    expect(screen.queryAllByLabelText("mobileDrawer.admin.labelPl")).toHaveLength(
      DEFAULT_DRAWER_CONFIG.nav_items.length,
    );
  });
  it.each(["none", "same", "old-missing", "new-missing", "move"])(
    "handles section and item drag outcome %s",
    async (kind) => {
      h.dragging = true;
      const config = drawerConfig();
      await drawer(config);
      for (const [index, ids] of [
        [0, config.section_order],
        [1, config.nav_items.map((i) => i.id)],
      ] as const) {
        h.drag = {
          active: { id: kind === "old-missing" ? "missing" : ids[0] },
          over:
            kind === "none"
              ? null
              : { id: kind === "same" ? ids[0] : kind === "new-missing" ? "missing" : ids[1] },
        };
        fireEvent.click(screen.getAllByTestId("drag-boundary")[index]);
      }
      fireEvent.click(screen.getByRole("button", { name: "mobileDrawer.admin.save" }));
      await waitFor(() => expect(h.upsert).toHaveBeenCalled());
      const saved = h.upsert.mock.calls[0][0].data as DrawerConfig;
      expect(saved.section_order[0]).toBe(config.section_order[kind === "move" ? 1 : 0]);
      expect(saved.nav_items[0].id).toBe(config.nav_items[kind === "move" ? 1 : 0].id);
    },
  );
  it.each([new Error("backend failed"), "unknown failure"])(
    "reports save failures and releases the busy state: %s",
    async (error) => {
      h.upsert.mockRejectedValue(error);
      await drawer();
      fireEvent.click(screen.getByRole("button", { name: "mobileDrawer.admin.save" }));
      await waitFor(() =>
        expect(screen.getByRole("status").textContent).toBe(
          error instanceof Error ? error.message : "mobileDrawer.admin.saveError",
        ),
      );
      expect(screen.getByRole("button", { name: "mobileDrawer.admin.save" })).toBeEnabled();
    },
  );
  it("shows validation failures before calling the server", async () => {
    await drawer();
    fireEvent.change(screen.getAllByLabelText("mobileDrawer.admin.url")[0], {
      target: { value: "javascript:bad()" },
    });
    fireEvent.click(screen.getByRole("button", { name: "mobileDrawer.admin.save" }));
    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
    expect(h.upsert).not.toHaveBeenCalled();
  });
  it("keeps save disabled until the server confirms it", async () => {
    let resolve!: (config: DrawerConfig) => void;
    h.upsert.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    await drawer();
    fireEvent.click(screen.getByRole("button", { name: "mobileDrawer.admin.save" }));
    expect(screen.getByRole("button", { name: "mobileDrawer.admin.save" })).toBeDisabled();
    await act(async () => {
      resolve(structuredClone(DEFAULT_DRAWER_CONFIG));
    });
    expect(screen.getByRole("status").textContent).toBe("mobileDrawer.admin.saved");
  });
});
