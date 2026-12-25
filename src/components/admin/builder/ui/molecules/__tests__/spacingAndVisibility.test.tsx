// Kontrolki wspólne dla WSZYSTKICH widgetów: odstępy (padding/margin/align),
// widoczność per urządzenie i stan hover.
//
// `SpacingControl` jest tu najciekawszy, bo tłumaczy CZTERY pola na JEDEN
// skrót CSS i z powrotem. Dwa realne błędy, które ten test przypina:
//   * bezjednostkowa liczba ("10") jest w CSS IGNOROWANA (poza zerem), więc
//     panel musi dopisać `px` - inaczej redaktor wpisuje 10, zapis wygląda
//     poprawnie, a odstęp się nie zmienia;
//   * skrót musi się zwijać dokładnie tak, jak go rozwija (`parseSides`), bo
//     inaczej ponowne otwarcie panelu pokazuje inne wartości niż zapisane.
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import type { AdvancedSettings, CommonStyle, HoverStyle } from "@/lib/builder/types";
import { MutableHost, selectWithOption, optionValues } from "@/test/builder/panels";
import { enterNumber } from "@/test/numberField";
import { SpacingControl } from "../SpacingControl";
import { VisibilityControl } from "../VisibilityControl";
import { HoverControl } from "../HoverControl";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(React);
});

interface Spacing {
  padding?: HTMLInputElement[];
  margin?: HTMLInputElement[];
}

/**
 * Zwraca pola stron obu grup. Panel nie wiąże etykiet z kontrolkami (etykieta
 * jest nad polem), więc adresujemy je przez kolejność w gridzie - ta jest
 * częścią kontraktu wizualnego (góra, prawo, dół, lewo).
 */
function sideInputs(): Spacing {
  const groups = Array.from(document.querySelectorAll("div.grid-cols-4"));
  const read = (group: Element | undefined): HTMLInputElement[] =>
    group ? Array.from(group.querySelectorAll<HTMLInputElement>("input")) : [];
  return { padding: read(groups[0]), margin: read(groups[1]) };
}

function renderSpacing(style: CommonStyle = {}) {
  const applied: CommonStyle[] = [];
  render(
    <MutableHost<CommonStyle> initial={style} onApplied={(next) => applied.push(next)}>
      {(value, apply) => <SpacingControl style={value} device="desktop" onChange={apply} />}
    </MutableHost>,
  );
  return { applied, last: () => applied.at(-1) };
}

describe("SpacingControl - rozwijanie skrótu CSS", () => {
  it.each([
    ["jedna wartość", "8px", ["8px", "8px", "8px", "8px"]],
    ["dwie wartości", "8px 16px", ["8px", "16px", "8px", "16px"]],
    ["trzy wartości", "8px 16px 24px", ["8px", "16px", "24px", "16px"]],
    ["cztery wartości", "1px 2px 3px 4px", ["1px", "2px", "3px", "4px"]],
    ["nadmiar spacji", "  8px   16px  ", ["8px", "16px", "8px", "16px"]],
  ])("%s", (_label, stored, expected) => {
    renderSpacing({ padding: { desktop: stored, tablet: stored, mobile: stored } });
    const values = (sideInputs().padding ?? []).map((i) => i.value);
    expect(values).toEqual(expected);
  });

  it.each([
    ["brak zapisu", undefined],
    ["pusty napis", ""],
    ["same spacje", "   "],
  ])("pokazuje puste pola dla: %s", (_label, stored) => {
    renderSpacing(
      stored === undefined ? {} : { padding: { desktop: stored, tablet: stored, mobile: stored } },
    );
    expect((sideInputs().padding ?? []).map((i) => i.value)).toEqual(["", "", "", ""]);
  });

  it("czyta wartość z tabletu, gdy desktop jej nie ma", () => {
    renderSpacing({ padding: { tablet: "12px" } });
    // Panel pokazuje JEDNĄ wartość dla wszystkich urządzeń, więc musi umieć
    // wskazać reprezentanta - inaczej redaktor widzi pustkę i nadpisuje zapis.
    expect((sideInputs().padding ?? [])[0]?.value).toBe("12px");
  });

  it("czyta wartość z mobile, gdy nie ma ani desktopu, ani tabletu", () => {
    renderSpacing({ padding: { mobile: "4px" } });
    expect((sideInputs().padding ?? [])[0]?.value).toBe("4px");
  });
});

