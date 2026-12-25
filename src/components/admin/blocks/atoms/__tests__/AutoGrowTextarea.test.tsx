// Pole bez nowych linii (podpis, tytuł, komórka tabeli) zawija długi tekst, ale
// zapisuje jeden wiersz - tak jak zwykły `<input>`, który zastąpiło.
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AutoGrowTextarea } from "../AutoGrowTextarea";

function mount(props: { singleLine?: boolean }, start = "") {
  const saved = vi.fn();
  function Host() {
    const [value, setValue] = useState(start);
    return (
      <AutoGrowTextarea
        {...props}
        value={value}
        onChange={(e) => {
          saved(e.target.value);
          setValue(e.target.value);
        }}
      />
    );
  }
  render(<Host />);
  return { field: screen.getByRole<HTMLTextAreaElement>("textbox"), saved };
}

describe("AutoGrowTextarea", () => {
  it("singleLine: wklejone wiersze stają się jednym, a karetka zostaje za wklejką", () => {
    const { field, saved } = mount({ singleLine: true }, "koniec");
    field.focus();
    fireEvent.change(field, {
      target: { value: "Raport\n  roczny koniec", selectionStart: 16, selectionEnd: 16 },
    });
    expect(saved).toHaveBeenCalledExactlyOnceWith("Raport roczny koniec");
    expect(field.value).toBe("Raport roczny koniec");
    expect(field.selectionEnd).toBe("Raport roczny ".length);
  });

  it("singleLine: Enter nie łamie wiersza", () => {
    const { field } = mount({ singleLine: true });
    expect(fireEvent.keyDown(field, { key: "Enter" })).toBe(false);
    expect(fireEvent.keyDown(field, { key: "a" })).toBe(true);
  });

  it("zwykłe pole zachowuje nowe linie", () => {
    const { field, saved } = mount({});
    expect(fireEvent.keyDown(field, { key: "Enter" })).toBe(true);
    fireEvent.change(field, { target: { value: "a\n  b" } });
    expect(saved).toHaveBeenCalledExactlyOnceWith("a\n  b");
  });
});
