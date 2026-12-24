// SILNIK WSZYSTKICH PANELI USTAWIEŃ (`src/lib/admin/useSettings.ts` - 0%).
//
// DLACZEGO TO PIERWSZY PLIK ETAPU USTAWIEŃ. Dwanaście z piętnastu tras
// `admin.settings.*` czyta i zapisuje konfigurację serwisu WYŁĄCZNIE przez ten
// hook. Defekt tutaj nie psuje jednego panelu - psuje wszystkie naraz, i to
// w sposób, który widać dopiero po zapisie: `site_settings` to JEDEN wiersz
// jsonb na klucz, więc zapis wąskiego szkicu potrafi zdmuchnąć gałęzie,
// których dany panel nawet nie pokazuje.
//
// DWA MECHANIZMY, KTÓRE TEN PLIK MA UDOWODNIĆ:
//
//   1. GŁĘBOKIE SCALENIE PRZY ODCZYCIE. Zapisane ustawienia starzeją się:
//      wiersz w bazie może nieść tylko część gałęzi. Spłaszczone rozłożenie
//      (`{...defaults, ...row}`) usuwałoby wymagane wartości domyślne
//      z gałęzi zagnieżdżonych (np. `theme_options.header.search`) i wywalało
//      cały panel. Tu jest tabela: brak wiersza, wiersz pusty, gałąź częściowa,
//      wartość NIEPRAWIDŁOWA (łańcuch/liczba/tablica w miejscu obiektu),
//      wartość FAŁSZYWA ALE PRAWIDŁOWA (`0`, `""`, `false`) - ta ostatnia jest
//      najczęstszym realnym błędem: `??` zachowuje ją, `||` podmienia na
//      domyślną i użytkownik nie może ustawić zera.
//   2. GŁĘBOKIE SCALENIE PRZY ZAPISIE. Kilka paneli woła
//      `useSettings("theme_options", <wąski kształt>)`. Zapis szkicu „jak leci"
//      nadpisałby cały wiersz i zgubił rodzeństwo (`header`, `buttons`,
//      `text_fields`). Zapis MUSI więc najpierw odczytać bieżący wiersz,
//      nanieść na niego tylko pola zmienione w formularzu i wysłać wynik
//      z warunkiem na znacznik wiersza - inaczej cofałby cudze zmiany.
//
// PLUS: unieważnienie cache w DWÓCH miejscach (klucz sekcji i wspólna mapa
// wszystkich ustawień), emisja zdarzenia dla podglądu na żywo, oraz ścieżki
// błędu odczytu i zapisu.
//
// CZEGO ŚWIADOMIE NIE DUBLUJE.
// - `deepMerge` ma własny test jednostkowy; tutaj dowodzimy, że hook go WOŁA
//   i w którą stronę (domyślne pod spodem, dane z bazy na górze).
// - RLS na `site_settings`: zapis jest ograniczony do administratora w obrębie
//   najemcy; tutaj sprawdzamy tylko, co hook robi z odmową.
//   To pgTAP (`rls_tenant_isolation_test.sql`, `security_hardening_rls_test.sql`).
// - INTERFEJSU PANELI: `src/routes/__tests__/adminSettingsRoutes.test.tsx`.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { RecordedChain, SupabaseFromStub } from "@/test/supabaseChain";

const h = vi.hoisted(() => ({
  db: null as SupabaseFromStub | null,
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  /** Ile razy hook rozgłosił zmianę ustawień do podglądu na żywo. */
  liveSyncEmits: 0,
  /** Ile razy zapis kazał serwerowi porzucić jego kopie ustawień. */
  serverRefreshes: 0,
  auth: { loading: false, isAdmin: true },
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => h.auth }));
vi.mock("@/lib/admin/siteSettingsCache.functions", () => ({
  refreshServerSettings: () => {
    h.serverRefreshes += 1;
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (!h.db) throw new Error("test: atrapa bazy nieustawiona");
      return h.db.from(table);
    },
  },
}));
vi.mock("sonner", () => ({
  toast: { success: h.toastSuccess, error: h.toastError },
}));
vi.mock("@/lib/builder/siteSettingsLiveSync", () => ({
  emitSiteSettingsInvalidate: () => {
    h.liveSyncEmits += 1;
  },
}));

