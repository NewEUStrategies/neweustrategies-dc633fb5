// RODZAJE WYKRESU: JEDNA LISTA, CZTERY POWIERZCHNIE, ZERO ROZJAZDU.
//
// Lista żyje w `CHART_KINDS` (źródło, z niego jest typ `ChartKind`), w szybkim
// przełączniku nad blokiem (`lib/blocks/variants.ts`), w opcjach bloku
// (`options/forms/charts.ts`) i w schemacie widgetu (`dataVizSchemas/chart.ts`).
// Mostek był kiedyś w typie i w bloku, ale nie w przełączniku ani w schemacie:
// autor widgetu nie mógł go wybrać, a autor bloku, który raz kliknął inny
// wariant, nie miał jak do mostka wrócić. Nazwy w obu językach porównuje
// `editorFieldParity.test.ts`.
import { describe, expect, it } from "vitest";
import { BLOCK_FIELDS } from "@/components/admin/blocks/options/blockForms";
import { CHART_KINDS, isChartKind } from "@/lib/charts/types";
import { parseChartConfig } from "@/lib/charts/parse";
import { getBlockVariants } from "@/lib/blocks/variants";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";

describe("rodzaje wykresu - jedno źródło", () => {
  it("typ jest WYPROWADZONY z tablicy, nie zsynchronizowany z nią ręcznie", () => {
    // Dowód pośredni, ale wystarczający: gdyby unia była pisana ręcznie obok
    // tablicy, dałoby się mieć w tablicy napis, którego typ nie zna. Tu każdy
    // element tablicy jest z definicji rodzajem, więc `isChartKind` musi
    // przepuścić wszystkie i nie może przepuścić niczego poza nimi.
    for (const kind of CHART_KINDS) expect(isChartKind(kind)).toBe(true);
    for (const obce of ["", "bar ", "BAR", "radar", "treemap", "minimal", "sparkline"]) {
      expect(isChartKind(obce), `"${obce}" nie jest rodzajem`).toBe(false);
    }
  });

  it("lista nie zawiera rodzaju zakazanego przez specyfikację", () => {
    // Trzy zakazy bezwzględne z sekcji 1: radar (powierzchnia zależy od
    // arbitralnej kolejności osi, więc kłamie strukturalnie), dwie osie Y
    // (relacja między szeregami zależy od dobranych zakresów) i kołowy powyżej
    // pięciu kategorii (ten ostatni jest pilnowany limitem wycinków, nie
    // listą rodzajów). Radar nie ma prawa tu wejść nigdy.
    for (const zakazany of ["radar", "spider", "dual-axis", "two-axis"]) {
      expect(CHART_KINDS as readonly string[]).not.toContain(zakazany);
    }
  });
});

describe("rodzaje wykresu - obecność w KAŻDEJ powierzchni autorskiej", () => {
  it("toolbar wariantów zna każdy rodzaj", () => {
    // Toolbar zapisuje `variant`, a `variant` ma pierwszeństwo nad `kind`.
    // Rodzaj, którego tu nie ma, jest z toolbara nieosiągalny, a po kliknięciu
    // w inny wariant nie da się do niego wrócić.
    const warianty = getBlockVariants("chart");
    expect(warianty, "blok wykresu musi mieć warianty").not.toBeNull();
    const klucze = (warianty ?? []).map((v) => v.key);
    for (const kind of CHART_KINDS) {
      expect(klucze, `toolbar wariantów nie zna rodzaju ${kind}`).toContain(kind);
    }
    // I w drugą stronę: toolbar nie może oferować wariantu, którego silnik nie
    // zna - taki klik degradowałby wykres do słupków bez ostrzeżenia.
    for (const klucz of klucze) {
      expect(isChartKind(klucz), `toolbar oferuje nieznany rodzaj ${klucz}`).toBe(true);
    }
  });

  it("opcje bloku znają każdy rodzaj i żadnego spoza listy", () => {
    const pole = BLOCK_FIELDS.chart?.find((field) => field.key === "variant");
    if (pole?.type !== "select" || typeof pole.options === "function")
      throw new Error("brak listy");
    expect(pole.options.map(({ value }) => value).sort()).toEqual([...CHART_KINDS].sort());
  });

  it("schemat widgetu buildera zna każdy rodzaj", () => {
    // `WIDGET_SCHEMAS` jest indeksowany napisem, więc TypeScript nie wie, że
    // klucz `chart` istnieje - a brak schematu wykresu jest sam w sobie
    // defektem, więc asertujemy go, zamiast zamiatać `?.`.
    const schemat = WIDGET_SCHEMAS.chart;
    expect(schemat, "brak schematu widgetu wykresu").toBeTruthy();
    const pole = (schemat ?? []).find((f) => f.key === "kind");
    expect(pole, "schemat wykresu musi mieć pole kind").toBeTruthy();
    const wartosci = (pole?.options ?? []).map((o) => o.value);
    for (const kind of CHART_KINDS) {
      expect(wartosci, `schemat buildera nie zna rodzaju ${kind}`).toContain(kind);
    }
    for (const w of wartosci) {
      expect(isChartKind(w), `schemat oferuje nieznany rodzaj ${w}`).toBe(true);
    }
  });
});

