// Slot obrazu: adres wpisany ręcznie, plik z dysku i biblioteka mediów, a do
// tego podpowiedź rozmiaru liczona z wgranego pliku.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { ImageSlot } from "../ImageSlot";

const uploadMedia = vi.hoisted(() =>
  vi.fn(async () => ({ publicUrl: "https://cdn.test/wyslany.png", mediaId: "m-1" })),
);

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});
// Sesja jest sterowana z testu: wysyłka pliku ma trzy różne wyniki w
// zależności od tego, kto (i czy w ogóle) jest zalogowany.
const auth = vi.hoisted(() => ({
  session: { user: { id: "u-1" } } as { user: { id: string } } | null,
  error: null as { message: string } | null,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    // Wysyłka pliku czyta sesję (identyfikator autora wysyłki idzie do audytu).
    auth: { getSession: async () => ({ data: { session: auth.session }, error: auth.error }) },
  },
}));
// Biblioteka mediów ma własny test (wyszukiwanie, paginacja, podgląd) - tutaj
// liczy się tylko to, że slot przyjmuje wybrany z niej adres.
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({
  MediaPickerDialog: ({
    open,
    onPick,
  }: {
    open: boolean;
    onPick: (url: string) => void;
    onOpenChange: (v: boolean) => void;
    title: string;
  }) =>
    open ? (
      <button
        type="button"
        data-testid="wybierz-z-biblioteki"
        onClick={() => onPick("https://cdn.test/z-biblioteki.png")}
      />
    ) : null,
}));
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const { serverFnStubModule } = await import("@/test/serverFnHarness");
  return { ...actual, ...serverFnStubModule(), useServerFn: () => async () => ({}) };
});
vi.mock("@/hooks/useAuth", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useRequiredTenant: () => "tenant-test",
    useCurrentTenantId: () => "tenant-test",
  };
});
vi.mock("@/lib/media.functions", () => ({
  createMediaFolder: async () => ({}),
  registerMediaUpload: async () => ({}),
  updateMediaMeta: async () => ({}),
}));
vi.mock("@/lib/media/upload", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, uploadAndRegisterMedia: uploadMedia };
});

beforeEach(() => {
  uploadMedia.mockClear();
  uploadMedia.mockImplementation(async () => ({
    publicUrl: "https://cdn.test/wyslany.png",
    mediaId: "m-1",
  }));
  auth.session = { user: { id: "u-1" } };
  auth.error = null;
});