import { supabaseFromStub } from "@/test/supabaseChain";
import { siteSettingsTable, type SiteSettingsTable } from "@/test/siteSettingsTable";
import { useDraft, useSettings, type SettingsRecord } from "@/lib/admin/useSettings";
import { siteSettingsQueryOptions } from "@/lib/useSiteSetting";

/** Tabela `site_settings` w pamięci - zapis warunkowy jak w PostgREST. */
let db: SiteSettingsTable = siteSettingsTable();

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function newClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
}

/**
 * Klient BEZ natychmiastowego sprzątania cache. `gcTime: 0` usuwa wpis, który
 * nie ma obserwatora - a wspólna mapa ustawień (`siteSettingsQueryOptions`)
 * właśnie takim wpisem jest w teście hooka. Bez tego test „nie gubimy innych
 * sekcji" sprawdzałby zachowanie odśmiecacza, nie kodu.
 */
function cachingClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

/** Kształt sekcji z gałęzią zagnieżdżoną - to on ujawnia płaskie scalanie. */
interface NestedShape extends SettingsRecord {
  title: string;
  count: number;
  enabled: boolean;
  header: { search: boolean; sticky: boolean };
}

const NESTED_DEFAULTS: NestedShape = {
  title: "Domyślny tytuł",
  count: 10,
  enabled: true,
  header: { search: true, sticky: false },
};

/** Ogniwa odczytu (SELECT) w kolejności wywołań - do asercji o kolejności. */
function readChains(): RecordedChain[] {
  return (h.db?.chainsFor("site_settings") ?? []).filter(
    (chain) => !chain.has("update") && !chain.has("insert"),
  );
}

beforeEach(() => {
  h.db = supabaseFromStub();
  h.toastSuccess.mockReset();
  h.toastError.mockReset();
  h.liveSyncEmits = 0;
  h.serverRefreshes = 0;
  h.auth = { loading: false, isAdmin: true };
  db = siteSettingsTable();
  h.db.setResponse("site_settings", db.respond);
});

// ---------------------------------------------------------------------------
// 1. ODCZYT: wartości domyślne, brak wiersza, kształt niepoprawny.
// ---------------------------------------------------------------------------

