// TABELA ROZMIARÓW CZCIONEK - odczyt na każdej trasie, zapis z panelu.
//
// CO DOWODZI TEN PLIK. `useSaveFontScale` nie miał ani jednego wywołania,
// a to on stoi między polem w panelu a zmiennymi `--fs-*` całej platformy.
// Kontrakty:
//   * odczyt jest CZYSTO PREZENTACYJNY - brak wiersza tokenów daje tabelę
//     pustą (rozmiary domyślne z arkusza), a nie wyjątek na trasie;
//   * zapis PRZYCINA wartość do znanych tokenów i ich zakresów ZANIM pójdzie
//     do bazy - śmieć z formularza nie dociera do CSS ani do `jsonb`;
//   * zapis nanosi SAME ZMIANY szkicu na bieżący wiersz najemcy (dawny `upsert`
//     całej tabeli cofał rozmiary zapisane w drugiej karcie), a po sukcesie
//     cache dostaje to, co naprawdę trafiło do bazy;
//   * odczyt EDYTORA (`useAdminFontScale`) NIE degraduje: awaria bazy jest
//     błędem, a pusta tabela znaczy wyłącznie „brak wiersza".
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, waitFor } from "@testing-library/react";
import type { SupabaseFromStub } from "@/test/supabaseChain";

const h = vi.hoisted(() => ({
  from: null as SupabaseFromStub | null,
  row: null as null | { font_scale: unknown },
  notifySuccess: vi.fn(),
  notifyError: vi.fn(),
  serverRefreshes: vi.fn(),
  roles: ["editor"],
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ loading: false, isAdmin: false, isSuperAdmin: false, roles: h.roles }),
}));
vi.mock("@/lib/admin/siteSettingsCache.functions", () => ({
  refreshServerSettings: h.serverRefreshes,
}));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const from = supabaseFromStub();
  h.from = from;
  return { supabase: { from: from.from } };
});
vi.mock("@/lib/builder/designTokens", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/builder/designTokens")>()),
  fetchSiteDesignTokensRow: () => Promise.resolve(h.row),
}));
vi.mock("@/lib/notify", () => ({
  notifySuccess: h.notifySuccess,
  notifyError: h.notifyError,
}));

import { fail, ok } from "@/test/supabaseChain";
import { renderHookWithQueryClient } from "@/test/renderWithQueryClient";
import { fontScaleQueryOptions, fontScaleToCss, useFontScale } from "../useFontScale";
import {
  adminFontScaleQueryOptions,
  useAdminFontScale,
  useSaveFontScale,
} from "../useFontScaleAdmin";

function db(): SupabaseFromStub {
  if (!h.from) throw new Error("brak atrapy Supabase");
  return h.from;
}

beforeEach(() => {
  db().reset();
  h.row = null;
  h.notifySuccess.mockReset();
  h.notifyError.mockReset();
  h.serverRefreshes.mockReset();
  h.roles = ["editor"];
});

describe("useFontScale - odczyt", () => {
  it("brak wiersza tokenów to tabela PUSTA (rozmiary domyślne), nie wyjątek", async () => {
    const { result } = renderHookWithQueryClient(() => useFontScale());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({});
  });

  it("zapis z bazy jest przycinany do znanych tokenów i zakresów", async () => {
    h.row = { font_scale: { label: 40, input: "14", nieznany: 12, button: "abc" } };
    const { result } = renderHookWithQueryClient(() => useFontScale());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // `label` ma górną granicę 18 px; `input` z napisu staje się liczbą.
    expect(result.current.data).toEqual({ label: 18, input: 14 });
  });

  it("re-eksportuje generator CSS dla stylu korzenia", () => {
    expect(fontScaleToCss).toBeTypeOf("function");
    expect(fontScaleQueryOptions.queryKey).toEqual(["site_font_scale"]);
  });
});

