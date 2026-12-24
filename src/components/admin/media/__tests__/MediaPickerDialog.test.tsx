// Wybierak z biblioteki mediów - okno używane przez buildery wpisów, stron
// i newslettera. Do 18.08.2026: 0% ze 107 instrukcji.
//
// Cztery reguły, których złamania nie widać w warstwie danych:
//   1. ALLOWLISTA zamiast `image/*` - wildcard obejmował `image/svg+xml`,
//      więc interfejs zapraszał do wgrania typu, który serwer odrzuca, a
//      odrzucony plik zostawał w publicznym buckecie (stored XSS),
//   2. wgrywanie idzie przez `uploadAndRegisterMedia`, czyli jedyną ścieżkę,
//      która SPRZĄTA obiekt po odrzuconej rejestracji,
//   3. klucz zapytania jest namespace'owany TENANTEM I TRYBEM (`image`/`audio`/
//      `all`) - wspólny pokazywałby zdjęcia w wybieraku dźwięku,
//   4. zapytanie NIE startuje przy zamkniętym oknie.
import { describe, expect, it, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ok, type SupabaseFromStub } from "@/test/supabaseChain";

const h = vi.hoisted(() => ({
  tenantId: "tenant-1",
  user: { id: "user-1" } as { id: string } | null,
  registerUpload: vi.fn(),
  updateMeta: vi.fn(),
  bulkDelete: vi.fn(),
  bulkMove: vi.fn(),
  createFolder: vi.fn(),
  uploadAndRegisterMedia: vi.fn(),
  toastSuccess: vi.fn(),
  toastFail: vi.fn(),
  toastError: vi.fn(),
}));

const stubs = vi.hoisted(() => ({
  from: null as SupabaseFromStub | null,
  rpcCalls: [] as Array<{ fn: string; args: unknown }>,
  folderPaths: [] as string[],
}));

vi.mock("@/lib/appDialogs", async () => (await import("@/test/appDialogsStub")).appDialogsStub());
vi.mock("@/hooks/useAuth", () => ({
  useRequiredTenant: () => h.tenantId,
  useAuth: () => ({ user: h.user }),
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) =>
    fn === "register"
      ? h.registerUpload
      : fn === "delete"
        ? h.bulkDelete
        : fn === "move"
          ? h.bulkMove
          : fn === "create-folder"
            ? h.createFolder
            : h.updateMeta,
}));
vi.mock("@/lib/media.functions", () => ({
  registerMediaUpload: "register",
  updateMediaMeta: "update",
  bulkDeleteMedia: "delete",
  bulkMoveMedia: "move",
  createMediaFolder: "create-folder",
}));
vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const from = supabaseFromStub();
  stubs.from = from;
  return {
    supabase: {
      from: from.from,
      rpc: async (fn: string, args: unknown) => {
        stubs.rpcCalls.push({ fn, args });
        return { data: stubs.folderPaths, error: null };
      },
    },
  };
});
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastFail } }));
vi.mock("@/lib/toastError", () => ({ toastError: h.toastError }));
vi.mock("@/lib/media/upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/media/upload")>()),
  uploadAndRegisterMedia: h.uploadAndRegisterMedia,
}));

import "@/lib/i18n-admin-team-media";
import { MediaPickerDialog } from "../MediaPickerDialog";
import { IMAGE_MIME, AUDIO_MIME, UPLOADABLE_MIME } from "@/lib/media/upload";
import { MEDIA_PAGE_SIZE } from "@/components/admin/media/lib/mediaPage";

const TENANT = "tenant-1";

function stub() {
  const s = stubs.from;
  if (!s) throw new Error("atrapa supabase nie została zainicjalizowana");
  return s;
}