describe("useSettings - odczyt sekcji ustawień", () => {
  function mount(defaults: NestedShape = NESTED_DEFAULTS) {
    const client = newClient();
    const rendered = renderHook(() => useSettings<NestedShape>("sekcja", defaults), {
      wrapper: wrapper(client),
    });
    return { ...rendered, client };
  }

  it("pyta o JEDEN wiersz po kluczu sekcji - nie o całą tabelę", async () => {
    // `site_settings` niesie konfigurację całego serwisu; odczyt bez `.eq("key")`
    // ciągnąłby do przeglądarki także sekcje, których panel nie pokazuje
    // (w tym `contact_private`).
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    const chain = readChains()[0];
    expect(chain.argsOf("select")).toEqual(["value"]);
    expect(chain.argsOf("eq")).toEqual(["key", "sekcja"]);
    expect(chain.has("maybeSingle")).toBe(true);
  });

  it("BRAK wiersza daje wartości domyślne - panel musi się otworzyć", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toEqual(NESTED_DEFAULTS));
  });

  it("wiersz z gałęzią CZĘŚCIOWĄ nie gubi wartości domyślnych z tej gałęzi", async () => {
    // TO JEST TEN DEFEKT, o którym mówi komentarz w kodzie: `{...defaults,
    // ...row}` zostawiłby `header` bez `sticky`, a panel czytający
    // `header.sticky` dostałby `undefined` i wywalił cały widok ustawień.
    db.put("sekcja", { header: { search: false } });
    const { result } = mount();
    await waitFor(() =>
      expect(result.current.query.data?.header).toEqual({
        search: false,
        sticky: false,
      }),
    );
    // Rodzeństwo z wartości domyślnych też zostaje.
    expect(result.current.query.data?.title).toBe("Domyślny tytuł");
  });

  it.each([
    { label: "zero", stored: { count: 0 }, expected: 0 },
    { label: "pusty łańcuch", stored: { title: "" }, expected: "" },
    { label: "fałsz", stored: { enabled: false }, expected: false },
  ])(
    "wartość FAŁSZYWA ale PRAWIDŁOWA ($label) NIE jest podmieniana na domyślną",
    async ({ stored, expected }) => {
      // Najczęstszy realny błąd w panelach konfiguracji: `value || default`
      // zamiast `value ?? default`. Administrator ustawia limit na 0 albo
      // czyści tytuł, zapisuje - i po odświeżeniu widzi starą wartość, bez
      // żadnego komunikatu o odrzuceniu.
      db.put("sekcja", stored);
      const { result } = mount();
      await waitFor(() => expect(result.current.query.data).toBeTruthy());
      const data = result.current.query.data;
      const key = Object.keys(stored)[0];
      expect(data?.[key]).toBe(expected);
    },
  );

  it.each([
    { label: "łańcuch", stored: "nie obiekt" },
    { label: "liczba", stored: 42 },
    { label: "tablica", stored: [1, 2, 3] },
    { label: "`null`", stored: null },
    { label: "wartość logiczna", stored: true },
  ])("wartość NIEPRAWIDŁOWA w bazie ($label) schodzi na wartości domyślne", async ({ stored }) => {
    // Wiersz o nieznanym kształcie (ręczna edycja, migracja, inna wersja
    // aplikacji) NIE MOŻE wywalić panelu ustawień - to jedyny ekran, z którego
    // da się ten wiersz naprawić.
    db.put("sekcja", stored);
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    expect(result.current.query.data).toEqual(NESTED_DEFAULTS);
  });

  it("nadwyżkowe klucze z bazy ZOSTAJĄ - panel nie kasuje tego, czego nie zna", async () => {
    // Klucz dodany nowszą wersją aplikacji nie może zniknąć, bo administrator
    // na starszej wersji otworzył panel.
    db.put("sekcja", { title: "Z bazy", nieznane_pole: "zostaw mnie" });
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data?.title).toBe("Z bazy"));
    expect(result.current.query.data?.nieznane_pole).toBe("zostaw mnie");
  });

  it("AWARIA odczytu jest BŁĘDEM zapytania - panel musi ją pokazać", async () => {
    // Odwrotnie niż na stronie publicznej: administrator, który widzi wartości
    // domyślne po awarii, zapisze je i NADPISZE realną konfigurację serwisu.
    db.readError = "permission denied for table site_settings";
    const { result } = mount();
    await waitFor(() => expect(result.current.query.isError).toBe(true));
    expect(result.current.query.data).toBeUndefined();
  });

  it("klucz cache jest ZAWĘŻONY do sekcji - dwa panele nie dzielą wpisu", async () => {
    db.put("pierwsza", { title: "Pierwsza" });
    db.put("druga", { title: "Druga" });
    const client = newClient();
    const first = renderHook(() => useSettings<NestedShape>("pierwsza", NESTED_DEFAULTS), {
      wrapper: wrapper(client),
    });
    const second = renderHook(() => useSettings<NestedShape>("druga", NESTED_DEFAULTS), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(first.result.current.query.data?.title).toBe("Pierwsza"));
    await waitFor(() => expect(second.result.current.query.data?.title).toBe("Druga"));
  });
});

// ---------------------------------------------------------------------------
// 2. ZAPIS: ponowny odczyt i scalenie na bieżącym wierszu.
// ---------------------------------------------------------------------------

