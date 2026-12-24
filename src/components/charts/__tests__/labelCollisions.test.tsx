// NAPISY NA WYKRESACH nie stają na sobie ani nie wychodzą za rysunek (karta
// i pobrany obraz ucinają tam litery): w artykule (720 px), na telefonie (260)
// i w ćwiartce strony (134). Szerokości są szacowane, bo happy-dom nie ma kanwy.
// Słupki, linie i mostek sprawdza `axisLabelCollisions.test.tsx`.
import { describe, expect, it } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import type { ReactElement } from "react";
import type { Json } from "@/lib/content-model/json";
import { parseChartConfig } from "@/lib/charts/parse";
import { BeeswarmChart } from "../BeeswarmChart";
import { BoxplotChart } from "../BoxplotChart";
import { HeatmapChart } from "../HeatmapChart";
import { PercentStackedChart } from "../PercentStackedChart";
import { PieChart } from "../PieChart";
import { ScatterChart } from "../ScatterChart";
import { TornadoChart } from "../TornadoChart";
import { atWidth, labelRect, labelRows, overlappingLabels, withCanvas } from "./svgLabels";

const cfg = (data: Record<string, Json>) =>
  parseChartConfig({ kind: "bar", animate: false, ...data });
const all = (root: ParentNode, sel: string): Element[] => [...root.querySelectorAll(sel)];
const draw = (chart: ReactElement, width: number): HTMLElement =>
  atWidth(width, () => render(chart).container);
/** Treść napisów o podanej roli, wiersz po wierszu. */
const role = (root: ParentNode, name: string): string[] =>
  all(root, `[data-role='${name}']`)
    .flatMap(labelRows)
    .map((r) => r.text);

const kropki = (root: ParentNode): number[][] =>
  all(root, "circle").map((c) => ["cx", "cy"].map((attr) => Number(c.getAttribute(attr))));
/** Kropki (promień z obwódką 3,8 px) pod wierszem napisu albo bliżej niż 2 px od niego. */
const kropkiPod = (root: ParentNode, r: { left: number; right: number; y: number }) =>
  kropki(root).filter(
    ([x, y]) => x > r.left - 5.7 && x < r.right + 5.7 && y > r.y - 14.7 && y < r.y + 7.7,
  );

const seria = (n: number, from: number, step: number): number[] =>
  Array.from({ length: n }, (_, i) => from + ((i * 7) % n) * step);
const wiersze = (n: number): string[] => Array.from({ length: n }, (_, i) => `w${i + 1}`);