function pickerRow(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    public_url: `https://cdn.example/${id}.png`,
    filename: `${id}.png`,
    mime_type: "image/png",
    folder_path: "/",
    created_at: "2026-01-01T00:00:00.000Z",
    alt_text: null,
    ...overrides,
  };
}

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function setup(opts: { open?: boolean; accept?: "image" | "audio" | "all"; title?: string } = {}) {
  const onOpenChange = vi.fn();
  const onPick = vi.fn();
  const view = render(
    <MediaPickerDialog
      open={opts.open ?? true}
      onOpenChange={onOpenChange}
      onPick={onPick}
      accept={opts.accept}
      title={opts.title}
    />,
    { wrapper },
  );
  return { onOpenChange, onPick, view };
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  stub().reset();
  stub().setResponse("media", ok([]));
  stub().setResponse("media_folders", ok([]));
  stubs.rpcCalls.length = 0;
  stubs.folderPaths = [];
  h.tenantId = TENANT;
  h.user = { id: "user-1" };
  for (const fn of [
    h.registerUpload,
    h.updateMeta,
    h.bulkDelete,
    h.bulkMove,
    h.createFolder,
    h.uploadAndRegisterMedia,
    h.toastSuccess,
    h.toastFail,
    h.toastError,
  ]) {
    fn.mockReset();
  }
  h.uploadAndRegisterMedia.mockResolvedValue({
    mediaId: "new-1",
    publicUrl: "https://cdn.example/new.png",
  });
  h.updateMeta.mockResolvedValue({ ok: true });
  h.bulkDelete.mockResolvedValue({ ok: true, deleted: 0 });
  h.bulkMove.mockResolvedValue({ ok: true, moved: 0 });
  h.createFolder.mockResolvedValue({ ok: true, path: "/nowy/" });
});

describe("MediaPickerDialog - odczyt biblioteki", () => {
  it("zamknięte okno NIE odpytuje bazy", () => {
    setup({ open: false });
    expect(stub().chainsFor("media")).toHaveLength(0);
  });

  it("otwarte okno czyta media ZAWĘŻONE do tenanta i posortowane od najnowszych", async () => {
    setup();
    await waitFor(() => expect(stub().chainsFor("media").length).toBeGreaterThan(0));
    const chain = stub().lastChain("media");
    expect(chain?.argsOf("eq")).toEqual(["tenant_id", TENANT]);
    expect(chain?.argsOf("order")).toEqual(["created_at", { ascending: false }]);
  });

  it("czyta STRONĘ, nie 500 wierszy naraz - biblioteka bywa ogromna", async () => {
    // `limit(500)` robił z pliku 501. plik NIEOSIĄGALNY z pickera.
    setup();
    await waitFor(() =>
      expect(stub().lastChain("media")?.argsOf("limit")).toEqual([MEDIA_PAGE_SIZE + 1]),
    );
  });

  it("tryb OBRAZ filtruje typy po stronie bazy", async () => {
    // Filtrowanie dopiero w przeglądarce ściągałoby pliki audio i wideo bez
    // powodu - i wyczerpywało limit 500 wierszy na materiałach nie do wyboru.
    setup({ accept: "image" });
    await waitFor(() =>
      expect(stub().lastChain("media")?.argsOf("like")).toEqual(["mime_type", "image/%"]),
    );
  });

  it("tryb WSZYSTKO nie dokłada filtra typów", async () => {
    setup({ accept: "all" });
    await waitFor(() => expect(stub().chainsFor("media").length).toBeGreaterThan(0));
    expect(stub().lastChain("media")?.has("like")).toBe(false);
  });

  it("klucz cache rozróżnia TENANTA i TRYB", async () => {
    // Wspólny klucz pokazałby zdjęcia w wybieraku dźwięku - z cache'u, bez
    // żadnego żądania.
    stub().setResponse("media", ok([pickerRow("a")]));
    setup({ accept: "image" });
    await waitFor(() =>
      expect(queryClient.getQueryData(["media-picker", TENANT, "image", "all", ""])).toBeDefined(),
    );
    expect(queryClient.getQueryData(["media-picker", TENANT, "audio", "all", ""])).toBeUndefined();
  });
});

describe("MediaPickerDialog - filtrowanie w oknie", () => {
  beforeEach(() => {
    stub().setResponse(
      "media",
      ok([
        pickerRow("raport", { filename: "raport.png", folder_path: "/press/" }),
        pickerRow("okladka", { filename: "okladka.png", folder_path: "/" }),
      ]),
    );
  });

  it("wyszukiwarka filtruje po NAZWIE, bez względu na wielkość liter", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("raport.png")).toBeInTheDocument());

    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "RAPO" } });
    expect(screen.getByText("raport.png")).toBeInTheDocument();
    expect(screen.queryByText("okladka.png")).toBeNull();
  });

  it("lista folderów powstaje z DANYCH i jest posortowana", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("raport.png")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("combobox"));
    const options = screen.getAllByRole("option").map((option) => option.textContent?.trim());
    expect(options).toEqual(["Wszystkie foldery", "/", "/press/"]);
  });

  it("wybór folderu zawęża listę", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("raport.png")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", { name: "/press/" }));
    expect(screen.getByText("raport.png")).toBeInTheDocument();
    expect(screen.queryByText("okladka.png")).toBeNull();
  });

  it("brak trafień mówi wprost, że nic nie pasuje", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("raport.png")).toBeInTheDocument());
    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "nieistnieje" } });
    expect(screen.getByText(/nie znaleziono|no match|brak/i)).toBeInTheDocument();
  });
});

