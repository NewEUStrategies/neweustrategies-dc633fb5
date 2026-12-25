// Publiczny host popupów buildera - montowany raz w korzeniu aplikacji.
//
// PO CO GO TESTOWAĆ. To on decyduje, czy odwiedzający dostanie modal na środku
// ekranu. Pomyłki są tu widoczne dla KAŻDEGO odwiedzającego, a operator nie ma
// jak ich zauważyć w panelu:
//   * popup w panelu ADMINA albo na logowaniu (host nie może pokazywać się na
//     powierzchniach roboczych - to nie jest ruch, który da się konwertować);
//   * popup z PUSTYM dokumentem, czyli puste okno z samym przyciskiem zamknięcia;
//   * popup po ZAMKNIĘCIU, w tej samej wizycie - najszybszy sposób, żeby
//     odwiedzający wyszedł ze strony;
//   * PUŁAPKA A11Y: brak przycisku zamknięcia przy wyłączonym zamykaniu tłem -
//     na urządzeniu dotykowym (bez klawisza Escape) popupu nie da się zamknąć.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { grantStoredConsent } from "@/test/consentStorage";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

interface FakePopup {
  id: string;
  name: string;
  status: "active";
  builder_data: unknown;
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

const env = vi.hoisted(() => ({
  popups: [] as unknown[],
  session: null as unknown,
  pathname: "/",
  width: 1280,
  empty: ((_doc: unknown) => false) as (doc: unknown) => boolean,
  beacons: [] as Array<{ kind: string; id: string }>,
  slotGranted: true,
  released: 0,
  cancelled: [] as string[],
}));

vi.mock("@/lib/builder/popups", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/builder/popups")>();
  return {
    ...actual,
    useActivePopups: (enabled: boolean) => ({ data: enabled ? env.popups : undefined }),
  };
});
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: env.session }) }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useLocation: () => ({ pathname: env.pathname }),
}));
// Renderer dokumentu buildera ma własne testy - tu liczy się, CZY został użyty.
vi.mock("@/components/builder/organisms/BuilderRenderer", () => ({
  BuilderRenderer: ({ lang, deviceFromWindow }: { lang: string; deviceFromWindow?: boolean }) => (
    <div data-testid="dokument" data-device-from={deviceFromWindow ? "okno" : "kontener"}>
      <a href="https://example.test/oferta">przejdz-do-oferty</a>
      <span>{lang}</span>
    </div>
  ),
}));
vi.mock("@/lib/analytics/events", () => ({
  beaconPopupEvent: (kind: string, id: string) => {
    env.beacons.push({ kind, id });
  },
}));
vi.mock("@/lib/builder/types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/builder/types")>()),
  isEmptyDocument: (doc: unknown) => env.empty(doc),
}));
vi.mock("@/lib/overlayCoordinator", () => ({
  requestOverlaySlot: async () =>
    env.slotGranted
      ? () => {
          env.released += 1;
        }
      : () => {},
  cancelOverlayRequest: (key: string) => {
    env.cancelled.push(key);
  },
}));
vi.mock("@/lib/a11y/useFocusTrap", () => ({ useFocusTrap: () => {} }));

import i18n from "@/lib/i18n";
import { PopupHost } from "@/components/popups/PopupHost";
import { __resetPopupFrequencyMemory, defaultPopupSettings } from "@/lib/builder/popups";

function popup(settings: Record<string, unknown> = {}, id = "popup-1"): FakePopup {
  return {
    id,
    name: "Powitalny",
    status: "active",
    builder_data: { sections: [{ id: "s1" }] },
    settings: { ...defaultPopupSettings(), trigger: "immediate", ...settings },
    created_at: "2026-08-01T00:00:00.000Z",
    updated_at: "2026-08-01T00:00:00.000Z",
  };
}

/** Montuje hosta i przepuszcza wyzwalacz natychmiastowy (400 ms). */
async function mountAndFire(popups: unknown[] = [popup()]) {
  env.popups = popups;
  const utils = render(<PopupHost />);
  await act(async () => {
    vi.advanceTimersByTime(500);
  });
  return utils;
}

beforeEach(() => {
  __resetPopupFrequencyMemory();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  env.popups = [];
  env.session = null;
  env.pathname = "/";
  env.width = 1280;
  env.empty = () => false;
  env.beacons = [];
  env.slotGranted = true;
  env.released = 0;
  env.cancelled = [];
  window.localStorage.clear();
  Object.defineProperty(window, "innerWidth", { value: env.width, configurable: true });
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  window.localStorage.clear();
});

