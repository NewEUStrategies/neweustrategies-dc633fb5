// Kanwa bloków pokazuje to, co zobaczy czytelnik.
//
// REGRESJE. (1) Korzeń kanwy nosił atrybuty buildera, więc nagłówki, akapity
// i klasy rozmiaru brały z niego inne wartości niż opublikowany wpis. (2) Pola
// pisania miały klasy tekstu na sobie, a globalna typografia pól je kasowała:
// cytat wyróżniony stał małym, prostym krojem. (3) Wysokość pola była
// wymuszona, więc z dłuższego cytatu widać było jeden wiersz.
//
// happy-dom nie liczy kaskady, dlatego test porównuje klasy elementu, w którym
// stoi tekst, a style obliczone zmierzono w Chromium.
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BlocksRenderer } from "@/components/blocks/BlocksRenderer";
import type { Block, BlockType, Json } from "@/lib/blocks/types";
import { container as group, mountCanvas, paragraph } from "@/test/blockCanvas";

const TEXT = "Tekst, który czyta redaktor i czytelnik";
const CITE = "Podpis pod tekstem";
const block = (type: BlockType, data: Record<string, Json>): Block => ({ id: "b", type, data });

/** Klasy, od których zależy krój, rozmiar i kolor tekstu. */
const TEXT_CLASS = /^(?:md:)?(?:text-(?:xs|sm|base|lg|\dxl|muted)|font-|italic)/;

/** Takie klasy z całej drogi od tekstu do korzenia bloku. */
const textClasses = (text: Element | null, root: string) => {
  const found = new Set<string>();
  for (let el = text; el && !el.matches(root); el = el.parentElement) {
    for (const name of el.classList) if (TEXT_CLASS.test(name)) found.add(name);
  }
  return [...found].sort();
};

const onPage = (current: Block, text: string) => {
  const { container } = render(
    <BlocksRenderer doc={{ version: 1, blocks: [current] }} lang="pl" />,
  );
  const walk = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    if (walk.currentNode.textContent?.includes(text)) return walk.currentNode.parentElement;
  }
  throw new Error(`strona nie pokazuje: ${text}`);
};

const onCanvas = (current: Block, text: string) => {
  mountCanvas([current]);
  const field = [...document.querySelectorAll<HTMLTextAreaElement>(".block-canvas textarea")].find(
    ({ value }) => value === text,
  );
  if (!field) throw new Error(`kanwa nie ma pola z tekstem: ${text}`);
  return field;
};

describe("kanwa bloków = opublikowany wpis", () => {
  const quote = (variant: string) => block("quote", { variant, text: TEXT, cite: CITE });
  const callout = (variant: string) => block("callout", { variant, text: TEXT });

  it.each([
    ["cytat", quote("default"), TEXT],
    ["cytat z cudzysłowem", quote("plain"), TEXT],
    ["cytat na karcie", quote("card"), TEXT],
    ["cytat minimalny", quote("minimal"), TEXT],
    ["podpis cytatu", quote("default"), CITE],
    ["cytat wyróżniony", block("pullquote", { text: TEXT, cite: CITE }), TEXT],
    ["podpis wyróżnienia", block("pullquote", { text: TEXT, cite: CITE }), CITE],
    ["wiersz", block("verse", { text: TEXT }), TEXT],
    ["ramka", callout("info"), TEXT],
  ])("%s: ten sam krój i rozmiar tekstu", (_name, current, text) => {
    const page = textClasses(onPage(current, text), ".blocks-content");
    const field = onCanvas(current, text);
    expect(textClasses(field.parentElement, "[data-block-view]")).toEqual(page);
    // Klasa na samym polu przegrywa z typografią pól, więc nic by nie zmieniła.
    expect([...field.classList].filter((name) => TEXT_CLASS.test(name))).toEqual([]);
  });

  it.each(["default", "plain", "card", "minimal"])("cytat %s stoi w akapicie", (variant) => {
    // Motyw ustawia akapitom w widgecie własny rozmiar, ważniejszy niż klasa cytatu.
    expect(onPage(quote(variant), TEXT)?.closest("p")).not.toBeNull();
    expect(onCanvas(quote(variant), TEXT).closest("p")).not.toBeNull();
  });

  it("odnośnik nie zapisuje własnego wyglądu - ten ustala motyw", () => {
    mountCanvas([paragraph("p", `<a href="https://example.org/">${TEXT}</a>`)]);
    const link = document.querySelector(".ProseMirror a");
    expect(link).toHaveTextContent(TEXT);
    for (const name of ["class", "target", "rel"]) expect(link).not.toHaveAttribute(name);
  });

  it.each(["info", "warning", "success", "danger"])("ramka %s: ta sama ramka", (variant) => {
    const page = onPage(callout(variant), TEXT);
    const canvas = onCanvas(callout(variant), TEXT).parentElement;
    for (const name of canvas?.classList ?? []) expect(page?.classList).toContain(name);
    expect(canvas?.classList.length).toBeGreaterThan(5);
  });

  it("korzeń kanwy nie nosi atrybutów, których wpis nie ma", () => {
    mountCanvas([paragraph("p", TEXT)]);
    const canvas = document.querySelector("[data-block-canvas]");
    for (const name of ["data-builder-renderer", "data-theme-typography", "data-cms-content"]) {
      expect(canvas).not.toHaveAttribute(name);
    }
  });

  it("typografia panelu omija wnętrze każdego bloku, a nie obudowę kanwy", () => {
    mountCanvas([
      paragraph("p", TEXT),
      group("g", [block("quote", { text: TEXT })]),
      block("separator", {}),
    ]);
    const row = (id: string) => document.querySelector(`[data-block-id="${id}"]`);
    expect(row("p")?.querySelector("[data-block-view] .ProseMirror")).not.toBeNull();
    expect(row("b")?.querySelector("[data-block-view]")).not.toBeNull();
    // Kontener nie jest „treścią": przyciski i podpowiedzi w środku to panel.
    const container = row("g")?.querySelector("[data-block-container]");
    expect(container?.closest("[data-block-view]")).toBeNull();
  });
});