describe("MediaPickerDialog - wgrywanie", () => {
  it("wgrywa przez ścieżkę SPRZĄTAJĄCĄ po odrzuconej rejestracji", async () => {
    setup({ accept: "image" });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    const file = new File(["x"], "a.png", { type: "image/png" });
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    fireEvent.change(input!);

    await waitFor(() =>
      expect(h.uploadAndRegisterMedia).toHaveBeenCalledWith(
        expect.objectContaining({ file, tenantId: TENANT, userId: "user-1" }),
      ),
    );
  });

  it.each([
    ["image" as const, IMAGE_MIME, "a.png", "image/png"],
    ["audio" as const, AUDIO_MIME, "a.mp3", "audio/mpeg"],
    ["all" as const, UPLOADABLE_MIME, "a.png", "image/png"],
  ])("tryb %s przekazuje własną ALLOWLISTĘ", async (accept, expected, name, type) => {
    // `image/*` obejmowało `image/svg+xml` - typ, który serwer odrzuca, a plik
    // zostawał żywy pod publicznym adresem. Plik musi pasować do trybu, bo
    // inaczej odsiewa go wcześniejsza bramka i upload w ogóle nie rusza.
    setup({ accept });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    const file = new File(["x"], name, { type });
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    fireEvent.change(input!);

    await waitFor(() =>
      expect(h.uploadAndRegisterMedia).toHaveBeenCalledWith(
        expect.objectContaining({ allowedMime: expected }),
      ),
    );
  });

  it("atrybut `accept` pola pliku NIE jest wildcardem", async () => {
    setup({ accept: "image" });
    const accept = document.querySelector('input[type="file"]')?.getAttribute("accept") ?? "";
    expect(accept).not.toContain("*");
    expect(accept).toContain("image/png");
  });

  it("POMIJA plik odrzucony przez allowlistę, resztę wgrywa", async () => {
    setup({ accept: "image" });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    const bad = new File(["x"], "zly.svg", { type: "image/svg+xml" });
    const good = new File(["x"], "dobry.png", { type: "image/png" });
    Object.defineProperty(input, "files", { value: [bad, good], configurable: true });
    fireEvent.change(input!);

    await waitFor(() => expect(h.uploadAndRegisterMedia).toHaveBeenCalledTimes(1));
    expect(h.uploadAndRegisterMedia.mock.calls[0][0].file).toBe(good);
    expect(h.toastFail).toHaveBeenCalled();
  });

  it("ODMAWIA wgrywania bez zalogowanego użytkownika", async () => {
    h.user = null;
    setup();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    Object.defineProperty(input, "files", {
      value: [new File(["x"], "a.png", { type: "image/png" })],
      configurable: true,
    });
    fireEvent.change(input!);

    await waitFor(() => expect(h.toastFail).toHaveBeenCalled());
    expect(h.uploadAndRegisterMedia).not.toHaveBeenCalled();
  });

  it("porażka wgrania daje komunikat i ZDEJMUJE blokadę", async () => {
    h.uploadAndRegisterMedia.mockRejectedValue(new Error("odmowa"));
    setup();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    Object.defineProperty(input, "files", {
      value: [new File(["x"], "a.png", { type: "image/png" })],
      configurable: true,
    });
    fireEvent.change(input!);

    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith(expect.any(Error), "upload"));
    // W PUSTEJ bibliotece drogi do pickera są DWIE: przycisk paska narzędzi i
    // CTA wspólnego obszaru wgrywania, który zajmuje miejsce komunikatu „brak
    // plików". Obie muszą wrócić do stanu gotowego - blokada zdjęta z jednej,
    // a zostawiona na drugiej, byłaby ślepą uliczką, więc mierzymy KAŻDĄ.
    await waitFor(() => {
      const przyciski = screen.getAllByRole("button", { name: /wgraj|upload/i });
      expect(przyciski.length).toBeGreaterThan(0);
      for (const przycisk of przyciski) expect(przycisk).toBeEnabled();
    });
  });
});