describe("useAdminFontScale - odczyt edytora", () => {
  it("klucz pod prefiksem odczytu prezentacyjnego i zawsze nieświeży", () => {
    expect(adminFontScaleQueryOptions.queryKey).toEqual(["site_font_scale", "admin"]);
    expect(adminFontScaleQueryOptions.staleTime).toBe(0);
  });

  it("czyta wyłącznie `font_scale` i przycina go jak odczyt prezentacyjny", async () => {
    db().setResponse("site_design_tokens", ok({ font_scale: { label: 40, input: "14", obcy: 1 } }));
    const { result } = renderHookWithQueryClient(() => useAdminFontScale());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ label: 18, input: 14 });
    expect(db().lastChain("site_design_tokens")?.argsOf("select")).toEqual(["font_scale"]);
  });

  it("brak wiersza to pusta tabela - pierwszy zapis najemcy", async () => {
    db().setResponse("site_design_tokens", ok(null));
    const { result } = renderHookWithQueryClient(() => useAdminFontScale());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({});
  });

  it("awaria bazy jest BŁĘDEM, a nie pustą tabelą (w odróżnieniu od odczytu prezentacyjnego)", async () => {
    db().setResponse("site_design_tokens", fail("JWT expired"));
    const { result } = renderHookWithQueryClient(() => useAdminFontScale());

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(result.current.error?.message).toBe("JWT expired");
  });
});

describe("useSaveFontScale - zapis", () => {
  /** Wiersz najemcy w bazie; `null` = najemca bez wiersza. */
  function table(fontScale: Record<string, unknown> | null) {
    const writes: Record<string, unknown>[] = [];
    db().setResponse("site_design_tokens", (chain) => {
      const patch = (chain.argsOf("update") ?? chain.argsOf("insert"))?.[0];
      if (!patch) {
        return ok(
          fontScale && { tenant_id: "t-1", font_scale: fontScale, updated_at: "2026-12-24" },
        );
      }
      writes.push(patch as Record<string, unknown>);
      return ok([{ tenant_id: "t-1" }]);
    });
    return writes;
  }

  it("wysyła wartość PRZYCIĘTĄ, bez obcych kluczy, i wkłada ją do cache", async () => {
    const writes = table(null);
    const { result, queryClient } = renderHookWithQueryClient(() => useSaveFontScale({}));

    await act(async () => {
      await result.current.mutateAsync({ label: 2, input: 15, obcy: 99 });
    });

    expect(writes).toEqual([{ font_scale: { label: 9, input: 15 } }]);
    expect(queryClient.getQueryData(["site_font_scale"])).toEqual({ label: 9, input: 15 });
    // Odczyt edytora dostaje to samo - powrót na ekran nie pokaże stanu sprzed zapisu.
    expect(queryClient.getQueryData(adminFontScaleQueryOptions.queryKey)).toEqual({
      label: 9,
      input: 15,
    });
    expect(h.notifySuccess).toHaveBeenCalledTimes(1);
    expect(h.notifyError).not.toHaveBeenCalled();
    // Bez tego strona po F5 wraca z cache serwera na stare rozmiary.
    expect(h.serverRefreshes).toHaveBeenCalledTimes(1);
  });

  it("zapisuje same zmiany: rozmiar z innej karty zostaje, a skasowane nadpisanie znika", async () => {
    const writes = table({ label: 14, input: 12, button: 16 });
    const { result } = renderHookWithQueryClient(() => useSaveFontScale({ label: 14, input: 12 }));

    await act(async () => {
      await result.current.mutateAsync({ input: 13 });
    });

    expect(writes).toEqual([{ font_scale: { input: 13, button: 16 } }]);
  });

  it("odmowa bazy zgłasza komunikat bazy i nie rusza cache", async () => {
    db().setResponse("site_design_tokens", fail("connection reset"));
    const { result, queryClient } = renderHookWithQueryClient(() => useSaveFontScale({}));

    await act(async () => {
      await result.current.mutateAsync({ label: 12 }).catch(() => undefined);
    });

    expect(h.notifyError).toHaveBeenCalledWith("connection reset");
    expect(h.notifySuccess).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(["site_font_scale"])).toBeUndefined();
  });

  it("rola bez prawa zapisu dostaje zdanie po ludzku i nic nie trafia do bazy", async () => {
    h.roles = ["author"];
    const writes = table({ label: 14 });
    const { result } = renderHookWithQueryClient(() => useSaveFontScale({ label: 14 }));
    await act(async () => {
      await result.current.mutateAsync({ label: 12 }).catch(() => undefined);
    });
    expect(h.notifyError.mock.calls[0]?.[0]).toContain("Twoja rola");
    expect(writes).toEqual([]);
  });

  it("błąd bez treści dostaje komunikat zapasowy zamiast pustego toastu", async () => {
    db().setResponse("site_design_tokens", fail(""));
    const { result } = renderHookWithQueryClient(() => useSaveFontScale({}));
    await act(async () => {
      await result.current.mutateAsync({}).catch(() => undefined);
    });
    expect(h.notifyError).toHaveBeenCalledTimes(1);
    expect(h.notifyError.mock.calls[0]?.[0]).not.toBe("");
  });
});
