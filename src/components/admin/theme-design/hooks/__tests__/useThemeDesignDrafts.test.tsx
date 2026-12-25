// Tests for the Theme Design controller hook, on the REAL read/write hooks over
// an in-memory database:
//  1. drafts start from the database, never from the public settings map (which
//     may come from the SSR cache and be older than the last save)
//  2. saves write only what changed, on the fresh row
//  3. the overlay preview does not fool the diff that decides what to save
//  4. TENANT ISOLATION - unsaved drafts are dropped and reads invalidated when
//     the active workspace (tenant) changes, so one company's in-progress edits
//     can never bleed into another company's workspace.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { fail, ok, supabaseFromStub, type RecordedChain } from "@/test/supabase";
import { siteSettingsTable, type SiteSettingsTable } from "@/test/siteSettingsTable";
import { defaultPostLayoutSettings } from "@/lib/postLayouts";

const h = vi.hoisted(() => ({
  tenant: { current: "tenant-A" as string | null },
  isAdmin: true,
  from: null as ((table: string) => unknown) | null,
  notifySuccess: vi.fn<(message: string) => void>(),
  notifyError: vi.fn<(message: string) => void>(),
  serverRefreshes: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => h.from?.(table),
    rpc: async () => ({ data: "tenant-A", error: null }),
  },
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ loading: false, isAdmin: h.isAdmin, isSuperAdmin: false, roles: [] }),
}));
vi.mock("@/lib/tenant", () => ({ useCurrentTenantId: () => h.tenant.current }));
vi.mock("@/lib/notify", () => ({ notifySuccess: h.notifySuccess, notifyError: h.notifyError }));
vi.mock("@/lib/admin/siteSettingsCache.functions", () => ({
  refreshServerSettings: h.serverRefreshes,
}));

import { useThemeDesignDrafts } from "../useThemeDesignDrafts";

const db = supabaseFromStub();
h.from = db.from;

let settings: SiteSettingsTable = siteSettingsTable();
let overlayRow: Record<string, unknown> = {};
let overlayWrites: Record<string, unknown>[] = [];
let overlayReadError: string | null = null;

function overlayResponder(chain: RecordedChain) {
  const patch = chain.argsOf("upsert")?.[0] as Record<string, unknown> | undefined;
  if (patch) {
    overlayWrites.push(patch);
    overlayRow = { ...overlayRow, ...patch };
    return ok(null);
  }
  return overlayReadError ? fail(overlayReadError) : ok(overlayRow);
}

const PUBLIC_MAP = ["site_settings_public", "all"];
const OVERLAY_PREVIEW = ["post-layout-settings"];

function setup(seed: (qc: QueryClient) => void = () => undefined) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  seed(qc);
  const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const view = renderHook(() => useThemeDesignDrafts(), { wrapper });
  return { ...view, qc, invalidateSpy };
}

async function ready(seed?: (qc: QueryClient) => void) {
  const view = setup(seed);
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view;
}

/** Theme and carousel are separate rows, each with its own confirmation. */
async function saveAndSettle(view: Awaited<ReturnType<typeof ready>>, rows = 2) {
  act(() => view.result.current.saveAll());
  await waitFor(() => expect(h.notifySuccess).toHaveBeenCalledTimes(rows));
}

const heading = (fontSize: string) => ({ blockHeading: { fontSize } });
const storedFontSize = (key = "theme_design") =>
  (settings.value(key) as { blockHeading?: { fontSize?: string } } | undefined)?.blockHeading
    ?.fontSize;

beforeEach(() => {
  h.tenant.current = "tenant-A";
  h.isAdmin = true;
  db.reset();
  settings = siteSettingsTable();
  overlayRow = { ...defaultPostLayoutSettings(), tenant_id: "tenant-A" };
  overlayWrites = [];
  overlayReadError = null;
  db.setResponse("site_settings", (chain) => settings.respond(chain));
  db.setResponse("post_layout_settings", overlayResponder);
  vi.clearAllMocks();
});

