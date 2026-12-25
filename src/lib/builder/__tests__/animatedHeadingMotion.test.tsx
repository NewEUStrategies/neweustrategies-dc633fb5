// Animowany nagłówek a bramka ruchu (P3.5).
//
//  1. ROTACJA SŁÓW stoi do pierwszej interakcji albo punktu ciszy (tu atrapa);
//     pierwsza zmiana słowa przychodzi pełny interwał (`durationMs + 600`) po
//     otwarciu bramki, a przy `prefers-reduced-motion` rotacji nie ma wcale.
//  2. PĘTLA KSZTAŁTU (rysuj/trzymaj/wygaś) do otwarcia jedzie gałęzią
//     jednorazową `forwards` - kształt rysuje się raz i zostaje, także w HTML z
//     serwera. Po otwarciu pętla podmienia NAZWĘ klatek (nowa animacja od
//     chwili otwarcia) i startuje z ujemnym opóźnieniem równym czasowi
//     rysowania, czyli od stanu „narysowany": samo otwarcie nie zmienia klatki.
//     Nagłówek zamontowany już po otwarciu rysuje pętlę od zera. Wczesne
//     otwarcie (w trakcie rysowania albo jeszcze w opóźnieniu) wznawia pętlę
//     w fazie gałęzi `forwards` odczytanej z `getAnimations` - kreska nie
//     skacze do pełnej długości.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";

import { AnimatedHeadingRender } from "../animatedHeadingVariants";
import { __openMotionGateForTests, __resetMotionGateForTests } from "@/lib/performance/motionGate";

// Punkt ciszy bramki ruchu tylko na żądanie testu.
vi.mock("@/lib/performance/whenQuiescent", () => ({ onQuiescent: () => () => {} }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  __resetMotionGateForTests();
});

const highlighted = (root: HTMLElement) =>
  root.querySelector('span[style*="inline-block"] > span')?.textContent;
const css = (root: HTMLElement) => root.querySelector("style")?.textContent ?? "";

/**
 * Otwarcie bramki i odczyt fazy: wznowienie pętli czyta `getAnimations` w zadaniu po pierwszej
 * klatce od otwarcia (rAF + `setTimeout(0)`), nie w efekcie - czekamy dokładnie tyle.
 */
async function openGateAndSettle(): Promise<void> {
  act(() => __openMotionGateForTests());
  await act(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0))),
  );
}

describe("rotacja słów", () => {
  it("stoi przez 30 s przed otwarciem; pierwsza zmiana pełny interwał po otwarciu", () => {
    vi.useFakeTimers();
    const { container } = render(
      <AnimatedHeadingRender
        config={{ mode: "rotate", rotateWords: ["jeden", "dwa"], durationMs: 1000 }}
      />,
    );
    expect(highlighted(container)).toBe("jeden");
    // Krokami po 0,5 s: skok 30 s mógłby wrócić na pierwsze słowo po pełnych obrotach.
    for (let step = 0; step < 60; step += 1) {
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(highlighted(container)).toBe("jeden");
    }
    act(() => __openMotionGateForTests());
    act(() => {
      vi.advanceTimersByTime(1599);
    });
    expect(highlighted(container)).toBe("jeden");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(highlighted(container)).toBe("dwa");
  });

  it("prefers-reduced-motion: bez rotacji także po otwarciu bramki", () => {
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          matches: query.includes("prefers-reduced-motion"),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    vi.useFakeTimers();
    __openMotionGateForTests();
    const { container } = render(
      <AnimatedHeadingRender
        config={{ mode: "rotate", rotateWords: ["jeden", "dwa"], durationMs: 1000 }}
      />,
    );
    // Krokami po 0,5 s: skok 30 s mógłby wrócić na pierwsze słowo po pełnych obrotach.
    for (let step = 0; step < 60; step += 1) {
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(highlighted(container)).toBe("jeden");
    }
  });
});

