// Przewijanie i ruch historii. happy-dom nie liczy układu, więc wątek ma tu
// własny, prosty model: wiersz to 50 px, okno 200 px, a krótka rozmowa stoi przy
// dnie. Animacje są zapisywane, nie odtwarzane - płynność sprawdza przeglądarka.
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_IDS, chatMessage } from "@/test/chat/fixtures";
import type { ThreadFlight } from "../useSendFlight";
import { useThreadScroll, type ThreadScroll } from "../useThreadScroll";
import { useTypingRow, type TypingPeople } from "../useTypingRow";
import type { ChatMessage } from "../types";

const ROW = 50;
/** Zwija się razem z polem wpisywania, stąd zmienna. */
let viewport = 200;
let resized: ResizeObserverCallback | null = null;
let observed: Element[] = [];
let moves: { target: HTMLElement; keyframes: Keyframe[]; finish: ReturnType<typeof vi.fn> }[] = [];

let scroll: ThreadScroll;
interface HarnessProps {
  messages: readonly ChatMessage[];
  ready?: boolean;
  typing?: boolean;
  unreadFrom?: string;
  reducedMotion?: boolean;
  flight?: ThreadFlight;
}
const touchRowRef = { current: null };

function Thread({ messages, ready = true, typing = false, unreadFrom, ...rest }: HarnessProps) {
  scroll = useThreadScroll({
    messages,
    ready,
    typing,
    myUserId: CHAT_IDS.me,
    startAtUnread: !!unreadFrom,
    reducedMotion: rest.reducedMotion ?? false,
    flight: rest.flight,
    touchRowRef,
  });
  return (
    <div ref={scroll.scrollRef} onScroll={scroll.onScroll} data-testid="scroll">
      <div ref={scroll.contentRef}>
        <div ref={scroll.threadRef} data-thread>
          {messages.map((message) => (
            <div key={message.id} data-message-id={message.id}>
              {unreadFrom === message.id && <span data-unread-divider />}
              <p data-chat-bubble>{message.body}</p>
            </div>
          ))}
          {typing && <div data-typing />}
        </div>
      </div>
    </div>
  );
}

const threadOf = (el: HTMLElement) =>
  el.closest("[data-testid=scroll]")!.querySelector("[data-thread]")!;
const threadHeight = (el: HTMLElement) => threadOf(el).children.length * ROW;

function stubLayout() {
  const tops = new WeakMap<Element, number>();
  const getters: Record<string, (this: HTMLElement) => number> = {
    clientHeight() {
      return this.dataset.testid === "scroll" ? viewport : ROW;
    },
    scrollHeight() {
      return Math.max(viewport, threadHeight(this));
    },
    offsetHeight() {
      return this.matches("[data-thread]") ? threadHeight(this) : ROW;
    },
    offsetTop() {
      if (this.matches("[data-thread]")) return Math.max(0, viewport - threadHeight(this));
      return [...threadOf(this).children].indexOf(this) * ROW;
    },
  };
  for (const [name, get] of Object.entries(getters)) {
    vi.spyOn(HTMLElement.prototype, name as "clientHeight", "get").mockImplementation(get);
  }
  vi.spyOn(Element.prototype, "scrollTop", "get").mockImplementation(function (this: Element) {
    return tops.get(this) ?? 0;
  });
  vi.spyOn(Element.prototype, "scrollTop", "set").mockImplementation(function (
    this: Element,
    top: number,
  ) {
    const el = this as HTMLElement;
    tops.set(el, Math.min(Math.max(0, top), el.scrollHeight - viewport));
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const el = this as HTMLElement;
    if (el.dataset.testid === "scroll") return new DOMRect(0, 0, 300, viewport);
    const row = el.closest<HTMLElement>("[data-message-id]")!;
    const box = el.closest<HTMLElement>("[data-testid=scroll]")!;
    const thread = threadOf(el) as HTMLElement;
    return new DOMRect(0, thread.offsetTop + row.offsetTop - box.scrollTop, 300, ROW);
  });
}

const messages = (count: number, from = 0) =>
  Array.from({ length: count }, (_, i) =>
    chatMessage({ id: `m-${from + i}`, created_at: new Date().toISOString() }),
  );
const sending = (id: string) =>
  chatMessage({
    id,
    sender_id: CHAT_IDS.me,
    pending: true,
    created_at: new Date().toISOString(),
  });
const scroller = () => scroll.scrollRef.current!;
/** Skąd rusza cała historia; `null`, gdy stoi. */
const threadShift = () => {
  const move = moves.filter((m) => m.target.matches("[data-thread]")).at(-1);
  return move ? move.keyframes[0].transform : null;
};
const scrollUserTo = (top: number) =>
  act(() => {
    scroller().scrollTop = top;
    scroll.onScroll();
  });

beforeEach(() => {
  viewport = 200;
  moves = [];
  observed = [];
  stubLayout();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        resized = callback;
      }
      observe = (element: Element) => void observed.push(element);
      disconnect = () => undefined;
    },
  );
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value: function (this: HTMLElement, keyframes: Keyframe[]) {
      const move = { target: this, keyframes, finish: vi.fn(), effect: null };
      moves.push(move);
      return move;
    },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "animate");
});