// ---------------------------------------------------------------------------
describe("kiedy host MILCZY", () => {
  it("bez żadnego popupu nie renderuje niczego", async () => {
    const { container } = await mountAndFire([]);

    expect(container.innerHTML).toBe("");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("na powierzchni ADMINA nie pokazuje popupu", async () => {
    // Panel to nie ruch, który da się konwertować - modal tylko przeszkadza.
    env.pathname = "/admin/posts";

    const { container } = await mountAndFire();

    expect(container.innerHTML).toBe("");
    // ...i nie zgłasza WYŚWIETLENIA. Popup pominięty warunkiem, ale zliczony
    // jako pokaz, rozcieńcza konwersję w panelu pokazami, których nikt nie widział.
    expect(env.beacons).toEqual([]);
  });

  it("na LOGOWANIU też nie pokazuje popupu", async () => {
    env.pathname = "/login";

    const { container } = await mountAndFire();

    expect(container.innerHTML).toBe("");
    // ...i nie zgłasza WYŚWIETLENIA. Popup pominięty warunkiem, ale zliczony
    // jako pokaz, rozcieńcza konwersję w panelu pokazami, których nikt nie widział.
    expect(env.beacons).toEqual([]);
  });

  it("popup z PUSTYM dokumentem jest pomijany, nie renderowany jako puste okno", async () => {
    // Panel pokazuje to jako stan „utwórz pierwszą sekcję"; odwiedzający nie może
    // dostać okna z samym przyciskiem zamknięcia.
    env.empty = () => true;

    const { container } = await mountAndFire();

    expect(container.innerHTML).toBe("");
    // ...i nie zgłasza WYŚWIETLENIA. Popup pominięty warunkiem, ale zliczony
    // jako pokaz, rozcieńcza konwersję w panelu pokazami, których nikt nie widział.
    expect(env.beacons).toEqual([]);
  });

  it("popup ZAMKNIĘTY w tej wizycie nie wraca po nawigacji", async () => {
    // Najszybszy sposób, żeby odwiedzający wyszedł ze strony.
    await mountAndFire();
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Zamknij"));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("popup wyciszony CZĘSTOTLIWOŚCIĄ nie pokazuje się ponownie", async () => {
    window.localStorage.setItem("cms_popup_last:popup-1", String(Date.now()));

    const { container } = await mountAndFire([popup({ frequencyDays: 7 })]);

    expect(container.innerHTML).toBe("");
    // ...i nie zgłasza WYŚWIETLENIA. Popup pominięty warunkiem, ale zliczony
    // jako pokaz, rozcieńcza konwersję w panelu pokazami, których nikt nie widział.
    expect(env.beacons).toEqual([]);
  });

  it("częstotliwość 0 dni znaczy „pokazuj zawsze”, także po zamknięciu", async () => {
    window.localStorage.setItem("cms_popup_last:popup-1", String(Date.now()));

    await mountAndFire([popup({ frequencyDays: 0 })]);

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(env.beacons).toEqual([{ kind: "view", id: "popup-1" }]);
  });
});

// ---------------------------------------------------------------------------
describe("targetowanie", () => {
  it("popup dla GOŚCI nie pokazuje się zalogowanemu", async () => {
    env.session = { user: { id: "u1" } };

    const { container } = await mountAndFire([popup({ audience: "guest" })]);

    expect(container.innerHTML).toBe("");
    // ...i nie zgłasza WYŚWIETLENIA. Popup pominięty warunkiem, ale zliczony
    // jako pokaz, rozcieńcza konwersję w panelu pokazami, których nikt nie widział.
    expect(env.beacons).toEqual([]);
  });

  it("popup dla ZALOGOWANYCH nie pokazuje się gościowi", async () => {
    env.session = null;

    const { container } = await mountAndFire([popup({ audience: "user" })]);

    expect(container.innerHTML).toBe("");
    // ...i nie zgłasza WYŚWIETLENIA. Popup pominięty warunkiem, ale zliczony
    // jako pokaz, rozcieńcza konwersję w panelu pokazami, których nikt nie widział.
    expect(env.beacons).toEqual([]);
  });

  it("popup wyłączony na TYM urządzeniu jest pomijany", async () => {
    Object.defineProperty(window, "innerWidth", { value: 500, configurable: true });

    const { container } = await mountAndFire([
      popup({ devices: { desktop: true, tablet: true, mobile: false } }),
    ]);

    expect(container.innerHTML).toBe("");
    // ...i nie zgłasza WYŚWIETLENIA. Popup pominięty warunkiem, ale zliczony
    // jako pokaz, rozcieńcza konwersję w panelu pokazami, których nikt nie widział.
    expect(env.beacons).toEqual([]);
  });

  it("popup ograniczony do innej ŚCIEŻKI jest pomijany", async () => {
    env.pathname = "/blog/wpis";

    const { container } = await mountAndFire([popup({ includePaths: ["/pricing"] })]);

    expect(container.innerHTML).toBe("");
    // ...i nie zgłasza WYŚWIETLENIA. Popup pominięty warunkiem, ale zliczony
    // jako pokaz, rozcieńcza konwersję w panelu pokazami, których nikt nie widział.
    expect(env.beacons).toEqual([]);
  });

  it("ścieżka WYKLUCZONA wygrywa nad dozwoloną", async () => {
    env.pathname = "/checkout/krok-1";

    const { container } = await mountAndFire([
      popup({ includePaths: ["/"], excludePaths: ["/checkout/*"] }),
    ]);

    expect(container.innerHTML).toBe("");
    // ...i nie zgłasza WYŚWIETLENIA. Popup pominięty warunkiem, ale zliczony
    // jako pokaz, rozcieńcza konwersję w panelu pokazami, których nikt nie widział.
    expect(env.beacons).toEqual([]);
  });

  it("PIERWSZY pasujący popup wygrywa - dwa modale naraz to pułapka", async () => {
    await mountAndFire([
      popup({ audience: "user" }, "tylko-dla-zalogowanych"),
      popup({}, "dla-wszystkich"),
    ]);

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toBe("Powitalny");
  });
});

// ---------------------------------------------------------------------------
describe("wyzwalacze", () => {
  it("NATYCHMIASTOWY czeka chwilę, a nie wyskakuje w pierwszej klatce", async () => {
    // Modal w tej samej klatce co treść czyta się jako awaria strony.
    env.popups = [popup({ trigger: "immediate" })];
    render(<PopupHost />);

    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("OPÓŹNIONY czeka zadaną liczbę sekund", async () => {
    env.popups = [popup({ trigger: "delay", delaySeconds: 5 })];
    render(<PopupHost />);

    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("opóźnienie 0 s nie znaczy „natychmiast” - minimum to jedna sekunda", async () => {
    env.popups = [popup({ trigger: "delay", delaySeconds: 0 })];
    render(<PopupHost />);

    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("PRZEWINIĘCIE otwiera popup po przekroczeniu progu", async () => {
    env.popups = [popup({ trigger: "scroll", scrollPercent: 50 })];
    render(<PopupHost />);
    Object.defineProperty(document.documentElement, "scrollHeight", {
      value: 2000,
      configurable: true,
    });
    Object.defineProperty(document.documentElement, "clientHeight", {
      value: 1000,
      configurable: true,
    });

    Object.defineProperty(window, "scrollY", { value: 100, configurable: true });
    await act(async () => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    Object.defineProperty(window, "scrollY", { value: 900, configurable: true });
    await act(async () => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("strona BEZ pasków przewijania nie otwiera popupu przewinięciem", async () => {
    // Dzielenie przez zero dałoby „nieskończony procent" i modal na wejściu.
    env.popups = [popup({ trigger: "scroll", scrollPercent: 50 })];
    render(<PopupHost />);
    Object.defineProperty(document.documentElement, "scrollHeight", {
      value: 800,
      configurable: true,
    });
    Object.defineProperty(document.documentElement, "clientHeight", {
      value: 800,
      configurable: true,
    });

    await act(async () => {
      window.dispatchEvent(new Event("scroll"));
    });

    expect(screen.queryByRole("dialog")).toBeNull();
    // Dzielenie przez zero nie może też ZGŁOSIĆ pokazu, którego nie było.
    expect(env.beacons).toEqual([]);
  });

  it("EXIT-INTENT otwiera popup przy wyjściu kursora GÓRĄ okna", async () => {
    env.popups = [popup({ trigger: "exit-intent" })];
    render(<PopupHost />);

    await act(async () => {
      document.dispatchEvent(Object.assign(new MouseEvent("mouseleave"), { clientY: 300 }));
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      document.dispatchEvent(Object.assign(new MouseEvent("mouseleave"), { clientY: 0 }));
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("odmontowanie ANULUJE prośbę o miejsce na nakładkę", async () => {
    // Bez anulowania nakładka zostaje zarezerwowana i banner zgód nigdy się nie
    // pokaże.
    env.popups = [popup({ trigger: "delay", delaySeconds: 10 })];
    const { unmount } = render(<PopupHost />);

    unmount();

    expect(env.cancelled).toContain("builder-popup:popup-1");
    // Anulowanie to nie to samo co zwolnienie: miejsca nigdy nie dostaliśmy,
    // więc `release` nie ma prawa się wykonać.
    expect(env.released).toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe("okno popupu", () => {
  it("jest MODALEM z nazwą dostępną", async () => {
    await mountAndFire();

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label")).toBe("Powitalny");
  });

  it("urządzenie bierze z okna, a nie ze swojej szerokości", async () => {
    await mountAndFire();
    expect(screen.getByTestId("dokument")).toHaveAttribute("data-device-from", "okno");
  });

  it("renderuje dokument buildera w języku strony", async () => {
    await mountAndFire();

    expect(screen.getByTestId("dokument")).toBeTruthy();
    expect(screen.getByTestId("dokument").textContent).toContain("pl");
  });

  it("szerokość i zaokrąglenie idą za ustawieniami", async () => {
    await mountAndFire([popup({ width: "sm", borderRadiusPx: 24 })]);

    const panel = screen.getByTestId("dokument").parentElement as HTMLElement;
    expect(panel.style.maxWidth).toBe("420px");
    expect(panel.style.borderRadius).toBe("24px");
  });

  it("pozycja zmienia wyrównanie okna", async () => {
    await mountAndFire([popup({ position: "top" })]);
    expect(screen.getByRole("dialog").className).toContain("items-start");
    cleanup();

    await mountAndFire([popup({ position: "bottom" }, "popup-2")]);
    expect(screen.getByRole("dialog").className).toContain("items-end");
  });

  it("kolor przysłony pochodzi z ustawień", async () => {
    await mountAndFire([popup({ overlayColor: "rgba(1, 2, 3, 0.5)" })]);

    const dialog = screen.getByRole("dialog");
    expect(dialog.style.backgroundColor).toBe("rgba(1, 2, 3, 0.5)");
    // Przysłona jest na nadrzędnym elemencie, nie na panelu z treścią - inaczej
    // przyciemniłaby sam dokument.
    expect(
      (screen.getByTestId("dokument").parentElement as HTMLElement).style.backgroundColor,
    ).toBe("");
  });
});

// ---------------------------------------------------------------------------
describe("zamykanie", () => {
  it("ESCAPE zamyka popup", async () => {
    await mountAndFire();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });

    expect(screen.queryByRole("dialog")).toBeNull();
    // Zamknięcie klawiszem musi ZWOLNIĆ miejsce na nakładkę tak samo jak klik.
    expect(env.released).toBe(1);
  });

  it("inny klawisz NIE zamyka popupu", async () => {
    await mountAndFire();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    });

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(env.released).toBe(0);
  });

  it("kliknięcie TŁA zamyka, gdy ustawienia na to pozwalają", async () => {
    await mountAndFire([popup({ closeOnOverlay: true })]);

    fireEvent.click(screen.getByRole("dialog"));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(env.released).toBe(1);
  });

  it("kliknięcie w PANEL nie zamyka popupu", async () => {
    // Bez zatrzymania propagacji każde kliknięcie treści zamykałoby okno.
    await mountAndFire([popup({ closeOnOverlay: true })]);

    fireEvent.click(screen.getByTestId("dokument").parentElement!);

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(env.released).toBe(0);
  });

  it("z wyłączonym zamykaniem tłem klik w tło NIE zamyka", async () => {
    await mountAndFire([popup({ closeOnOverlay: false, showCloseButton: true })]);

    fireEvent.click(screen.getByRole("dialog"));

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(env.released).toBe(0);
  });

  it("PUŁAPKA A11Y: bez zamykania tłem przycisk zamknięcia jest WYMUSZANY", async () => {
    // Na urządzeniu dotykowym nie ma klawisza Escape - popup bez żadnego wyjścia
    // blokuje stronę na dobre.
    await mountAndFire([popup({ closeOnOverlay: false, showCloseButton: false })]);

    const btn = screen.getByLabelText("Zamknij");
    expect(btn.tagName).toBe("BUTTON");
    // Wymuszony przycisk musi DZIAŁAĆ, nie tylko istnieć.
    fireEvent.click(btn);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("przy zamykaniu tłem przycisk można ukryć", async () => {
    await mountAndFire([popup({ closeOnOverlay: true, showCloseButton: false })]);

    expect(screen.queryByLabelText("Zamknij")).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("zamknięcie ZWALNIA miejsce na nakładkę - inaczej banner zgód nie wróci", async () => {
    await mountAndFire();

    fireEvent.click(screen.getByLabelText("Zamknij"));

    expect(env.released).toBe(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
describe("telemetria wzrostu", () => {
  it("otwarcie zgłasza WYŚWIETLENIE tego popupu", async () => {
    await mountAndFire();

    expect(env.beacons).toEqual([{ kind: "view", id: "popup-1" }]);
    // Jedno pokazanie to JEDEN pokaz, nawet gdy host się przerenderuje.
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(env.beacons.filter((b) => b.kind === "view")).toHaveLength(1);
  });

  it("klik w link w treści zgłasza KONWERSJĘ", async () => {
    await mountAndFire();

    fireEvent.click(screen.getByText("przejdz-do-oferty"));

    expect(env.beacons).toContainEqual({ kind: "conversion", id: "popup-1" });
    // Konwersja nie zamyka okna - odwiedzający sam decyduje.
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("klik w ZAMKNIĘCIE nie jest konwersją", async () => {
    // Inaczej każdy popup miałby 100% konwersji i wskaźnik nic nie znaczyłby.
    await mountAndFire();

    fireEvent.click(screen.getByLabelText("Zamknij"));

    expect(env.beacons.filter((b) => b.kind === "conversion")).toHaveLength(0);
    // Samo wyświetlenie zostaje zgłoszone - inaczej mianownik wskaźnika byłby zerem.
    expect(env.beacons.filter((b) => b.kind === "view")).toHaveLength(1);
  });

  it("konwersja liczy się RAZ na pokazanie, nie na każdy klik", async () => {
    await mountAndFire();

    fireEvent.click(screen.getByText("przejdz-do-oferty"));
    fireEvent.click(screen.getByText("przejdz-do-oferty"));

    expect(env.beacons.filter((b) => b.kind === "conversion")).toHaveLength(1);
    expect(env.beacons.map((b) => b.kind)).toEqual(["view", "conversion"]);
  });

  it("klik w tło (poza panelem) nie jest konwersją", async () => {
    await mountAndFire([popup({ closeOnOverlay: false })]);

    fireEvent.click(screen.getByRole("dialog"));

    expect(env.beacons.filter((b) => b.kind === "conversion")).toHaveLength(0);
    expect(env.beacons.filter((b) => b.kind === "view")).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
describe("język", () => {
  it("dokument dostaje język strony", async () => {
    await mountAndFire();

    await waitFor(() => expect(screen.getByTestId("dokument").textContent).toContain("pl"));
    expect(screen.getByTestId("dokument").textContent).not.toContain("en");
  });

  it("etykieta zamknięcia jest tłumaczona", async () => {
    await mountAndFire();

    expect(screen.getByLabelText("Zamknij")).toBeTruthy();
    expect(screen.queryByLabelText("Close")).toBeNull();
  });

  it("po przełączeniu na ANGIELSKI zmienia się i etykieta, i język dokumentu", async () => {
    await i18n.changeLanguage("en");
    try {
      await mountAndFire();

      expect(screen.getByLabelText("Close")).toBeTruthy();
      expect(screen.queryByLabelText("Zamknij")).toBeNull();
      expect(screen.getByTestId("dokument").textContent).toContain("en");
    } finally {
      await i18n.changeLanguage("pl");
    }
  });
});

describe("PopupHost: modal lifecycle regressions", () => {
  it("locks background scrolling and restores it on close", async () => {
    const previous = document.body.style.overflow;
    await mountAndFire();
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.body.style.overflow).toBe(previous);
  });
  it("releases an already granted slot when unmounted", async () => {
    const view = await mountAndFire();
    expect(env.released).toBe(0);
    view.unmount();
    expect(env.released).toBe(1);
  });
  it("closes an open popup when navigation leaves the page", async () => {
    const view = await mountAndFire();
    env.pathname = "/login";
    view.rerender(<PopupHost />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(env.released).toBe(1);
  });

  describe("zapis limitu a zgoda marketingowa (decyzja właściciela 2026-11-24)", () => {
    // Zamknięcie przez odwiedzającego to zapis jego wyboru (zawsze); zmiana
    // trasy przy otwartym popupie to zakończenie BEZ jego działania - na
    // urządzeniu tylko przy zgodzie marketingowej, bez niej w pamięci karty.
    it("ESCAPE zapisuje wybór (`cms_popup_last`) także bez zgody", async () => {
      await mountAndFire();
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      });
      expect(window.localStorage.getItem("cms_popup_last:popup-1")).not.toBeNull();
      expect(window.localStorage.getItem("cms_popup_shown:popup-1")).toBeNull();
    });

    it("zmiana trasy bez zgody NIE zapisuje niczego na urządzeniu", async () => {
      const view = await mountAndFire();
      env.pathname = "/login";
      view.rerender(<PopupHost />);
      expect(window.localStorage.getItem("cms_popup_last:popup-1")).toBeNull();
      expect(window.localStorage.getItem("cms_popup_shown:popup-1")).toBeNull();
    });

    it("zmiana trasy przy zgodzie marketingowej zapisuje osobny klucz automatyczny", async () => {
      grantStoredConsent({ marketing: true });
      const view = await mountAndFire();
      env.pathname = "/login";
      view.rerender(<PopupHost />);
      expect(window.localStorage.getItem("cms_popup_shown:popup-1")).not.toBeNull();
      expect(window.localStorage.getItem("cms_popup_last:popup-1")).toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// KOTWICA OPÓŹNIENIA (P3.8). Korzeń montuje host dopiero przy pierwszej
// interakcji albo w punkcie ciszy, więc PIERWSZE uzbrojenie wyzwalacza
// w dokumencie liczy `delay` od startu nawigacji (`performance.now()` - fałszywy
// zegar startuje od zera), z podłogą 400 ms od uzbrojenia. Flaga kotwicy żyje
// w module, więc każdy przypadek bierze świeży moduł hosta.
// ---------------------------------------------------------------------------
describe("opóźnienie liczone od startu nawigacji (P3.8)", () => {
  async function freshHost() {
    vi.resetModules();
    return (await import("@/components/popups/PopupHost")).PopupHost;
  }

  it("pierwsze uzbrojenie: `delay` liczy się od startu nawigacji, nie od montażu", async () => {
    const Host = await freshHost();
    vi.advanceTimersByTime(3_000);
    env.popups = [popup({ trigger: "delay", delaySeconds: 5 })];
    render(<Host />);

    await act(async () => {
      vi.advanceTimersByTime(1_500);
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("dokument prerenderowany: `delay` liczy się od aktywacji, nie od startu prerenderu", async () => {
    const Host = await freshHost();
    vi.advanceTimersByTime(3_000);
    // Aktywacja 2,5 s po starcie dokumentu (tyle trwał prerender w tle).
    const entries = vi
      .spyOn(performance, "getEntriesByType")
      .mockReturnValue([
        { entryType: "navigation", activationStart: 2_500 } as unknown as PerformanceEntry,
      ]);
    try {
      env.popups = [popup({ trigger: "delay", delaySeconds: 5 })];
      render(<Host />);

      // Od startu dokumentu zostałyby 2 s; od aktywacji zostaje 4,5 s.
      await act(async () => {
        vi.advanceTimersByTime(3_000);
      });
      expect(screen.queryByRole("dialog")).toBeNull();

      await act(async () => {
        vi.advanceTimersByTime(2_000);
      });
      expect(screen.getByRole("dialog")).toBeTruthy();
    } finally {
      entries.mockRestore();
    }
  });

  it("popup `immediate` montowany długo po starcie i tak czeka ~400 ms od uzbrojenia", async () => {
    const Host = await freshHost();
    vi.advanceTimersByTime(20_000);
    env.popups = [popup({ trigger: "immediate" })];
    render(<Host />);

    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("kolejne uzbrojenie w dokumencie (inny popup po nawigacji SPA) liczy pełne opóźnienie", async () => {
    const Host = await freshHost();
    vi.advanceTimersByTime(3_000);
    env.popups = [
      popup({ trigger: "delay", delaySeconds: 5, includePaths: ["/"] }, "glowna"),
      popup({ trigger: "delay", delaySeconds: 5, includePaths: ["/inna-strona"] }, "inna"),
    ];
    const view = render(<Host />);
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });

    env.pathname = "/inna-strona";
    view.rerender(<Host />);
    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });
    // Kotwica dotyczyła pierwszego uzbrojenia (popup strony głównej za ~1 s);
    // popup tej ścieżki uzbraja się od nowa - pełne 5 s od nawigacji.
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(2_500);
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(env.beacons).toEqual([{ kind: "view", id: "inna" }]);
  });
});
