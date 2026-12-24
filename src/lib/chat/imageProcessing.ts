// Zdjęcie przed wysłaniem: zmniejszenie i zapis od nowa w przeglądarce.
//
// Zapis od nowa usuwa metadane (EXIF), a w nich współrzędne miejsca, w którym
// zdjęcie zrobiono telefonem. Dlatego zdjęcia, którego nie umiemy odczytać, NIE
// wysyłamy „jak leci" - wołający dostaje błąd i mówi o tym wprost.

export type ImageQuality = "standard" | "hd";

const MAX_EDGE: Record<ImageQuality, number> = { standard: 2048, hd: 4096 };
const JPEG_QUALITY: Record<ImageQuality, number> = { standard: 0.82, hd: 0.92 };
/** Większy PNG (zrzut ekranu ze zdjęciem) idzie jako WebP albo JPEG. */
const MAX_PNG_BYTES = 2 * 1024 * 1024;

export interface PreparedImage {
  file: File;
  width: number;
  height: number;
}

export function fitWithin(width: number, height: number, maxEdge: number): [number, number] {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/** iPhone i część przeglądarek podają HEIC bez typu - rozpoznajemy po nazwie. */
export function isHeic(file: Pick<File, "name" | "type">): boolean {
  return /^image\/hei[cf]/i.test(file.type) || (!file.type && /\.hei[cf]$/i.test(file.name));
}

type Source = { image: CanvasImageSource; width: number; height: number; release: () => void };

async function decode(file: File): Promise<Source> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        image: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Starsze przeglądarki odrzucają opcje - zostaje element <img>.
    }
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  return {
    image,
    width: image.naturalWidth,
    height: image.naturalHeight,
    release: () => URL.revokeObjectURL(url),
  };
}

function draw(
  source: Source,
  width: number,
  height: number,
  background?: string,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("chat-image:canvas");
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
  }
  context.imageSmoothingQuality = "high";
  context.drawImage(source.image, 0, 0, width, height);
  return canvas;
}

/** `null`, gdy przeglądarka nie umie danego formatu (wtedy oddaje inny). */
function encode(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) =>
    canvas.toBlob((blob) => resolve(blob && blob.type === type ? blob : null), type, quality),
  );
}

/** Safari trzyma pamięć porzuconego płótna, aż zabraknie jej na następne zdjęcia. */
function discard(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

const EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function renamed(name: string, type: string): string {
  const stem = name.replace(/\.[^.]*$/, "") || "photo";
  return `${stem}.${EXTENSION[type] ?? "jpg"}`;
}

/** Odrzuca (wyjątek) plik, którego przeglądarka nie potrafi odczytać jako obraz. */
export async function prepareImage(file: File, quality: ImageQuality): Promise<PreparedImage> {
  const source = await decode(file);
  try {
    // Animacja GIF nie przeżyłaby płótna; ten format nie niesie danych EXIF.
    if (file.type === "image/gif") return { file, width: source.width, height: source.height };

    const [width, height] = fitWithin(source.width, source.height, MAX_EDGE[quality]);
    let blob: Blob | null = null;
    if (file.type === "image/png" || file.type === "image/webp") {
      const canvas = draw(source, width, height);
      if (file.type === "image/png") {
        blob = await encode(canvas, "image/png");
        if (blob && blob.size > MAX_PNG_BYTES) blob = null;
      }
      blob ??= await encode(canvas, "image/webp", JPEG_QUALITY[quality]);
      discard(canvas);
    }
    if (!blob) {
      // Bez białego tła przezroczystość zamieniłaby się w czerń.
      const canvas = draw(source, width, height, "#fff");
      blob = await encode(canvas, "image/jpeg", JPEG_QUALITY[quality]);
      discard(canvas);
    }
    if (!blob) throw new Error("chat-image:encode");
    return {
      file: new File([blob], renamed(file.name, blob.type), { type: blob.type }),
      width,
      height,
    };
  } finally {
    source.release();
  }
}
