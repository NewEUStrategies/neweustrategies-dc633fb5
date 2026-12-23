// Kilka dokumentów na jednej stronie: wpis doczytany po przewinięciu albo dwa
// widgety z edytorem bloków. Każdy liczy przypisy od 1 i kotwice z treści
// nagłówków, więc bez rozróżnienia klik w drugim prowadził do pierwszego.
//
// Dokument doczytany dostaje PRZEDROSTEK identyfikatorów. Pierwszy zostaje bez
// niego, bo jego kotwice są w zapisanych i udostępnionych linkach. Skoki
// wewnątrz dokumentu szukają celu najpierw w nim samym.
import { createContext, useContext, useEffect, type RefObject } from "react";
import { scrollToAnchor } from "@/lib/footnotes/navigation";

const AnchorScope = createContext("");

export const AnchorScopeProvider = AnchorScope.Provider;

/** Przedrostek identyfikatorów bieżącego dokumentu; pusty dla głównej treści strony. */
export const useAnchorScope = (): string => useContext(AnchorScope);

/** Przedrostek dokumentu doczytanego - stały dla wpisu, zawsze poprawny jako `id`. */
export const postAnchorScope = (postId: string): string =>
  `wpis-${postId.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-`;

const byId = (root: Element, id: string): Element | null =>
  root.querySelector(`[id="${CSS.escape(id)}"],[data-anchor="${CSS.escape(id)}"]`);

function hashOf(link: Element): string {
  const raw = link.getAttribute("href")?.slice(1) ?? "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Klik w `#kotwicę` trafia w cel WEWNĄTRZ `rootRef`. Gdy zwykły skok i tak by
 * tam doszedł, nic nie robi. W pozostałych przypadkach przewija bez zmiany
 * adresu: ta sama kotwica w adresie strony wskazywałaby inny dokument.
 */
export function useScopedAnchorClicks(rootRef: RefObject<Element | null>, scope: string): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onClick = (e: Event) => {
      if (e.defaultPrevented || !(e instanceof MouseEvent) || !(e.target instanceof Element))
        return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target.closest("a[href^='#']");
      const id = link ? hashOf(link) : "";
      if (!id) return;
      // Kotwica wpisana przez autora w treści nie zna przedrostka.
      const target = byId(root, id) ?? (scope ? byId(root, scope + id) : null);
      if (!target || (!scope && document.getElementById(id) === target)) return;
      e.preventDefault();
      scrollToAnchor(target);
    };
    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, [rootRef, scope]);
}
