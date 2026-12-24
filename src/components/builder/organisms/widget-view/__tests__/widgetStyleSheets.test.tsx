// F22: stałe arkusze widgetów jako zasoby React 19 (`<style href precedence>`).
//
// Kontrakt przypięty tym testem:
//   1. Trzy instancje tego samego widgetu emitują arkusz STAŁY dokładnie RAZ
//      (React dedupikuje po `href`).
//   2. Arkusz stały ląduje w `<head>`, a arkusze instancji zostają w `<body>` -
//      czyli w dokumencie PO nim. Przy równej specyficzności wygrywa instancja,
//      co jest całą pointą podziału (stałe w jednej warstwie, zmienne lokalnie).
//   3. Nazwa `href` jest stabilna między renderami, więc arkusz nie rozmnaża się
//      po nawigacji klienckiej.
//   4. Widget z arkuszem w pliku stoi w HTML-u serwera na swoim miejscu.
import { Suspense } from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import {
  WidgetSheetFile,
  WidgetStyleSheet,
  WIDGET_SHEET_PRECEDENCE,
} from "@/components/builder/organisms/widget-view/widgetStyleSheets";
import { loadStylesheets } from "@/test/stylesheetLoading";

const SHEET = ".nes-probe{color:red;}";
const FILE = "data:text/css,.nes-probe%7B%7D";

loadStylesheets();

afterEach(cleanup);

// Zasoby hoistowane przeżywają odmontowanie komponentu (taki jest ich sens),
// a React pamięta już wstawione `href` na czas życia dokumentu - usunięcie
// węzła z <head> NIE resetuje tej pamięci. Każdy przypadek dostaje więc własny
// klucz zamiast sprzątania po poprzednim.

describe("WidgetStyleSheet - deduplikacja stałych arkuszy", () => {
  it("trzy instancje tego samego widgetu dają JEDEN arkusz w dokumencie", () => {
    render(
      <div>
        <WidgetStyleSheet name="nes-probe-dedupe" css={SHEET} />
        <WidgetStyleSheet name="nes-probe-dedupe" css={SHEET} />
        <WidgetStyleSheet name="nes-probe-dedupe" css={SHEET} />
      </div>,
    );
    const sheets = Array.from(document.querySelectorAll("style")).filter((el) =>
      el.innerHTML.includes(".nes-probe"),
    );
    expect(sheets).toHaveLength(1);
  });

  it("arkusz stały trafia do <head> z jedną warstwą precedencji", () => {
    render(<WidgetStyleSheet name="nes-probe-head" css={SHEET} />);
    const sheet = document.head.querySelector("style[data-href='nes-probe-head']");
    expect(sheet).not.toBeNull();
    expect(sheet?.getAttribute("data-precedence")).toBe(WIDGET_SHEET_PRECEDENCE);
  });

  it("styl instancji stoi w dokumencie PO arkuszu stałym", () => {
    const { container } = render(
      <div>
        <WidgetStyleSheet name="nes-probe-order" css={SHEET} />
        <style data-instance>{".nes-probe{color:blue;}"}</style>
      </div>,
    );
    const hoisted = document.head.querySelector("style[data-href='nes-probe-order']");
    const instance = container.querySelector("style[data-instance]");
    expect(hoisted).not.toBeNull();
    expect(instance).not.toBeNull();
    // DOCUMENT_POSITION_FOLLOWING = instancja jest PO arkuszu stałym.
    expect(
      hoisted!.compareDocumentPosition(instance!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("SSR wypisuje treść arkusza raz, mimo trzech instancji", () => {
    const html = renderToStaticMarkup(
      <div>
        <WidgetStyleSheet name="nes-probe-dedupe" css={SHEET} />
        <WidgetStyleSheet name="nes-probe-dedupe" css={SHEET} />
        <WidgetStyleSheet name="nes-probe-dedupe" css={SHEET} />
      </div>,
    );
    expect(html.split(".nes-probe{color:red;}").length - 1).toBe(1);
  });
});

describe("WidgetSheetFile - arkusz trzymany w pliku", () => {
  it("HTML serwera niesie treść arkusza, a widget stoi w nim na swoim miejscu", async () => {
    const stream = await renderToReadableStream(
      <main>
        <Suspense>
          <WidgetSheetFile name="nes-probe-file" url={FILE} css={SHEET} />
          <p>widget</p>
        </Suspense>
      </main>,
    );
    const html = await new Response(stream).text();
    // Granicę z `<link>` React odkłada za `</main>` i odsłania dopiero po pobraniu pliku.
    expect(html).toMatch(/<main>.*<p>widget<\/p>.*<\/main>/s);
    expect(html).toContain(SHEET);
  });

  it("przeglądarka pobiera plik tylko wtedy, gdy arkusz nie przyszedł z serwera", () => {
    const served = document.createElement("style");
    served.dataset.href = "nes-inny nes-probe-served";
    document.head.append(served);
    render(<WidgetSheetFile name="nes-probe-served" url={`${FILE}#1`} css={null} />);
    expect(document.querySelector("link")).toBeNull();

    render(<WidgetSheetFile name="nes-probe-client" url={FILE} css={null} />);
    expect(document.querySelector("link")?.getAttribute("href")).toBe(FILE);
  });
});
