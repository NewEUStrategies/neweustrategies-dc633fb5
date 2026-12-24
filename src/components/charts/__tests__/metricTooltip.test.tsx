// Dymek objaśniający wskaźnik: przypięty zostaje na ekranie, dopóki czytelnik go nie zamknie.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MetricTooltip } from "../MetricTooltip";

const metric = {
  name: "Dług/PKB",
  expansion: "Relacja długu publicznego do PKB",
  formula: "dług ÷ PKB × 100",
  measures: "Zadłużenie państwa",
  reading: "",
  levers: "",
  caution: "",
};

afterEach(() => {
  vi.useRealTimers();
});

describe("MetricTooltip", () => {
  const pin = () => {
    render(<MetricTooltip metric={metric} lang="pl" />);
    const trigger = screen.getByRole("button");
    fireEvent.focus(trigger);
    fireEvent.click(trigger);
    return trigger;
  };
  const tip = () => screen.queryByRole("tooltip");

  it("dotknięcie poza dymkiem zamyka go, a w samym dymku nie", () => {
    pin();
    fireEvent.pointerDown(tip()!);
    expect(tip()).not.toBeNull();
    fireEvent.pointerDown(document.body);
    expect(tip()).toBeNull();
  });

  it("kursor może przejść z nazwy na dymek, a po zjechaniu z dymka ten znika", () => {
    vi.useFakeTimers();
    render(<MetricTooltip metric={metric} lang="pl" />);
    fireEvent.pointerEnter(screen.getByRole("button"));
    const over = vi.spyOn(tip()!, "matches").mockReturnValue(true);
    fireEvent.pointerLeave(screen.getByRole("button"));
    act(() => vi.advanceTimersByTime(1000));
    expect(tip()).not.toBeNull();
    over.mockReturnValue(false);
    fireEvent.pointerLeave(tip()!);
    act(() => vi.advanceTimersByTime(1000));
    expect(tip()).toBeNull();
  });

  it("dymek otwarty bez kliknięcia też zamyka dotknięcie obok", () => {
    // Telefon w poziomie: dymek może zasłonić nazwę i przejąć kliknięcie.
    render(<MetricTooltip metric={metric} lang="pl" />);
    fireEvent.pointerEnter(screen.getByRole("button"));
    fireEvent.pointerDown(document.body);
    expect(tip()).toBeNull();
  });

  it("ponowne dotknięcie nazwy zamyka dymek, a następne otwiera go znowu", () => {
    const trigger = pin();
    for (const open of [false, true]) {
      fireEvent.pointerDown(trigger);
      fireEvent.click(trigger);
      expect(tip() !== null).toBe(open);
    }
  });
});
