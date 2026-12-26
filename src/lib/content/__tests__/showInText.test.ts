// Pokazanie fragmentu: właściwa kanwa, oczekiwanie na edytor, brak trafienia.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showInText } from "../showInText";

const scrolled = vi.fn<(this: Element) => void>();
const animated = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = "";
  Element.prototype.scrollIntoView = function () {
    scrolled.call(this);
  };
  Element.prototype.animate = animated;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  scrolled.mockReset();
  animated.mockReset();
});

const canvas = (lang: string, html: string) =>
  document.body.insertAdjacentHTML("beforeend", `<div data-editor-text="${lang}">${html}</div>`);

describe("showInText", () => {
  it("szuka tylko w kanwie tego języka", async () => {
    canvas("pl", "<p id='pl'>Budżet obrony</p>");
    canvas("en", "<p id='en'>Budżet obrony</p>");
    expect(await showInText("Budżet obrony", "en")).toBe(true);
    expect(scrolled.mock.contexts[0]).toHaveProperty("id", "en");
  });

  it("czeka na edytor, który dopiero się wczytuje", async () => {
    const shown = showInText("Budżet obrony", "pl");
    await vi.advanceTimersByTimeAsync(500);
    canvas("pl", "<p>Budżet obrony</p>");
    await vi.advanceTimersByTimeAsync(200);
    expect(await shown).toBe(true);
  });

  it("fragment spoza kanwy to `false`, bez przewijania", async () => {
    canvas("pl", "<p>Inny tekst</p>");
    expect(await showInText("Budżet obrony", "pl")).toBe(false);
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("podświetla bez zmiany treści pola i sprząta po chwili", async () => {
    const highlights = new Map<string, unknown>();
    vi.stubGlobal("Highlight", class {});
    vi.stubGlobal("CSS", { highlights });
    canvas("pl", "<p id='p'>Budżet <b>obrony</b></p>");
    const node = document.getElementById("p") as HTMLElement;
    node.getClientRects = () => [{}] as unknown as DOMRectList;
    await showInText("Budżet obrony", "pl");
    expect(highlights.has("editor-finding")).toBe(true);
    expect(node.innerHTML).toBe("Budżet <b>obrony</b>");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(highlights.size).toBe(0);
  });

  it("schowany fragment prowadzi do najbliższego widocznego miejsca", async () => {
    canvas("pl", "<section id='s'><div hidden><p>Budżet obrony</p></div></section>");
    const section = document.getElementById("s") as HTMLElement;
    for (const node of section.querySelectorAll("*")) {
      node.getClientRects = () => [] as unknown as DOMRectList;
    }
    section.getClientRects = () => [{}] as unknown as DOMRectList;
    expect(await showInText("Budżet obrony", "pl")).toBe(true);
    expect(scrolled.mock.contexts[0]).toBe(section);
    expect(animated).toHaveBeenCalled();
  });
});