describe("useThemeDesignDrafts - hydration + editing", () => {
  it("hydrates drafts and clears the loading flag", async () => {
    const { result } = await ready();
    expect(result.current.draft).not.toBeNull();
    expect(result.current.carouselDraft).not.toBeNull();
    expect(result.current.overlayDraft).not.toBeNull();
    expect(result.current.tenantId).toBe("tenant-A");
  });

  it("starts from the DATABASE even when the public map still holds the old value", async () => {
    settings.put("theme_design", heading("47px"));
    settings.put("carousel_defaults", { intervalMs: 7000 });
    settings.put("theme_design_lang_mode", { mode: "split" });
    const { result } = await ready((qc) =>
      qc.setQueryData(PUBLIC_MAP, {
        theme_design: heading("41px"),
        carousel_defaults: { intervalMs: 3000 },
      }),
    );
    expect(result.current.draft?.blockHeading.fontSize).toBe("47px");
    expect(result.current.carouselDraft?.intervalMs).toBe(7000);
    expect(result.current.mode).toBe("split");
  });

  it("a failed read keeps the editor closed and names the failed reads", async () => {
    settings.readError = "permission denied";
    const { result } = setup();
    await waitFor(() =>
      expect(result.current.reads.filter((read) => read.isError)).toHaveLength(4),
    );
    expect(result.current.loading).toBe(true);
    expect(result.current.draft).toBeNull();
  });

  it("set() patches the active theme draft", async () => {
    const { result } = await ready();
    act(() => result.current.set("blockHeading", { fontSize: "40px" }));
    expect(result.current.draft?.blockHeading.fontSize).toBe("40px");
  });

  it("setColor() writes a dark override without touching the light value", async () => {
    const { result } = await ready();
    const lightBefore = result.current.draft?.blockHeading.color;
    act(() => {
      result.current.setPreviewMode("dark");
    });
    act(() => result.current.setColor("blockHeading", "color", "#123456"));
    expect(result.current.draft?.darkOverrides.blockHeading?.color).toBe("#123456");
    expect(result.current.draft?.blockHeading.color).toBe(lightBefore);
  });
});