describe("useSettings - zapis sekcji ustawień", () => {
  function mount(key = "sekcja", defaults: NestedShape = NESTED_DEFAULTS) {
    const client = newClient();
    const rendered = renderHook(() => useSettings<NestedShape>(key, defaults), {
      wrapper: wrapper(client),
    });
    return { ...rendered, client };
  }

  it("zapis NAJPIERW odczytuje bieżący wiersz, POTEM zapisuje scalenie", async () => {
    // Kolejność jest tu regułą: bez ponownego odczytu wąski szkic nadpisałby
    // gałęzie, których panel nie pokazuje. Asercja na LICZBIE odczytów, bo to
    // ona odróżnia scalenie od nadpisania.
    db.put("sekcja", { title: "Z bazy", header: { search: false, sticky: true } });
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    const readsBefore = readChains().length;

    await result.current.save.mutateAsync({ ...NESTED_DEFAULTS, title: "Nowy tytuł" });
    expect(readChains().length).toBe(readsBefore + 1);
    expect(db.writes).toHaveLength(1);
  });

  it("SCALENIE zachowuje gałęzie, których szkic nie niesie", async () => {
    // Scenariusz z komentarza w kodzie: kilka paneli zapisuje `theme_options`
    // w WĄSKIM kształcie. Bez scalenia zapis z panelu ogólnego zdmuchnąłby
    // `buttons` ustawione w panelu wyglądu - i nikt by tego nie zauważył do
    // najbliższego renderu strony publicznej.
    db.put("theme_options", {
      logo: { main: "https://example.org/logo.svg" },
      buttons: { radius: 8 },
      text_fields: { variant: "floating" },
    });
    interface NarrowLogo extends SettingsRecord {
      logo: { main: string };
    }
    const client = newClient();
    const { result } = renderHook(
      () => useSettings<NarrowLogo>("theme_options", { logo: { main: "" } }),
      { wrapper: wrapper(client) },
    );
    await waitFor(() => expect(result.current.query.data).toBeTruthy());

    await result.current.save.mutateAsync({ logo: { main: "https://example.org/nowe.svg" } });
    const saved = db.writes[0].value;
    expect(saved).toMatchObject({
      logo: { main: "https://example.org/nowe.svg" },
      buttons: { radius: 8 },
      text_fields: { variant: "floating" },
    });
  });

  it("szkic WYGRYWA nad wartością w bazie - to on jest decyzją administratora", async () => {
    db.put("sekcja", { title: "Stary", count: 5 });
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    await result.current.save.mutateAsync({ ...NESTED_DEFAULTS, title: "Nowy", count: 7 });
    expect(db.writes[0].value).toMatchObject({ title: "Nowy", count: 7 });
  });

  it("wartość FAŁSZYWA w szkicu też wygrywa - zero i pustka są decyzją", async () => {
    // Gdyby scalanie traktowało `0`/`""` jako „brak", administrator nie mógłby
    // wyłączyć limitu ani wyczyścić pola tekstowego.
    db.put("sekcja", { title: "Stary", count: 5, enabled: true });
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    await result.current.save.mutateAsync({
      ...NESTED_DEFAULTS,
      title: "",
      count: 0,
      enabled: false,
    });
    expect(db.writes[0].value).toMatchObject({ title: "", count: 0, enabled: false });
  });

  it.each([
    { label: "brak wiersza", stored: undefined },
    { label: "łańcuch", stored: "nie obiekt" },
    { label: "tablica", stored: [1, 2] },
    { label: "`null`", stored: null },
  ])("zapis na wierszu NIEPRAWIDŁOWYM ($label) startuje od pustej podstawy", async ({ stored }) => {
    // Zamiast rzucać, zapis traktuje niepoprawny wiersz jako pusty - inaczej
    // jedna ręczna edycja jsonb blokowałaby panel na zawsze.
    if (stored !== undefined) db.put("sekcja", stored);
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    await result.current.save.mutateAsync({ ...NESTED_DEFAULTS, title: "Naprawione" });
    expect(db.writes[0].value).toMatchObject({ title: "Naprawione" });
  });

  it("istniejący wiersz zapisuje WARUNKOWO: klucz sekcji i znacznik z odczytu", async () => {
    // Bez filtra na `updated_at` zapis przykryłby to, co ktoś inny zapisał
    // między odczytem a wysłaniem. Najemcy pilnuje RLS, nie filtr z klienta.
    db.put("sekcja", { title: "Z bazy" });
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    await result.current.save.mutateAsync({ ...NESTED_DEFAULTS, title: "Nowy" });
    const write = h.db?.chainsFor("site_settings").find((chain) => chain.has("update"));
    expect(write?.calls.filter((call) => call.method === "eq").map((call) => call.args)).toEqual([
      ["key", "sekcja"],
      ["updated_at", expect.any(String)],
    ]);
    expect(Object.keys(write?.argsOf("update")?.[0] as object)).toEqual(["value"]);
  });

  it("drugi ekran tego samego wiersza NIE COFA zmiany, której nie dotykał", async () => {
    // Dowód z audytu: styl paska zapisany w Kolorach wracał do `style-1` po
    // „Zapisz" w sekcji Przyciski, bo szkic niósł wartość sprzed zmiany.
    db.put("theme_options", { sidebars: { style: "style-1" }, buttons: { radius: 8 } });
    interface Options extends SettingsRecord {
      sidebars: { style: string };
      buttons: { radius: number };
    }
    const defaults: Options = { sidebars: { style: "style-1" }, buttons: { radius: 4 } };
    const { result } = renderHook(() => useSettings<Options>("theme_options", defaults), {
      wrapper: wrapper(newClient()),
    });
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    const draft = result.current.query.data as Options;

    db.put("theme_options", { sidebars: { style: "style-3" }, buttons: { radius: 8 } });
    await result.current.save.mutateAsync({ ...draft, buttons: { radius: 12 } });

    expect(db.value("theme_options")).toEqual({
      sidebars: { style: "style-3" },
      buttons: { radius: 12 },
    });
  });

  it("dwie karty, dwa różne pola: zostają OBIE zmiany, także przy wyścigu", async () => {
    // Drugi zapis wpada dokładnie między odczyt a UPDATE pierwszego.
    db.put("sekcja", { ...NESTED_DEFAULTS });
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    db.beforeWrite = () => db.put("sekcja", { ...NESTED_DEFAULTS, title: "Z drugiej karty" });

    await result.current.save.mutateAsync({ ...NESTED_DEFAULTS, count: 3 });

    expect(db.value("sekcja")).toEqual({
      ...NESTED_DEFAULTS,
      title: "Z drugiej karty",
      count: 3,
    });
    expect(h.toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("wiersz założony w tej samej chwili przez kogoś innego nie gubi żadnej zmiany", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    db.beforeWrite = () => db.put("sekcja", { title: "Pierwszy" });
    await result.current.save.mutateAsync({ ...NESTED_DEFAULTS, count: 3 });
    expect(db.value("sekcja")).toMatchObject({ title: "Pierwszy", count: 3 });
  });

  it("ZERO zapisanych wierszy to błąd uprawnień, nie „Zapisano”", async () => {
    // RLS odfiltrowuje UPDATE bez błędu - PostgREST oddaje pustą listę.
    db.put("sekcja", { title: "Z bazy" });
    db.denied = true;
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    await expect(
      result.current.save.mutateAsync({ ...NESTED_DEFAULTS, title: "Nowy" }),
    ).rejects.toThrow(/rola nie pozwala/);
    expect(h.toastSuccess).not.toHaveBeenCalled();
    expect(db.value("sekcja")).toEqual({ title: "Z bazy" });
  });

  it("odmowa przy pierwszym zapisie sekcji też mówi o roli, nie surowym tekstem bazy", async () => {
    db.denied = true;
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    await expect(result.current.save.mutateAsync(NESTED_DEFAULTS)).rejects.toThrow(
      /rola nie pozwala/,
    );
  });

  it("redaktor nie wysyła zapisu wcale - `site_settings` zapisuje tylko administrator", async () => {
    h.auth = { loading: false, isAdmin: false };
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    const chainsBefore = h.db?.chainsFor("site_settings").length;
    await expect(result.current.save.mutateAsync(NESTED_DEFAULTS)).rejects.toThrow(
      /rola nie pozwala/,
    );
    expect(h.db?.chainsFor("site_settings").length).toBe(chainsBefore);
  });

  it("zapis po NIEUDANYM odczycie jest zablokowany - domyślne nie wchodzą do bazy", async () => {
    db.put("sekcja", { title: "Realna konfiguracja" });
    db.readError = "statement timeout";
    const { result } = mount();
    await waitFor(() => expect(result.current.query.isError).toBe(true));
    db.readError = null;
    await expect(result.current.save.mutateAsync(NESTED_DEFAULTS)).rejects.toThrow(
      /nie są jeszcze wczytane/,
    );
    expect(db.writes).toHaveLength(0);
  });

  it("powrót na ekran czyta bazę, nie wpis w cache sprzed wyjścia", async () => {
    db.put("sekcja", { title: "Stary" });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 5 * 60_000 } },
    });
    const first = renderHook(() => useSettings<NestedShape>("sekcja", NESTED_DEFAULTS), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(first.result.current.query.data?.title).toBe("Stary"));
    first.unmount();
    db.put("sekcja", { title: "Nowy" });
    const second = renderHook(() => useSettings<NestedShape>("sekcja", NESTED_DEFAULTS), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(second.result.current.query.data?.title).toBe("Nowy"));
  });

  it("powodzenie AKTUALIZUJE cache sekcji i wspólną mapę ustawień", async () => {
    // Dwa wpisy, bo dwie warstwy czytają te dane: panel (klucz sekcji)
    // i cała aplikacja (`siteSettingsQueryOptions`). Aktualizacja tylko
    // jednego zostawiałaby stronę publiczną z poprzednią konfiguracją do
    // najbliższego przeładowania.
    const { result, client } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    await result.current.save.mutateAsync({ ...NESTED_DEFAULTS, title: "Po zapisie" });

    expect(client.getQueryData(["site_settings", "sekcja"])).toMatchObject({
      title: "Po zapisie",
    });
    const all = client.getQueryData(siteSettingsQueryOptions.queryKey);
    expect(all).toMatchObject({ sekcja: { title: "Po zapisie" } });
  });

  it("wspólna mapa ustawień NIE GUBI innych sekcji przy zapisie jednej", async () => {
    const client = cachingClient();
    client.setQueryData(siteSettingsQueryOptions.queryKey, { inna_sekcja: { x: 1 } });
    const { result } = renderHook(() => useSettings<NestedShape>("sekcja", NESTED_DEFAULTS), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    await result.current.save.mutateAsync(NESTED_DEFAULTS);
    expect(client.getQueryData(siteSettingsQueryOptions.queryKey)).toMatchObject({
      inna_sekcja: { x: 1 },
      sekcja: expect.anything(),
    });
  });

  it("PUSTA wspólna mapa jest zakładana od zera, a nie pomijana", async () => {
    const { result, client } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    await result.current.save.mutateAsync(NESTED_DEFAULTS);
    expect(client.getQueryData(siteSettingsQueryOptions.queryKey)).toBeTruthy();
  });

  it("powodzenie ROZGŁASZA zmianę do podglądu na żywo i potwierdza zapis", async () => {
    // Podgląd buildera nasłuchuje tego zdarzenia; bez niego administrator
    // zapisuje kolor i widzi stary aż do przeładowania edytora.
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    await result.current.save.mutateAsync(NESTED_DEFAULTS);
    expect(h.liveSyncEmits).toBe(1);
    // Bez tego F5 dostaje poprzednią konfigurację z pamięci SSR.
    expect(h.serverRefreshes).toBe(1);
    expect(h.toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("AWARIA PONOWNEGO ODCZYTU przerywa zapis - nic nie leci do bazy", async () => {
    // Zapis bez podstawy do scalenia nadpisałby wiersz wąskim szkicem. Lepszy
    // jest błąd niż cicha utrata gałęzi, których panel nie pokazuje.
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    db.readError = "statement timeout";
    await expect(result.current.save.mutateAsync(NESTED_DEFAULTS)).rejects.toThrow(
      "statement timeout",
    );
    expect(db.writes).toHaveLength(0);
    expect(h.toastSuccess).not.toHaveBeenCalled();
    expect(h.liveSyncEmits).toBe(0);
  });

  it("AWARIA ZAPISU pokazuje komunikat i NIE rozgłasza zmiany", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    db.writeError = "permission denied for table site_settings";
    await expect(result.current.save.mutateAsync(NESTED_DEFAULTS)).rejects.toThrow(
      /permission denied/,
    );
    expect(h.toastError).toHaveBeenCalledWith("permission denied for table site_settings");
    expect(h.toastSuccess).not.toHaveBeenCalled();
    expect(h.liveSyncEmits).toBe(0);
  });

  it("błąd BEZ komunikatu degraduje do zdania zastępczego, nie do pustego toasta", async () => {
    // `toast.error("")` renderuje pusty prostokąt - administrator nie wie, czy
    // zapis się udał.
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    db.writeError = "";
    await expect(result.current.save.mutateAsync(NESTED_DEFAULTS)).rejects.toThrow();
    expect(h.toastError).toHaveBeenCalledWith("Błąd zapisu");
  });

  it("hook WYSTAWIA stan zapisu - pasek zapisu ma czym się zablokować", async () => {
    // Bez tego stanu administrator może kliknąć „Zapisz" dwa razy i wysłać dwa
    // scalenia na tym samym wierszu - drugie z nich odczyta podstawę sprzed
    // pierwszego zapisu.
    //
    // Sprawdzamy tu WYŁĄCZNIE, że stan istnieje i wraca do spoczynku: atrapa
    // łańcucha PostgREST odpowiada synchronicznie (`TableResponder` z definicji
    // nie jest asynchroniczny), więc okno „w toku" zamyka się w tym samym
    // mikrozadaniu i nie da się go tu zaobserwować bez udawania zegara.
    // ZACHOWANIE paska zapisu przy trwającym zapisie pokrywa
    // `src/routes/__tests__/adminSettingsRoutes.test.tsx` („pasek zapisu
    // BLOKUJE się w trakcie zapisu", tabela po dwunastu panelach), gdzie stan
    // jest sterowany wprost.
    const { result } = mount();
    await waitFor(() => expect(result.current.query.data).toBeTruthy());
    expect(result.current.save.isPending).toBe(false);
    await result.current.save.mutateAsync(NESTED_DEFAULTS);
    await waitFor(() => expect(result.current.save.isPending).toBe(false));
    expect(db.writes).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// 3. SZKIC LOKALNY (`useDraft`).
// ---------------------------------------------------------------------------

describe("useDraft - lokalna wersja robocza panelu", () => {
  it("startuje jako `null`, dopóki dane się nie wczytają", () => {
    const { result } = renderHook(() => useDraft<NestedShape>(undefined));
    expect(result.current[0]).toBeNull();
  });

  it("nowszy odczyt odświeża pola NIETKNIĘTE, a edycji administratora nie rusza", () => {
    // Autozapis w panelach ustawień byłby błędem: zmiana kolorów albo bannera
    // działa natychmiast na produkcji. Szkic jest lokalny i odczyt w tle nie
    // może wymazać niezapisanych zmian w połowie edycji. Pola, których nikt tu
    // nie ruszył, idą za bazą - inaczej formularz pokazywałby (i zapisywał)
    // stan sprzed zmian zrobionych w drugiej karcie.
    const { result, rerender } = renderHook(
      ({ loaded }: { loaded: NestedShape | undefined }) => useDraft<NestedShape>(loaded),
      { initialProps: { loaded: undefined as NestedShape | undefined } },
    );
    expect(result.current[0]).toBeNull();

    rerender({ loaded: NESTED_DEFAULTS });
    expect(result.current[0]).toEqual(NESTED_DEFAULTS);

    act(() => result.current[1]({ ...NESTED_DEFAULTS, title: "Edytowane" }));
    rerender({ loaded: { ...NESTED_DEFAULTS, title: "Inny z bazy", count: 77 } });
    expect(result.current[0]).toEqual({ ...NESTED_DEFAULTS, title: "Edytowane", count: 77 });
  });

  it("szkic bez edycji idzie za świeżym odczytem (wpis z cache tylko na chwilę)", () => {
    const { result, rerender } = renderHook(
      ({ loaded }: { loaded: NestedShape | undefined }) => useDraft<NestedShape>(loaded),
      { initialProps: { loaded: NESTED_DEFAULTS as NestedShape | undefined } },
    );
    rerender({ loaded: { ...NESTED_DEFAULTS, title: "Świeże z bazy" } });
    expect(result.current[0]?.title).toBe("Świeże z bazy");
  });

  it("ustawienie szkicu na `null` PORZUCA zmiany i przywraca stan wczytany", () => {
    // To jest droga „porzuć zmiany". Uwaga na kolejność: efekt reaguje na
    // wyzerowanie szkicu NATYCHMIAST i przyjmuje wartość, która jest wczytana
    // W TEJ CHWILI - nie czeka na kolejny odczyt z bazy.
    const { result } = renderHook(
      ({ loaded }: { loaded: NestedShape | undefined }) => useDraft<NestedShape>(loaded),
      { initialProps: { loaded: NESTED_DEFAULTS as NestedShape | undefined } },
    );
    act(() => result.current[1]({ ...NESTED_DEFAULTS, title: "Edytowane" }));
    expect(result.current[0]?.title).toBe("Edytowane");

    act(() => result.current[1](null));
    expect(result.current[0]?.title).toBe("Domyślny tytuł");
  });

  it("dane, które nigdy nie doszły, zostawiają szkic na `null`", () => {
    const { result, rerender } = renderHook(
      ({ loaded }: { loaded: NestedShape | undefined }) => useDraft<NestedShape>(loaded),
      { initialProps: { loaded: undefined as NestedShape | undefined } },
    );
    rerender({ loaded: undefined });
    expect(result.current[0]).toBeNull();
  });
});
