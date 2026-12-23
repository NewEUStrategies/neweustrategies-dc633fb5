/**
 * `ref` obrazu z obsługą `onError`. Obraz z HTML-a serwera potrafi się nie wczytać, zanim
 * React podepnie obsługę zdarzeń - błąd przepadał i zostawała ikona przeglądarki zamiast
 * zaślepki. Powtarza to zdarzenie. `decode()` odróżnia błąd od pliku SVG bez wymiarów,
 * który też ma `naturalWidth` 0.
 */
export function replayImageError(img: HTMLImageElement | null): void {
  if (!img?.complete || img.naturalWidth || !img.currentSrc) return;
  img.decode().catch(() => img.dispatchEvent(new Event("error")));
}
