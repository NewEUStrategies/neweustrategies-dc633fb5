import { useState, type ReactNode } from "react";
import { buildAvatarSrc, buildAvatarSrcSet } from "@/lib/cropSizes";
import { replayImageError } from "@/lib/media/replayImageError";

interface PersonPhotoProps {
  /** Pusty adres daje od razu `fallback`. */
  src: string | null | undefined;
  /** Bok w px. Magazyn oddaje obraz zmniejszony do niego (1x/2x/3x). */
  px: number;
  className: string;
  /** Inicjały albo ikona osoby - także wtedy, gdy plik się nie wczyta. */
  fallback: ReactNode;
  /** Tylko gdy nazwiska nie ma obok jako tekstu. */
  alt?: string;
}

/** Małe zdjęcie osoby, które nigdy nie pokazuje ikony uszkodzonego obrazu z przeglądarki. */
export function PersonPhoto({ src, px, className, fallback, alt = "" }: PersonPhotoProps) {
  const [broken, setBroken] = useState("");
  if (!src || src === broken) return fallback;
  return (
    <img
      ref={replayImageError}
      src={buildAvatarSrc(src, px)}
      srcSet={buildAvatarSrcSet(src, px) || undefined}
      alt={alt}
      width={px}
      height={px}
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => setBroken(src)}
    />
  );
}
