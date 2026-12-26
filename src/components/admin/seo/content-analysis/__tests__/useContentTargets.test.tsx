// Autozapis celu treści: kiedy zapisuje, co wysyła i co widzi redaktor, gdy baza
// odmawia albo nie ma jeszcze tabeli.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { renderHookWithQueryClient } from "@/test/renderWithQueryClient";

const h = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  readError: null as { code: string; message: string } | null,
  gate: Promise.resolve(),
  saveError: null as { code: string; message: string } | null,
  saved: [] as Array<{ row: Record<string, unknown>; onConflict: string }>,
  usage: [] as Array<{ entity_type: string; entity_id: string }>,
  usageFilters: [] as Array<[string, string]>,
  toastError: vi.fn<(message: string) => void>(),
}));

vi.mock("sonner", () => ({ toast: { error: h.toastError } }));
vi.mock("@/lib/tenant", () => ({ useCurrentTenantId: () => "t-1" }));
vi.mock("@/integrations/supabase/client", () => {
  const targets = {
    select: () => targets,
    eq: () => targets,
    neq: () => Promise.resolve({ data: h.usage, error: null }),
    ilike: (column: string, value: string) => {
      h.usageFilters.push([column, value]);
      return targets;
    },
    maybeSingle: () => Promise.resolve({ data: h.row, error: h.readError }),
    upsert: (row: Record<string, unknown>, { onConflict }: { onConflict: string }) => {
      h.saved.push({ row, onConflict });
      return h.gate.then(() => ({ error: h.saveError }));
    },
  };
  const titles = {
    select: () => titles,
    in: (_column: string, ids: string[]) =>
      Promise.resolve({
        data: ids.map((id) => ({ title_pl: `Tytuł ${id}`, title_en: "" })),
        error: null,
      }),
  };
  return {
    supabase: { from: (table: string) => (table === "content_seo_targets" ? targets : titles) },
  };
});

const { useContentTargets, useKeyphraseUsage } = await import("../useContentTargets");

const ENTITY = { kind: "post", id: "p-1" } as const;
const ROW = {
  keyphrase_pl: "strategia ue",
  keyphrase_en: null,
  synonyms_pl: ["plan ue"],
  synonyms_en: [],
  funnel_stage: "consideration",
  search_intent: "informational",
  pillar: true,
};
const mount = async (state = "idle") => {
  const hook = renderHookWithQueryClient(() => useContentTargets(ENTITY));
  await waitFor(() => expect(hook.result.current.state).toBe(state));
  return hook;
};
const phrase = (pl: string) => ({ keyphrase: { pl, en: "" } });

beforeEach(() => {
  Object.assign(h, { row: null, readError: null, saveError: null });
  Object.assign(h, { saved: [], usage: [], usageFilters: [], gate: Promise.resolve() });
  h.toastError.mockReset();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => vi.useRealTimers());

describe("useContentTargets", () => {
  it("wczytuje zapisany cel i sam z siebie niczego nie zapisuje", async () => {
    h.row = ROW;
    const { result } = await mount();
    expect(result.current.targets).toEqual({
      keyphrase: { pl: "strategia ue", en: "" },
      synonyms: { pl: ["plan ue"], en: [] },
      stage: "consideration",
      intent: "informational",
      pillar: true,
    });
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(h.saved).toHaveLength(0);
  });

  it("seria zmian daje jeden zapis najnowszej wersji, bez najemcy i autora w ładunku", async () => {
    const { result } = await mount();
    act(() => result.current.change(phrase("str")));
    act(() => result.current.change(phrase("strategia ue ")));
    act(() => result.current.change({ stage: "decision" }));
    expect(result.current.state).toBe("saving");
    await act(() => vi.advanceTimersByTimeAsync(1000));
    await waitFor(() => expect(result.current.state).toBe("saved"));
    expect(h.saved).toEqual([
      {
        onConflict: "entity_type,entity_id",
        row: {
          entity_type: "post",
          entity_id: "p-1",
          keyphrase_pl: "strategia ue",
          keyphrase_en: null,
          synonyms_pl: [],
          synonyms_en: [],
          funnel_stage: "decision",
          search_intent: null,
          pillar: false,
        },
      },
    ]);
  });

  it("zamknięcie panelu w trakcie pisania zapisuje od razu, a błąd zgłasza powiadomieniem", async () => {
    h.saveError = { code: "42501", message: "odmowa" };
    const { result, unmount } = await mount();
    act(() => result.current.change(phrase("ostatnie litery")));
    unmount();
    await waitFor(() => expect(h.saved).toHaveLength(1));
    expect(h.saved[0].row.keyphrase_pl).toBe("ostatnie litery");
    await waitFor(() => expect(h.toastError).toHaveBeenCalledTimes(1));
  });

  it("nowszy zapis czeka na wcześniejszy - spóźniona odpowiedź nie cofnie zmiany", async () => {
    let release = () => {};
    h.gate = new Promise<void>((resolve) => (release = resolve));
    const { result } = await mount();
    act(() => result.current.change(phrase("pierwsza")));
    await act(() => vi.advanceTimersByTimeAsync(1000));
    act(() => result.current.change(phrase("druga")));
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(h.saved.map((s) => s.row.keyphrase_pl)).toEqual(["pierwsza"]);
    release();
    await waitFor(() => expect(result.current.state).toBe("saved"));
    expect(h.saved.map((s) => s.row.keyphrase_pl)).toEqual(["pierwsza", "druga"]);
  });

  it("nieudany zapis zostawia wpisany tekst i pozwala ponowić", async () => {
    h.saveError = { code: "42501", message: "odmowa" };
    const { result } = await mount();
    act(() => result.current.change(phrase("fraza")));
    await act(() => vi.advanceTimersByTimeAsync(1000));
    await waitFor(() => expect(result.current.state).toBe("saveError"));
    expect(result.current.targets.keyphrase.pl).toBe("fraza");
    h.saveError = null;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.state).toBe("saved"));
    expect(h.saved).toHaveLength(2);
  });

  it("brak tabeli (kod wyprzedza migrację): fraza działa w sesji, zapisu nie ma", async () => {
    h.readError = { code: "PGRST205", message: "no table" };
    const { result } = await mount("unavailable");
    act(() => result.current.change(phrase("fraza")));
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(result.current.targets.keyphrase.pl).toBe("fraza");
    expect(h.saved).toHaveLength(0);
  });

  it("nieudany odczyt blokuje zmiany - pusty formularz nie nadpisze zapisanego celu", async () => {
    h.readError = { code: "57014", message: "timeout" };
    const { result } = await mount("loadError");
    act(() => result.current.change(phrase("fraza")));
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(h.saved).toHaveLength(0);
  });
});

describe("useKeyphraseUsage", () => {
  it("oddaje tytuły innych treści i nie traktuje znaków frazy jak wzorca", async () => {
    h.usage = [
      { entity_type: "post", entity_id: "p-2" },
      { entity_type: "page", entity_id: "s-1" },
    ];
    const { result } = renderHookWithQueryClient(() => useKeyphraseUsage(ENTITY, "pl", " 5%_PKB "));
    await waitFor(() => expect(result.current).toEqual(["Tytuł p-2", "Tytuł s-1"]));
    expect(h.usageFilters).toEqual([["keyphrase_pl", "5\\%\\_pkb"]]);
  });

  it("bez frazy niczego nie sprawdza i nie udaje, że jest unikalna", async () => {
    const { result } = renderHookWithQueryClient(() => useKeyphraseUsage(ENTITY, "pl", "  "));
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(result.current).toBeUndefined();
    expect(h.usageFilters).toHaveLength(0);
  });
});
