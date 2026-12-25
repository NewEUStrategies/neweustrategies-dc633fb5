// Formularze motywu w panelu: Theme Design, tryb językowy, karuzela, rozmiary
// czcionek i ustawienia logowania. Wszystkie stoją na `useAdminSettingRow`.
//
// CO TEN PLIK PRZYPINA. Do 24.12.2026 te formularze czytały wiersz z PUBLICZNEJ
// mapy ustawień, którą po F5 wypełnia cache SSR: ekran pokazywał wartość sprzed
// zapisu, a kolejny „Zapisz" ją przywracał (41 -> 47 -> F5 41 -> w bazie 41).
// Zapis wysyłał przy tym cały obiekt, więc cofał też zmiany z innych ekranów.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { supabaseFromStub } from "@/test/supabase";
import { siteSettingsTable, type SiteSettingsTable } from "@/test/siteSettingsTable";

const h = vi.hoisted(() => ({
  isAdmin: true,
  from: null as ((table: string) => unknown) | null,
  notifySuccess: vi.fn<(message: string) => void>(),
  notifyError: vi.fn<(message: string) => void>(),
  serverRefreshes: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => h.from?.(table) },
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ loading: false, isAdmin: h.isAdmin, isSuperAdmin: false, roles: [] }),
}));
vi.mock("@/lib/notify", () => ({ notifySuccess: h.notifySuccess, notifyError: h.notifyError }));
vi.mock("@/lib/admin/siteSettingsCache.functions", () => ({
  refreshServerSettings: h.serverRefreshes,
}));

import { useAdminAuthSettings } from "@/hooks/useAuthSettingsAdmin";
import { AUTH_DEFAULTS, AUTH_SETTINGS_KEY } from "@/lib/authSettings";
import { CAROUSEL_DEFAULTS } from "@/lib/theme/carouselDefaults";
import { useAdminCarouselDefaults } from "@/lib/theme/carouselDefaultsAdmin";
import { FONT_SIZES_DEFAULTS } from "@/lib/theme/fontSizes";
import { useAdminFontSizes } from "@/lib/theme/fontSizesAdmin";
import { THEME_DESIGN_DEFAULTS, type ThemeDesign } from "@/lib/theme/themeDesign";
import {
  useAdminThemeDesign,
  useAdminThemeDesignLangMode,
  useLiveThemeDesignPreview,
} from "@/lib/theme/themeDesignAdmin";

const db = supabaseFromStub();
h.from = db.from;

let settings: SiteSettingsTable = siteSettingsTable();
let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

const PUBLIC_MAP = ["site_settings_public", "all"];

const heading = (fontSize: string): ThemeDesign => ({
  ...THEME_DESIGN_DEFAULTS,
  blockHeading: { ...THEME_DESIGN_DEFAULTS.blockHeading, fontSize },
});

beforeEach(() => {
  h.isAdmin = true;
  db.reset();
  settings = siteSettingsTable();
  db.setResponse("site_settings", (chain) => settings.respond(chain));
  vi.clearAllMocks();
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});

/** Wspólny kształt haków formularza, sprowadzony do tego, co mierzą testy niżej. */
interface FormRow {
  query: { data: unknown; isError: boolean };
  save: (next: never) => unknown;
}

interface Form {
  key: string;
  use: () => FormRow;
  /** Wiersz w bazie, starsza kopia w mapie publicznej, edycja i pole „z boku". */
  stored: Record<string, unknown>;
  stale: Record<string, unknown>;
  edit: (loaded: never) => unknown;
  edited: Record<string, unknown>;
  elsewhere: Record<string, unknown>;
}

const FORMS: Array<[string, Form]> = [
  [
    "Theme Design",
    {
      key: "theme_design",
      use: () => useAdminThemeDesign("pl"),
      stored: { blockHeading: { fontSize: "47px" } },
      stale: { blockHeading: { fontSize: "41px" } },
      edit: (loaded: ThemeDesign) => ({
        ...loaded,
        thumbnail: { ...loaded.thumbnail, aspectRatio: "4/3" },
      }),
      edited: { thumbnail: { aspectRatio: "4/3" } },
      elsewhere: { blockHeading: { fontSize: "55px" } },
    },
  ],
  [
    "karuzela",
    {
      key: "carousel_defaults",
      use: useAdminCarouselDefaults,
      stored: { intervalMs: 7000 },
      stale: { intervalMs: 3000 },
      edit: (loaded: object) => ({ ...loaded, loop: false }),
      edited: { loop: false },
      elsewhere: { intervalMs: 9000 },
    },
  ],
  [
    "rozmiary czcionek",
    {
      key: "font_sizes",
      use: useAdminFontSizes,
      stored: { code: { size: 15 } },
      stale: { code: { size: 12 } },
      edit: (loaded: object) => ({ ...loaded, mobileBreakpoint: 900 }),
      edited: { mobileBreakpoint: 900 },
      elsewhere: { code: { size: 20 } },
    },
  ],
  [
    "logowanie",
    {
      key: AUTH_SETTINGS_KEY,
      use: useAdminAuthSettings,
      stored: { hero_title_pl: "Wejdź" },
      stale: { hero_title_pl: "Stary tytuł" },
      edit: (loaded: object) => ({ ...loaded, hero_title_en: "Come in" }),
      edited: { hero_title_en: "Come in" },
      elsewhere: { hero_title_pl: "Z drugiej karty" },
    },
  ],
];