describe("ImageSlot - adres i wysyłka", () => {
  function renderSlot(value = "") {
    const onChange = vi.fn();
    const view = renderWithQueryClient(
      <ImageSlot
        label="Zdjęcie"
        icon={<span data-testid="ikona-slotu" />}
        value={value}
        onChange={onChange}
        hint="16:9"
      />,
    );
    return { ...view, onChange };
  }

  it("pokazuje etykietę, podpowiedź i wartość", () => {
    renderSlot("https://cdn.test/a.png");
    expect(screen.getByText("Zdjęcie")).toBeInTheDocument();
    expect(screen.getByText("16:9")).toBeInTheDocument();
    expect(screen.getByDisplayValue("https://cdn.test/a.png")).toBeInTheDocument();
  });

  it("wpisany adres trafia do dokumentu", () => {
    const { onChange } = renderSlot();
    const input = document.querySelector<HTMLInputElement>('input[type="text"], input:not([type])');
    if (!input) throw new Error("test: brak pola adresu");
    fireEvent.change(input, { target: { value: "https://cdn.test/b.png" } });
    expect(onChange).toHaveBeenLastCalledWith("https://cdn.test/b.png");
  });

  it("wysyłka pliku zapisuje adres zwrócony przez magazyn", async () => {
    const { onChange, container } = renderSlot();
    const file = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!file) throw new Error("test: brak pola pliku");
    const png = new File(["x"], "logo.png", { type: "image/png" });
    fireEvent.change(file, { target: { files: [png] } });
    await waitFor(() => expect(uploadMedia).toHaveBeenCalled());
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("https://cdn.test/wyslany.png"));
  });

  it("plik ponad limit nie jest wysyłany", async () => {
    const onChange = vi.fn();
    const { container } = renderWithQueryClient(
      <ImageSlot
        label="Zdjęcie"
        icon={<span data-testid="ikona-slotu" />}
        value=""
        onChange={onChange}
        maxSizeMb={0}
      />,
    );
    const file = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!file) throw new Error("test: brak pola pliku");
    const big = new File([new Uint8Array(1024)], "duzy.png", { type: "image/png" });
    fireEvent.change(file, { target: { files: [big] } });
    await waitFor(() => expect(uploadMedia).not.toHaveBeenCalled());
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("ImageSlot - rekomendacja rozmiaru i pomiar wgranego pliku", () => {
  // Pomiar idzie przez `new window.Image()`, a w jsdom obrazy się nie wczytują
  // (`onload` nigdy nie padnie). Podstawiamy więc atrapę, która natychmiast
  // zgłasza zadane wymiary - mierzymy REGUŁĘ panelu, nie silnik obrazków.
  const realImage = window.Image;

  function stubImage(size: { width: number; height: number } | null) {
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      set src(_value: string) {
        if (size === null) {
          queueMicrotask(() => this.onerror?.());
          return;
        }
        this.naturalWidth = size.width;
        this.naturalHeight = size.height;
        queueMicrotask(() => this.onload?.());
      }
    }
    window.Image = FakeImage as unknown as typeof Image;
  }

  afterEach(() => {
    window.Image = realImage;
  });

  function renderSlot(
    value: string,
    recommendedSize: { width: number; height: number } | null = { width: 1000, height: 563 },
  ) {
    return renderWithQueryClient(
      <ImageSlot
        label="Zdjęcie"
        icon={<span data-testid="ikona-slotu" />}
        value={value}
        onChange={vi.fn()}
        recommendedSize={recommendedSize}
      />,
    );
  }

  it("pokazuje rekomendację zanim redakcja cokolwiek wgra", () => {
    stubImage({ width: 1600, height: 900 });
    const { container } = renderSlot("");
    expect(container.textContent).toContain("builder.imageSlot.recommendedSize");
  });

  it("pole bez rekomendacji nie mierzy obrazu i nic nie mówi", async () => {
    stubImage({ width: 10, height: 10 });
    const { container } = renderSlot("https://cdn.test/male.png", null);
    await waitFor(() =>
      expect(container.textContent).not.toContain("builder.imageSlot.sizeTooSmall"),
    );
    expect(container.textContent).not.toContain("builder.imageSlot.recommendedSize");
  });

  it("plik wyraźnie mniejszy od rekomendacji dostaje ostrzeżenie", async () => {
    stubImage({ width: 320, height: 180 });
    const { container } = renderSlot("https://cdn.test/miniatura.png");
    await waitFor(() => expect(container.textContent).toContain("builder.imageSlot.sizeTooSmall"));
  });

  it("plik zgodny z rekomendacją nie generuje żadnego ostrzeżenia", async () => {
    stubImage({ width: 1600, height: 900 });
    const { container } = renderSlot("https://cdn.test/dobry.png");
    await waitFor(() =>
      expect(container.textContent).toContain("builder.imageSlot.recommendedSize"),
    );
    expect(container.textContent).not.toContain("builder.imageSlot.sizeTooSmall");
    expect(container.textContent).not.toContain("builder.imageSlot.sizeOversized");
  });

  it("plik znacznie większy niż potrzeba też jest zgłoszony - to rachunek za transfer", async () => {
    stubImage({ width: 4000, height: 2250 });
    const { container } = renderSlot("https://cdn.test/z-aparatu.jpg");
    await waitFor(() => expect(container.textContent).toContain("builder.imageSlot.sizeOversized"));
  });

  it("obrazu nie do pobrania nie komentuje - to sprawa pola adresu", async () => {
    stubImage(null);
    const { container } = renderSlot("https://cdn.test/nie-ma.png");
    await waitFor(() =>
      expect(container.textContent).toContain("builder.imageSlot.recommendedSize"),
    );
    expect(container.textContent).not.toContain("builder.imageSlot.sizeTooSmall");
  });
});

