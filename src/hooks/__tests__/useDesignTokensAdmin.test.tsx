// Kolory globalne i tokeny marki w PANELU: odczyt prosto z bazy i zapis samych
// zmian na świeżym wierszu. Odczyt prezentacyjny (`designTokens.ts`) świadomie
// zamienia awarię w pustkę - tu ta sama pustka kasowałaby paletę najemcy.
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fail, ok, supabaseFromStub, type RecordedChain } from "@/test/supabaseChain";

const h = vi.hoisted(() => ({
  from: null as unknown as (table: string) => unknown,
  auth: { loading: false, isAdmin: true, isSuperAdmin: false, roles: ["admin"] },
  errors: [] as string[],
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => h.from(table) },
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => h.auth }));
vi.mock("@/lib/notify", () => ({
  notifySuccess: () => undefined,
  notifyError: (message: string) => h.errors.push(message),
}));

import { useAdminDesignTokens, useAdminGlobalColors } from "@/hooks/useDesignTokensAdmin";

interface Row {
  tenant_id: string;
  updated_at: string;
  [column: string]: unknown;
}

const db = supabaseFromStub();
let row: Row | null;
let clock = 0;
let readError: string | null = null;
let beforeWrite: (() => void) | null = null;

/** Zapis z innej karty: rusza kolumnę i znacznik czasu. */
function writeAside(patch: Record<string, unknown>): void {
  clock += 1;
  row = { ...(row ?? { tenant_id: "t-1" }), ...patch, updated_at: `t${clock}` } as Row;
}

function respond(chain: RecordedChain) {
  const update = chain.argsOf("update")?.[0] as Record<string, unknown> | undefined;
  const insert = chain.argsOf("insert")?.[0] as Record<string, unknown> | undefined;
  if (!update && !insert) return readError ? fail(readError) : ok(row);
  beforeWrite?.();
  beforeWrite = null;
  if (insert) {
    if (row) return fail("duplicate key", "23505");
    writeAside(insert);
    return ok([{ tenant_id: "t-1" }]);
  }
  const stamp = chain.calls.find((c) => c.method === "eq" && c.args[0] === "updated_at")?.args[1];
  if (stamp !== row?.updated_at) return ok([]);
  writeAside(update ?? {});
  return ok([{ tenant_id: "t-1" }]);
}

function mount<T>(hook: () => T) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...renderHook(hook, { wrapper }) };
}

beforeEach(() => {
  db.reset();
  db.setResponse("site_design_tokens", respond);
  h.from = db.from;
  h.auth = { loading: false, isAdmin: true, isSuperAdmin: false, roles: ["admin"] };
  h.errors = [];
  readError = null;
  beforeWrite = null;
  row = null;
  writeAside({ colors: [], fonts: {}, scale: {}, global_colors: { body: { light: "#111111" } } });
});

describe("useAdminGlobalColors", () => {
  it("awaria odczytu jest BŁĘDEM, a zapis bez odczytu niczego nie rusza", async () => {
    readError = "timeout";
    const { result } = mount(useAdminGlobalColors);
    await waitFor(() => expect(result.current.query.isError).toBe(true));
    readError = null;

    await act(async () => {
      await expect(result.current.save.mutateAsync({ x: { light: "#fff" } })).rejects.toThrow();
    });
    expect(row?.global_colors).toEqual({ body: { light: "#111111" } });
  });

  it("zapis nie cofa slotu, który zmieniła druga karta", async () => {
    const { result } = mount(useAdminGlobalColors);
    await waitFor(() => expect(result.current.query.data).toBeDefined());
    writeAside({ global_colors: { body: { light: "#111111" }, header: { dark: "#222222" } } });

    await act(async () => {
      await result.current.save.mutateAsync({ body: { light: "#999999" } });
    });
    expect(row?.global_colors).toEqual({
      body: { light: "#999999" },
      header: { dark: "#222222" },
    });
  });

  it("zapis w wyścigu ponawia się na nowszym wierszu", async () => {
    const { result } = mount(useAdminGlobalColors);
    await waitFor(() => expect(result.current.query.data).toBeDefined());
    beforeWrite = () =>
      writeAside({ global_colors: { body: { light: "#111111" }, link: { light: "#333333" } } });

    await act(async () => {
      await result.current.save.mutateAsync({ body: { light: "#999999" } });
    });
    expect(row?.global_colors).toEqual({
      body: { light: "#999999" },
      link: { light: "#333333" },
    });
  });

  it("slot usunięty w formularzu znika z bazy", async () => {
    const { result } = mount(useAdminGlobalColors);
    await waitFor(() => expect(result.current.query.data).toBeDefined());
    await act(async () => {
      await result.current.save.mutateAsync({});
    });
    expect(row?.global_colors).toEqual({});
  });

  it("po zapisie strona i panel widzą nową paletę bez czekania na odczyt", async () => {
    const { client, result } = mount(useAdminGlobalColors);
    await waitFor(() => expect(result.current.query.data).toBeDefined());
    await act(async () => {
      await result.current.save.mutateAsync({ body: { light: "#999999" } });
    });
    const saved = { body: { light: "#999999" } };
    expect(client.getQueryData(["site_global_colors"])).toEqual(saved);
    expect(client.getQueryData(["site_global_colors", "admin"])).toEqual(saved);
  });

  it("autor nie zapisuje, redaktor tak (jak w RLS)", async () => {
    h.auth = { ...h.auth, isAdmin: false, roles: ["author"] };
    const author = mount(useAdminGlobalColors);
    await waitFor(() => expect(author.result.current.query.data).toBeDefined());
    await act(async () => {
      await expect(author.result.current.save.mutateAsync({})).rejects.toThrow(/rola/);
    });
    expect(row?.global_colors).toEqual({ body: { light: "#111111" } });
    expect(h.errors).toHaveLength(1);

    h.auth = { ...h.auth, roles: ["editor"] };
    const editor = mount(useAdminGlobalColors);
    await waitFor(() => expect(editor.result.current.query.data).toBeDefined());
    await act(async () => {
      await editor.result.current.save.mutateAsync({});
    });
    expect(row?.global_colors).toEqual({});
  });
});

describe("useAdminDesignTokens", () => {
  it("zapis promienia nie rusza czcionek z drugiej karty ani palety globalnej", async () => {
    writeAside({ fonts: { heading: "Inter" }, scale: { radius: "8px" } });
    const { result } = mount(useAdminDesignTokens);
    await waitFor(() => expect(result.current.query.data).toBeDefined());
    writeAside({ fonts: { heading: "Georgia" } });

    const loaded = result.current.query.data!;
    await act(async () => {
      await result.current.save.mutateAsync({ ...loaded, scale: { radius: undefined } });
    });
    expect(row).toMatchObject({
      fonts: { heading: "Georgia" },
      scale: {},
      global_colors: { body: { light: "#111111" } },
    });
  });

  it("pierwszy zapis zakłada wiersz najemcy", async () => {
    row = null;
    const { result } = mount(useAdminDesignTokens);
    await waitFor(() => expect(result.current.query.data).toBeDefined());
    await act(async () => {
      await result.current.save.mutateAsync({
        colors: [{ name: "primary", value: "#fff" }],
        fonts: {},
        scale: {},
      });
    });
    expect(row).toMatchObject({ colors: [{ name: "primary", value: "#fff" }] });
  });
});