describe.each(FORMS)("%s - wspólny kontrakt formularza", (_name, form) => {
  async function loadedForm() {
    const view = renderHook(form.use, { wrapper });
    await waitFor(() => expect(view.result.current.query.data).toBeDefined());
    return view;
  }

  const save = (view: Awaited<ReturnType<typeof loadedForm>>) =>
    act(async () => {
      await view.result.current.save(form.edit(view.result.current.query.data as never) as never);
    });

  it("startuje z BAZY, choć mapa publiczna trzyma jeszcze starą wartość", async () => {
    settings.put(form.key, form.stored);
    queryClient.setQueryData(PUBLIC_MAP, { [form.key]: form.stale });
    const { result } = await loadedForm();
    expect(result.current.query.data).toMatchObject(form.stored);
  });

  it("zapisuje samą zmianę na świeżym wierszu - cudza zmiana zostaje", async () => {
    settings.put(form.key, form.stored);
    const view = await loadedForm();
    settings.put(form.key, form.elsewhere);

    await save(view);
    await waitFor(() => expect(settings.writes).toHaveLength(1));

    expect(settings.value(form.key)).toMatchObject({ ...form.elsewhere, ...form.edited });
    // Strona w tej karcie i kopie po stronie serwera dostają zapisany wiersz.
    expect(queryClient.getQueryData(PUBLIC_MAP)).toMatchObject({ [form.key]: form.edited });
    expect(h.serverRefreshes).toHaveBeenCalledTimes(1);
  });

  it("po nieudanym odczycie nie ma danych do pokazania, a zapis nie rusza bazy", async () => {
    settings.put(form.key, form.stored);
    settings.readError = "permission denied";
    const { result } = renderHook(form.use, { wrapper });
    await waitFor(() => expect(result.current.query.isError).toBe(true));
    expect(result.current.query.data).toBeUndefined();

    settings.readError = null;
    await act(async () => {
      try {
        await result.current.save({} as never);
      } catch {
        // `mutateAsync` (logowanie) odrzuca; `mutate` zgłasza przez `notifyError`.
      }
    });
    expect(settings.writes).toHaveLength(0);
    expect(settings.value(form.key)).toEqual(form.stored);
  });

  it("rola bez prawa zapisu nie wysyła nic do bazy", async () => {
    h.isAdmin = false;
    settings.put(form.key, form.stored);
    const view = await loadedForm();
    await act(async () => {
      try {
        await view.result.current.save(form.stored as never);
      } catch (error) {
        expect(error).toMatchObject({ code: "42501" });
      }
    });
    expect(settings.writes).toHaveLength(0);
  });
});

describe("Theme Design - własne reguły zapisu", () => {
  it("wersja EN ma WŁASNY wiersz i własny wpis podglądu", async () => {
    const { result } = renderHook(() => useAdminThemeDesign("en"), { wrapper });
    await waitFor(() => expect(result.current.query.data).toBeDefined());
    act(() => result.current.save(heading("30px")));
    await waitFor(() => expect(h.notifySuccess).toHaveBeenCalledWith("Zapisano Theme Design (EN)"));

    expect(settings.writes.map((write) => write.key)).toEqual(["theme_design_en"]);
    expect(queryClient.getQueryData(["site_settings", "theme_design_en"])).toEqual(heading("30px"));
    expect(queryClient.getQueryData(["site_settings", "theme_design"])).toBeUndefined();
  });

  it("wiersz, którego strona nie umie przeczytać, daje się naprawić z panelu", async () => {
    // `fontWeight` wywraca schemat, więc strona czyta same domyślne. Dopisanie
    // jednego pola obok zostawiłoby ją w tym stanie mimo „Zapisano".
    settings.put("theme_design", { blockHeading: { fontWeight: "gruby" } });
    const { result } = renderHook(() => useAdminThemeDesign("pl"), { wrapper });
    await waitFor(() => expect(result.current.query.data).toBeDefined());
    act(() => result.current.save(heading("30px")));
    await waitFor(() => expect(settings.writes).toHaveLength(1));
    expect(settings.value("theme_design")).toEqual(heading("30px"));
  });

  it("odrzucony zapis pokazuje komunikat i NIE podmienia podglądu", async () => {
    settings.writeError = "brak połączenia";
    const { result } = renderHook(() => useAdminThemeDesign("pl"), { wrapper });
    await waitFor(() => expect(result.current.query.data).toBeDefined());
    act(() => result.current.save(heading("30px")));
    await waitFor(() => expect(h.notifyError).toHaveBeenCalledTimes(1));
    expect(queryClient.getQueryData(["site_settings", "theme_design"])).toBeUndefined();
  });
});