describe("pętla kształtu", () => {
  const config = {
    mode: "highlight" as const,
    shape: "underline" as const,
    highlight: "słowo",
    durationMs: 1600,
    delayMs: 200,
  };

  /** Nazwa klatek nosi identyfikator egzemplarza - tu bez niego. */
  const plain = (text: string | null) => (text ?? "").replace(/(h-0)-\w+/g, "$1");

  it("serwer i stan przed otwarciem: jedno rysowanie `forwards`, bez pętli", () => {
    const html = plain(renderToString(<AnimatedHeadingRender config={config} />));
    expect(html).toContain("aHead-draw-h-0 1600ms 200ms 1 forwards");
    expect(html).not.toContain("infinite");
    const { container } = render(<AnimatedHeadingRender config={config} />);
    expect(plain(css(container))).toContain("1 forwards");
    expect(plain(css(container))).not.toContain("infinite");
  });

  it("po otwarciu pętla z nową nazwą klatek, od stanu „narysowany” (ujemne opóźnienie)", async () => {
    const { container } = render(<AnimatedHeadingRender config={config} />);
    await openGateAndSettle();
    const sheet = plain(css(container));
    expect(sheet).toContain("@keyframes aHead-loop-h-0");
    expect(sheet).toMatch(/animation: aHead-loop-h-0 \d+ms -1600ms infinite/);
    expect(sheet).not.toContain("aHead-draw-h-0");
  });

  /** Atrapa `getAnimations`: gałąź `forwards` z danym czasem od startu. */
  function stubForwardsAt(currentTime: number | null) {
    const getAnimations = vi.fn(() => [
      { animationName: "aHead-draw-h-0", currentTime } as unknown as Animation,
    ]);
    Object.defineProperty(HTMLElement.prototype, "getAnimations", {
      configurable: true,
      value: getAnimations,
    });
    return getAnimations;
  }
  afterEach(() => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
  });

  it.each([
    // [czas od startu gałęzi `forwards`, oczekiwane opóźnienie pętli]
    [700, "-500ms"], // otwarcie W TRAKCIE rysowania: 500 ms z 1600 już narysowane
    [50, "150ms"], // jeszcze w opóźnieniu 200 ms: pętla dopiero zacznie rysować
    [5000, "-1600ms"], // dawno narysowany: od stanu „narysowany"
    [null, "200ms"], // animacja jeszcze nie wystartowała: rysowanie od zera
  ])(
    "wczesne otwarcie: pętla wznawia się w fazie gałęzi `forwards` (%s ms -> %s)",
    async (currentTime, delay) => {
      const getAnimations = stubForwardsAt(currentTime);
      const { container } = render(<AnimatedHeadingRender config={config} />);
      act(() => __openMotionGateForTests());
      // W zadaniu otwarcia (interakcja) nic nie wymusza przeliczenia stylu.
      expect(getAnimations).not.toHaveBeenCalled();
      await openGateAndSettle();
      expect(getAnimations).toHaveBeenCalledWith({ subtree: true });
      expect(plain(css(container))).toContain(`animation: aHead-loop-h-0 4400ms ${delay} infinite`);
    },
  );

  it("wczesne otwarcie przy `scribble`: faza przycięta do końca rysowania obu kresek", async () => {
    stubForwardsAt(700);
    const { container } = render(
      <AnimatedHeadingRender config={{ ...config, shape: "scribble" }} />,
    );
    await openGateAndSettle();
    // Pół rysowania = round(1600 * 0,55) = 880 ms; 700 ms od startu = 500 ms rysowania.
    expect(plain(css(container))).toMatch(/aHead-scribbleA-loop-h-0 \d+ms -500ms infinite/);
    cleanup();
    __resetMotionGateForTests();

    stubForwardsAt(9000);
    const late = render(<AnimatedHeadingRender config={{ ...config, shape: "scribble" }} />);
    await openGateAndSettle();
    expect(plain(css(late.container))).toMatch(/aHead-scribbleB-loop-h-0 \d+ms -1760ms infinite/);
  });

  it("zamontowany po otwarciu rysuje pętlę od zera (dodatnie opóźnienie)", () => {
    __openMotionGateForTests();
    const { container } = render(<AnimatedHeadingRender config={config} />);
    expect(plain(css(container))).toMatch(/animation: aHead-loop-h-0 \d+ms 200ms infinite/);
  });

  it("`loop: false` zostaje jednym rysowaniem także po otwarciu", () => {
    const { container } = render(<AnimatedHeadingRender config={{ ...config, loop: false }} />);
    act(() => __openMotionGateForTests());
    expect(plain(css(container))).toContain("1 forwards");
    expect(plain(css(container))).not.toContain("infinite");
  });

  it("dwa nagłówki na stronie nie nadpisują sobie czasu ani pętli", () => {
    const { container } = render(
      <>
        <AnimatedHeadingRender config={config} />
        <AnimatedHeadingRender config={{ ...config, durationMs: 6000, loop: false }} />
      </>,
    );
    const [first, second] = Array.from(container.querySelectorAll("style"), (el) =>
      Array.from((el.textContent ?? "").matchAll(/@keyframes (\S+)/g), (m) => m[1]),
    );
    expect(first?.length).toBeGreaterThan(0);
    expect(second?.length).toBeGreaterThan(0);
    expect(first?.filter((name) => second?.includes(name))).toEqual([]);
  });
});