describe("useThemeDesignDrafts - save orchestration", () => {
  it("saves the PL theme + carousel and skips an unchanged overlay in shared mode", async () => {
    const view = await ready();
    act(() => view.result.current.set("blockHeading", { fontSize: "40px" }));
    await saveAndSettle(view);

    expect(settings.writes.map((write) => write.key).sort()).toEqual([
      "carousel_defaults",
      "theme_design",
    ]);
    expect(storedFontSize()).toBe("40px");
    expect(overlayWrites).toHaveLength(0);
    expect(h.serverRefreshes).toHaveBeenCalled();
  });

  it("saves both PL and EN in split mode", async () => {
    settings.put("theme_design_lang_mode", { mode: "split" });
    const view = await ready();
    await saveAndSettle(view, 3);
    expect(settings.writes.map((write) => write.key)).toEqual(
      expect.arrayContaining(["theme_design", "theme_design_en"]),
    );
  });

  it("a field saved in another tab survives saving a different one here", async () => {
    settings.put("theme_design", heading("41px"));
    const view = await ready();
    settings.put("theme_design", { ...heading("41px"), thumbnail: { aspectRatio: "4/3" } });

    act(() => view.result.current.set("blockHeading", { fontSize: "47px" }));
    await saveAndSettle(view);

    expect(settings.value("theme_design")).toMatchObject({
      blockHeading: { fontSize: "47px" },
      thumbnail: { aspectRatio: "4/3" },
    });
  });

  it("removing a dark override removes it from the database", async () => {
    settings.put("theme_design", {
      darkOverrides: { blockHeading: { color: "#123456" }, thumbnail: { borderColor: "#abcdef" } },
    });
    const view = await ready();
    act(() => view.result.current.setPreviewMode("dark"));
    act(() => view.result.current.setColor("blockHeading", "color", ""));
    await saveAndSettle(view);

    expect(settings.value("theme_design")).toMatchObject({
      darkOverrides: { thumbnail: { borderColor: "#abcdef" } },
    });
    expect(
      (settings.value("theme_design") as { darkOverrides: object }).darkOverrides,
    ).not.toHaveProperty("blockHeading");
  });

  it("saves the overlay typography although the preview already shows the draft", async () => {
    const view = await ready();
    const before = view.result.current.overlayDraft;
    if (!before) throw new Error("test: no overlay draft");
    act(() => view.result.current.setOverlayDraft({ ...before, overlay_title_size_base: 61 }));
    // The preview writes the draft where the PUBLIC page reads it.
    expect(view.qc.getQueryData(OVERLAY_PREVIEW)).toMatchObject({ overlay_title_size_base: 61 });

    await saveAndSettle(view);
    await waitFor(() => expect(overlayWrites).toHaveLength(1));
    expect(overlayWrites[0]).toEqual({ overlay_title_size_base: 61, tenant_id: "tenant-A" });
  });

  it("leaving the screen restores the DATABASE state, including what was just saved", async () => {
    const view = await ready();
    const before = view.result.current.overlayDraft;
    if (!before) throw new Error("test: no overlay draft");
    act(() => view.result.current.setLiveSync(true));
    act(() => view.result.current.set("blockHeading", { fontSize: "47px" }));
    act(() => view.result.current.setOverlayDraft({ ...before, overlay_title_size_base: 61 }));
    await saveAndSettle(view);
    await waitFor(() =>
      expect(view.qc.getQueryData(["post-layout-settings", "admin"])).toMatchObject({
        overlay_title_size_base: 61,
      }),
    );
    // Unsaved edits made after the save must not stay on the page.
    act(() => view.result.current.set("blockHeading", { fontSize: "99px" }));
    act(() => view.result.current.setOverlayDraft({ ...before, overlay_title_size_base: 99 }));
    view.unmount();

    expect(view.qc.getQueryData(["site_settings", "theme_design"])).toMatchObject(heading("47px"));
    expect(view.qc.getQueryData(OVERLAY_PREVIEW)).toMatchObject({ overlay_title_size_base: 61 });
  });

  it("a role without write access gets a plain sentence, not a database error", async () => {
    h.isAdmin = false;
    const view = await ready();
    act(() => view.result.current.saveAll());
    await waitFor(() => expect(h.notifyError).toHaveBeenCalled());
    expect(h.notifyError.mock.calls[0][0]).toContain("Twoja rola");
    expect(settings.writes).toHaveLength(0);
  });
});

describe("useThemeDesignDrafts - tenant isolation", () => {
  it("drops unsaved drafts and invalidates reads when the tenant changes", async () => {
    settings.put("theme_design", heading("18px"));
    const { result, rerender, invalidateSpy } = await ready();

    // Unsaved local edit in workspace A.
    act(() => result.current.set("blockHeading", { fontSize: "40px" }));
    expect(result.current.draft?.blockHeading.fontSize).toBe("40px");

    // Switch to workspace B.
    invalidateSpy.mockClear();
    settings.put("theme_design", heading("22px"));
    h.tenant.current = "tenant-B";
    act(() => rerender());

    // The in-progress edit must not survive the switch: the draft re-hydrates
    // from the (tenant-scoped) data of workspace B.
    await waitFor(() => expect(result.current.draft?.blockHeading.fontSize).toBe("22px"));
    expect(result.current.tenantId).toBe("tenant-B");
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["site_settings"] });
  });

  it("does not reset drafts on the initial tenant resolution", async () => {
    const { result, rerender } = await ready();
    act(() => result.current.set("blockHeading", { fontSize: "40px" }));
    // Re-render with the SAME tenant - the edit must be preserved.
    act(() => rerender());
    expect(result.current.draft?.blockHeading.fontSize).toBe("40px");
  });
});
