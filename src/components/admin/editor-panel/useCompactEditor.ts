// Poniżej progu `lg` (1024 px) na panel i kanwę obok siebie nie ma miejsca:
// panel zostaje paskiem ikon, a jego treść otwiera się jako wysuwany arkusz.
//
// Zawartość `/admin` montuje się dopiero po hydratacji, więc odczyt
// `matchMedia` w pierwszym renderze nie rozjeżdża się z HTML-em serwera.
import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 1023px)";

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function useCompactEditor(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
