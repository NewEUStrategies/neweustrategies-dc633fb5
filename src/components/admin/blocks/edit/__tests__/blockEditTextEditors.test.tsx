// EDYTORY TEKSTOWE (`paragraph`, `heading`) - KLAWIATURA I WKLEJANIE.
//
// PO CO OSOBNY PLIK. To dwa jedyne edytory rodziny, które nie są formularzem:
// treść wpisuje się w nich BEZPOŚREDNIO, przez TipTap/ProseMirror, a cała
// logika siedzi w `editorProps.handleKeyDown` i `editorProps.handlePaste` -
// domknięciach, do których nie da się dojść ani propsem, ani polem formularza.
// Tabela `blockEditMatrix.*` renderuje je (i to jest jej rola: blok świeżo
// wstawiony musi się zamontować), ale ANI JEDNA jej asercja nie dotyka
// klawiatury, więc te dwa pliki zostawały prawie nietknięte: nagłówek miał
// pokryte 40% funkcji i 11% gałęzi, a jego 130 linii obsługi klawiszy - zero.
//
// DLACZEGO NAGŁÓWEK JEST TU WAŻNIEJSZY OD AKAPITU. Akapit ma już dowody na
// poziomie kanwy (`blocks/__tests__/blockCanvasCaretFlow.test.tsx` - Enter,
// Backspace, strzałki, transformacje). Nagłówek NIE MA ŻADNYCH: te same
// klawisze mają w nim inne zachowanie (Enter zostawia nagłówek i tworzy
// AKAPIT pod nim, wklejenie wielu bloków z Worda zostawia pierwszy fragment
// jako nagłówek), a nikt tego nie sprawdzał.
//
// KARETKA stoi po zamontowaniu na POCZĄTKU treści. Inne miejsce ustawia
// `karetka()` wprost w edytorze TipTap: happy-dom nie liczy layoutu, więc
// zaznaczenia nie da się tu przestawić z DOM-u.
//
// GRANICE. Wszystkie fabryki `vi.mock` niesie moduł wspólny tabeli (`sonner`,
// Radix `Select`/`Switch`, `<Link>` routera, klient Supabase, `fetch`),
// dlatego jego import jest PIERWSZY. i18n PRAWDZIWE. Żadnej atrapy TipTapa,
// `@/lib/blocks/*` ani komponentów rodzeństwa - to warstwy pod testem.
import { describe, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/core";
import { fireEvent } from "@testing-library/react";

import { renderEditor } from "./blockEditMatrix.shared";
import type { Block } from "@/lib/blocks/types";
import { HeadingBlock } from "../Heading";
import { ParagraphBlock } from "../Paragraph";
import type { BlockEditorProps } from "../textEditing";

function naglowek(text: string, level = 2): Block {
  return { id: "h1", type: "heading", data: { text, level } };
}

function akapit(html: string): Block {
  return { id: "p1", type: "paragraph", data: { html } };
}

/** Pole edycji - to, w które realnie pisze redaktor. */
function pole(container: HTMLElement): HTMLElement {
  const el = container.querySelector('[contenteditable="true"]');
  if (!(el instanceof HTMLElement)) throw new Error("brak pola edycji");
  return el;
}

/** Zaznaczenie w treści, liczone od 1; bez `to` - sama karetka. */
function karetka(el: HTMLElement, from: number, to = from): void {
  (el as HTMLElement & { editor: Editor }).editor.commands.setTextSelection({ from, to });
}

const nowyAkapit = (html: string) => ({
  id: expect.any(String),
  type: "paragraph",
  data: { html },
});

/**
 * Zdarzenie wklejenia z podanym schowkiem. `fireEvent.paste` w happy-dom nie
 * dokłada `clipboardData`, a ProseMirror czyta je wprost - bez tego handler
 * zobaczyłby pusty schowek i wyszedł pierwszą gałęzią.
 */
function wklej(el: HTMLElement, dane: { html?: string; plain?: string; files?: File[] }): void {
  const clipboardData = {
    getData: (typ: string) => (typ === "text/html" ? (dane.html ?? "") : (dane.plain ?? "")),
    files: dane.files ?? [],
    types: dane.html ? ["text/html", "text/plain"] : ["text/plain"],
    items: [],
  };
  fireEvent.paste(el, { clipboardData });
}

/** Handlery przekazywane edytorowi - każdy policzalny. */
function handlery() {
  return {
    onChange: vi.fn<BlockEditorProps["onChange"]>(),
    onTransform: vi.fn<BlockEditorProps["onTransform"]>(),
    onInsertAfter: vi.fn<BlockEditorProps["onInsertAfter"]>(),
    onDeleteEmpty: vi.fn(),
    onMergeWithPrevious: vi.fn(() => true),
    onFocusPrevious: vi.fn(() => true),
    onFocusNext: vi.fn(() => true),
    onSelectAllBlocks: vi.fn(),
    onExtendBlockSelection: vi.fn(() => true),
  };
}

type Handlery = ReturnType<typeof handlery>;

function zamontujNaglowek(block: Block, nadpisz: Partial<Handlery> = {}) {
  const h: Handlery = { ...handlery(), ...nadpisz };
  const view = renderEditor((props) => <HeadingBlock {...props} {...h} />, block);
  return { ...view, h, pole: pole(view.container) };
}

function zamontujAkapit(block: Block, nadpisz: Partial<Handlery> = {}) {
  const h: Handlery = { ...handlery(), ...nadpisz };
  const view = renderEditor((props) => <ParagraphBlock {...props} {...h} />, block);
  return { ...view, h, pole: pole(view.container) };
}

/**
 * Uchwyt, który ZAWSZE odmawia - sąsiad nie przyjmuje karetki ani scalenia.
 * Osobna atrapa na każde użycie, żeby dało się policzyć wywołania.
 */
function odmowa() {
  return vi.fn(() => false);
}

describe("nagłówek - montowanie i poziom", () => {
  it("renderuje treść w PRAWDZIWYM znaczniku `.cms-h{level}`", () => {
    // To jest cały sens tego edytora: podgląd bierze globalne rozmiary fontów
    // z panelu admina dokładnie tak, jak strona publiczna.
    const { container } = zamontujNaglowek(naglowek("Tytuł sekcji", 3));
    const el = container.querySelector("[data-heading-level]");
    expect(el?.className).toContain("cms-h3");
    expect(el?.getAttribute("data-heading-level")).toBe("3");
    expect(container.textContent).toContain("Tytuł sekcji");
  });

  it("pusty nagłówek pokazuje podpowiedź z poziomem, a nie puste pole", () => {
    const { container } = zamontujNaglowek(naglowek("", 4));
    expect(container.textContent?.trim().length ?? 0).toBeGreaterThan(0);
    expect(container.textContent).not.toContain("undefined");
  });

  it("wyrównanie z opcji bloku trafia na kontener treści, jak na stronie", () => {
    const { container } = zamontujNaglowek({ ...naglowek("T"), style: { align: "center" } });
    expect(container.querySelector("[data-heading-level]")?.className).toContain("text-center");
  });

  it("kolor spoza dziedziny CSS jest ODRZUCANY, a nie wstawiany w styl", () => {
    // `safeCssColor` to strażnik przed wstrzyknięciem przez pole koloru -
    // wartość `red; background: url(javascript:...)` nie ma prawa dojść do
    // atrybutu `style`.
    const { container } = zamontujNaglowek({
      id: "h1",
      type: "heading",
      data: { text: "T", level: 2, color: "red; background:url(javascript:alert(1))" },
    });
    expect(container.innerHTML).not.toContain("javascript:");
  });
});

describe("nagłówek - klawiatura", () => {
  it("Enter w środku dzieli nagłówek: początek nim zostaje, reszta idzie do akapitu", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł sekcji"));
    karetka(pole, 7);
    fireEvent.keyDown(pole, { key: "Enter" });
    const [bloki, cel] = h.onTransform.mock.calls[0];
    expect(bloki).toEqual([naglowek("Tytuł"), nowyAkapit("<p>sekcji</p>")]);
    expect(cel).toEqual({ id: bloki[1].id, at: "start" });
  });

  it("Enter przed całym tekstem daje pusty wiersz NAD nagłówkiem, który zostaje sobą", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł sekcji", 3));
    fireEvent.keyDown(pole, { key: "Enter" });
    expect(h.onTransform).toHaveBeenCalledExactlyOnceWith(
      [nowyAkapit(""), naglowek("Tytuł sekcji", 3)],
      { id: "h1", at: "start" },
    );
    expect(h.onInsertAfter).not.toHaveBeenCalled();
  });

  it("Enter z zaznaczonym końcem treści usuwa go i zaczyna pusty akapit pod spodem", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł sekcji"));
    karetka(pole, 6, 13);
    fireEvent.keyDown(pole, { key: "Enter" });
    expect(h.onChange).toHaveBeenLastCalledWith(naglowek("Tytuł"));
    expect(h.onInsertAfter).toHaveBeenCalledExactlyOnceWith(nowyAkapit(""));
  });

  it("Shift+Enter NIE tworzy nowego bloku (miękki łamany wiersz)", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł"));
    fireEvent.keyDown(pole, { key: "Enter", shiftKey: true });
    expect(h.onInsertAfter).not.toHaveBeenCalled();
  });

  it("Backspace na PUSTYM nagłówku usuwa blok", () => {
    const { h, pole } = zamontujNaglowek(naglowek(""));
    fireEvent.keyDown(pole, { key: "Backspace" });
    expect(h.onDeleteEmpty).toHaveBeenCalledTimes(1);
    expect(h.onMergeWithPrevious).not.toHaveBeenCalled();
  });

  it("Backspace na POCZĄTKU niepustego nagłówka SCALA go z poprzednim", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł"));
    fireEvent.keyDown(pole, { key: "Backspace" });
    expect(h.onMergeWithPrevious).toHaveBeenCalledTimes(1);
    expect(h.onDeleteEmpty).not.toHaveBeenCalled();
  });

  it("strzałka w lewo na początku treści przenosi fokus na poprzedni blok", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł"));
    fireEvent.keyDown(pole, { key: "ArrowLeft" });
    expect(h.onFocusPrevious).toHaveBeenCalledTimes(1);
  });

  it("strzałka w prawo na końcu treści (nagłówek pusty) przenosi fokus dalej", () => {
    const { h, pole } = zamontujNaglowek(naglowek(""));
    fireEvent.keyDown(pole, { key: "ArrowRight" });
    expect(h.onFocusNext).toHaveBeenCalledTimes(1);
  });

  it("Shift+strzałka w lewo na krawędzi eskaluje do zaznaczenia BLOKOWEGO w tył", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł"));
    fireEvent.keyDown(pole, { key: "ArrowLeft", shiftKey: true });
    expect(h.onExtendBlockSelection).toHaveBeenCalledWith(-1);
  });

  it("Shift+strzałka w prawo na końcu treści eskaluje zaznaczenie w przód", () => {
    const { h, pole } = zamontujNaglowek(naglowek(""));
    fireEvent.keyDown(pole, { key: "ArrowRight", shiftKey: true });
    expect(h.onExtendBlockSelection).toHaveBeenCalledWith(1);
  });

  it("Ctrl+A przy CAŁEJ treści zaznaczonej eskaluje do zaznaczenia dokumentu", () => {
    // Pusty nagłówek to przypadek, w którym „wszystko zaznaczone" jest
    // prawdziwe od montowania - drugie naciśnięcie Ctrl+A w przeglądarce.
    const { h, pole } = zamontujNaglowek(naglowek(""));
    fireEvent.keyDown(pole, { key: "a", ctrlKey: true });
    expect(h.onSelectAllBlocks).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+A przy karetce w treści NIE wychodzi na poziom dokumentu", () => {
    // Pierwsze naciśnięcie ma zaznaczyć treść nagłówka - to robi przeglądarka,
    // a edytor musi się od tego POWSTRZYMAĆ.
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł sekcji"));
    fireEvent.keyDown(pole, { key: "a", ctrlKey: true });
    expect(h.onSelectAllBlocks).not.toHaveBeenCalled();
  });

  it("zwykły klawisz nie uruchamia żadnego z handlerów układu dokumentu", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł"));
    fireEvent.keyDown(pole, { key: "x" });
    expect(h.onInsertAfter).not.toHaveBeenCalled();
    expect(h.onDeleteEmpty).not.toHaveBeenCalled();
    expect(h.onFocusPrevious).not.toHaveBeenCalled();
    expect(h.onFocusNext).not.toHaveBeenCalled();
    expect(h.onSelectAllBlocks).not.toHaveBeenCalled();
  });

  it("Enter na PUSTYM nagłówku daje PUSTY akapit, a nie kopię czegokolwiek", () => {
    // Gałąź „ogon jest pusty": nagłówek bez treści nie ma czego przenieść, więc
    // nowy akapit musi wejść czysty. Gdyby tu trafił surowy `<p></p>` z TipTapa,
    // redaktor dostawałby blok, który wygląda na pusty, a nie jest - i pierwsze
    // pisanie w nim zostawiałoby zbłąkany znacznik w treści wpisu.
    const { h, pole } = zamontujNaglowek(naglowek(""));
    fireEvent.keyDown(pole, { key: "Enter" });
    expect(h.onInsertAfter).toHaveBeenCalledTimes(1);
    const nowy = h.onInsertAfter.mock.calls[0][0];
    expect(nowy.data.html).toBe("");
  });

  it("strzałka w GÓRĘ na pierwszym wierszu przenosi fokus na poprzedni blok", () => {
    // Inna gałąź niż strzałka w lewo: tam decyduje pozycja karetki w dokumencie
    // bloku, tutaj `endOfTextblock("up")` - czyli realna linia wizualna.
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł sekcji"));
    fireEvent.keyDown(pole, { key: "ArrowUp" });
    expect(h.onFocusPrevious).toHaveBeenCalledTimes(1);
    expect(h.onFocusNext).not.toHaveBeenCalled();
  });

  it("strzałka w DÓŁ na ostatnim wierszu przenosi fokus na następny blok", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł sekcji"));
    fireEvent.keyDown(pole, { key: "ArrowDown" });
    expect(h.onFocusNext).toHaveBeenCalledTimes(1);
    expect(h.onFocusPrevious).not.toHaveBeenCalled();
  });

  it("Shift+strzałka w GÓRĘ na pierwszym wierszu eskaluje zaznaczenie w tył", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł sekcji"));
    fireEvent.keyDown(pole, { key: "ArrowUp", shiftKey: true });
    expect(h.onExtendBlockSelection).toHaveBeenCalledWith(-1);
  });

  it("Shift+strzałka w DÓŁ na ostatnim wierszu eskaluje zaznaczenie w przód", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł sekcji"));
    fireEvent.keyDown(pole, { key: "ArrowDown", shiftKey: true });
    expect(h.onExtendBlockSelection).toHaveBeenCalledWith(1);
  });

  it("ODMOWA poprzedniego bloku: strzałka w lewo nie tworzy i nie usuwa bloku", () => {
    // Poprzedni blok może nie przyjąć karetki (np. jest pierwszy w dokumencie
    // albo nie jest edytowalny). Wtedy nagłówek musi zostawić zdarzenie
    // przeglądarce, a NIE ratować się własnym blokiem albo usunięciem.
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł"), { onFocusPrevious: odmowa() });
    fireEvent.keyDown(pole, { key: "ArrowLeft" });
    expect(h.onInsertAfter).not.toHaveBeenCalled();
    expect(h.onDeleteEmpty).not.toHaveBeenCalled();
    expect(h.onExtendBlockSelection).not.toHaveBeenCalled();
  });

  it("ODMOWA następnego bloku: strzałka w prawo nie tworzy i nie usuwa bloku", () => {
    const { h, pole } = zamontujNaglowek(naglowek(""), { onFocusNext: odmowa() });
    fireEvent.keyDown(pole, { key: "ArrowRight" });
    expect(h.onInsertAfter).not.toHaveBeenCalled();
    expect(h.onDeleteEmpty).not.toHaveBeenCalled();
  });

  it("ODMOWA scalenia: Backspace na początku nagłówka NIE usuwa jego treści", () => {
    // `onMergeWithPrevious` zwraca `false`, gdy nie ma z czym scalać. To jest
    // moment, w którym redaktor mógłby stracić tytuł sekcji bez śladu.
    const { h, pole, container } = zamontujNaglowek(naglowek("Tytuł"), {
      onMergeWithPrevious: odmowa(),
    });
    fireEvent.keyDown(pole, { key: "Backspace" });
    expect(h.onMergeWithPrevious).toHaveBeenCalledTimes(1);
    expect(h.onDeleteEmpty).not.toHaveBeenCalled();
    expect(container.querySelector("[data-heading-level]")?.textContent).toContain("Tytuł");
  });
});

