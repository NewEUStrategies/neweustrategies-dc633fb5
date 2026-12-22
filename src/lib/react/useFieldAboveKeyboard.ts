// Pole, w którym się pisze, zostaje nad paskiem doku po otwarciu klawiatury.
//
// Klawiatura zmniejsza okno dopiero po fokusie, a pole zasłonięte przyklejonym
// paskiem jest dla przeglądarki widoczne, więc sama go nie przewija. Potrzebny
// odstęp podaje `scroll-margin` pola. Zamknięcie klawiatury cofa przewinięcie;
// inaczej pod rozmową zostawałaby pusta przerwa.
import { useEffect, type RefObject } from "react";
import { isCoarsePointer } from "@/lib/react/isCoarsePointer";

export function useFieldAboveKeyboard(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    let height = window.innerHeight;
    let before: { height: number; y: number } | null = null;
    const onResize = () => {
      const previous = height;
      height = window.innerHeight;
      const field = ref.current;
      if (!field) return;
      if (height > previous) {
        // 100 px zapasu na pasek adresu, który mógł się tymczasem rozwinąć.
        if (!before || before.height - height > 100) return;
        const { top, bottom } = field.getBoundingClientRect();
        // Kto odszedł przewijaniem od rozmowy, zostaje tam, gdzie jest.
        if (bottom > 0 && top < height) {
          window.scrollTo({ top: before.y, behavior: "instant" });
        }
        before = null;
        return;
      }
      if (height === previous || field !== document.activeElement || !isCoarsePointer()) return;
      before ??= { height: previous, y: window.scrollY };
      field.scrollIntoView({ block: "nearest", behavior: "instant" });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [ref]);
}
