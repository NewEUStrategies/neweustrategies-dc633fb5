// Układ sieci powiązań i diagramu przepływów: nazwy rozłączne i w całości na rysunku przy każdej
// szerokości kolumny, a pasma tak grube jak węzły, z których wychodzą.
import { describe, expect, it } from "vitest";
import { estimateText, LINE_HEIGHT } from "../diagramSteps";
import { flowGraph, flowLayout, NODE_W } from "../flowLayout";
import { networkLayout } from "../networkLayout";
import { parseSankeyData } from "../parse";

interface Box {
  name: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function textBox(x: number, y: number, anchor: string, lines: readonly string[]): Box {
  const w = Math.max(...lines.map(estimateText));
  const left = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  const half = (lines.length * LINE_HEIGHT) / 2;
  return { name: lines.join(" "), left, right: left + w, top: y - half, bottom: y + half };
}

/** Pary napisów, które na siebie nachodzą, i napisy poza rysunkiem. */
function problems(boxes: Box[], width: number, height: number): string[] {
  const out = boxes.flatMap((a, i) =>
    boxes
      .slice(i + 1)
      .filter(
        (b) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5,
      )
      .map((b) => `${a.name} × ${b.name}`),
  );
  const outside = boxes.filter(
    (box) =>
      box.left < -0.5 || box.right > width + 0.5 || box.top < -0.5 || box.bottom > height + 0.5,
  );
  return [...out, ...outside.map((box) => `poza rysunkiem: ${box.name}`)];
}

const WIDTHS = [118, 211, 230, 260, 300, 338, 480, 560, 750, 1100];

describe("diagram przepływów", () => {
  const LNG = [
    "USA; Terminale UE; 56",
    "Katar; Terminale UE; 18",
    "Rosja; Terminale UE; 15",
    "Terminale UE; Europa Śr.-Wsch.; 34",
    "Terminale UE; Europa Zach.; 55",
  ];
  const SMALL = [
    "Stany Zjednoczone Ameryki; Terminal w Świnoujściu; 60",
    ...["Katar", "Norwegia", "Algieria", "Nigeria", "Trynidad i Tobago", "Oman", "Egipt"].map(
      (from, i) => `${from}; Terminal ${["Kłajpeda", "Zeebrugge", "Bilbao"][i % 3]} ${i}; 1`,
    ),
  ];
  const LONG = [
    "Stany Zjednoczone Ameryki Północnej; Europa Środkowo-Wschodnia i Bałtycka; 56",
    "Katar i Zjednoczone Emiraty Arabskie; Europa Zachodnia oraz Półwysep Iberyjski; 38",
    "Norwegia (złoża Morza Północnego); Europa Środkowo-Wschodnia i Bałtycka; 25",
  ];
  const MANY = Array.from({ length: 28 }, (_, i) => `Kraj ${i}; Region ${i % 9}; ${(i % 5) + 1}`);
  const graph = (rows: string[]) => flowGraph(parseSankeyData(rows.join("\n")), "pl");
  const layout = (rows: string[], width: number) => {
    const draw = (keyed: boolean) =>
      flowLayout(graph(rows), width, 340, LINE_HEIGHT, estimateText, keyed);
    return draw(false) ?? draw(true)!;
  };

  it.each([
    ["łańcuch", LNG],
    ["drobne przepływy", SMALL],
    ["długie nazwy", LONG],
    ["28 źródeł", MANY],
  ])("%s: nazwy nie nachodzą na siebie i mieszczą się na rysunku", (_, rows) => {
    for (const width of WIDTHS) {
      const { nodes, height } = layout(rows, width);
      const boxes = nodes.map(({ y, h, text }) =>
        textBox(text.x, y + h / 2, text.end ? "end" : "start", text.lines),
      );
      expect(problems(boxes, width, height), `${width} px`).toEqual([]);
    }
  });

  it("cel, z którego przepływ idzie dalej, jest jednym węzłem między kolumnami", () => {
    const { nodes, columns } = graph(LNG);
    expect(columns).toBe(3);
    expect(nodes.map(({ label }) => label)).toEqual([
      "USA",
      "Katar",
      "Rosja",
      "Terminale UE",
      "Europa Śr.-Wsch.",
      "Europa Zach.",
    ]);
    expect(nodes.filter(({ label }) => label === "Terminale UE")).toEqual([
      { label: "Terminale UE", column: 1, inflow: 89, outflow: 89 },
    ]);
  });

  it("obieg zamknięty zostaje w dwóch kolumnach", () => {
    const { nodes, columns } = graph(["Polska; Niemcy; 40", "Niemcy; Polska; 55"]);
    expect(columns).toBe(2);
    expect(nodes.map(({ label, column }) => `${label} ${column}`)).toEqual([
      "Polska 0",
      "Niemcy 0",
      "Niemcy 1",
      "Polska 1",
    ]);
  });

  it("pasma mają jedną skalę i dokładnie wypełniają węzeł", () => {
    const { nodes, bands } = layout(LNG, 750);
    const [usa, , , terminals] = nodes;
    expect(bands[0].width).toBeCloseTo(usa.h, 5);
    expect(bands[0].width + bands[1].width + bands[2].width).toBeCloseTo(terminals.h, 5);
    expect(bands[3].width + bands[4].width).toBeCloseTo(terminals.h, 5);
    expect(terminals.x).toBeCloseTo((750 - NODE_W) / 2, 5);
  });

  it("rośnie dopiero wtedy, gdy nazwy nie mieszczą się w ustawionej wysokości", () => {
    expect(layout(LNG, 750).height).toBe(340);
    expect(layout(MANY, 750).height).toBeGreaterThan(28 * LINE_HEIGHT);
  });
});

describe("sieć powiązań", () => {
  const INSTITUTIONS = [
    "Komisja Europejska",
    "Rada Unii Europejskiej",
    "Parlament Europejski",
    "Trybunał Sprawiedliwości UE",
    "Europejski Bank Centralny",
    "Europejska Agencja Kosmiczna",
    "Państwa członkowskie",
    "Komitet Regionów",
    "Europejski Trybunał Obrachunkowy",
    "Grupy robocze",
    "Służba Działań Zewnętrznych",
    "Agencja Frontex",
  ];
  const SHORT = ["Komisja", "Rada", "Parlament", "Państwa czł.", "Komisje", "Grupy robocze"];
  const CITIES =
    "Bruksela Sztokholm Warszawa Helsinki Berlin Tallinn Paryż Ryga Madryt Wilno Rzym Praga Ateny Bratysława Budapeszt Bukareszt Sofia Lizbona Dublin Kopenhaga".split(
      " ",
    );
  const NODES = Array.from({ length: 41 }, (_, i) => `Węzeł ${i + 1}`);
  const draw = (names: string[], width: number, keyed = false) => {
    const height = Math.min(420, width * (keyed ? 1 : 1.25));
    return {
      height,
      layout: networkLayout(names, width, height, LINE_HEIGHT, estimateText, keyed),
    };
  };

  it.each([
    ["instytucje", INSTITUTIONS],
    ["dwadzieścia miast", CITIES],
    ["krótkie nazwy", SHORT],
    ["41 węzłów", NODES],
    ["dwa węzły", SHORT.slice(0, 2)],
    ["trzy węzły", INSTITUTIONS.slice(0, 3)],
  ])("%s: nazwy albo numery nie nachodzą na siebie i mieszczą się na rysunku", (_, names) => {
    for (const width of WIDTHS) {
      const named = draw(names, width);
      const { layout, height } = named.layout ? named : draw(names, width, true);
      const boxes = layout!.nodes.flatMap(({ text }) =>
        text ? [textBox(text.x, text.y, text.anchor, text.lines)] : [],
      );
      expect(problems(boxes, width, height), `${width} px`).toEqual([]);
      // Nazwa nie zasłania żadnego węzła.
      for (const { x, y } of layout!.nodes) {
        const under = boxes.filter(
          (box) => x > box.left - 5 && x < box.right + 5 && y > box.top && y < box.bottom,
        );
        expect(under, `${width} px`).toEqual([]);
      }
    }
  });

  it("krótkie nazwy zostają przy węzłach także na telefonie", () => {
    expect(draw(SHORT, 260).layout).not.toBeNull();
    expect(draw(INSTITUTIONS, 260).layout).toBeNull();
  });

  it("napis stoi najbliżej swojego węzła, także gdy nazwę zastępuje numer", () => {
    for (const names of [INSTITUTIONS, CITIES, SHORT, NODES])
      for (const width of WIDTHS)
        for (const keyed of [false, true]) {
          const nodes = draw(names, width, keyed).layout?.nodes ?? [];
          for (const [i, { text }] of nodes.entries()) {
            if (!text) continue;
            const { left, right, top, bottom } = textBox(text.x, text.y, text.anchor, text.lines);
            const away = nodes.map(({ x, y }) =>
              Math.hypot(Math.max(left - x, x - right, 0), Math.max(top - y, y - bottom, 0)),
            );
            // Przy 41 węzłach na 118 px kropki leżą co 5 px: różnica 1 px jest tam nieuchronna.
            expect(
              away[i] - Math.min(...away),
              `${width} px, ${text.lines.join(" ")}`,
            ).toBeLessThan(keyed ? 1 : 0.01);
          }
        }
  });

  it("w pełnej kolumnie nazwy mają także sieci z kilkunastoma węzłami", () => {
    expect(draw(INSTITUTIONS, 750).layout).not.toBeNull();
    expect(draw(CITIES, 750).layout).not.toBeNull();
    // Przy czterdziestu na górze i na dole okręgu nie ma na nie miejsca.
    expect(draw(NODES, 750).layout).toBeNull();
  });
});
