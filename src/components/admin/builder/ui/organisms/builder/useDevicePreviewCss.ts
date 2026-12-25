import { useLayoutEffect } from "react";
import type { Device } from "@/lib/builder/types";
import { adaptStyleSheets } from "./devicePreviewCss";

/**
 * W podglądzie telefonu i tabletu dostosowuje arkusze strony do szerokości ramki.
 * Pilnuje też arkuszy, które dochodzą później: stylów widgetów po każdej zmianie
 * opcji i części aplikacji doczytywanych w trakcie pracy.
 */
export function useDevicePreviewCss(device: Device): void {
  const active = device !== "desktop";
  useLayoutEffect(() => {
    if (!active) return;
    const adapt = () => adaptStyleSheets();
    adapt();
    const observer = new MutationObserver(adapt);
    // `characterData`: React podmienia treść `<style>{css}</style>` w miejscu.
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    // `<link>` ma arkusz dopiero po wczytaniu pliku; `load` nie bąbelkuje.
    document.addEventListener("load", adapt, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("load", adapt, true);
    };
  }, [active]);
}
