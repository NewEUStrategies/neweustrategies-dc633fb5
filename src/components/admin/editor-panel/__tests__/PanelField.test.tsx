// Napis obok pola ma być NAZWĄ kontrolki także dla czytnika ekranu - inaczej
// panel opcji to kilkadziesiąt „pól edycji" bez nazwy (WCAG 1.3.1 i 4.1.2).
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PanelField } from "../PanelField";

describe("PanelField", () => {
  it.each([
    ["pole tekstowe", "textbox", <Input key="i" />],
    ["pole wielowierszowe", "textbox", <Textarea key="t" />],
    ["przełącznik", "switch", <Switch key="s" />],
    ["pole wyboru", "checkbox", <Checkbox key="c" />],
    ["suwak", "slider", <Slider key="r" defaultValue={[4]} />],
    [
      "lista",
      "combobox",
      <Select key="l">
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
      </Select>,
    ],
  ])("%s bierze nazwę z etykiety pola", (_label, role, control) => {
    render(<PanelField label="Szerokość">{control}</PanelField>);
    expect(screen.getByRole(role, { name: "Szerokość" })).toBeInTheDocument();
  });

  it("własna nazwa kontrolki wygrywa i nie jest ogłaszana podwójnie", () => {
    render(
      <PanelField label="Odstęp">
        <Input aria-label="Góra" />
        <Input id="wlasne" />
      </PanelField>,
    );
    expect(screen.getByRole("textbox", { name: "Góra" })).toBeInTheDocument();
    // `id` zapowiada osobne `<label htmlFor>` - nie nadpisujemy go.
    expect(document.getElementById("wlasne")).not.toHaveAttribute("aria-labelledby");
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("poza polem kontrolka nie dostaje cudzej nazwy", () => {
    render(<Input />);
    expect(screen.getByRole("textbox")).not.toHaveAttribute("aria-labelledby");
  });
});