const TORNADO = {
  unit: " mln zł",
  categories: ["Cena gazu", "Kurs euro", "Popyt", "Podatek"],
  series: [
    { name: "Wartość niska", values: [1100, 1150, 1180, 1190] },
    { name: "Wartość wysoka", values: [1600, 1450, 1320, 1250] },
    { name: "Baza", values: [1200, 1200, 1200, 1200] },
  ],
};
const ROJ = {
  unit: " zł",
  categories: wiersze(24),
  series: ["A", "B", "C"].map((name, i) => ({ name, values: seria(24, 12_500 + i * 300, 490) })),
};
const KRAJE = {
  showValues: true,
  categories: ["Polska", "Litwa", "Łotwa", "Estonia", "Niemcy", "Francja", "Hiszpania", "Włochy"],
  series: [
    {
      name: "PKB na mieszkańca (tys. euro, parytet siły nabywczej)",
      values: [18.2, 24.1, 23.6, 24.6, 46.2, 40.1, 29.4, 34.2],
    },
    {
      name: "Wydatki na obronę jako udział w produkcie krajowym brutto",
      values: [4.1, 3.2, 3.15, 3.18, 2.1, 2.06, 1.3, 1.5],
    },
  ],
};
const OBRONA = {
  categories: wiersze(7),
  series: [
    { name: "PKB", values: [18.2, 24.1, 46.2, 40.1, 29.4, 34.2, 27.8] },
    { name: "Wydatki", values: [4.1, 3.2, 2.1, 2.06, 1.3, 1.5, 2.05] },
  ],
};
/** Dwie bliskie chmury: przy końcach odcinków nie ma miejsca na oba podpisy. */
const DWA_TRENDY = {
  categories: wiersze(14),
  series: [
    { name: "Dochód", values: wiersze(14).map((_, i) => 10 + i * 2) },
    {
      name: "Miasta",
      values: [20.8, 21.4, 21, 23.7, 24.5, 27.9, 29.9, 30.2, 31.9, 30.9, 34.4, 33.7, 36.7, 36.3],
    },
    {
      name: "Wsie",
      values: [23.8, 25.7, 26.8, 29.1, 30.1, 30.5, 29.3, 32.9, 33.2, 33.6, 34.7, 36.6, 38.5, 40.7],
    },
  ],
};
const MACIERZ = {
  unit: " mld zł",
  categories: ["2021", "2022", "2023", "2024", "2025"],
  series: [
    { name: "Nakłady na energetykę", values: [12.5, 14, 18.2, 21, 24] },
    { name: "Nakłady na transport i sieć", values: [22, 24.5, null, 31, 35] },
    { name: "Zdrowie", values: [8, 9, 9.5, 11, 12] },
  ],
};
const ODCHYLENIA = {
  unit: " mln zł",
  categories: ["Energia", "Transport", "Zdrowie", "Nauka"],
  series: [
    { name: "2021", values: [-12_500, 24_000, 8000, -4000] },
    { name: "2022", values: [14_000, -24_500, 9000, 38_000] },
  ],
};
const MILIONY = {
  unit: " zł",
  categories: Array.from({ length: 12 }, (_, i) => String(2014 + i)),
  series: ["Energia", "Transport"].map((name) => ({ name, values: seria(12, 1_250_400, 98_100) })),
};
const WOJEWODZTWA = [
  ...["dolnośląskie", "kujawsko-pomorskie", "lubelskie", "lubuskie", "łódzkie", "małopolskie"],
  ...["mazowieckie", "opolskie", "podkarpackie", "podlaskie", "pomorskie", "zachodniopomorskie"],
];
const PODZIAL = (categories: string[]) => ({
  categories,
  series: ["Przemysł", "Usługi"].map((name, i) => ({
    name,
    values: seria(categories.length, 30 + i, 4),
  })),
});
/** Trzy równoległe trendy: nad skrajnym i pod nim stoi już sąsiedni. */
const TRZY_TRENDY = {
  categories: wiersze(10),
  series: [
    { name: "Dochód", values: wiersze(10).map((_, i) => 10 + i * 3) },
    ...["Miasta", "Wsie", "Regiony"].map((name, s) => ({
      name,
      values: wiersze(10).map((_, i) => 14 + 3 * s + 1.2 * i + (i % 2 ? -0.6 : 0.6)),
    })),
  ],
};
/** Obie osie w tysiącach: „1 400 tys." zajmuje jedną trzecią ćwiartki strony. */
const TYSIACE = {
  categories: wiersze(8),
  series: [
    { name: "Ludność", values: seria(8, 210_000, 160_000) },
    { name: "Handel", values: seria(8, 12_500, 11_000) },
  ],
};
const DLUGIE = ["Bezpieczeństwo energetyczne", "Ochrona zdrowia i opieka", "Szkolnictwo wyższe"];
const PUDELKA = {
  unit: " zł",
  showValues: true,
  categories: wiersze(26),
  series: ["Polska", "Niemcy", "Francja", "Hiszpania", "Włochy", "Portugalia"].map((name, i) => ({
    name,
    values: seria(26, 1250 + i * 150, 104),
  })),
};
const UDZIALY = {
  unit: " mln zł",
  showValues: true,
  categories: ["Energetyka i bezpieczeństwo dostaw", "Transport", "Zdrowie", "Nauka", "Inne"],
  series: [{ name: "Nakłady", values: [41_250.5, 26_010.2, 19_000.1, 12_000.4, 8000.3] }],
};

