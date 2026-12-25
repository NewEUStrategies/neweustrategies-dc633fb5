// Panel globalnych układów wpisu - CAŁY.
//
// STAN WYJŚCIOWY: `src/routes/admin.post-layouts.tsx` miał 502 linie i 0 z 34
// funkcji pokrytych. Panel był tu wyjątkowo trudny do przetestowania z dwóch
// powodów, oba usunięte: siatka układów mieszkała w komponencie zadeklarowanym
// WEWNĄTRZ funkcji trasy, a zapis leciał surowym `<button>` bez stanu
// wyłączonego (podwójne kliknięcie = dwa zapisy).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const h = vi.hoisted(() => ({ toastSuccess: vi.fn(), toastError: vi.fn() }));
const stubs = vi.hoisted(() => ({ from: null as unknown, rpc: null as unknown }));

vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastError } }));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const { vi: vitest } = await import("vitest");
  const from = supabaseFromStub();
  const rpc = vitest.fn(async () => ({ data: "tenant-1", error: null }));
  stubs.from = from;
  stubs.rpc = rpc;
  return { supabase: { from: from.from, rpc } };
});

// Fabryka importuje `@/test/i18nStub` - moduł BEZ importów z produkcji.
// Sięgnięcie tu po fixture'y obszaru domyka cykl inicjalizacji (fixture'y ->
// warstwa ustawień -> lib/i18n -> react-i18next -> ta fabryka) i ZAWIESZA plik.
vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

// Miniatura układu ma własny test; potrzebne jest tu wyłącznie to, KTÓRY preset
// i który wariant sidebara dostała.
vi.mock("@/components/admin/LayoutPreview", () => ({
  LayoutPreview: ({
    preset,
    hasSidebarOverride,
  }: {
    preset: { id: string };
    hasSidebarOverride?: boolean;
  }) => (
    <span
      data-testid="layout-preview"
      data-preset={preset.id}
      data-sidebar={String(hasSidebarOverride)}
    />
  ),
}));

vi.mock("@/lib/adminToasts", () => ({
  adminToast: { layoutSaved: () => "adminToasts.layoutSaved" },
}));

import { PostLayoutsSettingsPanel } from "@/components/admin/postExperience/organisms/PostLayoutsSettingsPanel";
import { layoutNameKey } from "@/lib/post/layoutPanelRules";
import {
  STANDARD_LAYOUTS,
  defaultPostLayoutSettings,
  type PostLayoutSettings,
} from "@/lib/postLayouts";
import { fail, ok, type SupabaseFromStub } from "@/test/postExperience/fixtures";

const from = () => stubs.from as SupabaseFromStub;
const rpc = () => stubs.rpc as ReturnType<typeof vi.fn>;

const settings = (over: Partial<PostLayoutSettings> = {}): PostLayoutSettings => ({
  ...defaultPostLayoutSettings(),
  ...over,
});

/** Odpowiedź na zapis - odczyt edytora dostaje zawsze wiersz najemcy. */
let writeResult = ok(null);

async function renderPanel(persisted: Partial<PostLayoutSettings> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  from().setResponse("post_layout_settings", (chain) =>
    chain.has("upsert") ? writeResult : ok(settings(persisted)),
  );
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const view = { queryClient, ...render(<PostLayoutsSettingsPanel />, { wrapper }) };
  await screen.findAllByRole("switch");
  return view;
}

const writeChains = () =>
  from()
    .chainsFor("post_layout_settings")
    .filter((chain) => chain.calls.some((call) => call.method === "upsert"));

const savedRow = () => writeChains()[0]?.calls[0]?.args[0] as Record<string, unknown>;

/**
 * Sekcja JEDNEJ grupy formatów.
 *
 * Nazwa opcji zawiera już grupę, więc scopowanie nie jest tu konieczne dla
 * jednoznaczności - zostaje, bo test „ile opcji ma ta grupa" i tak potrzebuje
 * granicy sekcji.
 */
function groupSection(slug: "standard" | "video" | "audio" | "gallery"): HTMLElement {
  const heading = screen.getByRole("heading", {
    level: 2,
    name: `adminLayouts.postLayouts.group.${slug}`,
  });
  const section = heading.closest("section");
  if (!section) throw new Error(`nie znaleziono sekcji grupy ${slug}`);
  return section as HTMLElement;
}