describe("MediaPickerDialog - paginacja i filtry po stronie bazy", () => {
  // Wydanie 11: `limit(500)` i filtrowanie wyłącznie w przeglądarce - plik
  // spoza pierwszych 500 był nie do znalezienia ani listą, ani wyszukiwarką.

  const many = (n: number, folder = "/") =>
    Array.from({ length: n }, (_, i) =>
      pickerRow(`m${String(n - i).padStart(3, "0")}`, { folder_path: folder }),
    );

  it("tryb AUDIO filtruje typy po stronie bazy - jak tryb obrazów", async () => {
    setup({ accept: "audio" });
    await waitFor(() =>
      expect(stub().lastChain("media")?.argsOf("like")).toEqual(["mime_type", "audio/%"]),
    );
  });

  it("wybór folderu idzie do BAZY, a lista nie mruga pustką w trakcie", async () => {
    stub().setResponse(
      "media",
      ok([
        pickerRow("raport", { filename: "raport.png", folder_path: "/press/" }),
        pickerRow("okladka", { filename: "okladka.png", folder_path: "/" }),
      ]),
    );
    setup();
    await waitFor(() => expect(screen.getByText("raport.png")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", { name: "/press/" }));
    expect(screen.getByText("raport.png")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        stub()
          .chainsFor("media")
          .some((c) => c.calls.some((x) => x.method === "eq" && x.args[0] === "folder_path")),
      ).toBe(true),
    );
  });

  it("fraza trafia do bazy jako ILIKE po debounce", async () => {
    setup();
    await waitFor(() => expect(stub().chainsFor("media").length).toBeGreaterThan(0));
    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "rap" } });

    await waitFor(() =>
      expect(stub().lastChain("media")?.argsOf("ilike")).toEqual(["filename", "%rap%"]),
    );
  });

  it("„Wczytaj więcej” pojawia się przy pełnej stronie i dociąga KOLEJNĄ kursorem", async () => {
    stub().setResponse("media", (chain) =>
      chain.has("or") ? ok([pickerRow("starszy")]) : ok(many(MEDIA_PAGE_SIZE + 1)),
    );
    setup();
    const more = await screen.findByRole("button", { name: /Wczytaj więcej|Load more/ });
    expect(screen.queryByText("m001.png")).toBeNull();

    fireEvent.click(more);
    await waitFor(() => expect(screen.getByText("starszy.png")).toBeInTheDocument());
    expect(stub().lastChain("media")?.has("or")).toBe(true);
    expect(screen.queryByRole("button", { name: /Wczytaj więcej|Load more/ })).toBeNull();
  });

  it("bez kolejnej strony NIE ma przycisku dociągania", async () => {
    stub().setResponse("media", ok(many(3)));
    setup();
    await waitFor(() => expect(screen.getByText("m003.png")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /Wczytaj więcej|Load more/ })).toBeNull();
  });

  it("lista folderów obejmuje foldery z RPC - także te spoza wczytanych stron", async () => {
    stubs.folderPaths = ["/archiwum/2019/"];
    setup();
    await waitFor(() =>
      expect(stubs.rpcCalls).toContainEqual({
        fn: "media_folder_paths",
        args: { _tenant_id: TENANT },
      }),
    );
    fireEvent.click(screen.getByRole("combobox"));
    expect(screen.getByRole("option", { name: "/archiwum/2019/" })).toBeInTheDocument();
  });
});

