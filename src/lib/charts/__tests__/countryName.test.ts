// Nazwy państw na mapach: zwykłe na ekranie, urzędowe tylko w plikach konturów.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countryName } from "../countryName";
import { GEO_ASSET_URL, type GeoAsset } from "../types";

const countries = Object.values(GEO_ASSET_URL).flatMap(
  (url) => (JSON.parse(readFileSync(`public${url}`, "utf8")) as GeoAsset).countries,
);

describe("nazwy państw na mapach", () => {
  it("angielska strona nie pokazuje nazw urzędowych z katalogu ISO", () => {
    const official = countries
      .map((country) => countryName(country, "en"))
      .filter((name) => /,|\bRepublic of\b(?! the Congo)|Federation/.test(name));
    expect([...new Set(official)]).toEqual([]);
    const moldova = { id: "MD", pl: "Mołdawia", en: "Moldova, Republic of" };
    expect(countryName(moldova, "en")).toBe("Moldova");
    expect(countryName(moldova, "pl")).toBe("Mołdawia");
  });
});