const RYSUNKI: Record<string, ReactElement> = {
  tornado: <TornadoChart config={cfg(TORNADO)} lang="pl" />,
  "tornado z wartościami": (
    <TornadoChart config={cfg({ ...TORNADO, showValues: true })} lang="pl" />
  ),
  rój: <BeeswarmChart config={cfg(ROJ)} lang="pl" />,
  "rozrzut z nazwami": <ScatterChart config={cfg(KRAJE)} lang="pl" />,
  "rozrzut z dwoma trendami": <ScatterChart config={cfg(DWA_TRENDY)} lang="pl" />,
  "rozrzut w tysiącach": <ScatterChart config={cfg(TYSIACE)} lang="pl" />,
  "mapa ciepła z luką": <HeatmapChart config={cfg(MACIERZ)} lang="pl" />,
  "mapa ciepła obu znaków": <HeatmapChart config={cfg(ODCHYLENIA)} lang="pl" />,
  "mapa ciepła w milionach": <HeatmapChart config={cfg(MILIONY)} lang="pl" />,
  "mapa ciepła z długimi nazwami kolumn": (
    <HeatmapChart
      config={cfg(PODZIAL(WOJEWODZTWA.map((nazwa) => `Województwo ${nazwa}`)))}
      lang="pl"
    />
  ),
  "stos 100%": <PercentStackedChart config={cfg(PODZIAL(WOJEWODZTWA))} lang="pl" />,
  "niski stos z dwiema nazwami": (
    <PercentStackedChart config={cfg({ ...PODZIAL(DLUGIE.slice(0, 2)), height: 200 })} lang="pl" />
  ),
  "niski stos z trzema nazwami": (
    <PercentStackedChart config={cfg({ ...PODZIAL(DLUGIE), height: 200 })} lang="pl" />
  ),
  pudełkowy: <BoxplotChart config={cfg(PUDELKA)} lang="pl" />,
  pierścień: <PieChart config={cfg({ ...UDZIALY, kind: "donut" })} lang="pl" />,
  koło: <PieChart config={cfg({ ...UDZIALY, kind: "pie" })} lang="pl" />,
};

describe.each(Object.keys(RYSUNKI))("%s", (nazwa) => {
  it.each([720, 260, 134])("napisy mają osobne miejsca przy szerokości %i px", (width) => {
    // Napisy obrócone (tytuł osi pionowej, skośne nazwy) mają własne testy.
    const napisy = all(draw(RYSUNKI[nazwa], width), "svg text:not([transform])");
    expect(napisy.length).toBeGreaterThan(0);
    expect(overlappingLabels(napisy)).toEqual([]);
    // W ćwiartce strony skrajna liczba osi może wejść na margines karty (16 px).
    const luz = width === 134 ? 16 : 0.5;
    expect(napisy.flatMap(labelRows).filter((r) => r.left < -luz || r.right > width + luz)).toEqual(
      [],
    );
  });
});

