// Zdjęcia widgetu „Galeria". Starsze strony mają w treści listę samych adresów,
// nowe - pozycje z opisem po polsku i angielsku; odczyt przyjmuje obie postacie.
import { asStr, pickI18n, type ContentLang } from "@/lib/content-model/contentValue";
import { safeImageUrl } from "@/lib/sanitizePure";

type GalleryItem = Record<string, unknown>;

export interface GalleryImage {
  src: string;
  /** Opis dla czytników ekranu; pusty, gdy redaktor go nie podał. */
  alt: string;
}

/** Pozycje do edycji: sam adres staje się pozycją bez opisu. */
export function galleryItems(stored: unknown): GalleryItem[] {
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((entry: unknown) => {
    if (typeof entry === "string") return [{ src: entry }];
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return [];
    return [entry as GalleryItem];
  });
}

/** Zdjęcia do narysowania - bez pustych i niedozwolonych adresów. */
export function galleryImages(stored: unknown, lang: ContentLang): GalleryImage[] {
  return galleryItems(stored).flatMap((item) => {
    const src = safeImageUrl(asStr(item.src));
    return src ? [{ src, alt: pickI18n(item, "alt", lang) }] : [];
  });
}
