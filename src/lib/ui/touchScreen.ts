// Czat na ekranie dotykowym: pola trafienia i układ telefonu trzymanego poziomo.
// Razem, bo używają ich te same okna - osobno każde wychodziło jako własna paczka.
import { useCallback, useSyncExternalStore } from "react";

// Pole dotyku 44 px dla drobnych kontrolek. Powiększa je niewidoczny
// pseudoelement, więc rysunek i układ zostają takie same; bez dotyku ma zero px.

/** Ikona, od której sąsiedzi stoją dalej niż 14 px. */
export const TOUCH_BOX = "relative after:absolute pointer-coarse:after:-inset-3.5";

/** Kontrolka w rzędzie: rośnie tylko w pionie, żeby nie wejść na tę obok. */
export const TOUCH_ROW =
  "relative after:absolute after:inset-x-0 pointer-coarse:after:-inset-y-3.5";

/** Zakładka 26 px tuż pod polem tekstowym: 6 px w górę, 12 px w dół. */
export const TOUCH_TAB =
  "relative after:absolute after:inset-x-0 pointer-coarse:after:-top-1.5 pointer-coarse:after:-bottom-3";

/** Cały ekran telefonu w poziomie. */
export const LANDSCAPE_PHONE = 500;
/** To samo z otwartą klawiaturą - żaden telefon nie jest tak niski bez niej. */
export const LANDSCAPE_KEYBOARD = 300;

/**
 * Telefon trzymany poziomo: ekran dotykowy niższy niż `maxHeight`. Próg szerokości
 * odsiewa telefon pionowo z otwartą klawiaturą - też jest niski, ale jego układ
 * ma przy fokusie w polu zostać na miejscu.
 */
export function useLowTouchScreen(maxHeight: number): boolean {
  return useMedia(`(min-width: 500px) and (max-height: ${maxHeight}px) and (pointer: coarse)`);
}

/** Telefon szerokości 320 px: przyciski nagłówka zostawiają nazwisku trzy litery. */
export function useNarrowPhone(): boolean {
  return useMedia("(max-width: 359px)");
}

function useMedia(query: string): boolean {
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