describe("otwarcie wątku", () => {
  it("staje na dole, bez ruchu", () => {
    render(<Thread messages={messages(10)} />);
    expect(scroller().scrollTop).toBe(300);
    expect(moves).toEqual([]);
  });

  it("z nieprzeczytanymi staje na separatorze, przewijając listę, a nie stronę", () => {
    const intoView = vi.spyOn(Element.prototype, "scrollIntoView");
    render(<Thread messages={messages(20)} unreadFrom="m-6" />);
    // Separator stoi 8 px pod górną krawędzią listy.
    expect(scroller().scrollTop).toBe(6 * ROW - 8);
    expect(intoView).not.toHaveBeenCalled();
    expect(moves).toEqual([]);
  });

  it("REGRESJA: nieprzeczytane, które doszły po otwarciu z pamięci, są początkiem, a nie zostają nad ekranem", () => {
    const { rerender } = render(<Thread messages={messages(10)} />);
    rerender(<Thread messages={messages(20)} unreadFrom="m-10" />);
    expect(scroller().scrollTop).toBe(10 * ROW - 8);
    expect(moves).toEqual([]);
    // Tylko raz: następne wiadomości nie cofają czytelnika do separatora.
    scrollUserTo(20 * ROW - viewport);
    rerender(<Thread messages={messages(21)} unreadFrom="m-10" />);
    expect(scroller().scrollTop).toBe(21 * ROW - viewport);
  });

  it("REGRESJA: pełna strona historii przesuwa się, nie zmieniając liczby wierszy", () => {
    const { rerender } = render(<Thread messages={messages(20)} />);
    rerender(<Thread messages={messages(20, 8)} unreadFrom="m-20" />);
    expect(scroller().scrollTop).toBe(12 * ROW - 8);
    rerender(<Thread messages={messages(20, 12)} unreadFrom="m-20" />);
    expect(scroll.newCount).toBe(4);
  });

  it("czytelnik, który zdążył przewinąć w górę, zostaje na miejscu", () => {
    const { rerender } = render(<Thread messages={messages(20)} />);
    scrollUserTo(100);
    rerender(<Thread messages={messages(30)} unreadFrom="m-20" />);
    expect(scroller().scrollTop).toBe(100);
  });

  it("historia, która doszła z serwera, pojawia się od razu", () => {
    const { rerender } = render(<Thread messages={[]} ready={false} />);
    rerender(<Thread messages={messages(3)} />);
    expect(moves).toEqual([]);
  });
});

describe("wysłanie", () => {
  it("czytelnik wraca na dół, historia rusza ze swojego miejsca, a dymek leci z pola", () => {
    const flight = { start: vi.fn(() => true), lift: vi.fn(), busy: () => false };
    const before = messages(10);
    const { rerender } = render(<Thread messages={before} flight={flight} />);
    rerender(<Thread messages={[...before, sending("nowa")]} flight={flight} />);
    expect(scroller().scrollTop).toBe(350);
    expect(threadShift()).toBe(`translate3d(0, ${ROW}px, 0)`);
    expect(flight.start).toHaveBeenCalledWith("nowa", expect.any(HTMLElement));
    expect(flight.lift).toHaveBeenCalledWith(ROW);
    expect(moves).toHaveLength(1);
  });

  it("bez lotu (głosówka) dymek po prostu się unosi", () => {
    const before = messages(10);
    const { rerender } = render(<Thread messages={before} />);
    rerender(<Thread messages={[...before, sending("nowa")]} />);
    expect(moves[0].target.matches("[data-chat-bubble]")).toBe(true);
    expect(moves[0].keyframes[0]).toMatchObject({ opacity: 0 });
  });

  it("z głębi historii zjeżdża na dół krótkim dojściem, nie przez cały wątek", () => {
    const before = messages(100);
    const { rerender } = render(<Thread messages={before} />);
    scrollUserTo(0);
    rerender(<Thread messages={[...before, sending("nowa")]} />);
    expect(scroller().scrollTop).toBe(101 * ROW - viewport);
    expect(threadShift()).toBe("translate3d(0, 96px, 0)");
  });

  it("potwierdzenie z serwera niczego już nie rusza", () => {
    const before = messages(10);
    const { rerender } = render(<Thread messages={[...before, sending("nowa")]} />);
    rerender(<Thread messages={[...before, { ...sending("nowa"), pending: false }]} />);
    expect(moves).toEqual([]);
  });

  it("pole zwinięte w innej klatce niż dymek przesuwa wątek płynnie, a nie skokiem", () => {
    const flight = { start: () => true, lift: vi.fn(), busy: () => true };
    viewport = 160;
    render(<Thread messages={messages(10)} flight={flight} />);
    expect(scroller().scrollTop).toBe(340);
    // Pole oddało 40 px liście.
    viewport = 200;
    act(() => {
      scroller().scrollTop = 340;
      scroll.onScroll();
      resized?.([], {} as ResizeObserver);
    });
    expect(scroller().scrollTop).toBe(300);
    expect(threadShift()).toBe("translate3d(0, -40px, 0)");
    expect(flight.lift).toHaveBeenCalledWith(-40);
  });

  it("klawiatura telefonu poza wysyłką zmienia rozmiar bez animacji", () => {
    render(<Thread messages={messages(10)} />);
    viewport = 120;
    act(() => resized?.([], {} as ResizeObserver));
    expect(scroller().scrollTop).toBe(380);
    expect(moves).toEqual([]);
    // Krótka rozmowa stoi przy dnie, więc rośnie sam wątek, a nie cała treść.
    expect(observed).toContain(scroll.threadRef.current);
  });
});

