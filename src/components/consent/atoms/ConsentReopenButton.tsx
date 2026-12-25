// Ikona cookies: ponownie otwiera DOMYŚLNY widok banera zgód (kompaktową
// kartę), także po zapisanej decyzji - stały punkt powrotu do wyboru.
//
// Dwa warianty jednego atomu, żeby wygląd i zachowanie nie rozjechały się:
//  - `floating` - goście: kwadrat 44 px w prawym dolnym rogu (nad dolną
//    rezerwacją `--mbb-reserve`, gdy jakiś pasek ją publikuje). Widoczny tylko
//    po decyzji - przed nią w tym samym rogu stoi sama karta. Na czas
//    widoczności znaczy `<html data-consent-fab>`, a `BackToTop` przesuwa się
//    wtedy w lewo (styles.css), więc dwa pływające przyciski się nie nakładają.
//  - `dock` - zalogowani: kafelek w prawym końcu paska przestrzeni roboczej,
//    w geometrii zakładek doku (kafelek 24 px, promień 6 px, ikona 16 px).
//
// Ten sam warunek widoczności co baner: `privacy.cookie_banner && banner.enabled`.
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  CookieIcon,
  PRIVACY_DEFAULTS,
  type PrivacyConfig,
} from "@/components/consent/ConsentShell";
import { requestConsentBanner, useConsent } from "@/lib/ads/consent";
import { useCookieBannerConfig } from "@/lib/cookieBanner/config";
import { useSiteSetting } from "@/lib/useSiteSetting";
import { cn } from "@/lib/utils";

export const CONSENT_FAB_ATTR = "data-consent-fab";

export interface ConsentReopenButtonProps {
  readonly variant: "floating" | "dock";
  readonly className?: string;
}

export function ConsentReopenButton({ variant, className }: ConsentReopenButtonProps) {
  const { t } = useTranslation();
  const privacy = useSiteSetting<PrivacyConfig>("privacy", PRIVACY_DEFAULTS);
  const banner = useCookieBannerConfig();
  const { mounted, decided } = useConsent();
  const enabled = privacy.cookie_banner && banner.enabled;
  // Przed montażem (SSR, hydratacja) przycisku nie ma - stan zgody zna
  // wyłącznie przeglądarka, a pusty render nie daje rozjazdu hydratacji.
  const visible = enabled && mounted && (variant === "dock" || decided);

  useEffect(() => {
    if (variant !== "floating" || !visible) return;
    const html = document.documentElement;
    html.setAttribute(CONSENT_FAB_ATTR, "on");
    return () => html.removeAttribute(CONSENT_FAB_ATTR);
  }, [variant, visible]);

  if (!visible) return null;

  const label = t("consent.reopen");

  if (variant === "dock") {
    return (
      <button
        type="button"
        onClick={requestConsentBanner}
        aria-label={label}
        aria-haspopup="dialog"
        title={label}
        data-consent-reopen="dock"
        className={cn(
          "group flex items-center justify-center rounded-[6px] px-2 py-1",
          "text-muted-foreground/80 transition-colors hover:text-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        <span className="grid h-6 w-6 place-items-center rounded-[6px] transition-colors group-hover:bg-muted">
          <CookieIcon className="h-4 w-4" />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={requestConsentBanner}
      aria-label={label}
      aria-haspopup="dialog"
      title={label}
      data-consent-reopen="floating"
      style={{ bottom: "calc(var(--mbb-reserve, 0px) + 1.5rem)" }}
      className={cn(
        "no-print fixed right-6 z-40 flex h-11 w-11 items-center justify-center rounded-[6px]",
        "border border-border bg-card/95 text-muted-foreground shadow-lg backdrop-blur",
        "animate-in fade-in duration-300",
        "transition-colors hover:border-brand/60 hover:text-brand",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50",
        className,
      )}
    >
      <CookieIcon className="h-5 w-5" />
    </button>
  );
}
