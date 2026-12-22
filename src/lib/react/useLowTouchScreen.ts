// Telefon trzymany poziomo: ekran dotykowy niższy niż `maxHeight`.
//
// Próg szerokości odsiewa telefon pionowo z otwartą klawiaturą - też jest niski,
// ale jego układ ma przy fokusie w polu zostać na miejscu.
import { useCallback, useSyncExternalStore } from "react";

/** Cały ekran telefonu w poziomie. */
export const LANDSCAPE_PHONE = 500;
/** To samo z otwartą klawiaturą - żaden telefon nie jest tak niski bez niej. */
export const LANDSCAPE_KEYBOARD = 300;

export function useLowTouchScreen(maxHeight: number): boolean {
  const query = `(min-width: 500px) and (max-height: ${maxHeight}px) and (pointer: coarse)`;
  return useSyncExternalStore(
    useCallback(
      (notify) => {
        const media = window.matchMedia?.(query);
        media?.addEventListener("change", notify);
        return () => media?.removeEventListener("change", notify);
      },
      [query],
    ),
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  );
}
