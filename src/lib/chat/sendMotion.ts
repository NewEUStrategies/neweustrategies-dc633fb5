// Lot wysłanej wiadomości: treść odrywa się od pola wpisywania i staje się
// dymkiem w wątku (FLIP). Leci kopia dymka nad oknem rozmowy, bo właściwy
// dymek stoi w przewijanej liście, która obcięłaby go na krawędzi pola.
import { canAnimate, FLIGHT_MS, SETTLE } from "./threadMotion";

export interface FlightOrigin {
  /** Punkt startu w oknie przeglądarki. */
  x: number;
  y: number;
  /** Rozmiar pisma w polu albo wysokość miniatur; z niego liczy się skala. */
  size: number;
  /** Tekst startuje od pierwszego wiersza, zdjęcia i emotka od środka. */
  from: "text" | "center";
}

const COMPOSER = "[data-chat-composer-input]";
const STAGED = "[data-staged]";

const px = (value: string): number => Number.parseFloat(value) || 0;

function centerOf(element: Element): FlightOrigin {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2, size: height, from: "center" };
}

/**
 * Skąd rusza wiadomość. Wołać PRZED wyczyszczeniem pola: potem nie ma już ani
 * treści, ani wysokości, z której startowała.
 */
export function flightOrigin(
  root: ParentNode,
  message: { body?: string; withFiles: boolean },
): FlightOrigin | null {
  const { body, withFiles } = message;
  if (withFiles) {
    const thumbnails = root.querySelector(STAGED)?.parentElement;
    return thumbnails ? centerOf(thumbnails) : null;
  }
  const field = root.querySelector<HTMLTextAreaElement>(COMPOSER);
  if (!body || !field) return null;
  if (!field.value.includes(body.trim())) {
    // Szybka emotka. Taki sam napis mają plakietki reakcji, ale pole stoi za wątkiem.
    const button = [...root.querySelectorAll("button")]
      .filter((candidate) => candidate.textContent === body)
      .at(-1);
    return button ? centerOf(button) : null;
  }
  const style = getComputedStyle(field);
  const box = field.getBoundingClientRect();
  const size = px(style.fontSize);
  return {
    x: box.left + px(style.paddingLeft),
    y: box.top + px(style.paddingTop) + (px(style.lineHeight) || size * 1.4) / 2,
    size,
    from: "text",
  };
}

const MIN_SCALE = 0.4;

/** Przekształcenie, które ustawia gotowy dymek w punkcie startu. */
export function flightTransform(
  origin: FlightOrigin,
  bubble: { left: number; top: number; width: number; height: number },
  line: { left: number; top: number; height: number; fontSize: number },
): string {
  const centered = origin.from === "center";
  const scale = Math.min(
    1,
    Math.max(MIN_SCALE, origin.size / (centered ? bubble.height : line.fontSize)),
  );
  const pivotX = centered ? bubble.width / 2 : line.left - bubble.left;
  const pivotY = centered ? bubble.height / 2 : line.top - bubble.top + line.height / 2;
  const x = origin.x - bubble.left - pivotX * scale;
  const y = origin.y - bubble.top - pivotY * scale;
  return `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
}

function firstLine(bubble: HTMLElement) {
  const text = bubble.querySelector("[data-bubble-text]") ?? bubble;
  const { left, top } = text.getBoundingClientRect();
  const style = getComputedStyle(text);
  const fontSize = px(style.fontSize) || 14;
  return { left, top, fontSize, height: px(style.lineHeight) || fontSize * 1.4 };
}

function copyOf(bubble: HTMLElement): HTMLElement {
  const copy = bubble.cloneNode(true) as HTMLElement;
  copy.removeAttribute("data-chat-bubble");
  copy.removeAttribute("id");
  for (const node of copy.querySelectorAll("[id]")) node.removeAttribute("id");
  for (const node of copy.querySelectorAll("audio")) node.remove();
  for (const image of copy.querySelectorAll("img")) {
    image.loading = "eager";
    image.decoding = "sync";
  }
  return copy;
}

/**
 * Puszcza kopię dymka z punktu startu na jego miejsce. Właściwy dymek jest przez
 * ten czas niewidoczny i pojawia się w tej samej klatce, w której kopia znika.
 */
export function fly(layer: HTMLElement, bubble: HTMLElement, origin: FlightOrigin): HTMLElement {
  const frame = layer.getBoundingClientRect();
  const box = bubble.getBoundingClientRect();
  const copy = copyOf(bubble);
  Object.assign(copy.style, {
    position: "absolute",
    left: `${box.left - frame.left}px`,
    top: `${box.top - frame.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    maxWidth: "none",
    transformOrigin: "0 0",
    willChange: "transform",
  });
  layer.append(copy);
  const flight = copy.animate(
    [{ transform: flightTransform(origin, box, firstLine(bubble)) }, { transform: "none" }],
    { duration: FLIGHT_MS, easing: SETTLE, fill: "forwards" },
  );
  copy.animate([{ opacity: 0.5 }, { opacity: 1, offset: 0.35 }, { opacity: 1 }], {
    duration: FLIGHT_MS,
  });
  // Dymek odsłania lądująca kopia, a nie własny zegar: dwa osobne końce rozjeżdżały
  // się o klatkę, w której nie było widać żadnego z nich. Zapas czasu odsłoni go,
  // gdyby kopia nigdy nie wylądowała.
  const hidden = bubble.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 2 * FLIGHT_MS });
  flight.onfinish = () => {
    hidden.finish();
    copy.remove();
  };
  return copy;
}

/** Kolejna wiadomość podniosła historię - lecąca kopia podnosi się razem z nią. */
export function lift(layer: HTMLElement, by: number): void {
  for (const copy of layer.children) {
    if (!canAnimate(copy)) return;
    copy.animate(
      [{ transform: "translate3d(0, 0, 0)" }, { transform: `translate3d(0, ${-by}px, 0)` }],
      { duration: FLIGHT_MS, easing: SETTLE, composite: "add", fill: "forwards" },
    );
  }
}