describe("pierwszeństwo variant nad kind", () => {
  it("NIEZNANY variant nie kasuje jawnie wybranego rodzaju", () => {
    // REGRESJA. `variant` nie jest kluczem bloku wykresu: to generyczne pole
    // wariantu STYLU, którego inne rodzaje bloków używają na wartości w rodzaju
    // "minimal". Wcześniej wygrywał każdy niepusty napis, więc blok
    // z `kind: "donut"` i odziedziczonym `variant: "minimal"` szedł przez
    // `parseChartKind("minimal")`, a to degraduje nieznany zapis do słupków.
    // Pierścień cicho zamieniał się w kolumny, choć autor wybrał go wprost.
    const cfg = parseChartConfig({ kind: "donut", variant: "minimal", categories: ["a"] });
    expect(cfg.kind).toBe("donut");
  });

  it("ZNANY variant nadal wygrywa - toolbar nie traci funkcji", () => {
    const cfg = parseChartConfig({ kind: "donut", variant: "line", categories: ["a"] });
    expect(cfg.kind).toBe("line");
  });

  it("pusty i brakujący variant oddaje decyzję polu kind", () => {
    expect(parseChartConfig({ kind: "waterfall", variant: "", categories: ["a"] }).kind).toBe(
      "waterfall",
    );
    expect(parseChartConfig({ kind: "waterfall", categories: ["a"] }).kind).toBe("waterfall");
  });

  it("brak obu kluczy daje słupki - degradacja jest ŚWIADOMA, nie rzutem", () => {
    // Treść bloku pochodzi z bazy i może być z przyszłej albo cofniętej wersji
    // edytora. Wykres, który nie wie, czym jest, ma się narysować jako
    // najbezpieczniejsza forma, a nie wywrócić strony.
    expect(parseChartConfig({ categories: ["a"] }).kind).toBe("bar");
    // PRZYKŁAD NIEZNANEGO RODZAJU TO `radar`, NIE `boxplot`, i ta zmiana jest
    // sama w sobie dowodem, że bramka pracuje: dopóki boxplot był tylko
    // pomysłem, stał tu jako "rodzaj z przyszłej wersji edytora", a w chwili,
    // gdy wszedł do silnika, ten przypadek zapalił się na czerwono, bo
    // przestał opisywać nieznany zapis. Radar nie ma tego problemu: sekcja 1
    // zakazuje go BEZ WYJĄTKÓW (powierzchnia zależy od arbitralnej kolejności
    // osi, więc ta sama firma wygląda dobrze albo źle w zależności od
    // ustawienia), więc nigdy nie stanie się rodzajem znanym - a bramka wyżej
    // pilnuje, żeby go do listy nie dopisano.
    expect(parseChartConfig({ kind: "radar", categories: ["a"] }).kind).toBe("bar");
  });
});
