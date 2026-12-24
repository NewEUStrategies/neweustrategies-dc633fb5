import { describe, expect, it } from "vitest";
import {
  axisName,
  clipEnds,
  clipToWidth,
  labelColumnMax,
  placePointLabels,
  segmentBoxes,
  spacedTicks,
  type LabelBox,
} from "../pointLabels";

describe("spacedTicks", () => {
  const ticks = [0, 10, 20, 30, 40, 50];
  const w = () => 20;

  it("oddaje wszystkie liczby, gdy mieszczą się obok siebie", () => {
    expect(spacedTicks(ticks, w, 200)).toEqual(ticks);
  });

  it("w ciasnej osi zostawia co n-tą, ale skrajne zawsze", () => {
    expect(spacedTicks(ticks, w, 60)).toEqual([0, 20, 50]);
    expect(spacedTicks(ticks, w, 30)).toEqual([0, 50]);
  });

  it("gdy nawet skrajne wchodzą na siebie, zostaje pierwsza", () => {
    expect(spacedTicks(ticks, w, 20)).toEqual([0]);
  });

  it("oś z jedną liczbą albo bez liczb przechodzi bez zmian", () => {
    expect(spacedTicks([7], w, 100)).toEqual([7]);
    expect(spacedTicks([], w, 100)).toEqual([]);
  });
});

describe("skracanie nazw", () => {
  const measure = (text: string) => text.length * 10;

  it("mieszcząca się nazwa zostaje cała, za długa dostaje wielokropek", () => {
    expect(clipToWidth("Transport", 90, measure)).toBe("Transport");
    expect(clipToWidth("Transport", 60, measure)).toBe("Trans…");
    expect(clipToWidth("Popyt krajowy", 70, measure)).toBe("Popyt…");
  });

  it("skrajne napisy osi stoją oba: skraca się dłuższy, a dwa długie - po połowie", () => {
    expect(clipEnds(["2015", "2016", "2024"], 100, measure)).toEqual(["2015", "2016", "2024"]);
    expect(clipEnds(["Budżet uchwalony", "2016", "2024"], 100, measure)).toEqual([
      "Budże…",
      "2016",
      "2024",
    ]);
    expect(clipEnds(["Budżet uchwalony", "Rok wykonania"], 120, measure)).toEqual([
      "Budże…",
      "Rok w…",
    ]);
    expect(clipEnds(["Budżet uchwalony"], 100, measure)).toEqual(["Budżet uc…"]);
  });

  it("nazwa pod osią odsuwa się od krawędzi rysunku, zanim zostanie skrócona", () => {
    const at = (x: number, half: number) => axisName("Transport", { x, half, width: 300 }, measure);
    expect(at(150, 45)).toEqual({ text: "Transport", x: 150 });
    expect(at(280, 70)).toEqual({ text: "Transport", x: 255 });
    expect(at(10, 80)).toEqual({ text: "Transport", x: 45 });
    // Do krawędzi zostało 20 px, więc razem z lewą połową jest miejsce na siedem znaków.
    expect(at(280, 50)).toEqual({ text: "Transp…", x: 265 });
  });

  it("kolumna nazw nie wypycha rysunku z wąskiej karty", () => {
    expect(labelColumnMax(720)).toBe(180);
    expect(labelColumnMax(134)).toBeLessThan(134 - 40);
  });
});

describe("placePointLabels", () => {
  const plot = { left: 0, right: 300, top: 0, bottom: 200 };
  const dot = (x: number, y: number): LabelBox => ({
    left: x - 4,
    right: x + 4,
    top: y - 4,
    bottom: y + 4,
  });
  const place = (
    points: { x: number; y: number; width: number }[],
    busy: LabelBox[] = [],
    avoid: LabelBox[] = [],
  ) =>
    placePointLabels(points, {
      offset: 8,
      height: 12,
      plot,
      busy: [...busy, ...points.map((p) => dot(p.x, p.y))],
      avoid,
    }).map((p) => p && p.anchor);

  it("samotny punkt ma nazwę po prawej, a przy prawej krawędzi po lewej", () => {
    expect(place([{ x: 100, y: 100, width: 40 }])).toEqual(["start"]);
    expect(place([{ x: 290, y: 100, width: 40 }])).toEqual(["end"]);
  });

  it("obok kropki na skraju pola nazwa zostaje, a poza pole nie wychodzi", () => {
    expect(place([{ x: 100, y: 5, width: 40 }])).toEqual(["start"]);
    expect(place([{ x: 100, y: 195, width: 40 }])).toEqual(["start"]);
    expect(place([{ x: 100, y: 2, width: 40 }])).toEqual(["middle"]);
    expect(place([{ x: 100, y: 198, width: 40 }])).toEqual(["middle"]);
  });

  it("nazwy sąsiadów rozchodzą się na różne strony, a gdy brak miejsca, nazwy nie ma", () => {
    const cluster = [0, 6, 12, 18, 24, 30].map((dx) => ({ x: 100 + dx, y: 100, width: 40 }));
    const placed = place(cluster);
    expect(placed.slice(0, 2)).toEqual(["end", "middle"]);
    expect(placed.filter((p) => p === null).length).toBeGreaterThan(0);
  });

  it("nazwa nie staje tam, gdzie bliżej jej do cudzej kropki niż do własnej", () => {
    const x = (dx: number, width: number) => ({ x: 100 + dx, y: 100, width });
    expect(place([x(0, 40), x(3, 40)])).toEqual(["end", "start"]);
    // Odsunięta od krawędzi pola stanęłaby środkiem dokładnie nad sąsiadem.
    expect(place([x(190, 60)], [dot(268, 100)])).toEqual(["middle"]);
    expect(place([x(190, 60), x(168, 0)])).toEqual([null, null]);
  });

  it("nazwa nie staje na podpisie trendu, a linię omija, dopóki ma dokąd", () => {
    const point = [{ x: 100, y: 100, width: 40 }];
    const line = segmentBoxes({ x1: 100, y1: 100, x2: 200, y2: 100 });
    expect(place(point, [{ left: 105, right: 200, top: 90, bottom: 110 }])).toEqual(["end"]);
    expect(place(point, [], line)).toEqual(["end"]);
    expect(place(point, [], [plot])).toEqual(["start"]);
  });

  it("punkt bez nazwy niczego nie zajmuje", () => {
    expect(place([{ x: 100, y: 100, width: 0 }])).toEqual([null]);
  });
});
