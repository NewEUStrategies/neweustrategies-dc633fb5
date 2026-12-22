// Publikuje odległość elementu od góry dokumentu jako zmienną CSS na nim samym.
//
// Nad powłoką wiadomości stoją pasek „na czasie", alerty, baner podszycia
// i zakładki - każde z nich bywa albo nie, więc suma stałych w `calc()` zawsze
// się rozjeżdżała. Pomiar w ref callbacku leci przed malowaniem.
import { useCallback } from "react";

export function useTopOffsetVar(
  varName: string,
): (node: HTMLElement | null) => (() => void) | undefined {
  return useCallback(
    (node: HTMLElement | null) => {
      if (!node) return undefined;
      let last: number | null = null;
      const measure = () => {
        const top = Math.round(node.getBoundingClientRect().top + window.scrollY);
        if (top === last) return;
        last = top;
        node.style.setProperty(varName, `${top}px`);
      };
      measure();
      if (typeof ResizeObserver === "undefined") return undefined;
      // Po przewinięciu nagłówek zwęża się przez ~460 ms i przesuwa treść;
      // pomiar w tym czasie zmieniałby wysokość powłoki w każdej klatce.
      const measureAtTop = () => {
        if (window.scrollY <= 0) measure();
      };
      const observer = new ResizeObserver(measureAtTop);
      observer.observe(document.body);
      // Otwarcie wątku z przewiniętej listy chowa zakładki, a router dopiero
      // potem wraca na górę. Bez tego nasłuchu zostawałaby stara wysokość.
      window.addEventListener("scroll", measureAtTop, { passive: true });
      return () => {
        observer.disconnect();
        window.removeEventListener("scroll", measureAtTop);
      };
    },
    [varName],
  );
}
