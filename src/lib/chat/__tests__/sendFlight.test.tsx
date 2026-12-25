// Lot wysłanej wiadomości: skąd rusza, jak skaluje się dymek w punkcie startu
// i co widać, gdy kopia ląduje. happy-dom nie liczy układu ani animacji, więc
// prostokąty i `animate` są tu podstawione; płynność sprawdza przeglądarka.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_IDS } from "@/test/chat/fixtures";
import { flightOrigin, flightTransform, fly, type FlightOrigin } from "../sendMotion";
import { useSendFlight, type SendFlight } from "../useSendFlight";

const media = vi.hoisted(() => ({ reduced: false }));
vi.mock("@/hooks/usePrefersReducedMotion", () => ({
  usePrefersReducedMotion: () => media.reduced,
}));

interface FakeAnimation {
  target: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  finish: ReturnType<typeof vi.fn>;
  onfinish: (() => void) | null;
}
let animations: FakeAnimation[] = [];
const animated = (target: Element) => animations.filter((a) => a.target === target);

function place(element: Element, left: number, top: number, width: number, height: number) {
  element.getBoundingClientRect = () => new DOMRect(left, top, width, height);
}

/** Okno z polem, w którym stoi tekst, i przyciskiem szybkiej emotki. */
function windowWith(value: string): { root: HTMLElement; field: HTMLTextAreaElement } {
  const root = document.createElement("section");
  root.innerHTML = `
    <div data-thread><button>👍</button><p data-chat-bubble><span data-bubble-text>Hej</span></p></div>
    <textarea data-chat-composer-input style="font-size:16px;line-height:24px;padding:8px 12px"></textarea>
    <button>👍</button>`;
  document.body.append(root);
  const field = root.querySelector("textarea")!;
  field.value = value;
  place(field, 100, 700, 300, 40);
  const [reaction, quick] = root.querySelectorAll("button");
  place(reaction, 10, 10, 20, 20);
  place(quick, 420, 700, 40, 40);
  return { root, field };
}

beforeEach(() => {
  media.reduced = false;
  animations = [];
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value: function (this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      const animation: FakeAnimation = {
        target: this,
        keyframes,
        options,
        finish: vi.fn(),
        onfinish: null,
      };
      animations.push(animation);
      return animation;
    },
  });
});

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  Reflect.deleteProperty(HTMLElement.prototype, "animate");
});

describe("flightOrigin", () => {
  it("tekst rusza od pierwszego wiersza pola", () => {
    const { root } = windowWith("Dzień dobry  ");
    expect(flightOrigin(root, { body: "Dzień dobry", withFiles: false })).toEqual({
      x: 112,
      y: 720,
      size: 16,
      from: "text",
    });
  });

  it("szybka emotka rusza ze swojego przycisku, a nie z takiej samej plakietki w wątku", () => {
    const { root } = windowWith("");
    expect(flightOrigin(root, { body: "👍", withFiles: false })).toEqual({
      x: 440,
      y: 720,
      size: 40,
      from: "center",
    });
  });

  it("zdjęcia ruszają z tacki miniatur", () => {
    const { root } = windowWith("");
    const tray = document.createElement("ul");
    tray.innerHTML = "<li data-staged></li><li data-staged></li>";
    place(tray, 100, 600, 160, 72);
    root.append(tray);
    expect(flightOrigin(root, { withFiles: true })).toEqual({
      x: 180,
      y: 636,
      size: 72,
      from: "center",
    });
  });

  it("bez miejsca startu nie zmyśla go: głosówka i treść spoza pola wchodzą zwyczajnie", () => {
    const { root } = windowWith("");
    expect(flightOrigin(root, { withFiles: false })).toBeNull();
    expect(flightOrigin(root, { withFiles: true })).toBeNull();
    expect(flightOrigin(root, { body: "przekazana treść", withFiles: false })).toBeNull();
  });
});

