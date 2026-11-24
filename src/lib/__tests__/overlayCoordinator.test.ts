import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import {
  requestOverlaySlot,
  cancelOverlayRequest,
  setConsentOverlayVisible,
  setMarketingConsent,
  reportConsentSurface,
  __resetOverlayCoordinator,
} from "@/lib/overlayCoordinator";

describe("overlayCoordinator", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Pin a realistic non-zero base time so the persisted budget's "last shown"
    // timestamp behaves as it would in production (Date.now() is never 0 there).
    vi.setSystemTime(new Date("2026-07-11T10:00:00Z"));
    __resetOverlayCoordinator();
  });
  afterEach(() => {
    __resetOverlayCoordinator();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("keeps SSR usable without browser storage", async () => {
    vi.stubGlobal("window", undefined);
    // Baner zgód jest tu poza obrazkiem - test pyta o brak `window`, nie
    // o bramę zgód, więc stan baneru zgłaszamy ręcznie.
    setMarketingConsent(true);
    const release = await requestOverlaySlot("ssr", { marketing: true });
    expect(release).toBeTypeOf("function");
    release();
    __resetOverlayCoordinator();
  });
  it.each([
    { day: 7, count: "bad", lastTs: "bad" },
    { day: "2026-07-10", count: 3, lastTs: 0 },
  ])("recovers from stale or malformed persisted budgets: %j", async (budget) => {
    window.localStorage.setItem("overlay:budget:v1", JSON.stringify(budget));
    setMarketingConsent(true);
    await requestOverlaySlot("new-day", { marketing: true });
    expect(JSON.parse(window.localStorage.getItem("overlay:budget:v1")!)).toMatchObject({
      day: "2026-07-11",
      count: 1,
    });
  });
  it("suppresses the fourth marketing interruption even after the minimum gap", async () => {
    window.localStorage.setItem(
      "overlay:budget:v1",
      JSON.stringify({ day: "2026-07-11", count: 3, lastTs: 0 }),
    );
    // Zgoda zgłoszona i udzielona: jedynym powodem wstrzymania ma być budżet.
    setMarketingConsent(true);
    const opened = vi.fn();
    void requestOverlaySlot("fourth", { marketing: true }).then(opened);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(opened).not.toHaveBeenCalled();
    cancelOverlayRequest("fourth");
  });
  it("preserves FIFO at equal priority and ignores a stale double release", async () => {
    setConsentOverlayVisible(true);
    const first = requestOverlaySlot("first", { priority: 10 });
    const second = vi.fn();
    void requestOverlaySlot("second", { priority: 10 }).then(second);
    setConsentOverlayVisible(false);
    const release = await first;
    expect(second).not.toHaveBeenCalled();
    release();
    release();
    // Re-pumping a cooldown must not schedule a second timer.
    setConsentOverlayVisible(false);
    expect(vi.getTimerCount()).toBe(1);
    __resetOverlayCoordinator();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("grants the first request immediately", async () => {
    const granted = vi.fn();
    void requestOverlaySlot("a").then(granted);
    await vi.runOnlyPendingTimersAsync();
    expect(granted).toHaveBeenCalledTimes(1);
  });

  it("holds marketing overlays while the consent banner is visible", async () => {
    setConsentOverlayVisible(true);
    const granted = vi.fn();
    void requestOverlaySlot("a").then(granted);
    await vi.advanceTimersByTimeAsync(1000);
    expect(granted).not.toHaveBeenCalled();
    setConsentOverlayVisible(false);
    await vi.runOnlyPendingTimersAsync();
    expect(granted).toHaveBeenCalledTimes(1);
  });

  it("never grants two overlays at once and applies a cooldown after release", async () => {
    let releaseA: (() => void) | null = null;
    const grantedB = vi.fn();
    void requestOverlaySlot("a").then((r) => {
      releaseA = r;
    });
    void requestOverlaySlot("b").then(grantedB);
    await vi.runOnlyPendingTimersAsync();
    expect(releaseA).not.toBeNull();
    expect(grantedB).not.toHaveBeenCalled();

    releaseA!();
    // Still inside the cooldown window - b must wait.
    await vi.advanceTimersByTimeAsync(5_000);
    expect(grantedB).not.toHaveBeenCalled();
    // After the cooldown lapses, b is granted.
    await vi.advanceTimersByTimeAsync(31_000);
    expect(grantedB).toHaveBeenCalledTimes(1);
  });

  it("cancelOverlayRequest removes a pending request", async () => {
    setConsentOverlayVisible(true);
    const granted = vi.fn();
    void requestOverlaySlot("a").then(granted);
    cancelOverlayRequest("a");
    setConsentOverlayVisible(false);
    await vi.runOnlyPendingTimersAsync();
    expect(granted).not.toHaveBeenCalled();
  });

  it("grants the highest-priority waiter first, not FIFO", async () => {
    const order: string[] = [];
    // Hold the queue until both are enqueued, then release.
    setConsentOverlayVisible(true);
    void requestOverlaySlot("low", { priority: 0 }).then(() => order.push("low"));
    void requestOverlaySlot("high", { priority: 5 }).then(() => order.push("high"));
    setConsentOverlayVisible(false);
    await vi.runOnlyPendingTimersAsync();
    expect(order).toEqual(["high"]);
  });

  it("withholds a marketing overlay until the consent banner has reported at all", async () => {
    const granted = vi.fn();
    void requestOverlaySlot("builder-popup:immediate", { marketing: true }).then(granted);
    await vi.advanceTimersByTimeAsync(60_000);
    // Chunk baneru bywa wolniejszy niż popup z wyzwalaczem „immediate": dopóki
    // baner nie odezwał się ANI RAZU, `marketingConsent === null` znaczy „nie
    // wiemy", a nie „odwiedzający nie zdecydował".
    expect(granted).not.toHaveBeenCalled();

    // Zgłoszenie baneru („nie zasłaniam ekranu, decyzji brak") zdejmuje bramę.
    setConsentOverlayVisible(false);
    expect(granted).not.toHaveBeenCalled();
    setMarketingConsent(null);
    await vi.runOnlyPendingTimersAsync();
    expect(granted).toHaveBeenCalledTimes(1);
  });

  it("keeps the gate closed while the banner reports itself visible", async () => {
    const granted = vi.fn();
    void requestOverlaySlot("newsletter", { marketing: true }).then(granted);
    // Kolejność jak w efekcie ConsentBanner: najpierw zamknięcie bramy,
    // dopiero potem publikacja (nieznanej jeszcze) decyzji.
    setConsentOverlayVisible(true);
    setMarketingConsent(null);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(granted).not.toHaveBeenCalled();
    cancelOverlayRequest("newsletter");
  });

  it("still grants a non-marketing entry before the banner has reported", async () => {
    const granted = vi.fn();
    // Brama dotyczy wyłącznie wpisów marketingowych - wpis niemarketingowy
    // nie zależy od zgody, a jego wstrzymanie byłoby zakleszczeniem.
    void requestOverlaySlot("app-dialog", { marketing: false }).then(granted);
    await vi.runOnlyPendingTimersAsync();
    expect(granted).toHaveBeenCalledTimes(1);
  });

  it("treats a coordinator reset as 'the banner has not reported yet'", async () => {
    setMarketingConsent(true);
    __resetOverlayCoordinator();
    const granted = vi.fn();
    void requestOverlaySlot("newsletter", { marketing: true }).then(granted);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(granted).not.toHaveBeenCalled();
    cancelOverlayRequest("newsletter");
  });

  it("suppresses marketing overlays when marketing consent is denied", async () => {
    setMarketingConsent(false);
    const granted = vi.fn();
    void requestOverlaySlot("newsletter", { marketing: true }).then(granted);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(granted).not.toHaveBeenCalled();
    // Granting marketing consent releases it.
    setMarketingConsent(true);
    await vi.runOnlyPendingTimersAsync();
    expect(granted).toHaveBeenCalledTimes(1);
  });

  it("still grants non-marketing coordinated overlays when marketing is denied", async () => {
    setMarketingConsent(false);
    const granted = vi.fn();
    void requestOverlaySlot("app-dialog", { marketing: false }).then(granted);
    await vi.runOnlyPendingTimersAsync();
    expect(granted).toHaveBeenCalledTimes(1);
  });

  it("enforces a minimum gap between marketing overlays across the budget", async () => {
    setMarketingConsent(true);
    let releaseA: (() => void) | null = null;
    void requestOverlaySlot("nl-a", { marketing: true }).then((r) => {
      releaseA = r;
    });
    await vi.runOnlyPendingTimersAsync();
    expect(releaseA).not.toBeNull();
    releaseA!();
    // Past the 30s in-memory cooldown but well inside the 20-minute marketing gap.
    await vi.advanceTimersByTimeAsync(35_000);
    const grantedB = vi.fn();
    void requestOverlaySlot("nl-b", { marketing: true }).then(grantedB);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(grantedB).not.toHaveBeenCalled();
  });

  // P1.3: powłoka zgód z SSR jest widoczna od pierwszego malowania, więc stan
  // zgłasza korzeń (do montażu banera) TĄ SAMĄ funkcją co baner. Kolejność ma
  // znaczenie: przy widocznej powierzchni brama zamyka się przed publikacją
  // zgody, przy niewidocznej zgoda wchodzi przed otwarciem bramy.
  describe("reportConsentSurface (powłoka i baner)", () => {
    it("powierzchnia widoczna (brak decyzji): żadna nakładka, także niemarketingowa", async () => {
      reportConsentSurface(true, null);
      const granted = vi.fn();
      void requestOverlaySlot("dialog", { marketing: false }).then(granted);
      void requestOverlaySlot("popup", { marketing: true }).then(granted);
      await vi.runOnlyPendingTimersAsync();
      expect(granted).not.toHaveBeenCalled();
    });

    it("decyzja z odmową marketingu: niemarketingowe tak, marketingowe nigdy", async () => {
      reportConsentSurface(true, null);
      const dialog = vi.fn();
      const popup = vi.fn();
      void requestOverlaySlot("dialog", { marketing: false }).then(dialog);
      void requestOverlaySlot("popup", { marketing: true, priority: 5 }).then(popup);
      reportConsentSurface(false, false);
      await vi.runOnlyPendingTimersAsync();
      expect(dialog).toHaveBeenCalledTimes(1);
      expect(popup).not.toHaveBeenCalled();
    });

    it("zgoda publikowana PRZED otwarciem bramy - popup marketingowy nie wchodzi na starej zgodzie", async () => {
      // Stan „stary": zgoda marketingowa była, powierzchnia widoczna (zmiana decyzji).
      setMarketingConsent(true);
      reportConsentSurface(true, true);
      const popup = vi.fn();
      void requestOverlaySlot("popup", { marketing: true }).then(popup);
      // Nowa decyzja: odmowa - otwarcie bramy NIE może przepuścić popupu.
      reportConsentSurface(false, false);
      await vi.runOnlyPendingTimersAsync();
      expect(popup).not.toHaveBeenCalled();
    });

    it("samo zgłoszenie `null` przy niewidocznej powierzchni otwiera bramę `consentReported`", async () => {
      const popup = vi.fn();
      void requestOverlaySlot("popup", { marketing: true }).then(popup);
      await vi.runOnlyPendingTimersAsync();
      expect(popup).not.toHaveBeenCalled();
      reportConsentSurface(false, true);
      await vi.runOnlyPendingTimersAsync();
      expect(popup).toHaveBeenCalledTimes(1);
    });
  });
});

describe("budżet przerw a zgoda marketingowa (decyzja właściciela 2026-11-24)", () => {
  // Budżet zapisuje się sam przy przydziale nakładki - na urządzeniu wolno go
  // trzymać wyłącznie przy zgodzie marketingowej; bez niej limit działa tylko
  // w pamięci karty, z tymi samymi progami.
  const KLUCZ = "overlay:budget:v1";

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-11T10:00:00Z"));
    __resetOverlayCoordinator();
  });
  afterEach(() => {
    __resetOverlayCoordinator();
    vi.useRealTimers();
  });

  it("bez zgody (decyzja nieznana) przydział NIE zapisuje budżetu na urządzeniu", async () => {
    setMarketingConsent(null);
    const release = await requestOverlaySlot("zaproszenie", { marketing: true, invite: true });
    release();
    expect(window.localStorage.getItem(KLUCZ)).toBeNull();
  });

  it("bez zgody limit i tak działa w karcie: druga nakładka czeka na 20-minutowy odstęp", async () => {
    setMarketingConsent(null);
    const release = await requestOverlaySlot("pierwsza", { marketing: true, invite: true });
    release();
    const opened = vi.fn();
    void requestOverlaySlot("druga", { marketing: true, invite: true }).then(opened);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(opened).not.toHaveBeenCalled();
    cancelOverlayRequest("druga");
    expect(window.localStorage.getItem(KLUCZ)).toBeNull();
  });

  it("przy zgodzie budżet trafia na urządzenie", async () => {
    setMarketingConsent(true);
    const release = await requestOverlaySlot("z-zgoda", { marketing: true });
    release();
    expect(JSON.parse(window.localStorage.getItem(KLUCZ)!)).toMatchObject({
      day: "2026-07-11",
      count: 1,
    });
  });

  it("wycofanie zgody kasuje zapis, ale limit tej karty zostaje", async () => {
    setMarketingConsent(true);
    const release = await requestOverlaySlot("przed-wycofaniem", { marketing: true, invite: true });
    release();
    expect(window.localStorage.getItem(KLUCZ)).not.toBeNull();

    setMarketingConsent(false);
    expect(window.localStorage.getItem(KLUCZ)).toBeNull();

    const opened = vi.fn();
    void requestOverlaySlot("po-wycofaniu", { marketing: true, invite: true }).then(opened);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(opened).not.toHaveBeenCalled();
    cancelOverlayRequest("po-wycofaniu");
  });
});
