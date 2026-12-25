import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronsUp } from "@/lib/lucide-shim";

interface Props {
  thresholdPx?: number;
}

/** Brak `matchMedia` (SSR) = warunek niespełniony. */
function mediaMatches(query: string): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(query).matches
  );
}

export function BackToTop({ thresholdPx = 400 }: Props) {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);

  useEffect(() => {
    // Na dotyku pisanie otwiera klawiaturę i zostaje wąski pas strony: przycisk
    // zasłaniałby w nim pole i listę osób po „@".
    const update = () =>
      setShow(
        window.scrollY > thresholdPx &&
          !(document.activeElement?.tagName === "TEXTAREA" && mediaMatches("(pointer: coarse)")),
      );
    update();
    const events = ["scroll", "focusin", "focusout"];
    for (const name of events) window.addEventListener(name, update, { passive: true });
    return () => {
      for (const name of events) window.removeEventListener(name, update);
    };
  }, [thresholdPx]);

  // Płynne przewijanie jest ANIMACJĄ przez całą wysokość dokumentu - dokładnie
  // tym, co `prefers-reduced-motion` ma wyłączyć. Dla części czytelników
  // (migrena przedsionkowa, choroba lokomocyjna, padaczka światłoczuła) taki
  // przejazd jest objawowy, a nie „mniej ładny". Bez zgłoszonej preferencji
  // zachowanie zostaje bez zmian.
  const onClick = () => {
    window.scrollTo({
      top: 0,
      behavior: mediaMatches("(prefers-reduced-motion: reduce)") ? "auto" : "smooth",
    });
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("footer.back_to_top")}
      data-back-to-top
      // Nad dolnym paskiem członka, tak jak `ConsentReopenButton` u gościa.
      style={{ bottom: "calc(var(--mbb-reserve, 0px) + var(--wd-panel-space, 0px) + 1.5rem)" }}
      className={[
        "no-print fixed right-6 z-40 h-11 w-11 rounded-[6px]",
        "bg-brand text-brand-foreground shadow-lg",
        "flex items-center justify-center",
        "transition-all duration-200",
        show ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2 pointer-events-none",
        "hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
      ].join(" ")}
    >
      <ChevronsUp className="w-5 h-5" aria-hidden="true" />
    </button>
  );
}