describe("flightTransform", () => {
  const bubble = { left: 200, top: 500, width: 100, height: 40 };
  const line = { left: 212, top: 508, height: 20, fontSize: 14 };

  it("w punkcie startu pierwszy wiersz dymka leży na pierwszym wierszu pola", () => {
    const origin: FlightOrigin = { x: 112, y: 720, size: 14, from: "text" };
    expect(flightTransform(origin, bubble, line)).toBe(
      "translate3d(-100.00px, 202.00px, 0) scale(1.0000)",
    );
  });

  it("nie powiększa dymka i nie zmniejsza go do kropki", () => {
    const at = (size: number) =>
      flightTransform({ x: 0, y: 0, size, from: "center" }, bubble, line);
    expect(at(400)).toContain("scale(1.0000)");
    expect(at(20)).toContain("scale(0.5000)");
    expect(at(1)).toContain("scale(0.4000)");
  });
});

describe("fly", () => {
  it("leci kopia bez identyfikatorów, a lądując odsłania właściwy dymek", () => {
    const { root } = windowWith("Hej");
    const layer = document.createElement("div");
    root.append(layer);
    const bubble = root.querySelector<HTMLElement>("[data-chat-bubble]")!;
    bubble.id = "dymek";
    bubble.insertAdjacentHTML("beforeend", '<i id="ikona"></i><audio></audio>');
    place(bubble, 200, 500, 100, 40);

    const copy = fly(layer, bubble, { x: 112, y: 720, size: 14, from: "text" });
    expect(layer.children).toHaveLength(1);
    expect(copy.matches("[id], [data-chat-bubble]")).toBe(false);
    expect(copy.querySelector("[id], audio")).toBeNull();

    const [flight] = animated(copy);
    const [hidden] = animated(bubble);
    expect(flight.keyframes.at(-1)).toEqual({ transform: "none" });
    // Tylko przezroczystość: miejsce dymka w wątku jest zajęte od pierwszej klatki.
    expect(hidden.keyframes).toEqual([{ opacity: 0 }, { opacity: 0 }]);
    expect(hidden.finish).not.toHaveBeenCalled();

    flight.onfinish?.();
    expect(hidden.finish).toHaveBeenCalledTimes(1);
    expect(layer.children).toHaveLength(0);
  });
});

describe("useSendFlight", () => {
  let current: SendFlight;
  function Harness() {
    current = useSendFlight();
    return (
      <section>
        <p data-chat-bubble>Hej</p>
        <textarea data-chat-composer-input defaultValue="Hej" />
        <div ref={current.layerRef} data-testid="layer" />
      </section>
    );
  }
  const text = { conversationId: CHAT_IDS.conversation, kind: "text", body: "Hej" } as const;

  it("startuje raz, dla zaplanowanej wiadomości, i do lądowania jest zajęty", () => {
    vi.useFakeTimers({ toFake: ["performance"] });
    const { container } = render(<Harness />);
    const bubble = container.querySelector<HTMLElement>("[data-chat-bubble]")!;
    expect(current.flight.busy()).toBe(false);

    act(() => current.plan("m-1", text));
    expect(current.flight.busy()).toBe(true);
    expect(current.flight.start("inna", bubble)).toBe(false);
    expect(current.flight.start("m-1", bubble)).toBe(true);
    expect(current.flight.start("m-1", bubble)).toBe(false);

    // Na wolnym telefonie kopia leci jeszcze po terminie liczonym zegarem.
    vi.advanceTimersByTime(5000);
    expect(current.flight.busy()).toBe(true);
    const copy = current.layerRef.current!.firstElementChild!;
    animated(copy)[0].onfinish?.();
    expect(current.flight.busy()).toBe(false);
    vi.useRealTimers();
  });

  it("kolejna wiadomość podnosi kopię, która jeszcze leci", () => {
    const { container } = render(<Harness />);
    const bubble = container.querySelector<HTMLElement>("[data-chat-bubble]")!;
    act(() => current.plan("m-1", text));
    current.flight.start("m-1", bubble);
    const copy = current.layerRef.current!.firstElementChild!;
    current.flight.lift(48);
    expect(animated(copy).at(-1)).toMatchObject({
      keyframes: [{ transform: "translate3d(0, 0, 0)" }, { transform: "translate3d(0, -48px, 0)" }],
      options: { composite: "add" },
    });
  });

  it("przy ograniczonym ruchu nie planuje lotu wcale", () => {
    media.reduced = true;
    const { container } = render(<Harness />);
    act(() => current.plan("m-1", text));
    expect(current.flight.busy()).toBe(false);
    expect(current.flight.start("m-1", container.querySelector("p")!)).toBe(false);
    expect(animations).toEqual([]);
  });
});