describe("SpacingControl - zwijanie do skrótu CSS", () => {
  it.each([
    ["liczba bez jednostki dostaje px", 0, "10", "10px"],
    ["zero zostaje zerem", 0, "0", "0"],
    ["ułamek", 0, "1.5", "1.5px"],
    ["wartość ujemna", 0, "-4", "-4px"],
    ["jednostka zachowana", 0, "2rem", "2rem"],
    ["procent zachowany", 0, "10%", "10%"],
    ["zmienna CSS zachowana", 0, "var(--gap)", "var(--gap)"],
    ["calc zachowany", 0, "calc(1rem + 2px)", "calc(1rem + 2px)"],
  ])("%s", (_label, index, typed, expected) => {
    const { last } = renderSpacing();
    enterNumber((sideInputs().padding ?? [])[index], typed);
    // Puste strony zapisują się jako jawne "0" (skrót "10px" oznaczałby odstęp
    // z każdej strony), a równe boki zwijają skrót do trzech wartości.
    expect(last()?.padding?.desktop).toBe(expected === "0" ? "0" : `${expected} 0 0`);
  });

  it.each([
    ["słowo kluczowe CSS", "auto"],
    ["wyrażenie ze znakiem", "+2"],
  ])("wpis nierozpoznany trafia do zapisu bez zmian: %s", (_label, typed) => {
    const { last } = renderSpacing();
    enterNumber((sideInputs().padding ?? [])[0], typed);
    // Panel nie jest walidatorem CSS - „auto” jest legalne dla marginesu,
    // a resztę odrzuci przeglądarka. Ważne, że panel nic tu nie „naprawia”:
    // dopisanie `px` do „+2” dałoby wartość, której nikt nie wpisał.
    expect(last()?.padding?.desktop).toBe(`${typed} 0 0`);
  });

  it("zapisuje tę samą wartość na wszystkie urządzenia", () => {
    const { last } = renderSpacing();
    enterNumber((sideInputs().padding ?? [])[0], "8");
    expect(last()?.padding).toEqual({
      desktop: "8px 0 0",
      tablet: "8px 0 0",
      mobile: "8px 0 0",
    });
  });

  it("cztery równe strony zwijają się do jednej wartości", () => {
    const { last } = renderSpacing({
      padding: { desktop: "8px 8px 8px 0", tablet: "8px 8px 8px 0", mobile: "8px 8px 8px 0" },
    });
    enterNumber((sideInputs().padding ?? [])[3], "8px");
    expect(last()?.padding?.desktop).toBe("8px");
  });

  it("para góra/dół i lewo/prawo zwija się do dwóch wartości", () => {
    const { last } = renderSpacing({
      padding: { desktop: "8px 16px 0 16px" },
    });
    enterNumber((sideInputs().padding ?? [])[2], "8px");
    expect(last()?.padding?.desktop).toBe("8px 16px");
  });

  it("równe boki zwijają się do trzech wartości", () => {
    const { last } = renderSpacing({ padding: { desktop: "8px 16px 0 16px" } });
    enterNumber((sideInputs().padding ?? [])[2], "24px");
    expect(last()?.padding?.desktop).toBe("8px 16px 24px");
  });

  it("edycja pustego zapisu zostawia go pustym", () => {
    const { last } = renderSpacing();
    enterNumber((sideInputs().padding ?? [])[0], "");
    // Cztery puste strony -> `undefined`, nie "0 0 0 0": dokument nie może
    // dostać jawnego zera tylko dlatego, że redaktor wszedł w pole i wyszedł.
    expect(last()?.padding?.desktop).toBeUndefined();
  });

  // Pusta strona zapisuje się w skrócie jako "0", więc wyczyszczenie czterech
  // pól zostawiało `padding: "0"` i powrotu do odstępu z motywu nie było.
  it("wyczyszczenie wszystkich stron zdejmuje ustawienie zamiast zapisać zero", () => {
    const { last } = renderSpacing({ padding: { desktop: "8px" } });
    for (const input of sideInputs().padding ?? []) {
      enterNumber(input, "");
    }
    expect(last()?.padding?.desktop).toBeUndefined();
    expect((sideInputs().padding ?? []).map((input) => input.value)).toEqual(["", "", "", ""]);
  });

  it("wyczyszczenie jednej strony nie rusza pozostałych, a wpisane zero zostaje", () => {
    const { last } = renderSpacing({ padding: { desktop: "8px 16px" } });
    enterNumber((sideInputs().padding ?? [])[0], "");
    expect(last()?.padding?.desktop).toBe("0 16px 8px");
    for (const input of sideInputs().padding ?? []) enterNumber(input, "0");
    expect(last()?.padding?.desktop).toBe("0");
  });

  it("margines zapisuje się niezależnie od paddingu", () => {
    const { last } = renderSpacing({ padding: { desktop: "8px" } });
    enterNumber((sideInputs().margin ?? [])[0], "12");
    expect(last()?.margin?.desktop).toBe("12px 0 0");
    expect(last()?.padding?.desktop).toBe("8px");
  });

  it("rysuje etykiety czterech stron dla obu grup", () => {
    renderSpacing();
    for (const side of ["top", "right", "bottom", "left"]) {
      expect(screen.getAllByText(`builder.common.${side}`)).toHaveLength(2);
    }
  });

  it("dopisana cyfra trafia do liczby, nie za jednostkę", () => {
    const { last } = renderSpacing();
    const [top] = sideInputs().padding ?? [];
    fireEvent.focus(top);
    fireEvent.change(top, { target: { value: "2" } });
    expect(top.value).toBe("2");
    expect(last()?.padding?.desktop).toBe("2px 0 0");
    fireEvent.change(top, { target: { value: "24" } });
    fireEvent.blur(top);
    expect(last()?.padding?.desktop).toBe("24px 0 0");
    expect(top.value).toBe("24px");
  });

  it("strzałki zmieniają stronę o 1, a z Shift o 10", () => {
    const { last } = renderSpacing({ padding: { desktop: "8px" } });
    const right = (sideInputs().padding ?? [])[1];
    fireEvent.keyDown(right, { key: "ArrowUp" });
    expect(last()?.padding?.desktop).toBe("8px 9px 8px 8px");
    fireEvent.keyDown(right, { key: "ArrowUp", shiftKey: true });
    expect(last()?.padding?.desktop).toBe("8px 19px 8px 8px");
  });

  it("strona z `calc` przeżywa edycję sąsiedniej, a skrót wpisany w jedną stronę - nie", () => {
    const { applied, last } = renderSpacing({ padding: { desktop: "calc(1rem + 2px) 8px" } });
    const [top, right] = sideInputs().padding ?? [];
    expect(top.value).toBe("calc(1rem + 2px)");
    enterNumber(right, "4");
    expect(last()?.padding?.desktop).toBe("calc(1rem + 2px) 4px calc(1rem + 2px) 8px");
    const saved = applied.length;
    enterNumber(right, "1px 2px");
    expect(applied).toHaveLength(saved);
    expect(right.value).toBe("4px");
  });
});