describe("ImageSlot - walidacja adresu i ścieżki błędu wysyłki", () => {
  function renderSlot(value = "", maxSizeMb?: number) {
    const onChange = vi.fn();
    const view = renderWithQueryClient(
      <ImageSlot
        label="Zdjęcie"
        icon={<span data-testid="ikona-slotu" />}
        value={value}
        onChange={onChange}
        {...(maxSizeMb === undefined ? {} : { maxSizeMb })}
      />,
    );
    return { ...view, onChange };
  }

  const urlInput = (): HTMLInputElement => {
    const input = document.querySelector<HTMLInputElement>('input[type="text"], input:not([type])');
    if (!input) throw new Error("test: brak pola adresu");
    return input;
  };
  const fileInput = (container: HTMLElement): HTMLInputElement => {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("test: brak pola pliku");
    return input;
  };

  it.each([
    ["adres bez protokołu", "cdn.test/a.png", "builder.imageSlot.urlInvalid"],
    ["zły protokół", "ftp://cdn.test/a.png", "builder.imageSlot.urlProtocol"],
  ])("%s jest zgłoszony jako błąd", (_label, value, key) => {
    const { container } = renderSlot(value);
    // Adres wpisany ręcznie trafia wprost do atrybutu `src` na stronie -
    // niepoprawny nie da żadnego obrazka, a redakcja nie wie dlaczego.
    expect(container.textContent).toContain(key);
    expect(urlInput().getAttribute("aria-invalid")).toBe("true");
  });

  it.each([
    ["obraz w treści strony (data:)", "data:image/png;base64,AAA"],
    ["adres względny w projekcie", "/media/a.png"],
    ["pełny adres https", "https://cdn.test/a.png"],
    ["pusty adres", ""],
  ])("%s jest przyjęty bez błędu", (_label, value) => {
    const { container } = renderSlot(value);
    expect(container.textContent).not.toContain("builder.imageSlot.urlInvalid");
    expect(container.textContent).not.toContain("builder.imageSlot.urlProtocol");
    expect(urlInput().getAttribute("aria-invalid")).toBeNull();
  });

  it("krzyżyk czyści adres, a pojawia się tylko gdy jest co czyścić", () => {
    const puste = renderSlot();
    expect(screen.queryByTitle("builder.common.delete")).toBeNull();
    puste.unmount();
    const { onChange } = renderSlot("https://cdn.test/a.png");
    fireEvent.click(screen.getByTitle("builder.common.delete"));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("adres z biblioteki mediów wchodzi do dokumentu", () => {
    const { onChange } = renderSlot();
    fireEvent.click(screen.getByText("builder.imageSlot.mediaLibrary"));
    fireEvent.click(screen.getByTestId("wybierz-z-biblioteki"));
    expect(onChange).toHaveBeenCalledWith("https://cdn.test/z-biblioteki.png");
  });

  it("plik o niedozwolonym typie nie jest wysyłany", async () => {
    const { container } = renderSlot();
    const svg = new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" });
    fireEvent.change(fileInput(container), { target: { files: [svg] } });
    // SVG jest odrzucany świadomie: bucket jest publiczny i serwuje bajty,
    // więc osadzony `<script>` wykonałby się w kontekście domeny.
    await waitFor(() => expect(container.textContent).toContain("builder.imageSlot.badType"));
    expect(uploadMedia).not.toHaveBeenCalled();
  });

  it("plik bez rozpoznanego typu jest opisany jako nieznany", async () => {
    const { container } = renderSlot();
    const dziwny = new File(["x"], "plik.bin", { type: "" });
    fireEvent.change(fileInput(container), { target: { files: [dziwny] } });
    await waitFor(() => expect(container.textContent).toContain("builder.imageSlot.unknownType"));
  });

  it("brak zalogowanego użytkownika przerywa wysyłkę z komunikatem", async () => {
    auth.session = null;
    const { container } = renderSlot();
    const png = new File(["x"], "a.png", { type: "image/png" });
    fireEvent.change(fileInput(container), { target: { files: [png] } });
    // Identyfikator autora wysyłki idzie do audytu mediów - bez sesji nie ma
    // czego zapisać, więc wysyłka musi się zatrzymać PRZED storage.
    await waitFor(() => expect(container.textContent).toContain("builder.imageSlot.uploadError"));
    expect(uploadMedia).not.toHaveBeenCalled();
  });

  it("błąd odczytu sesji jest pokazany, a nie zignorowany", async () => {
    auth.error = { message: "sesja wygasła" };
    const { container } = renderSlot();
    const png = new File(["x"], "a.png", { type: "image/png" });
    fireEvent.change(fileInput(container), { target: { files: [png] } });
    await waitFor(() => expect(container.textContent).toContain("builder.imageSlot.uploadError"));
    expect(uploadMedia).not.toHaveBeenCalled();
  });

  it("odrzucona wysyłka pokazuje komunikat i zwalnia przycisk", async () => {
    uploadMedia.mockImplementation(async () => {
      throw new Error("magazyn odrzucił plik");
    });
    const { container } = renderSlot();
    const png = new File(["x"], "a.png", { type: "image/png" });
    fireEvent.change(fileInput(container), { target: { files: [png] } });
    await waitFor(() => expect(container.textContent).toContain("builder.imageSlot.uploadError"));
    // Po nieudanej wysyłce przycisk musi wrócić do stanu klikalnego - inaczej
    // redakcja nie może spróbować ponownie bez przeładowania panelu.
    await waitFor(() =>
      expect(screen.getByText("builder.imageSlot.uploadFile").closest("button")).not.toBeDisabled(),
    );
  });

  it("wpisanie adresu gasi poprzedni błąd wysyłki", async () => {
    uploadMedia.mockImplementation(async () => {
      throw new Error("magazyn odrzucił plik");
    });
    const { container, onChange } = renderSlot();
    const png = new File(["x"], "a.png", { type: "image/png" });
    fireEvent.change(fileInput(container), { target: { files: [png] } });
    await waitFor(() => expect(container.textContent).toContain("builder.imageSlot.uploadError"));
    fireEvent.change(urlInput(), { target: { value: "https://cdn.test/b.png" } });
    expect(onChange).toHaveBeenLastCalledWith("https://cdn.test/b.png");
    expect(container.textContent).not.toContain("builder.imageSlot.uploadError");
  });

  it("podpowiedź ustępuje komunikatowi błędu", () => {
    const { container } = renderSlot("ftp://cdn.test/a.png");
    const onChange = vi.fn();
    const zHintem = renderWithQueryClient(
      <ImageSlot
        label="Zdjęcie"
        icon={<span />}
        value="https://cdn.test/a.png"
        onChange={onChange}
        hint="16:9"
      />,
    );
    // Dwa napisy w jednym miejscu byłyby nieczytelne: błąd wypiera podpowiedź.
    expect(container.textContent).toContain("builder.imageSlot.urlProtocol");
    expect(zHintem.container.textContent).toContain("16:9");
  });
});
