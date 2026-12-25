// Arkusz danych wykresu: siatka „jak w Excelu” + podgląd na żywo.
//
// Ten dialog jest jedynym miejscem, w którym redakcja wpisuje liczby do
// wykresu, więc test pilnuje trzech rzeczy naraz:
//
//  1. TŁUMACZENIE CSV <-> SIATKA w obie strony. Format widgetu to
//     „; Seria A; Seria B\n2024; 12; 8”. Zgubiony średnik albo przesunięta
//     kolumna to cudze dane pokazane pod złą serią.
//  2. PARYTET PODGLĄDU. Wykres w arkuszu MUSI dostać te same ustawienia, co
//     kanwa (legenda, siatka, etykiety, skumulowanie, wysokość, jednostka) -
//     inaczej autor akceptuje wygląd, którego czytelnik nie zobaczy. Jedynym
//     świadomym wyjątkiem jest wyłączona animacja wejścia.
//  3. LIMITY I SPÓJNOŚĆ SIATKI. Nie da się usunąć ostatniej serii ani
//     ostatniego wiersza (puste dane wykresu to pusty wykres), a dodawanie
//     zatrzymuje się na limitach `MAX_CATEGORIES` / `MAX_SERIES`.
//
// Od PR2 siatka jest wspólna z blokiem CMS (`ChartDataGrid`): komórka liczby
// trzyma SZKIC i zatwierdza go przy opuszczeniu pola (blur), Enterze albo
// Tabie - dlatego testy zmiany liczby kończą się `blur`. Zatwierdzona liczba
// i każda zmiana struktury idą do widgetu OD RAZU; odkładane (debounce) jest
// tylko pisanie nazw serii i etykiet kategorii. Usuwanie i przestawianie
// wierszy oraz serii jest w menu wiersza i kolumny.
//
// `Chart` jest atrapą wypisującą otrzymaną konfigurację - silnik wykresów ma
// własne testy, a tutaj sprawdzamy WEJŚCIE, które arkusz mu podaje.
import { afterEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import i18n from "@/lib/i18n";
import { MAX_SERIES } from "@/lib/charts/types";
import { MAX_CATEGORIES } from "@/lib/charts/parse";
import { closeChartSheet, mountChartSheet, openChartSheet } from "@/test/builder/chartSheet";
import { ChartDataSpreadsheetDialog } from "../ChartDataSpreadsheetDialog";

vi.mock("@/components/charts/Chart", () => ({
  Chart: ({ config, lang }: { config: Record<string, unknown>; lang: string }) => (
    <div data-testid="podglad" data-lang={lang} data-config={JSON.stringify(config)} />
  ),
}));

const CSV = "; Eksport; Import\n2023; 10; 5\n2024; 12; 8";

const mount = (data = CSV, content: Record<string, unknown> = {}, lang: "pl" | "en" = "pl") => {
  const sheet = mountChartSheet({ ...content, data }, lang);
  return { ...sheet, saved: () => sheet.patches.map((patch) => patch.data) };
};

/** Arkusz otwarty od razu; `saved()` to kolejne zapisy danych. */
const openSheet = (...args: Parameters<typeof mount>) => {
  const sheet = mount(...args);
  openChartSheet();
  return sheet;
};

/** Komórki liczbowe: pola z wyrównaniem do prawej (kolumny serii). */
const numberCells = (): HTMLInputElement[] =>
  Array.from(document.querySelectorAll<HTMLInputElement>("input.text-right"));

/** Pola nazw kategorii i serii - wszystkie pozostałe pola tekstowe siatki. */
const textCells = (): HTMLInputElement[] =>
  Array.from(document.querySelectorAll<HTMLInputElement>("table input:not(.text-right)"));

/** Zmiana liczby w komórce i jej zatwierdzenie (opuszczenie pola). */
const wpisz = (cell: HTMLInputElement, value: string) => {
  fireEvent.change(cell, { target: { value } });
  fireEvent.blur(cell);
};

/** Pozycja menu wiersza albo kolumny siatki. */
const menu = (trigger: string, item: string) => {
  fireEvent.click(screen.getByRole("button", { name: trigger }));
  return screen.getByRole("menuitem", { name: item });
};

const config = (): Record<string, unknown> =>
  JSON.parse(screen.getByTestId("podglad").getAttribute("data-config") ?? "{}");

describe("ChartDataSpreadsheetDialog - wczytanie CSV", () => {
  it("zamknięty pokazuje tylko przycisk otwarcia", () => {
    mount();
    expect(screen.getByRole("button", { name: "Otwórz arkusz" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("rozkłada CSV na serie, kategorie i komórki", () => {
    openSheet();
    expect(textCells().map((i) => i.value)).toEqual(["Eksport", "Import", "2023", "2024"]);
    expect(numberCells().map((i) => i.value)).toEqual(["10", "5", "12", "8"]);
  });

  it.each([
    ["pusty tekst", ""],
    ["same puste linie", "\n\n   \n"],
  ])("dla wejścia %s tworzy jedną serię i jeden wiersz", (_label, csv) => {
    openSheet(csv);
    // Pusty arkusz jest bezużyteczny - startujemy od jednej komórki, żeby
    // redaktor miał gdzie kliknąć.
    expect(textCells().map((i) => i.value)).toEqual(["Seria A", "2024"]);
    expect(numberCells()).toHaveLength(1);
  });

  it("nagłówek bez serii dostaje serię domyślną", () => {
    // Pierwsza niepusta linia jest ZAWSZE nagłówkiem. Linia bez średnika nie
    // wnosi więc żadnej serii - arkusz musi dołożyć jedną, bo inaczej nie ma
    // ani jednej kolumny do wpisania liczb.
    openSheet("2024");
    expect(textCells().map((i) => i.value)).toEqual(["Seria A", "2024"]);
  });

  it("sam nagłówek bez wiersza danych dostaje wiersz startowy", () => {
    openSheet("; Eksport");
    expect(textCells().map((i) => i.value)).toEqual(["Eksport", "2024"]);
    expect(numberCells().map((i) => i.value)).toEqual([""]);
  });

  it("brakujące komórki w wierszu są puste, nie „undefined”", () => {
    openSheet("; A; B\n2024; 12");
    expect(numberCells().map((i) => i.value)).toEqual(["12", ""]);
  });

  it("obcina serie i kategorie do limitów", () => {
    const series = Array.from({ length: MAX_SERIES + 3 }, (_, i) => `S${i}`);
    const rows = Array.from({ length: MAX_CATEGORIES + 5 }, (_, i) => `R${i}; 1`);
    openSheet(["", ...series].join("; ") + "\n" + rows.join("\n"));
    const headers = document.querySelectorAll("thead th");
    // Dwie kolumny stałe (#, kategoria) + limit serii.
    expect(headers).toHaveLength(MAX_SERIES + 2);
    expect(document.querySelectorAll("tbody tr")).toHaveLength(MAX_CATEGORIES);
  });

  it("radzi sobie z końcami linii Windows", () => {
    openSheet("; A\r\n2024; 7\r\n");
    expect(numberCells().map((i) => i.value)).toEqual(["7"]);
  });

  it("ponowne otwarcie wczytuje wartość z zewnątrz", () => {
    openSheet();
    closeChartSheet();
    openChartSheet();
    // Rehydracja przy otwarciu - inaczej arkusz pokazywałby stan z poprzedniej
    // sesji edycji, mimo że treść widgetu zmieniła się w innym polu.
    expect(numberCells().map((i) => i.value)).toEqual(["10", "5", "12", "8"]);
  });
});

describe("ChartDataSpreadsheetDialog - edycja i zapis", () => {
  it("zatwierdzona liczba trafia do CSV od razu", () => {
    const { saved } = openSheet();
    wpisz(numberCells()[0], "99");
    expect(saved().at(-1)).toBe("; Eksport; Import\n2023; 99; 5\n2024; 12; 8");
  });

  it("niezatwierdzony szkic liczby nie trafia do treści", () => {
    const { saved } = openSheet();
    fireEvent.change(numberCells()[0], { target: { value: "99" } });
    expect(saved()).toEqual([]);
  });

  it("liczba z przecinkiem dziesiętnym trafia do CSV z kropką", () => {
    const { saved } = openSheet();
    wpisz(numberCells()[0], "1 234,5");
    expect(saved().at(-1)).toBe("; Eksport; Import\n2023; 1234.5; 5\n2024; 12; 8");
  });

  it("nazwa serii propaguje CSV po debounce", async () => {
    const { saved } = openSheet();
    fireEvent.change(textCells()[0], { target: { value: "Wywóz" } });
    expect(saved()).toEqual([]);
    await waitFor(() => expect(saved()).toEqual(["; Wywóz; Import\n2023; 10; 5\n2024; 12; 8"]));
  });

  it("zmiana nazwy kategorii i serii trafia do CSV", async () => {
    const { saved } = openSheet();
    fireEvent.change(textCells()[0], { target: { value: "Wywóz" } });
    await waitFor(() => expect(saved().at(-1)).toContain("; Wywóz; Import"));
    fireEvent.change(textCells()[2], { target: { value: "2022" } });
    await waitFor(() => expect(saved().at(-1)).toContain("2022; 10; 5"));
  });

  it("ponowne otwarcie po zmianie z zewnątrz czyta nowe dane i niczego nie zapisuje", () => {
    const { saved, replace } = openSheet();
    closeChartSheet();
    replace({ data: "; Eksport; Import\n2023; 7; 5\n2024; 12; 8" });
    openChartSheet();
    expect(numberCells()[0]).toHaveValue("7");
    expect(saved()).toEqual([]);
  });

  it("echo synchronizacji, które wraca od rodzica PO kolejnej edycji, jej nie kasuje", () => {
    // Deterministyczna wersja wyścigu: rodzic oddaje pierwszą wysłaną wartość
    // dopiero wtedy, gdy autor zdążył już wpisać kolejną komórkę.
    vi.useFakeTimers();
    try {
      const saved: unknown[] = [];
      const view = (data: string) => (
        <ChartDataSpreadsheetDialog
          value={data}
          content={{ data }}
          lang="pl"
          onPatch={(patch) => saved.push(patch.data)}
        />
      );
      const { rerender } = render(view(CSV));
      openChartSheet();
      fireEvent.change(textCells()[0], { target: { value: "Wywóz" } });
      act(() => {
        vi.advanceTimersByTime(150);
      });
      const first = String(saved.at(-1));
      expect(first).toContain("; Wywóz; Import");

      fireEvent.change(textCells()[2], { target: { value: "2022" } });
      rerender(view(first));
      // Echo nie cofa arkusza do stanu sprzed drugiej edycji.
      expect(textCells()[2]).toHaveValue("2022");
      act(() => {
        vi.advanceTimersByTime(150);
      });
      expect(saved.at(-1)).toContain("2022; 10; 5");

      // Wartość zmieniona Z ZEWNĄTRZ nadal przebudowuje arkusz.
      rerender(view(CSV));
      expect(textCells()[0]).toHaveValue("Eksport");
      expect(textCells()[2]).toHaveValue("2023");
    } finally {
      vi.useRealTimers();
    }
  });

  it("„Zamknij” zapisuje edycję odłożoną w oknie debounce", () => {
    const { saved } = openSheet();
    fireEvent.change(textCells()[2], { target: { value: "2022" } });
    closeChartSheet();
    expect(saved()).toEqual(["; Eksport; Import\n2022; 10; 5\n2024; 12; 8"]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("zamknięcie bez zmian nie wywołuje zapisu", () => {
    const { saved } = openSheet();
    closeChartSheet();
    expect(saved()).toEqual([]);
  });

  it("„Przywróć” czeka na pierwszą zmianę", () => {
    openSheet();
    const reset = screen.getByRole("button", { name: "Przywróć" });
    expect(reset).toBeDisabled();
    wpisz(numberCells()[0], "1");
    expect(reset).toBeEnabled();
    fireEvent.click(reset);
    expect(reset).toBeDisabled();
  });

  it("przywrócenie cofa edycję jeszcze niezsynchronizowaną", () => {
    const { saved } = openSheet();
    fireEvent.change(textCells()[0], { target: { value: "Wywóz" } });
    fireEvent.click(screen.getByRole("button", { name: "Przywróć" }));
    expect(textCells()[0]).toHaveValue("Eksport");
    expect(saved()).toEqual([]);
  });

  // Do PR2 BŁĄD PRODUKCYJNY (był tu jako `it.fails`): echo synchronizacji
  // przesuwało punkt „Przywróć", więc po pierwszej zsynchronizowanej edycji
  // przycisk nie cofał praktycznie niczego. Punkt ustawia teraz wyłącznie
  // otwarcie arkusza, a echo własnego zapisu go nie rusza.
  it("przywrócenie wraca do stanu z OTWARCIA arkusza", () => {
    const { saved } = openSheet();
    wpisz(numberCells()[0], "1");
    fireEvent.click(screen.getByRole("button", { name: "Przywróć" }));
    expect(numberCells().map((i) => i.value)).toEqual(["10", "5", "12", "8"]);
    expect(saved().at(-1)).toBe(CSV);
  });
});

describe("ChartDataSpreadsheetDialog - struktura siatki", () => {
  it("dodaje wiersz z pustymi komórkami dla każdej serii", () => {
    openSheet();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj kategorię" }));
    expect(document.querySelectorAll("tbody tr")).toHaveLength(3);
    expect(
      numberCells()
        .slice(-2)
        .map((i) => i.value),
    ).toEqual(["", ""]);
  });

  it("dodaje serię z kolejną literą i pustą kolumną", () => {
    openSheet("; Eksport\n2024; 3");
    fireEvent.click(screen.getByRole("button", { name: "Dodaj serię" }));
    expect(textCells()[1].value).toBe("Seria B");
    expect(numberCells().map((i) => i.value)).toEqual(["3", ""]);
  });

  it("usuwa wskazany wiersz", () => {
    openSheet();
    fireEvent.click(menu("Działania na kategorii 2023", "Usuń kategorię"));
    expect(document.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(numberCells().map((i) => i.value)).toEqual(["12", "8"]);
  });

  it("usuwa wskazaną serię wraz z jej kolumną", () => {
    openSheet();
    fireEvent.click(menu("Działania na serii Eksport", "Usuń serię"));
    expect(numberCells().map((i) => i.value)).toEqual(["5", "8"]);
  });

  it("nie pozwala usunąć ostatniego wiersza ani ostatniej serii", () => {
    openSheet("; A\n2024; 1");
    // Wykres bez serii i bez kategorii to pusty wykres - pozycje menu są
    // wyłączone, a nie „miękko ignorowane”.
    expect(menu("Działania na kategorii 2024", "Usuń kategorię")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Działania na kategorii 2024" }));
    expect(menu("Działania na serii A", "Usuń serię")).toBeDisabled();
  });

  it("dodawanie zatrzymuje się na limicie serii", () => {
    const series = Array.from({ length: MAX_SERIES }, (_, i) => `S${i}`);
    openSheet(["", ...series].join("; ") + "\n2024; 1");
    expect(screen.getByRole("button", { name: "Dodaj serię" })).toBeDisabled();
  });

  it("dodawanie zatrzymuje się na limicie kategorii", () => {
    const rows = Array.from({ length: MAX_CATEGORIES }, (_, i) => `R${i}; 1`);
    openSheet("; A\n" + rows.join("\n"));
    expect(screen.getByRole("button", { name: "Dodaj kategorię" })).toBeDisabled();
  });

  it("stopka podaje oba limity", () => {
    openSheet();
    expect(
      screen.getByText(`Limit: ${MAX_CATEGORIES} kategorii, ${MAX_SERIES} serii`),
    ).toBeInTheDocument();
  });
});

describe("ChartDataSpreadsheetDialog - podgląd", () => {
  it("podgląd dostaje serie i kategorie z siatki", () => {
    openSheet(CSV, { kind: "line", unit: "mld €", title_pl: "Handel" });
    const c = config();
    expect(c.kind).toBe("line");
    expect(c.unit).toBe("mld €");
    expect(c.title).toBe("Handel");
    expect(c.categories).toEqual(["2023", "2024"]);
    expect((c.series as Array<{ name: string }>).map((s) => s.name)).toEqual(["Eksport", "Import"]);
  });

  it("nieznany rodzaj wykresu spada na słupkowy", () => {
    openSheet(CSV, { kind: "nie-ma-takiego" });
    expect(config().kind).toBe("bar");
  });

  it("brak rodzaju też daje słupkowy", () => {
    openSheet(CSV);
    expect(config().kind).toBe("bar");
    expect(config().unit).toBe("");
    expect(config().title).toBe("");
  });

  it("podgląd czyta ustawienia wyglądu z treści widgetu", () => {
    // Zapis widgetu to przełączniki "on"/"off" - podgląd czyta je tym samym
    // adapterem (`widgetChartConfig`), co widget na stronie.
    openSheet(CSV, {
      stacked: "on",
      showLegend: "off",
      showGrid: "off",
      showValues: "on",
      height: 480,
    });
    const c = config();
    expect(c.stacked).toBe(true);
    expect(c.showLegend).toBe(false);
    expect(c.showGrid).toBe(false);
    expect(c.showValues).toBe(true);
    expect(c.height).toBe(480);
  });

  it("bez treści widgetu podgląd używa wartości domyślnych wykresu", () => {
    openSheet(CSV);
    const c = config();
    expect(c.stacked).toBe(false);
    expect(c.showLegend).toBe(true);
    expect(c.showGrid).toBe(true);
    expect(c.showValues).toBe(false);
    expect(c.height).toBe(320);
  });

  it.each([
    ["powyżej zakresu", 5000, 640],
    ["poniżej zakresu", 10, 160],
    ["nieliczbowa", "wysoko", 320],
  ])("wysokość %s jest przycinana do zakresu wykresu", (_label, height, expected) => {
    openSheet(CSV, { height });
    expect(config().height).toBe(expected);
  });

  it("animacja wejścia jest w podglądzie wyłączona", () => {
    openSheet(CSV);
    // Jedyne świadome odstępstwo od parytetu z kanwą: animacja odpalana na
    // każde naciśnięcie klawisza byłaby migotaniem, nie podglądem.
    expect(config().animate).toBe(false);
  });

  it("podgląd odświeża się po edycji komórki", () => {
    openSheet();
    wpisz(numberCells()[0], "77");
    const series = config().series as Array<{ values: number[] }>;
    expect(series[0].values[0]).toBe(77);
  });

  it("podgląd rysuje się w języku treści", () => {
    openSheet(CSV, {}, "en");
    expect(screen.getByTestId("podglad").dataset.lang).toBe("en");
  });
});

describe("ChartDataSpreadsheetDialog - język interfejsu to język panelu", () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage("pl");
  });

  it("angielski panel ma angielskie napisy", async () => {
    await i18n.changeLanguage("en");
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Open data sheet" }));
    expect(screen.getByRole("dialog", { name: "Chart data sheet" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add category" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset" })).toBeInTheDocument();
  });

  it("polski panel ma polskie napisy", () => {
    openSheet();
    expect(screen.getByText("Arkusz danych wykresu")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj serię" })).toBeInTheDocument();
  });
});
