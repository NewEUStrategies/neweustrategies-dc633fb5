// Zdjęcie przed wysłaniem. happy-dom nie rysuje, więc dekoder i płótno są
// atrapami; liczy się to, w jakim formacie i rozmiarze zdjęcie wychodzi oraz to,
// że nieodczytane nie wychodzi wcale.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fitWithin, isHeic, prepareImage } from "../imageProcessing";

const MB = 1024 * 1024;

const env = {
  size: { width: 4000, height: 3000 },
  /** Rozmiar zakodowanego pliku na format; brak = przeglądarka go nie umie. */
  encodes: {} as Record<string, number>,
  drawn: [] as Array<{ width: number; height: number; background: boolean }>,
  canvases: [] as HTMLCanvasElement[],
  closed: 0,
};

beforeEach(() => {
  env.size = { width: 4000, height: 3000 };
  env.encodes = { "image/jpeg": 400_000, "image/png": 500_000, "image/webp": 300_000 };
  env.drawn = [];
  env.canvases = [];
  env.closed = 0;
  vi.stubGlobal("createImageBitmap", async (file: File) => {
    if (file.name.startsWith("uszkodzone")) throw new Error("decode");
    return { ...env.size, close: () => void (env.closed += 1) };
  });
  vi.spyOn(HTMLImageElement.prototype, "decode").mockRejectedValue(new Error("decode"));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const drawn = { width: this.width, height: this.height, background: false };
    env.drawn.push(drawn);
    env.canvases.push(this);
    return {
      fillRect: () => void (drawn.background = true),
      drawImage: () => undefined,
    } as unknown as CanvasRenderingContext2D;
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done, type = "image/png") => {
    const size = env.encodes[type];
    // Nieznany format przeglądarka oddaje jako PNG, a nie jako błąd.
    done(new Blob([new Uint8Array(size ?? 10)], { type: size ? type : "image/png" }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const picked = (name: string, type: string) => new File(["dane z EXIF"], name, { type });

describe("prepareImage", () => {
  it("zdjęcie z telefonu wychodzi jako JPEG zmniejszony do 2048 px, zapisany od nowa", async () => {
    const source = picked("IMG 1.jpeg", "image/jpeg");
    const { file, width, height } = await prepareImage(source, "standard");
    expect([file.name, file.type, width, height]).toEqual(["IMG 1.jpg", "image/jpeg", 2048, 1536]);
    // Nowy plik, więc bez metadanych oryginału (w tym miejsca zrobienia zdjęcia).
    expect(await file.text()).not.toContain("EXIF");
  });

  it("wysoka jakość zostawia 4096 px, a małego zdjęcia nic nie powiększa", async () => {
    expect((await prepareImage(picked("a.jpg", "image/jpeg"), "hd")).width).toBe(4000);
    env.size = { width: 640, height: 480 };
    expect((await prepareImage(picked("a.jpg", "image/jpeg"), "hd")).width).toBe(640);
  });

  it("zrzut ekranu zostaje PNG, a ciężki PNG idzie jako WebP", async () => {
    expect((await prepareImage(picked("zrzut.png", "image/png"), "standard")).file.name).toBe(
      "zrzut.png",
    );
    env.encodes["image/png"] = 5 * MB;
    expect((await prepareImage(picked("zrzut.png", "image/png"), "standard")).file.name).toBe(
      "zrzut.webp",
    );
  });

  it("bez WebP ciężki PNG idzie jako JPEG na białym tle, nie na czarnym", async () => {
    env.encodes = { "image/png": 5 * MB, "image/jpeg": 400_000 };
    const { file } = await prepareImage(picked("logo.png", "image/png"), "standard");
    expect(file.type).toBe("image/jpeg");
    expect(env.drawn.map((canvas) => canvas.background)).toEqual([false, true]);
  });

  it("GIF idzie bez zmian - płótno zostawiłoby jedną klatkę", async () => {
    const gif = picked("kot.gif", "image/gif");
    expect(await prepareImage(gif, "standard")).toEqual({ file: gif, width: 4000, height: 3000 });
    expect(env.drawn).toEqual([]);
  });

  it("zdjęcie, którego nie da się odczytać, jest błędem, a nie plikiem do wysłania", async () => {
    await expect(prepareImage(picked("uszkodzone.heic", ""), "standard")).rejects.toThrow();
  });

  it("oddaje pamięć po każdym zdjęciu", async () => {
    await prepareImage(picked("a.jpg", "image/jpeg"), "standard");
    expect(env.closed).toBe(1);
    expect(env.canvases.map((canvas) => canvas.width * canvas.height)).toEqual([0]);
  });
});

describe("fitWithin i isHeic", () => {
  it("zachowuje proporcje i nie schodzi poniżej piksela", () => {
    expect(fitWithin(3000, 4000, 2048)).toEqual([1536, 2048]);
    expect(fitWithin(10_000, 1, 2048)).toEqual([2048, 1]);
  });

  it("poznaje HEIC po typie albo, gdy typu brak, po nazwie", () => {
    expect(isHeic({ name: "a", type: "image/heif" })).toBe(true);
    expect(isHeic({ name: "IMG_1.HEIC", type: "" })).toBe(true);
    expect(isHeic({ name: "IMG_1.heic", type: "image/jpeg" })).toBe(false);
  });
});
