// NAPISY NA WYKRESACH Z OSIAMI nie stają na sobie ani nie wychodzą za rysunek:
// liczby przy słupkach i krokach mostka, nazwy przy końcach linii, podpisy
// pasma, celu, prognozy i bazy. Szerokości są szacowane (happy-dom nie ma
// kanwy), a szerokość kolumny podstawia `clientWidth`.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import type { Json } from "@/lib/content-model/json";
import { parseChartConfig } from "@/lib/charts/parse";
import { BAR_MAX } from "@/lib/charts/geometry";
import { CartesianChart } from "../CartesianChart";
import { Chart } from "../Chart";
import { FanChart } from "../FanChart";
import { IndexBaseChart } from "../IndexBaseChart";
import { SmallMultiplesChart } from "../SmallMultiplesChart";
import { labelRect, overlappingLabels, withCanvas } from "./svgLabels";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

type Dane = Record<string, Json>;
const cfg = (data: Dane) => parseChartConfig({ animate: false, ...data });
const all = (root: ParentNode, sel: string): Element[] => [...root.querySelectorAll(sel)];
const svgOf = (chart: React.ReactElement, width: number): Element => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  const svg = render(chart).container.querySelector("svg") as Element;
  expect(svg.getAttribute("width")).toBe(String(width));
  return svg;
};
const draw = (data: Dane, width = 720): Element =>
  svgOf(<CartesianChart config={cfg(data)} lang="pl" />, width);
/** Liczby przy słupkach i krokach mostka. */
const numbers = (svg: Element): Element[] => all(svg, "text.neh-value-label.tabular-nums");
const texts = (els: readonly Element[]): string[] => els.map((e) => labelRect(e).text);
const label = (svg: Element, text: string): Element => {
  const el = all(svg, "text").find((t) => labelRect(t).text === text);
  if (!el) throw new Error(`brak napisu „${text}”`);
  return el;
};

const LATA = Array.from({ length: 11 }, (_, i) => String(2015 + i));
const KRAJE = Array.from({ length: 27 }, (_, i) => `Kraj ${i + 1}`);
const SPADEK = KRAJE.map((_, i) => 4.12 - i * 0.13);
const ZMIANY = [1250, -900, 640, -1100, 1800, -450, 2100, -1300];
const MOSTEK = {
  kind: "waterfall",
  unit: " mln zł",
  categories: ["Budżet 2024", ...ZMIANY.map((_, i) => `Krok ${i}`), "Budżet 2025"],
  series: [{ name: "Budżet", values: [12500, ...ZMIANY, 14540] }],
};
const ZRODLO = { id: "z", author: "A", title: "B", url: "https://example.org", reliability: "A" };