describe("tryb językowy", () => {
  it.each([
    ["split", "Styl treści: osobno dla PL i EN"],
    ["shared", "Styl treści: wspólny dla PL i EN"],
  ] as const)("zapisuje %s i mówi o tym po ludzku", async (mode, message) => {
    const { result } = renderHook(() => useAdminThemeDesignLangMode(), { wrapper });
    await waitFor(() => expect(result.current.query.data).toEqual({ mode: "shared" }));
    act(() => result.current.save({ mode }));
    await waitFor(() => expect(h.notifySuccess).toHaveBeenCalledWith(message));
    expect(settings.value("theme_design_lang_mode")).toEqual({ mode });
  });
});

describe("pozostałe formularze", () => {
  it("karuzela potwierdza zapis i odświeża wpis czytany przez slidery", async () => {
    const { result } = renderHook(() => useAdminCarouselDefaults(), { wrapper });
    await waitFor(() => expect(result.current.query.data).toBeDefined());
    act(() => result.current.save({ ...CAROUSEL_DEFAULTS, intervalMs: 8000 }));
    await waitFor(() =>
      expect(h.notifySuccess).toHaveBeenCalledWith("Zapisano domyślne ustawienia karuzeli"),
    );
    expect(queryClient.getQueryData(["site_settings", "carousel_defaults"])).toMatchObject({
      intervalMs: 8000,
    });
  });

  it("rozmiar czcionki spoza zakresu nie trafia do bazy", async () => {
    const { result } = renderHook(() => useAdminFontSizes(), { wrapper });
    await waitFor(() => expect(result.current.query.data).toBeDefined());
    act(() =>
      result.current.save({
        ...FONT_SIZES_DEFAULTS,
        body: { ...FONT_SIZES_DEFAULTS.body, size: 999 },
      }),
    );
    await waitFor(() => expect(h.notifyError).toHaveBeenCalledTimes(1));
    expect(settings.writes).toHaveLength(0);
  });

  it("logowanie: BRAK wiersza to domyślne, nie awaria; pierwszy zapis niesie komplet pól", async () => {
    const { result } = renderHook(() => useAdminAuthSettings(), { wrapper });
    await waitFor(() => expect(result.current.query.data).toEqual(AUTH_DEFAULTS));
    expect(result.current.query.isError).toBe(false);

    await act(async () => {
      await result.current.save({ ...AUTH_DEFAULTS, hero_title_pl: "Wejdź" });
    });
    expect(settings.writes[0]).toEqual({
      key: AUTH_SETTINGS_KEY,
      kind: "insert",
      value: { ...AUTH_DEFAULTS, hero_title_pl: "Wejdź" },
    });
  });
});

describe("useLiveThemeDesignPreview", () => {
  const draft = heading("99px");
  const PREVIEW = ["site_settings", "theme_design"];

  it("wstrzykuje wersję roboczą do cache, żeby cały serwis ją widział", () => {
    renderHook(() => useLiveThemeDesignPreview(draft, true), { wrapper });
    expect(queryClient.getQueryData(PREVIEW)).toEqual(draft);
  });

  it("po odmontowaniu wraca stan z BAZY, także zapisany w trakcie podglądu", () => {
    queryClient.setQueryData(PREVIEW, heading("18px"));
    queryClient.setQueryData([...PREVIEW, "admin"], heading("18px"));
    const { unmount } = renderHook(() => useLiveThemeDesignPreview(draft, true), { wrapper });

    queryClient.setQueryData([...PREVIEW, "admin"], heading("47px"));
    unmount();
    expect(queryClient.getQueryData(PREVIEW)).toEqual(heading("47px"));
  });

  it("bez odczytu z bazy wpis podglądu znika - strona wraca do mapy ustawień", () => {
    const { unmount } = renderHook(() => useLiveThemeDesignPreview(draft, true), { wrapper });
    unmount();
    expect(queryClient.getQueryState(PREVIEW)).toBeUndefined();
  });

  it.each([
    ["wyłączony podgląd", draft, false],
    ["brak wersji roboczej", null, true],
  ])("%s NIE rusza cache", (_name, value, enabled) => {
    const { unmount } = renderHook(() => useLiveThemeDesignPreview(value, enabled), { wrapper });
    unmount();
    expect(queryClient.getQueryData(PREVIEW)).toBeUndefined();
  });

  it("podgląd wersji angielskiej trafia we WŁASNY klucz", () => {
    renderHook(() => useLiveThemeDesignPreview(draft, true, "en"), { wrapper });
    expect(queryClient.getQueryData(["site_settings", "theme_design_en"])).toEqual(draft);
    expect(queryClient.getQueryData(PREVIEW)).toBeUndefined();
  });
});