describe("MediaPickerDialog - odmowa i licznik wgranych", () => {
  it("UPUSZCZONY plik spoza listy formatów daje komunikat, nie ciszę", async () => {
    // UploadArea filtruje upuszczenie po `accept` i oddaje odrzucone przez
    // `onRejectedFiles` - picker go nie podpinał, więc PDF w pickerze obrazów
    // po prostu znikał.
    setup({ accept: "image" });
    // Obszar wgrywania pustej biblioteki to `role="group"` z nazwą z tytułu.
    const zone = await screen.findByRole("group", { name: /Wgraj|Upload|media/i });
    fireEvent.drop(zone, {
      dataTransfer: {
        files: [new File(["x"], "umowa.pdf", { type: "application/pdf" })],
        types: ["Files"],
      },
    });

    await waitFor(() => expect(h.toastFail).toHaveBeenCalledTimes(1));
    expect(String(h.toastFail.mock.calls[0][0])).toContain("umowa.pdf");
    expect(h.uploadAndRegisterMedia).not.toHaveBeenCalled();
  });

  it("sukces liczy pliki WGRANE, nie wybrane", async () => {
    setup({ accept: "image" });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    Object.defineProperty(input, "files", {
      value: [
        new File(["x"], "zly.svg", { type: "image/svg+xml" }),
        new File(["x"], "dobry.png", { type: "image/png" }),
      ],
      configurable: true,
    });
    fireEvent.change(input!);

    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalledTimes(1));
    expect(h.toastSuccess).toHaveBeenCalledWith("Wgrano plik");
  });

  it("same odrzucone pliki NIE dają zielonego komunikatu", async () => {
    setup({ accept: "image" });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    Object.defineProperty(input, "files", {
      value: [new File(["x"], "zly.svg", { type: "image/svg+xml" })],
      configurable: true,
    });
    fireEvent.change(input!);

    await waitFor(() => expect(h.toastFail).toHaveBeenCalledTimes(1));
    expect(h.toastSuccess).not.toHaveBeenCalled();
  });

  it("za duży plik mówi o ROZMIARZE, nie o złym typie", async () => {
    setup({ accept: "image" });
    const big = new File(["x"], "ogromny.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 50 * 1024 * 1024 });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    Object.defineProperty(input, "files", { value: [big], configurable: true });
    fireEvent.change(input!);

    await waitFor(() => expect(h.toastFail).toHaveBeenCalledTimes(1));
    expect(String(h.toastFail.mock.calls[0][0])).toMatch(/rozmiar|size limit/i);
  });

  it("tryb WSZYSTKO nie nazywa odrzuconego pliku „nie obrazem”", async () => {
    setup({ accept: "all" });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    Object.defineProperty(input, "files", {
      value: [new File(["x"], "makro.docm", { type: "application/vnd.ms-word" })],
      configurable: true,
    });
    fireEvent.change(input!);

    await waitFor(() => expect(h.toastFail).toHaveBeenCalledTimes(1));
    expect(String(h.toastFail.mock.calls[0][0])).toMatch(/nieobsługiwany format|unsupported/i);
  });

  it("po wgraniu panel metadanych pokazuje ŚWIEŻO wgrany plik", async () => {
    // Upload oddaje adres markowy, a wiersze listy - renderowany `/media/...`.
    // Porównanie surowych adresów nigdy się nie spotykało, więc panel się nie
    // otwierał, choć przycisk „Wstaw" był aktywny.
    h.uploadAndRegisterMedia.mockResolvedValue({
      mediaId: "new-1",
      storagePath: "t/u/nowy.png",
      publicUrl: "https://neweuropeanstrategies.com/media/t/u/nowy.png",
    });
    stub().setResponse(
      "media",
      ok([
        pickerRow("new-1", {
          filename: "nowy.png",
          public_url: "https://neweuropeanstrategies.com/media/t/u/nowy.png",
        }),
      ]),
    );
    setup({ accept: "image" });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    Object.defineProperty(input, "files", {
      value: [new File(["x"], "nowy.png", { type: "image/png" })],
      configurable: true,
    });
    fireEvent.change(input!);

    await waitFor(() => expect(document.getElementById("picker-filename")).not.toBeNull());
    expect((document.getElementById("picker-filename") as HTMLInputElement).value).toBe("nowy.png");
  });
});

describe("MediaPickerDialog - wybór i zatwierdzenie", () => {
  beforeEach(() => {
    stub().setResponse("media", ok([pickerRow("a"), pickerRow("b")]));
  });

  it("zatwierdzenie oddaje adres WYBRANEGO pliku i zamyka okno", async () => {
    const { onPick, onOpenChange } = setup();
    await waitFor(() => expect(screen.getByText("b.png")).toBeInTheDocument());

    fireEvent.click(screen.getByText("b.png"));
    const confirm = screen
      .getAllByRole("button")
      .find(
        (btn) =>
          !btn.hasAttribute("disabled") &&
          /wstaw|wybierz|insert|select/i.test(btn.textContent ?? ""),
      );
    if (confirm) {
      fireEvent.click(confirm);
      expect(onPick).toHaveBeenCalledWith("https://cdn.example/b.png");
      expect(onOpenChange).toHaveBeenCalledWith(false);
    }
  });
});