describe("nazwy przy końcach linii", () => {
  it("cztery serie kończące się na zerze mają nazwy nad osią, każda w swoim wierszu", () => {
    const svg = draw({
      kind: "line",
      categories: LATA,
      series: ["Polska", "Czechy", "Litwa", "Niemcy"].map((name, k) => ({
        name,
        values: LATA.map((_, i) => (10 - i) * (k + 1)),
      })),
    });
    const names = all(svg, "[data-role='end-label']");
    expect(names).toHaveLength(4);
    expect(Math.max(...names.map((e) => labelRect(e).y))).toBeLessThanOrEqual(300);
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });

  it("nazwa serii urwanej wcześniej leży na linii drugiej serii, z obwódką", () => {
    const svg = draw({
      kind: "line",
      categories: LATA,
      series: [
        { name: "Polska", values: LATA.map((_, i) => (i < 6 ? 50 : null)) },
        { name: "Czechy", values: LATA.map(() => 50) },
      ],
    });
    const nazwa = label(svg, "Polska");
    expect(nazwa.getAttribute("stroke")).toBe("var(--card)");
    expect(label(svg, "Czechy").hasAttribute("stroke")).toBe(false);
    // Kolejność w dokumencie jest kolejnością malowania.
    const linia = all(svg, "[data-series-group='1'] path.neh-line")[0];
    expect(linia.compareDocumentPosition(nazwa)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("wartość z długą jednostką, na którą w wąskiej kolumnie brakuje miejsca, staje bez niej", () => {
    const wartosc = (width: number) => {
      cleanup();
      const svg = draw(
        {
          kind: "line",
          unit: " mld euro",
          categories: ["2023", "2024", "2025"],
          series: [{ name: "Wydatki", values: [110, 140, 175] }],
          showValues: true,
        },
        width,
      );
      const { text, right } = labelRect(all(svg, "text.neh-value-label")[0]);
      expect(right).toBeLessThanOrEqual(width);
      return text;
    };
    expect(wartosc(720)).toBe("175 mld euro");
    expect(wartosc(134)).toBe("175");
  });

  it("na telefonie legenda ramy nie znika przy starcie nawet na chwilę", () => {
    const onLegendMode = vi.fn();
    const serie = ["Polska", "Czechy"].map((name) => ({ name, values: [1, 2] }));
    const config = cfg({ kind: "line", categories: ["2024", "2025"], series: serie });
    svgOf(<CartesianChart config={config} lang="pl" onLegendMode={onLegendMode} />, 260);
    expect(onLegendMode.mock.calls.flat()).toEqual(["legend"]);
  });
});

describe("nazwy serii bez legendy", () => {
  const SERIE = [
    { name: "Wynagrodzenia realne", values: [100, 104, 109] },
    { name: "Wydajność pracy ogółem", values: [100, 102, 105] },
  ];
  const nazwy = (data: Dane, width: number) => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
    const config = cfg({ categories: ["2023", "2024", "2025"], ...data });
    const { container } = render(<Chart config={config} lang="pl" />);
    return all(container, "[data-role='end-label'], [data-role='series-end-label']").map((el) => {
      expect(labelRect(el).right).toBeLessThanOrEqual(width);
      return el.querySelector("title")?.textContent ?? labelRect(el).text;
    });
  };

  it.each(["line", "index-base"])("%s: na telefonie stoją przy liniach", (kind) => {
    const names = nazwy({ kind, series: SERIE, showLegend: false }, 260);
    expect(names.sort()).toEqual(SERIE.map((s) => s.name).sort());
  });

  it("jedna seria indeksu nie ma legendy, więc podpisuje się sama", () => {
    expect(nazwy({ kind: "index-base", series: SERIE.slice(0, 1) }, 260)).toEqual([
      "Wynagrodzenia realne",
    ]);
  });
});

describe("nazwy okresów pod osią", () => {
  const OKRESY = LATA.map((rok) => `Rok budżetowy ${rok}`);
  const okresy = (width: number, categories = OKRESY) =>
    all(
      draw(
        { kind: "line", categories, series: [{ name: "PKB", values: categories.map(() => 3) }] },
        width,
      ),
      "text",
    ).filter((el) => (el.querySelector("title")?.textContent ?? el.textContent)?.startsWith("Rok"));

  it("pierwsza i ostatnia mieszczą się w rysunku, a sąsiednia im ustępuje", () => {
    const names = okresy(687);
    const rects = names.map(labelRect);
    expect(rects[0].text).toBe(OKRESY[0]);
    expect(rects[rects.length - 1].text).toBe(OKRESY[10]);
    expect(rects[0].left).toBeGreaterThan(-0.5);
    expect(rects[rects.length - 1].right).toBeLessThan(687.5);
    expect(overlappingLabels(names)).toEqual([]);
  });

  it("skośna, na którą brakuje miejsca z lewej, jest skrócona, a pełną podaje w podpowiedzi", () => {
    const [first] = okresy(134);
    expect(first.getAttribute("transform")).toContain("rotate(-45");
    const { left, right, text } = labelRect(first);
    expect((right - left) * Math.SQRT1_2).toBeLessThanOrEqual(Number(first.getAttribute("x")));
    expect(text).toMatch(/…$/);
    expect(first.querySelector("title")?.textContent).toBe(OKRESY[0]);
  });

  const DLUGIE = [2021, 2022, 2023, 2024, 2025].map((rok) => `I kwartał ${rok} (po korekcie)`);
  const wartosci = [100, 104, 103, 106, 108];
  const pasmo = (udzial: number) => wartosci.map((v, i) => (i < 3 ? null : v * udzial));
  const dane = (kind: string) => ({
    kind,
    // Niski rysunek nie ma miejsca na skośne nazwy.
    height: 160,
    categories: DLUGIE,
    forecastFrom: kind === "fan" ? 3 : null,
    series: [
      { name: "PKB", values: wartosci },
      ...(kind === "fan"
        ? [
            { name: "Dolna", values: pasmo(0.95) },
            { name: "Górna", values: pasmo(1.05) },
          ]
        : []),
    ],
  });
  it.each([
    ["linia", <CartesianChart key="l" config={cfg(dane("line"))} lang="pl" />],
    ["wskaźnik od bazy", <IndexBaseChart key="i" config={cfg(dane("index-base"))} lang="pl" />],
    ["wachlarz", <FanChart key="w" config={cfg(dane("fan"))} lang="pl" />],
  ])("%s: długie skrajne okresy stoją oba, skrócone do miejsca na telefonie", (_, chart) => {
    const svg = svgOf(chart, 260);
    const skrajne = all(svg, "text").filter((el) =>
      DLUGIE.includes(el.querySelector("title")?.textContent ?? ""),
    );
    expect(skrajne).toHaveLength(2);
    for (const { left, right, text } of skrajne.map(labelRect)) {
      expect(text).toMatch(/^I kwar.*…$/);
      expect(left).toBeGreaterThan(-0.5);
      expect(right).toBeLessThan(260.5);
    }
    expect(overlappingLabels(skrajne)).toEqual([]);
  });

  it("jedyna kategoria nie jest szersza od rysunku", () => {
    const nazwa = "Ministerstwo Obrony Narodowej";
    const kwota = { name: "Kwota", values: [4] };
    const svg = draw({ kind: "bar", height: 160, categories: [nazwa], series: [kwota] }, 134);
    const napis = all(svg, "text").find((el) => el.querySelector("title")?.textContent === nazwa);
    const { left, right } = labelRect(napis as Element);
    expect(left).toBeGreaterThan(-0.5);
    expect(right).toBeLessThan(134.5);
  });

  it("w rankingu skraca zmierzona szerokość kolumny, a nie liczba znaków", () => {
    const nazwa = "Rodzina i polityka społeczna";
    const napisy = (naZnak: number) =>
      withCanvas(
        (text) => text.length * naZnak,
        () => {
          cleanup();
          const kwoty = [{ name: "Kwota", values: [4, 2] }];
          const svg = draw({ kind: "bar-horizontal", categories: [nazwa, "GUS"], series: kwoty });
          return texts(all(svg, "text"));
        },
      );
    expect(napisy(5)).toContain(nazwa);
    expect(napisy(8).some((text) => /^Rodzina i polit.*…$/.test(text))).toBe(true);
  });
});

describe("liczby przy słupkach", () => {
  const KOLUMNY = { kind: "bar", unit: "%", showValues: true };

  it("ujemne nie wchodzą na nazwy pod osią", () => {
    const svg = draw({
      ...KOLUMNY,
      categories: ["Polska", "Czechy", "Litwa", "Chorwacja", "Cypr", "Malta"],
      series: [{ name: "PKB", values: [4, 2, -2, -3.9, -4, -1] }],
    });
    expect(texts(numbers(svg))).toHaveLength(6);
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });

  it("w 27 kolumnach zostają te, które się mieszczą, a pierwsza i ostatnia zawsze", () => {
    const svg = draw({
      ...KOLUMNY,
      categories: KRAJE,
      series: [{ name: "Wydatki", values: SPADEK }],
    });
    const shown = texts(numbers(svg));
    expect(shown.length).toBeGreaterThan(9);
    expect(shown.length).toBeLessThan(27);
    expect([shown[0], shown[shown.length - 1]]).toEqual(["4,12", "0,74"]);
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });

  it("gdy z jednostką nie mieszczą się wszystkie, stają bez niej - jednostka jest przy osi", () => {
    const data = {
      ...KOLUMNY,
      unit: "% PKB",
      categories: ["A", "B", "C", "D", "E", "F"],
      series: [{ name: "Wydatki", values: [4, 3, 3, 2, 2, 1] }],
    };
    expect(texts(numbers(draw(data)))).toEqual([4, 3, 3, 2, 2, 1].map((v) => `${v}% PKB`));
    cleanup();
    const telefon = draw(data, 260);
    expect(texts(numbers(telefon))).toEqual(["4", "3", "3", "2", "2", "1"]);
    expect(label(telefon, "% PKB").getAttribute("data-role")).toBe("axis-unit");
  });

  it("na mostku pierwszeństwo mają stan początkowy i suma", () => {
    const svg = draw(MOSTEK, 260);
    const shown = texts(numbers(svg));
    expect(shown.length).toBeLessThan(10);
    expect([shown[0], shown[shown.length - 1]]).toEqual(["12 500", "14 540"]);
    expect(overlappingLabels(numbers(svg))).toEqual([]);
    for (const el of numbers(svg)) expect(labelRect(el).right).toBeLessThanOrEqual(260);
  });

  it("ujemne w wierszach nie wchodzą na nazwy", () => {
    const svg = draw(
      {
        kind: "bar-horizontal",
        unit: "%",
        categories: ["Irlandia", "Polska", "Niemcy", "Luksemburg"],
        series: [{ name: "PKB", values: [5.9, 3.4, -1.8, -3.5] }],
        showValues: true,
      },
      260,
    );
    expect(texts(numbers(svg))).toHaveLength(4);
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });

  it("w wąskiej kolumnie nie wychodzą za kartę", () => {
    const ranking = (values: number[]) => {
      cleanup();
      const svg = draw(
        {
          kind: "bar-horizontal",
          unit: " mld euro",
          categories: ["Luksemburg", "Portugalia"],
          series: [{ name: "Wydatki", values }],
          showValues: true,
        },
        134,
      );
      expect(overlappingLabels(all(svg, "text"))).toEqual([]);
      for (const el of numbers(svg)) expect(labelRect(el).right).toBeLessThanOrEqual(134);
      return texts(numbers(svg));
    };
    expect(ranking([175, 90])).toEqual(["175", "90"]);
    // Gdy i na same liczby brakuje miejsca, zostają w dymku i tabeli.
    expect(ranking([17_500, 12_300])).toEqual([]);
  });
});

describe("ranking w poziomie", () => {
  const ranking = (n: number) =>
    cfg({
      kind: "bar-horizontal",
      height: 240,
      categories: KRAJE.slice(0, n),
      series: [{ name: "Wydatki", values: SPADEK.slice(0, n) }],
    });

  it("rośnie z liczbą wierszy, a wysokość jest ta sama w HTML serwera i po starcie", () => {
    const ssr = renderToString(<CartesianChart config={ranking(27)} lang="pl" />);
    expect(ssr).toContain('height="486"');
    expect(ssr).toContain("height:486px");
    const svg = svgOf(<CartesianChart config={ranking(27)} lang="pl" />, 260);
    expect(svg.getAttribute("height")).toBe("486");
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });

  it("przy kilku wierszach trzyma wysokość z panelu", () => {
    const svg = svgOf(<CartesianChart config={ranking(8)} lang="pl" />, 720);
    expect(svg.getAttribute("height")).toBe("240");
  });
});

describe("podpisy pasma, celu i prognozy", () => {
  const KOLUMNY = {
    kind: "bar",
    unit: "% PKB",
    categories: ["Łotwa", "Grecja", "Dania", "Czechy", "Francja"],
    sources: [ZRODLO],
  };
  /** Prostokąty kolumn w poziomie: ścieżka zaczyna się w lewym dolnym rogu. */
  const bars = (svg: Element) =>
    all(svg, "path.neh-bar").map((e) => {
      const left = Number(/^M([\d.]+)/.exec(e.getAttribute("d") ?? "")?.[1]);
      return { left, right: left + BAR_MAX };
    });
  const onBar = (svg: Element, el: Element) => {
    const { left, right } = labelRect(el);
    return bars(svg).some((b) => left < b.right && b.left < right);
  };

  it.each([
    ["kolumnach", "bar", [3.1, 3, 2.4, 2.1, 2.2]],
    ["krokach mostka", "waterfall", [3.1, 0.4, -0.2, 0.3, 3.6]],
  ])("podpis pasma rysuje się po %s i staje w przerwie między nimi", (_, kind, values) => {
    const svg = draw({
      ...KOLUMNY,
      kind,
      series: [{ name: "Wydatki", values }],
      band: { min: 1.5, max: 2, sourceId: "z" },
    });
    const band = label(svg, "przedział");
    expect(onBar(svg, band)).toBe(false);
    const lastBar = all(svg, "path.neh-bar").pop() as Element;
    expect(lastBar.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("podpis pasma w wierszach stoi nad polem, a nie na słupkach", () => {
    const svg = draw({
      ...KOLUMNY,
      kind: "bar-horizontal",
      series: [{ name: "Wydatki", values: [3.1, 3, 2.4, 2.1, 2.2] }],
      band: { min: 1.5, max: 2, sourceId: "z" },
    });
    expect(labelRect(label(svg, "przedział")).y).toBeLessThan(30);
  });

  it("podpis celu omija liczbę i kolumnę, przy których wypadła jego linia", () => {
    const svg = draw({
      ...KOLUMNY,
      series: [{ name: "Wydatki", values: [3.1, 3, 2.4, 2.1, 2.1] }],
      target: { value: 2 },
      showValues: true,
    });
    const target = label(svg, "cel 2% PKB");
    expect(onBar(svg, target)).toBe(false);
    expect(numbers(svg)).toHaveLength(5);
    expect(overlappingLabels([target, ...numbers(svg)])).toEqual([]);
  });

  it("na mostku podpis celu schodzi pod linię, gdy nad nią wszędzie stoją kroki i liczby", () => {
    const svg = draw({ ...MOSTEK, target: { value: 13_000 } });
    const target = label(svg, "cel 13 000 mln zł");
    // Obwódkę ma tylko podpis, który stoi na znaczniku.
    expect(target.hasAttribute("stroke")).toBe(false);
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });

  it("w wierszach podpis celu mieści się obok podpisu pasma i jednostki", () => {
    const svg = draw(
      {
        ...KOLUMNY,
        kind: "bar-horizontal",
        series: [{ name: "Wydatki", values: [3.1, 3, 2.4, 2.1, 2.2] }],
        band: { min: 1.5, max: 2.5, sourceId: "z" },
        target: { value: 2 },
      },
      260,
    );
    expect(label(svg, "cel 2% PKB")).toBeTruthy();
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });

  it("podpis celu bez kolizji zostaje przy prawym końcu linii", () => {
    const svg = draw({
      kind: "line",
      categories: LATA,
      series: [{ name: "Wydatki", values: LATA.map((_, i) => i) }],
      target: { value: 4 },
    });
    const target = label(svg, "cel 4");
    expect(target.getAttribute("text-anchor")).toBe("end");
    expect(labelRect(target).right).toBeGreaterThan(690);
  });

  it("podpis celu nie wychodzi z wąskiego rysunku, a za długi oddaje jednostkę", () => {
    const cel = (unit: string) => {
      cleanup();
      const svg = draw(
        {
          kind: "bar-horizontal",
          unit,
          categories: ["Portugalia", "Luksemburg"],
          series: [{ name: "Wydatki", values: [120, 20] }],
          target: { value: 30 },
        },
        134,
      );
      const { text, left, right } = labelRect(all(svg, "[data-role='target'] text")[0]);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(134);
      return text;
    };
    expect(cel(" mld euro")).toBe("cel 30 mld euro");
    expect(cel(" mld euro rocznie na głowę")).toBe("cel 30");
  });

  it("w wąskiej kolumnie podpisy pasma i celu omijają liczby osi", () => {
    const svg = draw(
      {
        ...KOLUMNY,
        unit: " na 1000",
        categories: KRAJE.slice(0, 8),
        series: [{ name: "Lekarze", values: [6.3, 5.5, 4.5, 4.3, 4, 3.4, 3.3, 4.1] }],
        showValues: true,
        band: { min: 3.2, max: 3.6, sourceId: "z" },
        target: { value: 4 },
      },
      134,
    );
    // Skośne nazwy pod osią mają szerokość liczoną jak proste, więc zostają poza porównaniem.
    expect(overlappingLabels(all(svg, "text:not([transform])"))).toEqual([]);
  });

  it("podpis celu na słupkach cieńszych od litery ma obwódkę", () => {
    const svg = draw(
      {
        ...KOLUMNY,
        unit: " tys. osób",
        categories: KRAJE.slice(0, 9),
        series: [
          [4.2, 4.8, 4.9, 4.9, 4.8, 0.1, 5.4, 5.5, 5.5],
          [1.9, 1.8, 2.3, 2.4, 2.9, 3.1, 0, 3.7, 4.3],
          [2.3, 2.5, 3.1, 3.6, 4.1, 4.2, 4.4, 4.6, 5.3],
          [2.6, 0.1, 1.7, 1.3, 0.5, 0.1, 0.7, 1.3, 1.5],
          [1.2, 1.6, 2, 2.1, 2.3, 2.9, 3.6, 3.6, 0],
        ].map((values, k) => ({ name: LATA[k], values })),
        target: { value: 4.9 },
      },
      134,
    );
    expect(all(svg, "[data-role='target'] text")[0].hasAttribute("stroke")).toBe(true);
  });

  it("„Prognoza”, dla której za granicą brakuje miejsca, staje przed nią", () => {
    const prognoza = (forecastFrom: number, width: number) =>
      labelRect(
        label(
          draw(
            {
              kind: "line",
              categories: LATA,
              series: [{ name: "PKB", values: LATA.map((_, i) => 3 + (i % 3)) }],
              forecastFrom,
            },
            width,
          ),
          "Prognoza",
        ),
      );
    expect(prognoza(10, 260).right).toBeLessThanOrEqual(260);
    cleanup();
    // Gdzie miejsce jest, podpis stoi jak dotąd: za granicą.
    expect(prognoza(6, 720).left).toBeGreaterThan(400);
  });
});

describe("oś wartości w poziomie", () => {
  it("w wąskiej kolumnie podpisuje tyle podziałek, ile się mieści", () => {
    const svg = draw(
      {
        kind: "bar-horizontal",
        categories: ["A", "B"],
        series: [{ name: "Wydatki", values: [48_000, 21_000] }],
      },
      134,
    );
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });
});

describe("indeks od bazy", () => {
  const serie = (names: string[], values: number[][]): Dane => ({
    kind: "index-base",
    categories: ["2015", "2016", "2017", "2018"],
    series: names.map((name, k) => ({ name, values: values[k] })),
  });
  const DLUGIE = serie(
    ["Produkcja przemysłowa", "Handel detaliczny"],
    [
      [100, 110, 120, 130],
      [100, 105, 108, 112],
    ],
  );

  it("nazwy, które zabrałyby połowę rysunku, oddaje legendzie", () => {
    const onLegendMode = vi.fn();
    const chart = () => (
      <IndexBaseChart config={cfg(DLUGIE)} lang="pl" onLegendMode={onLegendMode} />
    );
    const waska = svgOf(chart(), 134);
    expect(all(waska, "[data-role='series-end-label']")).toEqual([]);
    // Ani razu „labels": legenda, która znika choćby na klatkę, szarpie treścią pod wykresem.
    expect(onLegendMode.mock.calls.flat()).toEqual(["legend"]);
    for (const el of all(waska, "text")) expect(labelRect(el).right).toBeLessThanOrEqual(134);
    cleanup();
    expect(all(svgOf(chart(), 720), "[data-role='series-end-label']")).toHaveLength(2);
    expect(onLegendMode).toHaveBeenLastCalledWith("labels");
  });

  it("na telefonie krótkie nazwy też zostają w legendzie, więc karta nie zmienia wysokości", () => {
    const onLegendMode = vi.fn();
    const krotkie = serie(
      ["Polska", "Czechy"],
      [
        [100, 110, 120, 130],
        [100, 105, 108, 112],
      ],
    );
    svgOf(<IndexBaseChart config={cfg(krotkie)} lang="pl" onLegendMode={onLegendMode} />, 294);
    expect(onLegendMode.mock.calls.flat()).toEqual(["legend"]);
  });

  it("za długi podpis bazy kończy się wielokropkiem w rysunku", () => {
    const okres = "I kwartał 2015 (po korekcie)";
    const config = cfg({ ...DLUGIE, categories: [okres, "II kw.", "III kw.", "IV kw."] });
    const svg = svgOf(<IndexBaseChart config={config} lang="pl" />, 134);
    const baza = all(svg, "text").find((el) => el.textContent?.startsWith("Baza")) as Element;
    expect(labelRect(baza).text).toMatch(/…$/);
    expect(labelRect(baza).right).toBeLessThanOrEqual(134);
    expect(baza.querySelector("title")?.textContent).toContain(okres);
  });

  it("podpis bazy ucieka nad rysunek, gdy przez jego miejsce biegnie seria", () => {
    const baza = (values: number[][]) => {
      const svg = svgOf(<IndexBaseChart config={cfg(serie(["A", "B"], values))} lang="pl" />, 720);
      const y = labelRect(label(svg, "Baza: 2015 = 100")).y;
      cleanup();
      return y;
    };
    expect(
      baza([
        [100, 104, 103, 102],
        [100, 120, 130, 140],
      ]),
    ).toBeLessThan(30);
    expect(
      baza([
        [100, 120, 130, 140],
        [100, 130, 150, 160],
      ]),
    ).toBeGreaterThan(200);
  });
});

describe("podpis celu nad wykresem poziomym", () => {
  it.each([134, 260])("na %i px nie wchodzi na jednostkę osi", (width) => {
    const svg = draw(
      {
        kind: "bar-horizontal",
        unit: " mld euro",
        categories: ["Austria", "Belgia", "Czechy"],
        series: [{ name: "Eksport", values: [120, 90, 20] }],
        target: { value: 30 },
      },
      width,
    );
    expect(all(svg, "[data-role='axis-unit']")).toHaveLength(1);
    expect(texts(all(svg, "text")).some((text) => text.startsWith("cel 30"))).toBe(true);
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });
});

describe("wachlarz", () => {
  it("„Prognoza” i podpis ostatniego kroku mieszczą się w rysunku", () => {
    const kwartaly = Array.from(
      { length: 8 },
      (_, i) => `${(i % 4) + 1}. kwartał ${2024 + (i >> 2)}`,
    );
    const svg = svgOf(
      <FanChart
        config={cfg({
          kind: "fan",
          categories: kwartaly,
          forecastFrom: 7,
          series: [
            { name: "Inflacja", values: [6, 5.5, 5, 4.6, 4.2, 3.9, 3.6, 3.4] },
            { name: "Dolna", values: [null, null, null, null, null, null, null, 2.4] },
            { name: "Górna", values: [null, null, null, null, null, null, null, 4.4] },
          ],
        })}
        lang="pl"
      />,
      260,
    );
    const napisy = all(svg, "text");
    expect(texts(napisy)).toEqual(expect.arrayContaining(["Prognoza", "4. kwartał 2025"]));
    for (const el of napisy) expect(labelRect(el).right).toBeLessThanOrEqual(260);
    expect(overlappingLabels(napisy)).toEqual([]);
  });
});

describe("wachlarz w ćwiartce strony", () => {
  it("„Prognoza” nie staje na liczbach osi ani na ścieżce", () => {
    const wartosci = [1.2e6, 1.3e6, 1.5e6, 1.6e6, 1.7e6, 1.8e6];
    const svg = svgOf(
      <FanChart
        config={cfg({
          kind: "fan",
          categories: LATA.slice(0, 6),
          forecastFrom: 4,
          series: [
            { name: "Wydatki", values: wartosci },
            { name: "Dolna", values: wartosci.map((v, i) => (i < 4 ? null : v * 0.95)) },
            { name: "Górna", values: wartosci.map((v, i) => (i < 4 ? null : v * 1.05)) },
          ],
        })}
        lang="pl"
      />,
      134,
    );
    const { left, right } = labelRect(label(svg, "Prognoza"));
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(134);
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });
});

describe("małe panele", () => {
  const panele = (series: Dane[], width: number) =>
    svgOf(
      <SmallMultiplesChart
        config={cfg({
          kind: "small-multiples",
          unit: " mln zł",
          categories: ["2023", "2024", "2025"],
          series,
          showValues: true,
        })}
        lang="pl"
      />,
      width,
    );

  it("przy stromym spadku liczba zostaje blisko swojego punktu", () => {
    const svg = panele(
      ["Polska", "Czechy", "Litwa"].map((name) => ({ name, values: [40, 43, 2] })),
      687,
    );
    const points = (all(svg, "path.neh-line")[0].getAttribute("d") ?? "").match(/[\d.]+/g) ?? [];
    const [x, y] = points.slice(-2).map(Number);
    const liczba = labelRect(all(svg, "[data-role='panel-value']")[0]);
    expect(Math.abs(y - liczba.y)).toBeLessThan(18);
    expect(x - liczba.right).toBeLessThan(liczba.right - liczba.left);
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });

  it("liczba szeregu urwanego luką nie wchodzi na nazwę sąsiedniego panelu", () => {
    const svg = panele(
      [
        { name: "Polska", values: [15_200, 18_750, null] },
        { name: "Niemcy", values: [6900, 9500, 13_090] },
        { name: "Czechy", values: [13_800, 14_700, 0] },
        { name: "Słowacja", values: [10_400, 300, 3780] },
      ],
      330,
    );
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
    const field = all(svg, "[data-role='panel-field']")[0];
    const edge = Number(field.getAttribute("x")) + Number(field.getAttribute("width"));
    expect(labelRect(all(svg, "[data-role='panel-value']")[0]).right).toBeLessThanOrEqual(edge);
  });

  it.each([
    ["osiem paneli na telefonie", 260, 8],
    ["sześć paneli w ćwiartce kolumny", 133, 6],
  ])("%s: rysunek rośnie w dół, zamiast znikać", (_name, width, count) => {
    const svg = svgOf(
      <SmallMultiplesChart
        config={cfg({
          kind: "small-multiples",
          categories: LATA,
          series: KRAJE.slice(0, count).map((name, k) => ({
            name,
            values: LATA.map((_, i) => 10 + k * 5 + i),
          })),
          showValues: true,
        })}
        lang="pl"
      />,
      width,
    );
    const fields = all(svg, "[data-role='panel-field']");
    expect(fields).toHaveLength(count);
    const number = (el: Element, name: string) => Number(el.getAttribute(name));
    for (const field of fields) {
      expect(number(field, "height")).toBeGreaterThanOrEqual(40);
      expect(number(field, "y") + number(field, "height")).toBeLessThan(number(svg, "height"));
    }
    expect(overlappingLabels(all(svg, "text"))).toEqual([]);
  });

  it("miejsce na rosnącą siatkę jest już w HTML serwera, więc karta nie skacze po starcie", () => {
    const chart = (
      <SmallMultiplesChart
        config={cfg({
          kind: "small-multiples",
          categories: LATA,
          series: KRAJE.slice(0, 8).map((name, k) => ({ name, values: LATA.map(() => k + 1) })),
        })}
        lang="pl"
      />
    );
    const drawn = Number(svgOf(chart, 260).getAttribute("height"));
    const host = document.createElement("div");
    host.innerHTML = renderToString(chart);
    const room = host.querySelector<HTMLElement>("[data-role='grid-room']")!;
    // 260 px to dwie kolumny po najmniej 96 px, czyli cztery rzędy.
    const rows = Math.ceil(room.children.length / 2);
    const px = (value: string) => Number.parseFloat(value);
    const { gridAutoRows, paddingTop, paddingBottom } = room.style;
    expect(rows * px(gridAutoRows) + px(paddingTop) + px(paddingBottom)).toBe(drawn);
  });

  it("liczba przy ostatnim pomiarze stoi nad linią, która do niego opada", () => {
    const svg = svgOf(
      <SmallMultiplesChart
        config={cfg({
          kind: "small-multiples",
          categories: ["2024", "2025"],
          series: [
            { name: "Polska", values: [90, 40] },
            { name: "Czechy", values: [80, 30] },
          ],
          showValues: true,
        })}
        lang="pl"
      />,
      720,
    );
    const [liczba] = all(svg, "[data-role='panel-value']");
    const { left, right, y } = labelRect(liczba);
    const [x1, y1, x2, y2] = (all(svg, "path.neh-line")[0].getAttribute("d") ?? "")
      .match(/[\d.]+/g)
      ?.map(Number) as number[];
    expect(right).toBeCloseTo(x2, 1);
    expect(y).toBeLessThan(y1 + ((y2 - y1) * (left - x1)) / (x2 - x1));
  });
});