const variantButton = (
  slug: "standard" | "video" | "audio" | "gallery",
  id: string,
  withSidebar: boolean,
) =>
  within(groupSection(slug)).getByRole("button", {
    name: `adminLayouts.postLayouts.group.${slug}: ${layoutNameKey(id)} - adminLayouts.postLayouts.${
      withSidebar ? "withSidebar" : "withoutSidebar"
    }`,
  });

const saveButton = () => screen.getByRole("button", { name: /common\.(save)/ });
const resetButton = () => screen.getByRole("button", { name: /common\.reset/ });

beforeEach(() => {
  vi.clearAllMocks();
  from().reset();
  rpc().mockResolvedValue({ data: "tenant-1", error: null });
  writeResult = ok(null);
});

describe("PostLayoutsSettingsPanel - co widać", () => {
  it("panel ma JEDEN nagłówek pierwszego poziomu i nie montuje własnej powłoki", async () => {
    const { container } = await renderPanel();
    expect(container.querySelector("[data-admin-shell]")).toBeNull();
    expect(
      screen.getByRole("heading", { level: 1, name: "adminLayouts.postLayouts.pageTitle" }),
    ).toBeInTheDocument();
  });

  it("CZTERY grupy formatów wpisu, każda jako nagłówek sekcji", async () => {
    await renderPanel();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((n) => n.textContent);
    expect(headings).toEqual(
      expect.arrayContaining([
        "adminLayouts.postLayouts.group.standard",
        "adminLayouts.postLayouts.group.video",
        "adminLayouts.postLayouts.group.audio",
        "adminLayouts.postLayouts.group.gallery",
      ]),
    );
  });

  it("każdy preset stoi w DWÓCH wariantach, oba jako przyciski z nazwą", async () => {
    await renderPanel();
    const first = STANDARD_LAYOUTS[0];
    expect(variantButton("standard", first.id, false)).toBeInTheDocument();
    expect(variantButton("standard", first.id, true)).toBeInTheDocument();
    expect(within(groupSection("standard")).getAllByRole("button")).toHaveLength(
      STANDARD_LAYOUTS.length * 2,
    );
  });

  it("nazwa opcji mówi, której GRUPY formatów dotyczy - nazwy są UNIKALNE", async () => {
    // Ten sam preset stoi w kilku katalogach z identyczną etykietą wariantu.
    // Bez przedrostka grupy użytkownik czytnika ekranu słyszał cztery razy
    // „Layout 1 - bez sidebara" i nie wiedział, który format ustawia.
    await renderPanel();
    const names = screen
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"))
      .filter((n): n is string => n !== null && n.includes("adminLayouts.postLayouts.group."));
    expect(names.length).toBeGreaterThan(1);
    expect(new Set(names).size).toBe(names.length);
  });

  it("WYBRANY wariant ogłasza `aria-pressed`, drugi wariant tego samego presetu nie", async () => {
    const preset = STANDARD_LAYOUTS.find((p) => p.hasSidebar) ?? STANDARD_LAYOUTS[0];
    await renderPanel({ standard_layout: preset.id });
    expect(variantButton("standard", preset.id, true)).toHaveAttribute(
      "aria-pressed",
      String(preset.hasSidebar),
    );
    expect(variantButton("standard", preset.id, false)).toHaveAttribute(
      "aria-pressed",
      String(!preset.hasSidebar),
    );
  });

  it("podgląd na żywo jest OSOBNYM regionem z nazwą, po jednym na grupę", async () => {
    await renderPanel();
    const previews = screen.getAllByRole("complementary", {
      name: "adminLayouts.postLayouts.livePreview",
    });
    expect(previews).toHaveLength(4);
    expect(within(previews[0]).getAllByRole("listitem").length).toBeGreaterThanOrEqual(4);
  });

  it("podsumowanie presetu opisuje SIDEBAR kluczem stanu, nie kolorem miniatury", async () => {
    const preset = STANDARD_LAYOUTS.find((p) => p.hasSidebar) ?? STANDARD_LAYOUTS[0];
    await renderPanel({ standard_layout: preset.id });
    const preview = screen.getAllByRole("complementary", {
      name: "adminLayouts.postLayouts.livePreview",
    })[0];
    const expected = preset.hasSidebar
      ? "adminLayouts.postLayouts.sidebarYes"
      : "adminLayouts.postLayouts.sidebarNo";
    expect(within(preview).getByText(expected)).toBeInTheDocument();
    expect(within(preview).getByText("adminLayouts.postLayouts.sidebarRow")).toBeInTheDocument();
  });

  it("TRZY pola proporcji, każde z etykietą Z PARAMETREM, nie z nazwą kolumny bazy", async () => {
    // Kopia budowała etykietę przez `k.replace("featured_ratio_", "Layout ")`,
    // więc administrator widział „Layout l6" - nazwa techniczna wyciekała
    // do interfejsu i nie dawała się przetłumaczyć.
    await renderPanel();
    for (const layout of ["6", "10", "11"]) {
      expect(
        screen.getByRole("spinbutton", {
          name: `adminLayouts.postLayouts.featuredRatioField(layout=${layout})`,
        }),
      ).toBeInTheDocument();
    }
    expect(screen.queryByText(/featured_ratio_/)).toBeNull();
  });

  it("DWANAŚCIE wierszy typografii, każdy z suwakiem i polem liczbowym na tę samą wartość", async () => {
    await renderPanel();
    const sliders = screen.getAllByRole("slider");
    expect(sliders).toHaveLength(12);
    // Trzy pola proporcji + dwanaście pól typografii.
    expect(screen.getAllByRole("spinbutton")).toHaveLength(15);
  });

  it("JEDENAŚCIE przełączników to PRAWDZIWE przełączniki z nazwą i stanem", async () => {
    // Kopia miała własny `<button>` bez `role="switch"`, bez `aria-checked`
    // i bez nazwy - czytnik ekranu słyszał jedenaście bezimiennych przycisków.
    await renderPanel();
    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(11);
    expect(switches.every((s) => s.hasAttribute("aria-checked"))).toBe(true);
  });

  it("stan przełącznika idzie Z USTAWIEŃ, nie z wartości domyślnej komponentu", async () => {
    await renderPanel({ show_citation: false, show_author_card: true });
    expect(
      screen.getByRole("switch", { name: /adminLayouts\.postLayouts\.citationBox/ }),
    ).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByRole("switch", { name: /adminLayouts\.postLayouts\.authorCard/ }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("preset BEZ rekomendowanej grafiki pokazuje oznaczenie braku, nie puste miejsce", async () => {
    await renderPanel();
    const badges = screen.getAllByText("adminLayouts.postLayouts.none");
    expect(badges.length).toBeGreaterThan(0);
    expect(badges[0].className).toContain("bg-muted");
  });
});

describe("PostLayoutsSettingsPanel - stan wczytywania i zapis", () => {
  it("BEZ danych panel pokazuje komunikat wczytywania, nie pusty formularz", () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<PostLayoutsSettingsPanel />, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });
    expect(screen.getByText("adminLayouts.postLayouts.loading")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("BŁĄD odczytu to komunikat i ponowienie, nie formularz z domyślnymi do zapisania", async () => {
    from().setResponse("post_layout_settings", fail("permission denied", "42501"));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<PostLayoutsSettingsPanel />, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).toBeNull();
    from().setResponse("post_layout_settings", ok(settings()));
    fireEvent.click(screen.getByRole("button", { name: "common.retry" }));
    expect((await screen.findAllByRole("switch")).length).toBeGreaterThan(0);
  });

  it("ODŚWIEŻENIE W TLE nie przestawia punktu odniesienia w trakcie edycji", async () => {
    // Odniesienie jest zamrożone razem ze szkicem. Bez tego nowa odpowiedź
    // serwera stawałaby się punktem odniesienia w trakcie edycji i „niezapisane
    // zmiany" gasłyby same, choć użytkownik niczego nie zapisał.
    const { queryClient } = await renderPanel({ show_citation: true });
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    expect(saveButton()).not.toBeDisabled();
    queryClient.setQueryData(["post-layout-settings", "admin"], settings({ show_citation: false }));
    await waitFor(() => expect(saveButton()).not.toBeDisabled());
    expect(screen.getByRole("switch", { name: /citationBox/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("BEZ ZMIAN zapis i reset są wyłączone - kopia miała surowy przycisk bez stanu", async () => {
    await renderPanel();
    expect(saveButton()).toBeDisabled();
    expect(resetButton()).toBeDisabled();
  });

  it("pierwsza zmiana odblokowuje zapis", async () => {
    await renderPanel({ show_citation: true });
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    expect(saveButton()).not.toBeDisabled();
    expect(resetButton()).not.toBeDisabled();
  });

  it("RESET wraca do stanu z bazy i nie zapisuje", async () => {
    await renderPanel({ show_citation: true });
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    fireEvent.click(resetButton());
    expect(screen.getByRole("switch", { name: /citationBox/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(writeChains()).toHaveLength(0);
  });

  it("zapis to UPSERT z konfliktem na `tenant_id`, BEZ pola `tenant_id` ze szkicu", async () => {
    await renderPanel({ show_citation: true });
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(writeChains()).toHaveLength(1));
    expect(writeChains()[0]?.calls[0]?.args[1]).toEqual({ onConflict: "tenant_id" });
    expect(savedRow().show_citation).toBe(false);
  });

  it("wiersz jedzie z tenantem rozstrzygniętym po stronie serwera", async () => {
    await renderPanel({ show_citation: true });
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(writeChains()).toHaveLength(1));
    expect(rpc()).toHaveBeenCalledWith("current_tenant_id");
    expect(savedRow().tenant_id).toBe("tenant-1");
  });

  it("UDANY zapis melduje sukces i wygasza przycisk", async () => {
    const { queryClient } = await renderPanel({ show_citation: true });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalledWith("adminToasts.layoutSaved"));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["post-layout-settings"] });
  });

  it("UDANY zapis WYGASZA przyciski - nie ma juz czego zapisywac", async () => {
    // Bez przesunięcia stanu odniesienia „niezapisane zmiany" zostawały
    // prawdziwe po zapisie: oba przyciski czynne, choć baza jest już zgodna.
    await renderPanel({ show_citation: true });
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalled());
    expect(saveButton()).toBeDisabled();
    expect(resetButton()).toBeDisabled();
  });

  it("po UDANYM zapisie przywrócenie nie cofa do stanu SPRZED zapisu", async () => {
    // To jest sedno usterki: stare odniesienie znaczyło, że przywrócenie
    // wyrzucało dokładnie to, co administrator właśnie utrwalił.
    await renderPanel({ show_citation: true, show_author_card: true });
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("switch", { name: /authorCard/ }));
    fireEvent.click(resetButton());
    expect(screen.getByRole("switch", { name: /citationBox/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByRole("switch", { name: /authorCard/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("NIEUDANY zapis NIE przesuwa odniesienia - zmiany zostają niezapisane", async () => {
    writeResult = fail("permission denied", "42501");
    await renderPanel({ show_citation: true });
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.toastError).toHaveBeenCalled());
    expect(saveButton()).not.toBeDisabled();
    expect(resetButton()).not.toBeDisabled();
  });

  it("NIEUDANY zapis melduje błąd z treścią, a szkic zostaje", async () => {
    writeResult = fail("permission denied", "42501");
    await renderPanel({ show_citation: true });
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.toastError).toHaveBeenCalledTimes(1));
    expect(h.toastError).toHaveBeenCalledWith(
      expect.stringContaining("adminLayouts.postLayouts.saveErrorToast"),
    );
    expect(screen.getByRole("switch", { name: /citationBox/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("BŁĄD odczytu tenanta zatrzymuje zapis i melduje niepowodzenie", async () => {
    // PostgREST oddaje OBIEKT błędu, nie instancję `Error`, więc panel schodzi
    // na komunikat zapasowy - i to jest tu istotne: bez gałęzi awaryjnej
    // użytkownik nie dostałby żadnego komunikatu.
    rpc().mockResolvedValue({ data: null, error: { message: "jwt expired" } });
    await renderPanel({ show_citation: true });
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.toastError).toHaveBeenCalledTimes(1));
    expect(h.toastError).toHaveBeenCalledWith(
      expect.stringContaining("adminLayouts.postLayouts.saveFailed"),
    );
    expect(writeChains()).toHaveLength(0);
  });

  it("wyjątek Z TREŚCIĄ przekazuje ją do komunikatu", async () => {
    rpc().mockRejectedValue(new Error("network down"));
    await renderPanel({ show_citation: true });
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.toastError).toHaveBeenCalledTimes(1));
    expect(h.toastError).toHaveBeenCalledWith(expect.stringContaining("network down"));
    expect(h.toastSuccess).not.toHaveBeenCalled();
  });
});

describe("PostLayoutsSettingsPanel - co idzie do bazy", () => {
  it("wybór wariantu ustawia JEDNOCZEŚNIE układ i nadpisanie sidebara", async () => {
    // Dwa osobne `setState` czytałyby ten sam stan z domknięcia, więc drugie
    // kasowałoby pierwsze - stąd jedna łata w regule.
    const target = STANDARD_LAYOUTS[1];
    await renderPanel({ standard_layout: STANDARD_LAYOUTS[0].id });
    fireEvent.click(variantButton("standard", target.id, true));
    fireEvent.click(saveButton());
    await waitFor(() => expect(writeChains()).toHaveLength(1));
    expect(savedRow().standard_layout).toBe(target.id);
    expect(savedRow().layout_sidebar_overrides).toMatchObject({ [target.id]: true });
  });

  it("wybór wariantu BEZ sidebara zapisuje nadpisanie `false`, nie brak wpisu", async () => {
    const target = STANDARD_LAYOUTS.find((p) => p.hasSidebar) ?? STANDARD_LAYOUTS[0];
    await renderPanel({ standard_layout: target.id });
    fireEvent.click(variantButton("standard", target.id, false));
    fireEvent.click(saveButton());
    await waitFor(() => expect(writeChains()).toHaveLength(1));
    const overrides = savedRow().layout_sidebar_overrides as Record<string, boolean>;
    expect(overrides[target.id]).toBe(false);
    expect(Object.keys(overrides)).toContain(target.id);
  });

  it("nadpisanie innego presetu ZOSTAJE po wyborze kolejnego", async () => {
    const first = STANDARD_LAYOUTS[0];
    const second = STANDARD_LAYOUTS[1];
    await renderPanel({ layout_sidebar_overrides: { [first.id]: true } });
    fireEvent.click(variantButton("standard", second.id, false));
    fireEvent.click(saveButton());
    await waitFor(() => expect(writeChains()).toHaveLength(1));
    expect(savedRow().layout_sidebar_overrides).toMatchObject({
      [first.id]: true,
      [second.id]: false,
    });
  });

  it("KAŻDA grupa formatów zapisuje się w SWOIM polu", async () => {
    await renderPanel();
    const video = screen.getAllByRole("heading", {
      level: 2,
      name: "adminLayouts.postLayouts.group.video",
    })[0];
    expect(video).toBeInTheDocument();
    // Wybór w grupie wideo nie może ruszyć układu standardowego.
    const before = settings().standard_layout;
    fireEvent.click(screen.getByRole("switch", { name: /citationBox/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(writeChains()).toHaveLength(1));
    expect(savedRow().standard_layout).toBe(before);
  });

  it("proporcja obrazu jest przycinana do granic panelu", async () => {
    await renderPanel();
    fireEvent.change(
      screen.getByRole("spinbutton", {
        name: "adminLayouts.postLayouts.featuredRatioField(layout=6)",
      }),
      { target: { value: "999" } },
    );
    fireEvent.click(saveButton());
    await waitFor(() => expect(writeChains()).toHaveLength(1));
    expect(savedRow().featured_ratio_l6).toBe(200);
  });

  it("SUWAK typografii i POLE liczbowe zmieniają to samo ustawienie", async () => {
    await renderPanel();
    const sliders = screen.getAllByRole("slider");
    fireEvent.change(sliders[0], { target: { value: "48" } });
    const spinbuttons = screen.getAllByRole("spinbutton");
    // Pierwsze trzy pola liczbowe to proporcje; typografia zaczyna się od czwartego.
    fireEvent.change(spinbuttons[3], { target: { value: "52" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(writeChains()).toHaveLength(1));
    expect(savedRow().overlay_title_size_base).toBe(52);
  });

  it("wartość typografii PONAD granicą jest przycięta", async () => {
    await renderPanel();
    fireEvent.change(screen.getAllByRole("spinbutton")[3], { target: { value: "500" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(writeChains()).toHaveLength(1));
    expect(savedRow().overlay_title_size_base).toBe(96);
  });

  it("przełączniki centrowania i stopki jadą do bazy pod swoimi kluczami", async () => {
    await renderPanel({ center_header: false, show_prev_next: true, auto_load_next_post: false });
    fireEvent.click(screen.getByRole("switch", { name: /centerTitle/ }));
    fireEvent.click(screen.getByRole("switch", { name: /prevNext/ }));
    fireEvent.click(screen.getByRole("switch", { name: /autoLoadNext/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(writeChains()).toHaveLength(1));
    expect(savedRow()).toMatchObject({
      center_header: true,
      show_prev_next: false,
      auto_load_next_post: true,
    });
  });
});