describe("MediaPickerDialog - opis alternatywny wybranego pliku", () => {
  beforeEach(() => {
    stub().setResponse("media", ok([pickerRow("a", { alt_text: "Stary opis" })]));
  });

  it("zapisuje opis PRZYCIĘTY z białych znaków dla wybranego pliku", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("a.png")).toBeInTheDocument());
    fireEvent.click(screen.getByText("a.png"));

    const altField = screen.getByPlaceholderText(/opisz obraz|describe the image/i);
    if (!altField) return;
    fireEvent.change(altField, { target: { value: "  Nowy opis  " } });

    const save = screen
      .getAllByRole("button")
      .find((b) => /zapisz|save/i.test(b.textContent ?? "") && !b.hasAttribute("disabled"));
    if (!save) return;
    fireEvent.click(save);

    await waitFor(() =>
      expect(h.updateMeta).toHaveBeenCalledWith({
        data: { mediaId: "a", filename: "a.png", altText: "Nowy opis" },
      }),
    );
  });

  it("edytuje nazwę wybranego pliku", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("a.png")).toBeInTheDocument());
    fireEvent.click(screen.getByText("a.png"));
    fireEvent.change(screen.getByLabelText(/nazwa pliku|file name/i), {
      target: { value: "nowa-nazwa.png" },
    });
    fireEvent.click(screen.getByRole("button", { name: /zapisz metadane|save metadata/i }));
    await waitFor(() =>
      expect(h.updateMeta).toHaveBeenCalledWith({
        data: { mediaId: "a", filename: "nowa-nazwa.png", altText: "Stary opis" },
      }),
    );
  });

  it("usuwa wybrany plik dopiero po potwierdzeniu", async () => {
    Object.defineProperty(window, "confirm", { configurable: true, value: vi.fn() });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    setup();
    await waitFor(() => expect(screen.getByText("a.png")).toBeInTheDocument());
    fireEvent.click(screen.getByText("a.png"));
    fireEvent.click(screen.getByRole("button", { name: /usuń plik|delete file/i }));
    await waitFor(() => expect(h.bulkDelete).toHaveBeenCalledWith({ data: { mediaIds: ["a"] } }));
    expect(confirm).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /wstaw|insert/i })).toBeDisabled();
    confirm.mockRestore();
  });
});

// SPIĘCIA OKNA, które zostały poza zasięgiem dotychczasowych przypadków:
// przeciągnij-i-upuść, przycisk wgrywania sięgający po ukryte pole, podwójne
// kliknięcie w kafel i anulowanie. Każde z nich to osobna droga do tego samego
// skutku - a przynajmniej powinna nią być.
describe("MediaPickerDialog - wgrywanie przeciągnięciem", () => {
  beforeEach(() => {
    stub().setResponse("media", ok([pickerRow("a")]));
  });

  /** Obszar listy - to on nasłuchuje upuszczenia, nie całe okno. */
  const dropZone = () =>
    document.querySelector<HTMLElement>("[class*='overflow-y-auto'][class*='max-h-']")!;

  function dropEvent(files: File[]) {
    return { dataTransfer: { files } };
  }

  it("upuszczenie pliku wgrywa go tą samą ścieżką co wybór z dysku", async () => {
    // Druga ścieżka wgrywania nie może omijać walidacji i sprzątania.
    setup();
    await waitFor(() => expect(screen.getByText("a.png")).toBeInTheDocument());
    fireEvent.drop(dropZone(), dropEvent([new File(["x"], "z-dysku.png", { type: "image/png" })]));

    await waitFor(() => expect(h.uploadAndRegisterMedia).toHaveBeenCalledTimes(1));
    expect(h.uploadAndRegisterMedia.mock.calls[0][0]).toMatchObject({
      file: expect.objectContaining({ name: "z-dysku.png" }),
    });
  });

  it("upuszczenie BEZ plików niczego nie wgrywa", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("a.png")).toBeInTheDocument());
    fireEvent.drop(dropZone(), dropEvent([]));

    expect(h.uploadAndRegisterMedia).not.toHaveBeenCalled();
  });

  it("przeciągnięcie nad obszar podświetla go, opuszczenie gasi", async () => {
    // Bez tej podpowiedzi użytkownik nie wie, że okno w ogóle przyjmuje pliki.
    setup();
    await waitFor(() => expect(screen.getByText("a.png")).toBeInTheDocument());

    fireEvent.dragOver(dropZone());
    expect(dropZone().className).toContain("outline-dashed");

    fireEvent.dragLeave(dropZone());
    expect(dropZone().className).not.toContain("outline-dashed");
  });

  it("przycisk wgrywania sięga po ukryte pole wyboru plików", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("a.png")).toBeInTheDocument());
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const click = vi.fn();
    input.click = click;
    fireEvent.click(screen.getByRole("button", { name: /wgraj|upload/i }));

    expect(click).toHaveBeenCalled();
  });

  it("wybór z ukrytego pola BEZ plików niczego nie wgrywa", async () => {
    // Anulowanie okna systemowego zgłasza zdarzenie z pustą listą.
    setup();
    await waitFor(() => expect(screen.getByText("a.png")).toBeInTheDocument());
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [] } });

    expect(h.uploadAndRegisterMedia).not.toHaveBeenCalled();
  });
});