describe("to, co dochodzi z drugiej strony", () => {
  it("nowa wiadomość unosi się na miejscu, a historia robi jej miejsce", () => {
    const before = messages(10);
    const { rerender } = render(<Thread messages={before} />);
    rerender(<Thread messages={[...before, ...messages(1, 10)]} />);
    expect(moves[0].target.dataset.messageId).toBe("m-10");
    expect(threadShift()).toBe(`translate3d(0, ${ROW}px, 0)`);
  });

  it("czytelnika wyżej nie ściąga na dół, tylko liczy nowe", () => {
    const before = messages(20);
    const { rerender } = render(<Thread messages={before} />);
    scrollUserTo(100);
    rerender(<Thread messages={[...before, ...messages(2, 20)]} />);
    expect(scroller().scrollTop).toBe(100);
    expect(scroll.newCount).toBe(2);
    expect(moves).toEqual([]);
    scrollUserTo(22 * ROW);
    expect(scroll.newCount).toBe(0);
  });

  it("wskaźnik pisania zamienia się w wiadomość bez skoku historii", () => {
    const before = messages(10);
    const { rerender } = render(<Thread messages={before} typing />);
    rerender(<Thread messages={[...before, ...messages(1, 10)]} />);
    expect(scroller().scrollTop).toBe(350);
    expect(threadShift()).toBeNull();
  });

  it("starsza strona dochodzi nad oglądanym miejscem i nic się nie rusza", () => {
    const before = messages(10, 40);
    const { rerender } = render(<Thread messages={before} />);
    scrollUserTo(60);
    rerender(<Thread messages={[...messages(40), ...before]} />);
    expect(scroller().scrollTop).toBe(60 + 40 * ROW);
    expect(moves).toEqual([]);
  });

  it("usunięty wiersz zwija się: poniżej nic nie skacze, a dno zostaje na dnie", () => {
    const before = messages(10);
    const { rerender } = render(<Thread messages={before} />);
    rerender(<Thread messages={before.filter((message) => message.id !== "m-8")} />);
    expect(scroller().scrollTop).toBe(250);
    const ids = moves.map((move) => move.target.dataset.messageId);
    expect(ids).toContain("m-7");
    expect(ids).not.toContain("m-9");
    expect(moves[0].keyframes[0].transform).toBe(`translate3d(0, ${-ROW}px, 0)`);
  });
});

describe("ograniczony ruch", () => {
  it("wszystko staje od razu na miejscu, a skok nie płynie", () => {
    const before = messages(20);
    const { rerender } = render(<Thread messages={before} reducedMotion />);
    rerender(<Thread messages={[...before, sending("nowa")]} reducedMotion />);
    expect(scroller().scrollTop).toBe(21 * ROW - viewport);
    expect(moves).toEqual([]);

    const scrollTo = vi.spyOn(scroller(), "scrollTo").mockImplementation(() => undefined);
    act(() => scroll.jumpToMessage("m-5"));
    expect(scrollTo).toHaveBeenCalledWith({
      top: 5 * ROW - (viewport - ROW) / 2,
      behavior: "auto",
    });
  });
});

describe("useTypingRow", () => {
  const people: TypingPeople = { names: ["Anna Nowak"], avatarUrl: null };
  const start = { typing: true, last: "m-1" as string | undefined };
  const setup = () =>
    renderHook(({ typing, last }) => useTypingRow(typing, people, last), { initialProps: start });

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("po zamilknięciu wiersz chwilę zostaje, żeby wątek nie zwijał się przed wiadomością", () => {
    const { result, rerender } = setup();
    expect(result.current).toBe(people);
    rerender({ typing: false, last: "m-1" });
    expect(result.current).toBe(people);
    act(() => vi.advanceTimersByTime(700));
    expect(result.current).toBeNull();
  });

  it("wiadomość zastępuje wiersz w tej samej klatce", () => {
    const { result, rerender } = setup();
    rerender({ typing: false, last: "m-1" });
    rerender({ typing: false, last: "m-2" });
    expect(result.current).toBeNull();
  });

  it("wiadomość, która przyszła razem z zamilknięciem, też go zastępuje", () => {
    const { result, rerender } = setup();
    rerender({ typing: false, last: "m-2" });
    expect(result.current).toBeNull();
  });
});
