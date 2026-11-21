// Ikona cookies: kiedy ją widać i co otwiera.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({
  mounted: true,
  decided: true,
  bannerOn: true,
  request: vi.fn(),
}));

vi.mock("@/lib/ads/consent", () => ({
  requestConsentBanner: h.request,
  useConsent: () => ({ mounted: h.mounted, decided: h.decided }),
}));
vi.mock("@/lib/useSiteSetting", () => ({
  useSiteSetting: <T,>(key: string, defaults: T): T =>
    key === "privacy" ? ({ ...defaults, cookie_banner: h.bannerOn } as T) : defaults,
}));

import i18n from "@/lib/i18n";
import {
  CONSENT_FAB_ATTR,
  ConsentReopenButton,
} from "@/components/consent/atoms/ConsentReopenButton";

beforeEach(async () => {
  h.mounted = true;
  h.decided = true;
  h.bannerOn = true;
  h.request.mockClear();
  await i18n.changeLanguage("pl");
});
afterEach(() => cleanup());

describe("ConsentReopenButton", () => {
  it("klik otwiera domyślny widok banera", () => {
    render(<ConsentReopenButton variant="floating" />);
    fireEvent.click(screen.getByRole("button", { name: "Ustawienia cookies" }));
    expect(h.request).toHaveBeenCalledTimes(1);
  });

  it("pływająca ikona znika przed decyzją (w rogu stoi wtedy sama karta)", () => {
    h.decided = false;
    render(<ConsentReopenButton variant="floating" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("w pasku doku ikona jest także przed decyzją", () => {
    h.decided = false;
    render(<ConsentReopenButton variant="dock" />);
    expect(screen.getByRole("button", { name: "Ustawienia cookies" })).toBeInTheDocument();
  });

  it("wyłączony baner = brak ikony w obu wariantach", () => {
    h.bannerOn = false;
    render(
      <>
        <ConsentReopenButton variant="floating" />
        <ConsentReopenButton variant="dock" />
      </>,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("pływająca ikona znaczy <html>, żeby „Wróć na górę” zrobiło jej miejsce", () => {
    const { unmount } = render(<ConsentReopenButton variant="floating" />);
    expect(document.documentElement.getAttribute(CONSENT_FAB_ATTR)).toBe("on");
    unmount();
    expect(document.documentElement.hasAttribute(CONSENT_FAB_ATTR)).toBe(false);
  });

  it("po angielsku etykieta brzmi „Cookie settings”", async () => {
    await i18n.changeLanguage("en");
    render(<ConsentReopenButton variant="dock" />);
    expect(screen.getByRole("button", { name: "Cookie settings" })).toBeInTheDocument();
  });
});