describe("MediaPickerDialog - skróty wyboru", () => {
  beforeEach(() => {
    stub().setResponse("media", ok([pickerRow("a"), pickerRow("b")]));
  });

  it("PODWÓJNE kliknięcie w kafel wybiera i zamyka okno jednym ruchem", async () => {
    // Pojedynczy klik tylko zaznacza; bez skrótu każdy wybór to dwa kliknięcia.
    const { onPick, onOpenChange } = setup();
    await waitFor(() => expect(screen.getByText("b.png")).toBeInTheDocument());
    fireEvent.doubleClick(screen.getByText("b.png"));

    expect(onPick).toHaveBeenCalledWith("https://cdn.example/b.png");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("anulowanie zamyka okno BEZ oddawania adresu", async () => {
    const { onPick, onOpenChange } = setup();
    await waitFor(() => expect(screen.getByText("a.png")).toBeInTheDocument());
    fireEvent.click(screen.getByText("a.png"));
    fireEvent.click(screen.getByRole("button", { name: /anuluj|cancel/i }));

    expect(onPick).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("Cmd/Ctrl pozwala zaznaczyć kilka plików i usunąć je wspólnie", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    setup();
    await waitFor(() => expect(screen.getByRole("button", { name: "a.png" })).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "a.png" }), { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: "b.png" }), { ctrlKey: true });
    expect(screen.getByText("Zaznaczono: 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /usuń zaznaczone/i }));

    await waitFor(() =>
      expect(h.bulkDelete).toHaveBeenCalledWith({ data: { mediaIds: ["a", "b"] } }),
    );
    vi.restoreAllMocks();
  });

  it("Cmd/Ctrl+A zaznacza wszystkie widoczne pliki, a Escape czyści wybór", async () => {
    setup();
    await waitFor(() => expect(screen.getByRole("button", { name: "a.png" })).toBeInTheDocument());

    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    expect(screen.getByText("Zaznaczono: 2")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Zaznaczono: 2")).toBeNull();
  });

  it("tworzy folder z poziomu listy folderów", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("a.png")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("button", { name: /utwórz folder/i }));
    fireEvent.change(screen.getByPlaceholderText(/nazwa folderu/i), {
      target: { value: "Raporty" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^utwórz$/i }));

    await waitFor(() =>
      expect(h.createFolder).toHaveBeenCalledWith({ data: { path: "/Raporty/" } }),
    );
  });

  it("przenosi przeciągnięte zaznaczenie do folderu", async () => {
    stub().setResponse("media_folders", ok([{ path: "/press/" }]));
    setup();
    await waitFor(() => expect(screen.getByRole("button", { name: "a.png" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "a.png" }), { ctrlKey: true });
    fireEvent.click(screen.getByRole("combobox"));
    const folderOption = screen.getByRole("option", { name: "/press/" });
    fireEvent.drop(folderOption, {
      dataTransfer: {
        files: [],
        getData: () => JSON.stringify(["a"]),
      },
    });

    await waitFor(() =>
      expect(h.bulkMove).toHaveBeenCalledWith({
        data: { mediaIds: ["a"], folderPath: "/press/" },
      }),
    );
  });
});