describe("co ustępuje, gdy brakuje miejsca", () => {
  it("tornado: z liczb schodzi jednostka, potem całe liczby, a przy bazie zostaje sama wartość", () => {
    const tornado = RYSUNKI["tornado z wartościami"];
    expect(role(draw(tornado, 720), "leg-label")).toContain("1100 mln zł");
    expect(role(draw(tornado, 260), "leg-label")).toContain("1100");
    const waskie = draw(tornado, 134);
    expect(role(waskie, "leg-label")).toEqual([]);
    expect(role(waskie, "base-label")).toEqual(["1200 mln zł"]);
    expect(waskie.querySelector("[data-role='base-label'] title")?.textContent).toBe(
      "Wynik bazowy: 1200 mln zł",
    );
  });

  it("tornado: przy długiej jednostce zostaje sama liczba bazy", () => {
    const dane = { ...TORNADO, unit: " MWh na mieszkańca" };
    const root = draw(<TornadoChart config={cfg(dane)} lang="pl" />, 134);
    expect(role(root, "base-label")).toEqual(["1200"]);
  });

  it("rój: liczebność skraca się do „n =”", () => {
    const n = (width: number) =>
      all(draw(RYSUNKI["rój"], width), ".neh-bee-n").map((e) => labelRect(e).text);
    expect(n(720)).toEqual(Array(3).fill("Obserwacje 24"));
    expect(n(260)).toEqual(Array(3).fill("n = 24"));
  });

  it.each([
    ["rozrzut z nazwami", [720, 260, 134]],
    ["rozrzut z dwoma trendami", [720, 260]],
  ] as const)("%s: podpisy trendów i nazwy omijają kropki", (nazwa, widths) => {
    for (const width of widths) {
      const root = draw(RYSUNKI[nazwa], width);
      const napisy = all(root, "[data-role='trend-label'], [data-role='point-label']");
      expect(napisy.length).toBeGreaterThan(1);
      expect(napisy.flatMap(labelRows).flatMap((r) => kropkiPod(root, r))).toEqual([]);
    }
  });

  it.each([720, 260])("rozrzut: podpis trendu ma barwę swojej chmury (%i px)", (width) => {
    // Podpis środkowego trendu nie ma miejsca, z którego do swojej prostej byłoby bliżej.
    const root = draw(<ScatterChart config={cfg(TRZY_TRENDY)} lang="pl" />, width);
    const podpisy = all(root, "[data-role='trend-label']");
    expect(podpisy).toHaveLength(3);
    expect(new Set(podpisy.map((el) => el.getAttribute("fill"))).size).toBe(3);
    expect(podpisy.flatMap(labelRows).flatMap((r) => kropkiPod(root, r))).toEqual([]);
  });

  it.each([720, 260, 134])("rozrzut: nazwa stoi najbliżej własnej kropki (%i px)", (width) => {
    const root = draw(RYSUNKI["rozrzut z nazwami"], width);
    for (const el of all(root, "[data-role='point-label']")) {
      const [x, y] = ["x", "y"].map((attr) => Number(el.getAttribute(attr)));
      const daleko = kropki(root).map(([cx, cy]) => Math.hypot(cx - x, cy - (y - 3.5)));
      expect(KRAJE.categories[daleko.indexOf(Math.min(...daleko))]).toBe(el.textContent);
    }
  });

  it("rozrzut: podpis trendu prawie tak szeroki jak pole też omija kropki", () => {
    // Zmierzone napisy są o ok. 30% węższe od szacowanych: w ćwiartce strony podpis
    // mieści się wtedy w jednym wierszu i odsunąć go można tylko w pionie.
    withCanvas(
      (text) => text.length * 4.65,
      () => {
        const root = draw(<ScatterChart config={cfg(OBRONA)} lang="pl" />, 134);
        const rows = labelRows(root.querySelector("[data-role='trend-label']") as Element);
        expect(rows.map((r) => r.text)).toEqual(["R² = 0,37 · n = 7"]);
        expect(kropkiPod(root, rows[0])).toEqual([]);
      },
    );
  });

  it("rozrzut: nazwa osi dłuższa od rysunku jest skrócona, a pełna stoi w podpowiedzi", () => {
    const root = draw(RYSUNKI["rozrzut z nazwami"], 260);
    KRAJE.series.forEach(({ name }, i) => {
      const os = root.querySelector(`[data-role='axis-${"xy"[i]}-title']`) as Element;
      const { text, left, right } = labelRect(os);
      expect(right - left).toBeLessThanOrEqual([260, 320][i]);
      expect(text).toMatch(/…$/);
      expect(os.querySelector("title")?.textContent).toBe(name);
      // Nazwa osi X nie wchodzi na obróconą nazwę osi Y przy lewej krawędzi.
      if (i === 0) expect(left).toBeGreaterThan(11);
    });
  });

  it("mapa ciepła: liczba szersza od komórki przechodzi na zapis skrócony, legenda na dwa wiersze", () => {
    const cztery = { ...MILIONY, categories: MILIONY.categories.slice(0, 4) };
    const pelne = draw(<HeatmapChart config={cfg(cztery)} lang="pl" />, 720);
    expect(role(pelne, "cell-value")).toContain("1 250 400");
    expect(role(draw(RYSUNKI["mapa ciepła w milionach"], 720), "cell-value")).toContain("1,3 mln");
    const luka = RYSUNKI["mapa ciepła z luką"];
    expect(role(draw(luka, 720), "legend-head")).toEqual(["Skala (mld zł) · Komórki 14"]);
    expect(role(draw(luka, 134), "legend-head")).toEqual(["Skala (mld zł)", "Komórki 14"]);
  });

  it.each([
    // Komórka ma 52,7 px: „1 250 400" zostawiłoby 1,4 px prześwitu, a „1,3 mln" - 0,9 px.
    ["na zapis skrócony", 5.7, ["1,3 mln"]],
    ["do dymka", 7.4, []],
  ])("mapa ciepła: liczba dzielona włosem od sąsiedniej przechodzi %s", (_, znak, pierwsza) => {
    withCanvas(
      (text) => text.length * znak,
      () => {
        const root = draw(RYSUNKI["mapa ciepła w milionach"], 720);
        expect(role(root, "cell-value").slice(0, 1)).toEqual(pierwsza);
      },
    );
  });

  it("mapa ciepła: w najniższym wykresie legenda zostaje na rysunku, a jej długi tytuł jest skrócony", () => {
    const niska = { ...MACIERZ, height: 160, unit: " MWh na mieszkańca rocznie" };
    const root = draw(<HeatmapChart config={cfg(niska)} lang="pl" />, 134);
    const dol = all(root, "[data-role^='legend']").map((el) =>
      el.tagName === "rect"
        ? Number(el.getAttribute("y")) + Number(el.getAttribute("height"))
        : Math.max(...labelRows(el).map((r) => r.y)),
    );
    expect(dol.length).toBeGreaterThan(3);
    expect(Math.max(...dol)).toBeLessThanOrEqual(160);
    const glowa = root.querySelector("[data-role='legend-head']") as Element;
    expect(role(root, "legend-head")[0]).toMatch(/^Skala \(MWh.*…$/);
    expect(glowa.querySelector("title")?.textContent).toBe("Skala (MWh na mieszkańca rocznie)");
  });

  it("pudełkowy: mediana stoi obok pudła, potem w nim, a na końcu tylko w dymku", () => {
    const dwie = { ...PUDELKA, series: PUDELKA.series.slice(0, 2) };
    const obok = draw(<BoxplotChart config={cfg(dwie)} lang="pl" />, 720);
    const w = draw(RYSUNKI["pudełkowy"], 720);
    const kotwice = (root: HTMLElement) =>
      all(root, "[data-role='median-label']").map((e) => e.getAttribute("text-anchor"));
    expect(kotwice(obok)).toEqual(["start", "start"]);
    expect(kotwice(w)).toEqual(Array(6).fill("middle"));
    expect(kotwice(draw(RYSUNKI["pudełkowy"], 260))).toEqual([]);
    expect(role(w, "group-n")[0]).toBe("Obserwacje 26");
    const telefon = draw(RYSUNKI["pudełkowy"], 260);
    expect([...role(telefon, "group-n-head"), role(telefon, "group-n")[0]]).toEqual(["n =", "26"]);
  });

  it("pierścień: suma i nazwa wskazanego wycinka mieszczą się w otworze", () => {
    for (const width of [720, 260, 134]) {
      const root = draw(RYSUNKI["pierścień"], width);
      const otwor = 2 * 0.62 * (Math.min(width, 320) / 2 - 12);
      const wOtworze = () => {
        for (const r of all(root, "g.neh-fade text").flatMap(labelRows)) {
          expect(r.right - r.left).toBeLessThan(otwor);
        }
      };
      wOtworze();
      fireEvent.focus(all(root, "[data-role='slice']")[0]);
      expect(all(root, "g.neh-fade text")[1].textContent).toMatch(/^Energ/);
      wOtworze();
    }
  });

  it.each([134, 125])("pierścień w ćwiartce (%i px): każdy udział leży na swoim łuku", (width) => {
    // Jasna cyfra poza łukiem znika na jasnej płycie.
    const dane = { ...UDZIALY, kind: "donut", palette: "categorical", showValues: false };
    const root = draw(<PieChart config={cfg(dane)} lang="pl" />, width);
    const luk = all(root, "[data-role='slice']")[0].getAttribute("d") ?? "";
    const [zewnetrzny, wewnetrzny] = [...luk.matchAll(/A([\d.]+)/g)].map((m) => Number(m[1]));
    const udzialy = all(root, "text.neh-value-label").flatMap(labelRows);
    expect(udzialy.map((r) => r.text)).toEqual(["39%", "24%", "18%"]);
    for (const { left, right, y } of udzialy) {
      const rogi = [left, right].flatMap((x) =>
        [y - 4, y].map((wys) => Math.hypot(x - width / 2, wys - 160)),
      );
      expect(Math.max(...rogi)).toBeLessThanOrEqual(zewnetrzny + 0.5);
      expect(Math.min(...rogi)).toBeGreaterThanOrEqual(wewnetrzny - 0.5);
    }
  });

  it("klucz pod tarczą: kolumna mieści całą liczbę, a za długa jednostka zostawia miejsce nazwie", () => {
    const kolumna = (unit: string): number => {
      const dane = {
        unit,
        categories: ["Energia"],
        series: [{ name: "Kwota", values: [41250.5] }],
      };
      const root = draw(<PieChart config={cfg({ kind: "donut", ...dane })} lang="pl" />, 260);
      const klucz = root.querySelector<HTMLElement>("table.neh-pie-key");
      return Number.parseFloat(klucz?.style.getPropertyValue("--pie-value-w") ?? "");
    };
    // W przeglądarce „41 250,5 mln zł" ma 85 px.
    expect(kolumna(" mln zł")).toBeGreaterThanOrEqual(86);
    const waska = kolumna(" tys. ton ekwiwalentu dwutlenku węgla");
    expect(waska).toBeGreaterThan(50);
    expect(waska).toBeLessThanOrEqual(112);
  });

  it("stos 100%: udział ma obwódkę w kolorze karty, więc czyta się na ciemnym segmencie", () => {
    const dane = PODZIAL(["Mazowieckie", "Śląskie"]);
    const root = draw(<PercentStackedChart config={cfg(dane)} lang="pl" />, 720);
    const udzialy = all(root, "[data-role='segment-label']");
    expect(udzialy.length).toBeGreaterThan(2);
    for (const el of udzialy) {
      expect(el.getAttribute("stroke")).toBe("var(--card)");
      expect(el.getAttribute("paint-order")).toBe("stroke");
    }
  });

  it("stos 100%: skośna nazwa odsuwa pole od krawędzi, a za długa na to jest skrócona", () => {
    const pierwsza = (categories: string[]): string => {
      const root = draw(<PercentStackedChart config={cfg(PODZIAL(categories))} lang="pl" />, 260);
      const skosne = all(root, "svg text[transform]");
      expect(skosne.length).toBeGreaterThan(1);
      for (const el of skosne) {
        const { left, right } = labelRect(el);
        expect(right - (right - left) * Math.SQRT1_2).toBeGreaterThanOrEqual(0);
      }
      expect(skosne[0].querySelector("title")?.textContent ?? categories[0]).toBe(categories[0]);
      return labelRect(skosne[0]).text;
    };
    const miesiace = Array.from({ length: 24 }, (_, i) => `styczeń ${2001 + i}`);
    expect(pierwsza(miesiace)).toBe("styczeń 2001");
    expect(pierwsza(WOJEWODZTWA.map((nazwa) => `Województwo ${nazwa}`))).toMatch(/^Woj.*…$/);
  });
});