describe("nagłówek - wklejanie", () => {
  it.each([
    ["przed tekstem", 1, [], [naglowek("Tytuł")]],
    ["w środku", 3, [naglowek("Ty")], [nowyAkapit("<p>tuł</p>")]],
    ["za tekstem", 6, [naglowek("Tytuł")], []],
  ])("kilka bloków z Worda %s: nagłówek zostaje nagłówkiem", (_gdzie, pozycja, przed, za) => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł"));
    karetka(pole, pozycja);
    wklej(pole, {
      html: '<html><body><h2 class="MsoNormal">Sekcja</h2><p class="MsoNormal">Pierwszy</p></body></html>',
      plain: "Sekcja\nPierwszy",
    });
    const [bloki, cel] = h.onTransform.mock.calls[0];
    const wklejone = [
      expect.objectContaining({ type: "heading" }),
      expect.objectContaining({ type: "paragraph" }),
    ];
    expect(bloki).toEqual([...przed, ...wklejone, ...za]);
    expect(cel).toEqual({ id: bloki[przed.length + 1].id, at: "end" });
  });

  it("wklejenie zwykłego tekstu (bez znaczników) NIE przekształca bloku", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł"));
    wklej(pole, { plain: "zwykły tekst" });
    expect(h.onTransform).not.toHaveBeenCalled();
  });

  it("wklejenie kilku AKAPITÓW zachowuje WSZYSTKIE", () => {
    const { h, pole } = zamontujNaglowek(naglowek("Tytuł"));
    wklej(pole, {
      html: '<html><body><p class="MsoNormal">Pierwszy</p><p class="MsoNormal">Drugi</p></body></html>',
      plain: "Pierwszy\nDrugi",
    });
    expect(h.onTransform).toHaveBeenCalledTimes(1);
    const [bloki] = h.onTransform.mock.calls[0];
    expect(bloki).toHaveLength(3);
    expect(bloki.slice(0, 2).map((b) => String(b.data.html))).toEqual([
      expect.stringContaining("Pierwszy"),
      expect.stringContaining("Drugi"),
    ]);
    expect(bloki[2]).toEqual(naglowek("Tytuł"));
  });

  it("wklejenie JEDNEGO akapitu z Worda wchodzi w TREŚĆ nagłówka, bez nowych bloków", () => {
    // Jeden fragment nie ma powodu rozbijać dokumentu - formatowanie inline
    // (pogrubienie) musi się jednak zachować, bo po to jest import z Worda.
    const { h, container, pole } = zamontujNaglowek(naglowek("Tytuł"));
    wklej(pole, {
      html: "<html><body><p><strong>Grubo</strong> i cienko</p></body></html>",
      plain: "Grubo i cienko",
    });
    expect(h.onTransform).not.toHaveBeenCalled();
    expect(container.querySelector("[data-heading-level]")?.textContent).toContain("Grubo");
    expect(container.querySelector("[data-heading-level] strong")).not.toBeNull();
    // Zapis do dokumentu niesie znacznik, a nie sam tekst.
    const zapis = h.onChange.mock.calls.at(-1)?.[0];
    expect(String(zapis?.data.text)).toContain("<strong>");
  });

  it("wklejenie samego PUSTEGO akapitu nie kasuje tytułu i nie robi bloków", () => {
    // Schowek z Worda potrafi nieść wyłącznie puste akapity (odstęp między
    // sekcjami). Import strukturalny nic z tego nie zrobi, więc nagłówek MUSI
    // zostać nietknięty - to gałąź „nie ma czego wkleić".
    const { h, container, pole } = zamontujNaglowek(naglowek("Tytuł"));
    wklej(pole, { html: "<html><body><p>&nbsp;</p></body></html>", plain: " " });
    expect(h.onTransform).not.toHaveBeenCalled();
    expect(container.querySelector("[data-heading-level]")?.textContent).toContain("Tytuł");
  });
});