describe("SpacingControl - wyrównanie", () => {
  const side = (name: string) => screen.getByRole("button", { name: `editorPanel.align.${name}` });
  const pressed = () =>
    screen.getAllByRole("button", { pressed: true }).map((button) => button.textContent);

  // Lista bez zapisu pokazywała „Lewo", choć element szedł za kolumną -
  // także wtedy, gdy kolumna centrowała treść.
  it("bez zapisu mówi „Auto”, a nie „Lewo”", () => {
    renderSpacing();
    expect(pressed()).toEqual(["editorPanel.align.auto"]);
  });

  it("czyta zapisane wyrównanie", () => {
    renderSpacing({ align: { desktop: "right" } });
    expect(side("right")).toHaveAttribute("aria-pressed", "true");
  });

  it("zapisuje wyrównanie na wszystkie urządzenia, a „Auto” je zdejmuje", () => {
    const { last } = renderSpacing();
    fireEvent.click(side("center"));
    expect(last()?.align).toEqual({ desktop: "center", tablet: "center", mobile: "center" });
    fireEvent.click(side("auto"));
    expect(last()).not.toHaveProperty("align");
  });

  it("nie pokazuje wyrównania, które nic nie przesunie, ale zapisane da się cofnąć", () => {
    const label = "builder.spacing.align";
    const draw = (style?: CommonStyle) =>
      render(
        <SpacingControl style={style} device="desktop" alignable={false} onChange={() => {}} />,
      );
    draw();
    expect(screen.queryByText(label)).toBeNull();
    cleanup();
    draw({ align: { desktop: "center" } });
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});

describe("VisibilityControl", () => {
  function renderVisibility(advanced: AdvancedSettings = {}) {
    const applied: AdvancedSettings[] = [];
    render(
      <MutableHost<AdvancedSettings> initial={advanced} onApplied={(n) => applied.push(n)}>
        {(value, apply) => <VisibilityControl value={value} onChange={apply} />}
      </MutableHost>,
    );
    return { last: () => applied.at(-1) };
  }

  const device = (key: string) => screen.getByRole("button", { name: `builder.visibility.${key}` });

  it.each(["desktop", "tablet", "mobile"] as const)("ukrywa widget na urządzeniu %s", (key) => {
    const { last } = renderVisibility();
    fireEvent.click(device(key));
    expect(last()?.hideOn?.[key]).toBe(true);
  });

  it("ponowny klik przywraca widoczność", () => {
    const { last } = renderVisibility({ hideOn: { tablet: true } });
    fireEvent.click(device("tablet"));
    expect(last()?.hideOn?.tablet).toBe(false);
  });

  it("ukrycie jednego urządzenia nie rusza pozostałych", () => {
    const { last } = renderVisibility({ hideOn: { mobile: true } });
    fireEvent.click(device("desktop"));
    expect(last()?.hideOn).toEqual({ mobile: true, desktop: true });
  });

  it("przycisk mówi stan słowem i wciśnięciem, nie samym kolorem", () => {
    renderVisibility({ hideOn: { desktop: true } });
    expect(device("desktop")).toHaveTextContent("builder.visibility.hidden");
    expect(device("desktop")).toHaveAttribute("aria-pressed", "false");
    expect(device("tablet")).toHaveTextContent("builder.visibility.visible");
    expect(device("tablet")).toHaveAttribute("aria-pressed", "true");
  });

  it("brak zapisu zaawansowanego to stan w pełni widoczny", () => {
    renderVisibility();
    for (const key of ["desktop", "tablet", "mobile"]) {
      expect(device(key)).toHaveAttribute("aria-pressed", "true");
    }
  });
});

describe("HoverControl", () => {
  function renderHover(initial: HoverStyle | undefined) {
    const calls: Array<HoverStyle | undefined> = [];
    function Host() {
      return (
        <HoverControlHost
          initial={initial}
          onChange={(next) => {
            calls.push(next);
          }}
        />
      );
    }
    render(<Host />);
    return { calls, last: () => calls.at(-1) };
  }

  it("wyłączony hover nie pokazuje żadnego pola", () => {
    renderHover(undefined);
    expect(screen.getByRole("switch", { name: "builder.hover.enable" })).not.toBeChecked();
    expect(screen.queryByText("builder.hover.bg")).toBeNull();
  });

  it("włączenie zapisuje domyślny czas przejścia", () => {
    const { last } = renderHover(undefined);
    fireEvent.click(screen.getByRole("switch", { name: "builder.hover.enable" }));
    // Bez czasu przejścia hover „przeskakuje” - stąd 200 ms jako wartość
    // startowa, a nie pusty obiekt.
    expect(last()).toEqual({ transitionMs: 200 });
  });

  it("wyłączenie czyści cały stan hover", () => {
    const { last } = renderHover({ bgColor: "#fff", transitionMs: 200 });
    fireEvent.click(screen.getByRole("switch", { name: "builder.hover.enable" }));
    expect(last()).toBeUndefined();
  });

  it("włączony hover pokazuje pola i zapisuje kolory", () => {
    const { last } = renderHover({ transitionMs: 200 });
    const colorInputs = Array.from(document.querySelectorAll<HTMLInputElement>("input.font-mono"));
    fireEvent.change(colorInputs[0], { target: { value: "#101010" } });
    expect(last()?.bgColor).toBe("#101010");
    fireEvent.change(colorInputs[1], { target: { value: "#f0f0f0" } });
    expect(last()?.textColor).toBe("#f0f0f0");
  });

  // Redaktor myśli procentami, a w treści stoi mnożnik CSS.
  it.each([
    ["powiększenie", "105", 1.05],
    ["ułamek procenta", "102.5", 1.025],
    ["poniżej zakresu", "0", 0.5],
    ["puste pole zdejmuje skalę", "", undefined],
  ])("%s", (_label, typed, expected) => {
    const { last } = renderHover({ transitionMs: 200, scale: 1.03 });
    const field = screen.getByLabelText<HTMLInputElement>("builder.hover.scale");
    expect(field.value).toBe("103");
    enterNumber(field, typed);
    expect(last()?.scale).toBe(expected);
  });

  it.each([
    ["przesunięcie w pionie", "builder.hover.translateY", "-4", "-4px", "translateY"],
    ["zaokrąglenie rogów", "builder.hover.radius", "12", "12px", "borderRadius"],
  ] as const)("zapisuje %s w pikselach", (_label, name, typed, stored, key) => {
    const { last } = renderHover({ transitionMs: 200 });
    const field = screen.getByLabelText<HTMLInputElement>(name);
    enterNumber(field, typed);
    expect(last()?.[key]).toBe(stored);
    enterNumber(field, "");
    expect(last()?.[key]).toBeUndefined();
  });

  it("cień wybiera się z listy, a „Brak” go zdejmuje", () => {
    const { last } = renderHover({ transitionMs: 200 });
    const list = selectWithOption("soft");
    expect(optionValues(list)).toEqual(["none", "soft", "medium", "strong", "custom"]);
    expect(list.value).toBe("none");
    fireEvent.change(list, { target: { value: "medium" } });
    expect(last()?.shadow).toMatch(/^0 8px 24px /);
    fireEvent.change(selectWithOption("soft"), { target: { value: "none" } });
    expect(last()?.shadow).toBeUndefined();
  });

  it.each([
    ["czas przejścia", "400", 400],
    ["zero jest dopuszczalne", "0", 0],
  ])("%s", (_label, typed, expected) => {
    const { last } = renderHover({ transitionMs: 200 });
    const input = document.querySelector<HTMLInputElement>('input[placeholder="200"]');
    if (!input) throw new Error("test: brak pola czasu przejścia");
    fireEvent.change(input, { target: { value: typed } });
    expect(last()?.transitionMs).toBe(expected);
  });

  // NAPRAWIONE 2026-10-18 (był `it.fails`): pole czasu przejścia zapisywało
  // `Number.isFinite(n) && n >= 0 ? n : undefined`, a `Number("")` to ZERO -
  // wyczyszczenie pola zapisywało więc 0 ms zamiast zdjąć nadpisanie (pole
  // samo „wpisywało się" na 0, a hover tracił animację zamiast wrócić do
  // domyślnych 200 ms). Puste pole jest teraz sprawdzane jawnie, tak jak
  // sąsiednie pole skali odrzuca zero.
  it("wyczyszczenie pola czasu przejścia zdejmuje nadpisanie", () => {
    const { last } = renderHover({ transitionMs: 200 });
    const input = document.querySelector<HTMLInputElement>('input[placeholder="200"]');
    if (!input) throw new Error("test: brak pola czasu przejścia");
    fireEvent.change(input, { target: { value: "" } });
    expect(last()?.transitionMs).toBeUndefined();
    // Pole nie „wpisuje się" samo na zero - pokazuje pustkę i placeholder.
    expect(input.value).toBe("");
  });

  it("ujemny czas przejścia jest odrzucany", () => {
    const { last } = renderHover({ transitionMs: 200 });
    const input = document.querySelector<HTMLInputElement>('input[placeholder="200"]');
    if (!input) throw new Error("test: brak pola czasu przejścia");
    fireEvent.change(input, { target: { value: "-5" } });
    // Ujemne przejście nie istnieje w CSS - zapis musi zdjąć nadpisanie,
    // a nie wpisać liczbę, którą renderer przepisze do `transition-duration`.
    expect(last()?.transitionMs).toBeUndefined();
  });
});

/** Gospodarz `HoverControl`: kontrolka dostaje CAŁĄ wartość, nie mutację. */
function HoverControlHost({
  initial,
  onChange,
}: {
  initial: HoverStyle | undefined;
  onChange: (next: HoverStyle | undefined) => void;
}) {
  const [value, setValue] = useState<HoverStyle | undefined>(initial);
  return (
    <HoverControl
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}
