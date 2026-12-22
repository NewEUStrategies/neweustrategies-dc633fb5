import { describe, expect, it } from "vitest";
import { linkAddress } from "@/lib/content/linkAddress";

describe("linkAddress", () => {
  it.each([
    ["example.org", "https://example.org"],
    ["www.example.org/raport?a=1#b", "https://www.example.org/raport?a=1#b"],
    ["  example.org  ", "https://example.org"],
    ["example.org:8080/x", "https://example.org:8080/x"],
    ["żółw.pl", "https://żółw.pl"],
    ["//cdn.example.org/x", "https://cdn.example.org/x"],
    ["redakcja@example.org", "mailto:redakcja@example.org"],
  ])("uzupełnia %s", (typed, address) => {
    expect(linkAddress(typed)).toBe(address);
  });

  it.each([
    "",
    "/kontakt",
    "#mapa",
    "?strona=2",
    "https://example.org",
    "mailto:redakcja@example.org",
    "tel:+48123456789",
    "kontakt",
  ])("nie zmienia %j", (typed) => {
    expect(linkAddress(typed)).toBe(typed);
  });
});