describe("akapit - klawiatura i wklejanie na poziomie samego edytora", () => {
  // Kanwa ma własne dowody na Enter/Backspace/strzałki (patrz nagłówek pliku).
  // Tutaj są gałęzie, których kanwa NIE dotyka: menu ukośnika, skrót
  // markdownowy i wklejanie w trzech odmianach.
  it("Enter dzieli akapit razem z formatowaniem po obu stronach", () => {
    const { h, pole } = zamontujAkapit(akapit("<p>alfa <strong>beta gamma</strong></p>"));
    karetka(pole, 11);
    fireEvent.keyDown(pole, { key: "Enter" });
    expect(h.onTransform.mock.calls[0][0]).toEqual([
      akapit("<p>alfa <strong>beta </strong></p>"),
      nowyAkapit("<p><strong>gamma</strong></p>"),
    ]);
  });

  it("Backspace na PUSTYM akapicie usuwa blok", () => {
    const { h, pole } = zamontujAkapit(akapit(""));
    fireEvent.keyDown(pole, { key: "Backspace" });
    expect(h.onDeleteEmpty).toHaveBeenCalledTimes(1);
  });

  it("Backspace na początku niepustego akapitu scala z poprzednim", () => {
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p>"));
    fireEvent.keyDown(pole, { key: "Backspace" });
    expect(h.onMergeWithPrevious).toHaveBeenCalledTimes(1);
  });

  it("Escape zamyka menu ukośnika bez zmiany treści", () => {
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p>"));
    fireEvent.keyDown(pole, { key: "Escape" });
    expect(h.onTransform).not.toHaveBeenCalled();
    expect(h.onInsertAfter).not.toHaveBeenCalled();
  });

  it("wklejenie WIELU akapitów z Worda rozbija je na osobne bloki", () => {
    const { h, pole } = zamontujAkapit(akapit(""));
    wklej(pole, {
      html: '<html><body><p class="MsoNormal">Pierwszy</p><p class="MsoNormal">Drugi</p><p class="MsoNormal">Trzeci</p></body></html>',
      plain: "Pierwszy\nDrugi\nTrzeci",
    });
    expect(h.onTransform).toHaveBeenCalledTimes(1);
    const bloki = h.onTransform.mock.calls[0][0];
    expect(bloki.length).toBeGreaterThan(1);
  });

  it("wklejenie JEDNEGO akapitu nie rozbija bloku - treść wchodzi w miejscu", () => {
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p>"));
    wklej(pole, {
      html: '<html><body><p class="MsoNormal">Jeden akapit</p></body></html>',
      plain: "Jeden akapit",
    });
    expect(h.onTransform).not.toHaveBeenCalled();
  });

  it("wklejenie zwykłego tekstu nie rusza układu dokumentu", () => {
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p>"));
    wklej(pole, { plain: "zwykły tekst" });
    expect(h.onTransform).not.toHaveBeenCalled();
    expect(h.onInsertAfter).not.toHaveBeenCalled();
  });

  it("wklejenie treści z WordPressa (komentarze `wp:`) daje bloki, nie surowy HTML", () => {
    // To najczęstsza droga treści do tego panelu: redaktor kopiuje wpis
    // z WordPressa. Bez tej gałęzi w akapicie wylądowałby tekst ze znacznikami.
    const { h, pole } = zamontujAkapit(akapit(""));
    wklej(pole, {
      html: "<!-- wp:paragraph --><p>Pierwszy</p><!-- /wp:paragraph --><!-- wp:paragraph --><p>Drugi</p><!-- /wp:paragraph -->",
      plain: "Pierwszy\nDrugi",
    });
    expect(h.onTransform).toHaveBeenCalledTimes(1);
    const bloki = h.onTransform.mock.calls[0][0];
    expect(bloki.length).toBeGreaterThanOrEqual(2);
    expect(bloki.every((b) => typeof b.type === "string" && b.id)).toBe(true);
  });

  it("wklejenie treści z WordPressa do akapitu NIEPUSTEGO zachowuje jego treść", () => {
    // `keepCurrent`: blok, w którym redaktor stoi, nie ma prawa zniknąć razem
    // z wklejeniem - to byłaby utrata już napisanego tekstu.
    const { h, pole } = zamontujAkapit(akapit("<p>już napisane</p>"));
    wklej(pole, {
      html: "<!-- wp:paragraph --><p>Wklejone</p><!-- /wp:paragraph -->",
      plain: "Wklejone",
    });
    const bloki = h.onTransform.mock.calls[0][0];
    expect(bloki.at(-1)).toEqual(akapit("<p>już napisane</p>"));
  });

  it("wklejenie PLIKU graficznego ze schowka tworzy blok obrazu", async () => {
    // Zrzut ekranu wklejony wprost ze schowka - `FileReader` zamienia go na
    // `data:` URL, a edytor dokłada blok `image` za akapitem.
    const { h, pole } = zamontujAkapit(akapit(""));
    const plik = new File([new Uint8Array([1, 2, 3])], "zrzut.png", { type: "image/png" });
    wklej(pole, { files: [plik] });
    await vi.waitFor(() => expect(h.onTransform).toHaveBeenCalledTimes(1));
    const bloki = h.onTransform.mock.calls[0][0];
    expect(bloki.some((b) => b.type === "image")).toBe(true);
    const obraz = bloki.find((b) => b.type === "image");
    expect(String(obraz?.data.url)).toMatch(/^data:image\//);
    // Nazwa pliku staje się tekstem alternatywnym - bez tego obraz wchodzi
    // do dokumentu bez opisu i psuje dostępność strony.
    expect(String(obraz?.data.alt).length).toBeGreaterThan(0);
  });

  it("wklejenie PLIKU graficznego do akapitu NIEPUSTEGO zachowuje jego treść", async () => {
    // `keepCurrent` na ścieżce obrazkowej: zrzut ekranu wklejony w środek
    // pisania nie ma prawa zabrać ze sobą już napisanego akapitu.
    const { h, pole } = zamontujAkapit(akapit("<p>już napisane</p>"));
    const plik = new File([new Uint8Array([1, 2, 3])], "zrzut.png", { type: "image/png" });
    wklej(pole, { files: [plik] });
    await vi.waitFor(() => expect(h.onTransform).toHaveBeenCalledTimes(1));
    const bloki = h.onTransform.mock.calls[0][0];
    expect(bloki.at(-1)).toEqual(akapit("<p>już napisane</p>"));
    expect(bloki.some((b) => b.type === "image")).toBe(true);
  });

  it("NIECZYTELNY wpis ze schowka podający się za obraz nie tworzy pustego bloku", async () => {
    // Schowek potrafi podać wpis z typem `image/*`, którego nie da się
    // odczytać (plik zniknął z dysku, uprawnienia, zerwany transfer).
    // `filesToImageBlocks` pomija taki wpis - i wtedy edytor NIE MOŻE wywołać
    // przekształcenia, bo powstałby dokument z blokiem obrazu bez adresu.
    // Złe wejście podane przez `as unknown as File` - dokładnie tak wygląda
    // wpis schowka, który nie jest realnym plikiem.
    const udawanyPlik = { name: "widmo.png", type: "image/png" } as unknown as File;
    const { h, pole } = zamontujAkapit(akapit(""));
    wklej(pole, { files: [udawanyPlik] });
    // Odczyt jest asynchroniczny - dajemy mu dojechać do końca.
    await Promise.resolve();
    await vi.waitFor(() => expect(h.onChange).not.toHaveBeenCalled());
    expect(h.onTransform).not.toHaveBeenCalled();
  });

  it("wklejenie samego PUSTEGO akapitu nie rusza treści ani układu", () => {
    // Gałąź „import strukturalny nie dał ani jednego bloku". Bez niej akapit
    // dostawałby przekształcenie na pustą listę, czyli zniknięcie bloku.
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p>"));
    wklej(pole, { html: "<html><body><p>&nbsp;</p></body></html>", plain: " " });
    expect(h.onTransform).not.toHaveBeenCalled();
    expect(h.onInsertAfter).not.toHaveBeenCalled();
  });

  it("wklejenie WIELU akapitów z Worda do akapitu NIEPUSTEGO zachowuje jego treść", () => {
    // Ta sama zasada `keepCurrent`, ale na ścieżce Worda (nie WordPressa):
    // pierwszy element wyniku to WCIĄŻ bieżący blok z jego treścią.
    const { h, pole } = zamontujAkapit(akapit("<p>już napisane</p>"));
    wklej(pole, {
      html: '<html><body><h2 class="MsoNormal">Sekcja</h2><p class="MsoNormal">Pierwszy</p></body></html>',
      plain: "Sekcja\nPierwszy",
    });
    expect(h.onTransform).toHaveBeenCalledTimes(1);
    const bloki = h.onTransform.mock.calls[0][0];
    expect(bloki.at(-1)).toEqual(akapit("<p>już napisane</p>"));
    expect(bloki.length).toBeGreaterThan(2);
  });

  it("ODMOWA scalenia: Backspace na początku akapitu NIE usuwa jego treści", () => {
    const { h, pole, container } = zamontujAkapit(akapit("<p>alfa</p>"), {
      onMergeWithPrevious: odmowa(),
    });
    fireEvent.keyDown(pole, { key: "Backspace" });
    expect(h.onMergeWithPrevious).toHaveBeenCalledTimes(1);
    expect(h.onDeleteEmpty).not.toHaveBeenCalled();
    expect(container.textContent).toContain("alfa");
  });
});

describe("akapit - strzałki, Ctrl+A i eskalacja zaznaczenia", () => {
  // Te same gałęzie, co w nagłówku, ale akapit ma dodatkowy warunek: liczy
  // jeszcze POZYCJĘ W DZIECIACH dokumentu (`inFirstChild`/`inLastChild`),
  // bo jego treść może mieć wiele akapitów wewnętrznych.
  it("strzałka w lewo na początku treści przenosi fokus na poprzedni blok", () => {
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p>"));
    fireEvent.keyDown(pole, { key: "ArrowLeft" });
    expect(h.onFocusPrevious).toHaveBeenCalledTimes(1);
  });

  it("strzałka w prawo na końcu treści (akapit pusty) przenosi fokus dalej", () => {
    const { h, pole } = zamontujAkapit(akapit(""));
    fireEvent.keyDown(pole, { key: "ArrowRight" });
    expect(h.onFocusNext).toHaveBeenCalledTimes(1);
  });

  it("Shift+strzałka w lewo na krawędzi eskaluje zaznaczenie BLOKOWE w tył", () => {
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p>"));
    fireEvent.keyDown(pole, { key: "ArrowLeft", shiftKey: true });
    expect(h.onExtendBlockSelection).toHaveBeenCalledWith(-1);
  });

  it("Shift+strzałka w prawo na końcu treści eskaluje zaznaczenie w przód", () => {
    const { h, pole } = zamontujAkapit(akapit(""));
    fireEvent.keyDown(pole, { key: "ArrowRight", shiftKey: true });
    expect(h.onExtendBlockSelection).toHaveBeenCalledWith(1);
  });

  it("Ctrl+A przy CAŁEJ treści zaznaczonej eskaluje do zaznaczenia dokumentu", () => {
    const { h, pole } = zamontujAkapit(akapit(""));
    fireEvent.keyDown(pole, { key: "a", ctrlKey: true });
    expect(h.onSelectAllBlocks).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+A przy karetce w treści NIE wychodzi na poziom dokumentu", () => {
    const { h, pole } = zamontujAkapit(akapit("<p>alfa beta</p>"));
    fireEvent.keyDown(pole, { key: "a", ctrlKey: true });
    expect(h.onSelectAllBlocks).not.toHaveBeenCalled();
  });

  it("strzałka w GÓRĘ w pierwszym akapicie wewnętrznym przenosi fokus dalej w tył", () => {
    // Akapit sprawdza jeszcze `inFirstChild` - treść bloku może mieć kilka
    // akapitów wewnętrznych i wyjście w tył wolno tylko z PIERWSZEGO.
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p><p>beta</p>"));
    fireEvent.keyDown(pole, { key: "ArrowUp" });
    expect(h.onFocusPrevious).toHaveBeenCalledTimes(1);
    expect(h.onFocusNext).not.toHaveBeenCalled();
  });

  it("strzałka w DÓŁ w akapicie JEDNODZIECKOWYM przenosi fokus w przód", () => {
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p>"));
    fireEvent.keyDown(pole, { key: "ArrowDown" });
    expect(h.onFocusNext).toHaveBeenCalledTimes(1);
    expect(h.onFocusPrevious).not.toHaveBeenCalled();
  });

  it("strzałka w DÓŁ z PIERWSZEGO z dwóch akapitów wewnętrznych NIE wychodzi z bloku", () => {
    // `inLastChild` pilnuje, żeby karetka najpierw przeszła przez drugi akapit
    // wewnętrzny - bez tego blok z dwoma akapitami byłby nieedytowalny
    // w dolnej części.
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p><p>beta</p>"));
    fireEvent.keyDown(pole, { key: "ArrowDown" });
    expect(h.onFocusNext).not.toHaveBeenCalled();
  });

  it("Shift+strzałka w GÓRĘ w pierwszym akapicie wewnętrznym eskaluje w tył", () => {
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p><p>beta</p>"));
    fireEvent.keyDown(pole, { key: "ArrowUp", shiftKey: true });
    expect(h.onExtendBlockSelection).toHaveBeenCalledWith(-1);
  });

  it("Shift+strzałka w DÓŁ w OSTATNIM akapicie wewnętrznym eskaluje w przód", () => {
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p>"));
    fireEvent.keyDown(pole, { key: "ArrowDown", shiftKey: true });
    expect(h.onExtendBlockSelection).toHaveBeenCalledWith(1);
  });

  it("ODMOWA obu sąsiadów: strzałki nie tworzą i nie usuwają bloków", () => {
    // Akapit na skraju dokumentu: nie ma poprzednika ani następcy, więc oba
    // uchwyty odmawiają. To musi być cicha odmowa, a nie awaryjny nowy blok.
    const { h, pole } = zamontujAkapit(akapit("<p>alfa</p>"), {
      onFocusPrevious: odmowa(),
      onFocusNext: odmowa(),
    });
    fireEvent.keyDown(pole, { key: "ArrowLeft" });
    fireEvent.keyDown(pole, { key: "ArrowDown" });
    expect(h.onFocusPrevious).toHaveBeenCalledTimes(1);
    expect(h.onFocusNext).toHaveBeenCalledTimes(1);
    expect(h.onInsertAfter).not.toHaveBeenCalled();
    expect(h.onDeleteEmpty).not.toHaveBeenCalled();
  });
});
