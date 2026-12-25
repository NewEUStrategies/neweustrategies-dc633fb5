// CounterWidget: animowany licznik sterowany wspólną regułą wejścia
// (`useRevealOnScroll`) i requestAnimationFrame. Testy kontrolują zegar
// (performance.now), obserwator i kolejkę RAF, żeby deterministycznie przejść
// przez klatkę pośrednią i końcową oraz przypadki, w których animacji nie ma.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { CounterWidget } from "../CounterWidget";
import type { WidgetContent } from "@/lib/builder/types";
import type { Lang } from "../frame";

type IOEntry = { isIntersecting: boolean };
type IOCallback = (entries: IOEntry[]) => void;

// Sterowalny IntersectionObserver: test decyduje kiedy i z jakimi wpisami
// odpala callback (obserwacja nie strzela automatycznie).
const io = {
  callbacks: [] as IOCallback[],
  disconnects: 0,
};

class ControlledIO {
  private cb: IOCallback;
  constructor(cb: IntersectionObserverCallback) {
    this.cb = cb as unknown as IOCallback;
    io.callbacks.push(this.cb);
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {
    io.disconnects += 1;
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

// Kolejka RAF: klatki wykonywane ręcznie z zadanym timestampem.
let rafQueue: FrameRequestCallback[] = [];
function flushFrame(nowMs: number): void {
  const pending = rafQueue;
  rafQueue = [];
  act(() => {
    for (const cb of pending) cb(nowMs);
  });
}

let reducedMotion = false;

function renderCounter(content: WidgetContent, lang: Lang = "pl") {
  return render(<CounterWidget content={content} lang={lang} />);
}

beforeEach(() => {
  io.callbacks = [];
  io.disconnects = 0;
  rafQueue = [];
  reducedMotion = false;
  vi.stubGlobal("IntersectionObserver", ControlledIO as unknown as typeof IntersectionObserver);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    rafQueue.push(cb);
    return rafQueue.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.spyOn(window, "matchMedia").mockImplementation(
    (q: string) =>
      ({
        matches: q.includes("prefers-reduced-motion") ? reducedMotion : false,
        media: q,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        onchange: null,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
  vi.spyOn(performance, "now").mockReturnValue(1000);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Licznik zaczyna pod ekranem i wjeżdża w pole widzenia. */
function scrollIntoView(): void {
  for (const isIntersecting of [false, true]) {
    act(() => io.callbacks.forEach((cb) => cb([{ isIntersecting }])));
  }
}

describe("CounterWidget - animacja liczby", () => {
  it("przewija od zera do wartości docelowej z wygaszeniem", () => {
    renderCounter({ value: 1000, durationMs: 2000 });
    act(() => io.callbacks.forEach((cb) => cb([{ isIntersecting: false }])));
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(rafQueue.length).toBe(0);

    act(() => io.callbacks.forEach((cb) => cb([{ isIntersecting: true }])));
    expect(rafQueue.length).toBe(1);

    // Połowa animacji: easeOutCubic(0.5) = 0.875 -> 875.
    flushFrame(2000);
    expect(screen.getByText("875")).toBeInTheDocument();
    expect(rafQueue.length).toBe(1);

    flushFrame(3000);
    expect(screen.getByText("1,000")).toBeInTheDocument();
    expect(rafQueue.length).toBe(0);
  });

  it("zaczyna od podanej wartości i używa podanego separatora", () => {
    renderCounter({ value: 2500, from: 500, durationMs: 2000, delimiter: " " });
    scrollIntoView();
    expect(screen.getByText("500")).toBeInTheDocument();
    flushFrame(3000);
    expect(screen.getByText("2 500")).toBeInTheDocument();
  });

  it("licznik widoczny od razu gra wejście, zanim czytelnik zobaczy wynik", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 100, 300, 80),
    );
    renderCounter({ value: 100, durationMs: 2000 });
    expect(screen.getByText("0")).toBeInTheDocument();
    // Dwie klatki na namalowanie stanu początkowego, trzecia to koniec animacji.
    flushFrame(1000);
    flushFrame(1000);
    flushFrame(3000);
    expect(screen.getByText("100")).toBeInTheDocument();
  });

  it("liczba, którą czytelnik już widzi, nie cofa się do zera", () => {
    renderCounter({ value: 100 });
    act(() => io.callbacks.forEach((cb) => cb([{ isIntersecting: true }])));
    expect(screen.getByText("100")).toBeInTheDocument();
    expect(rafQueue.length).toBe(0);
  });
});

describe("CounterWidget - wartość docelowa", () => {
  it("HTML z serwera niesie wartość docelową, nie punkt startu animacji", () => {
    const html = renderToStaticMarkup(<CounterWidget content={{ value: 2500 }} lang="pl" />);
    expect(html).toContain(">2,500<");
  });

  it("po animacji zmiana wartości w edytorze widać od razu", () => {
    const { rerender } = renderCounter({ value: 100 });
    scrollIntoView();
    flushFrame(3000);
    rerender(<CounterWidget content={{ value: 500 }} lang="pl" />);
    expect(screen.getByText("500")).toBeInTheDocument();
  });

  it("zmiana czasu w panelu odtwarza animację do końca", () => {
    const { rerender } = renderCounter({ value: 100, durationMs: 2000 });
    scrollIntoView();
    flushFrame(3000);
    rerender(<CounterWidget content={{ value: 100, durationMs: 1000 }} lang="pl" />);
    flushFrame(1500);
    expect(screen.queryByText("100")).toBeNull();
    flushFrame(2000);
    expect(screen.getByText("100")).toBeInTheDocument();
  });

  it("ułamek nie jest zaokrąglany, a separator dziesiętny pasuje do języka", () => {
    reducedMotion = true;
    renderCounter({ value: 1234.5, delimiter: " " });
    expect(screen.getByText("1 234,5")).toBeInTheDocument();
    cleanup();
    renderCounter({ value: 4.5 });
    expect(screen.getByText("4.5")).toBeInTheDocument();
  });
});

describe("CounterWidget - prefers-reduced-motion", () => {
  it("renders the target immediately without any RAF loop", () => {
    reducedMotion = true;
    renderCounter({ value: 4321, durationMs: 2000 });
    expect(screen.getByText("4,321")).toBeInTheDocument();
    expect(rafQueue.length).toBe(0);
    // Observer nie jest w ogóle tworzony w gałęzi reduce.
    expect(io.callbacks.length).toBe(0);
  });
});

describe("CounterWidget - prezentacja (prefiks, sufiks, etykieta, wyrównanie)", () => {
  it("renders prefix/suffix and the language-specific label with sizes", () => {
    reducedMotion = true;
    const { container } = renderCounter(
      {
        value: 90,
        prefix: "+",
        suffix: "%",
        label_pl: "Wzrost",
        label_en: "Growth",
        align: "left",
        accentColor: "#ff6600",
        numberSize: 10, // poniżej minimum -> clamp do 20
        labelSize: 5, // poniżej minimum -> clamp do 10
      },
      "en",
    );

    const number = container.querySelector('[aria-label="+90% Growth"]');
    expect(number).not.toBeNull();
    expect((number as HTMLElement).style.fontSize).toBe("20px");
    expect(screen.getByText("Growth")).toBeInTheDocument();
    const label = screen.getByText("Growth");
    expect(label.style.fontSize).toBe("10px");

    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.style.textAlign).toBe("left");
    expect(wrapper.style.color).toBe("#ff6600");
  });

  it("falls back to the Polish label in EN and supports right alignment", () => {
    reducedMotion = true;
    const { container } = renderCounter({ value: 7, label_pl: "Tylko PL", align: "right" }, "en");
    expect(screen.getByText("Tylko PL")).toBeInTheDocument();
    expect((container.firstElementChild as HTMLElement).style.textAlign).toBe("right");
  });

  it("renders without a label block and with centered default alignment", () => {
    reducedMotion = true;
    const { container } = renderCounter({ value: 12 });
    // Brak etykiety -> jedno dziecko (sama liczba, bez bloku label).
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.style.textAlign).toBe("center");
    expect(wrapper.children).toHaveLength(1);
    expect(screen.getByText("12")).toBeInTheDocument();
  });
});
