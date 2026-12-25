// Galeria zdjęć całej rozmowy: otwarta z dowolnego dymka przechodzi dalej przez
// zdjęcia z sąsiednich wiadomości.
import { useMemo } from "react";
import {
  conversationMedia,
  galleryIndex,
  galleryPhotos,
  type MediaMessage,
  type PhotoTarget,
} from "@/lib/chat/conversationMedia";
import { ImageLightbox } from "./ImageLightbox";

export interface ChatGalleryProps {
  /** Wczytane wiadomości w kolejności, w jakiej mają iść zdjęcia. */
  messages: readonly MediaMessage[];
  /** Otwarte zdjęcie; `null` zamyka galerię. */
  target: PhotoTarget | null;
  onTargetChange: (target: PhotoTarget | null) => void;
}

export function ChatGallery({ messages, target, onTargetChange }: ChatGalleryProps) {
  const open = target !== null;
  const photos = useMemo(
    () => (open ? galleryPhotos(conversationMedia(messages, Date.now()).photos) : []),
    [messages, open],
  );
  const index = galleryIndex(photos, target);
  return (
    <ImageLightbox
      // `-1`: nadawca właśnie usunął oglądane zdjęcie.
      open={index >= 0}
      onOpenChange={(next) => !next && onTargetChange(null)}
      photos={photos}
      index={Math.max(0, index)}
      onIndexChange={(next) => onTargetChange(photos[next] ?? null)}
    />
  );
}
