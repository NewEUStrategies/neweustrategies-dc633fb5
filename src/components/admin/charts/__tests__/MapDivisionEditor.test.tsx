import { useState } from "react";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { countryDetailQueryOptions } from "@/lib/charts/mapFocus";
import { widgetMapConfig } from "@/lib/charts/widgetConfig";
import { MapFocusPicker } from "../MapFocusPicker";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("zapisuje regiony obu krajów, przywraca kolor automatyczny i zachowuje dane krajowe", async () => {
  const client = new QueryClient();
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const code of ["PL", "DE"]) {
    const detail = JSON.parse(readFileSync("public/geo/adm1-v2/" + code + ".json", "utf8"));
    client.setQueryData(countryDetailQueryOptions(code).queryKey, detail);
  }
  let saved = "";
  function Editor() {
    const [data, set] = useState("");
    return (
      <MapFocusPicker
        lang="pl"
        value="PL,DE"
        showDivisions
        onDivisionsChange={() => {}}
        onFocusChange={() => {}}
        divisionData={data}
        onDivisionDataChange={(next) => {
          saved = next;
          set(next);
        }}
      />
    );
  }
  render(
    <QueryClientProvider client={client}>
      <Editor />
    </QueryClientProvider>,
  );
  expect(screen.queryByRole("searchbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Wartości i kolory regionów" }));
  const field = await screen.findByLabelText("Mazowieckie · Wartość");
  fireEvent.change(field, { target: { value: "11,5" } });
  fireEvent.keyDown(field, { key: "Enter" });
  const color = screen.getByRole("combobox", { name: "Mazowieckie · Kolor" });
  fireEvent.change(color, { target: { value: "3" } });
  const config = () =>
    widgetMapConfig({ focusCountries: "PL,DE", data: "PL;22", divisionData: saved }, "pl");
  expect(config().divisionData?.["POL-3148"]).toEqual({ value: 11.5, color: 3 });
  fireEvent.click(screen.getByRole("button", { name: "Niemcy" }));
  const berlin = await screen.findByLabelText("Berlin · Wartość");
  fireEvent.change(berlin, { target: { value: "0" } });
  fireEvent.blur(berlin);
  fireEvent.click(screen.getByRole("button", { name: "Polska" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Mazowieckie · Kolor" }), {
    target: { value: "" },
  });
  expect(config().divisionData?.["POL-3148"]).toEqual({ value: 11.5 });
  const maz = screen.getByLabelText("Mazowieckie · Wartość");
  fireEvent.change(maz, { target: { value: "" } });
  fireEvent.blur(maz);
  expect(Object.values(config().divisionData ?? {})).toEqual([{ value: 0 }]);
  expect(config().values).toEqual([{ id: "PL", value: 22 }]);
  expect(fetch).not.toHaveBeenCalled();
});
