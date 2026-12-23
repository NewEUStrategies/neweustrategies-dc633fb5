import { describe, expect, it } from "vitest";
import { externalHref, linkAddress, linkHref, realHref } from "@/lib/content/linkAddress";

describe("linkAddress", () => {
  it.each([
    ["example.org", "https://example.org"],
    ["www.example.org/raport?a=1#b", "https://www.example.org/raport?a=1#b"],
    ["  example.org  ", "https://example.org"],
    ["example.org:8080/x", "https://example.org:8080/x"],
    ["żółw.pl", "https://żółw.pl"],
    ["//cdn.example.org/x", "https://cdn.example.org/x"],
    ["redakcja@example.org", "mailto:redakcja@example.org"],
    // Strony i pliki serwisu wpisane bez ukośnika na początku.
    ["kontakt", "/kontakt"],
    ["o-nas/zespół?rok=2026#sztab", "/o-nas/zespół?rok=2026#sztab"],
    ["../kontakt", "/kontakt"],
    ["raport.pdf", "/raport.pdf"],
    ["wp-content/raport.v2.pdf", "/wp-content/raport.v2.pdf"],
    ["example.org/raport.pdf", "https://example.org/raport.pdf"],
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
    // To nie są adresy: link z nich nie powstaje.
    "@redakcja",
    "javascript:alert(1)",
    "localhost:3000",
    "zobacz raport",
  ])("nie zmienia %j", (typed) => {
    expect(linkAddress(typed)).toBe(typed);
  });
});

describe("linkHref", () => {
  it.each([
    ["example.org", "https://example.org"],
    ["redakcja@example.org", "mailto:redakcja@example.org"],
    ["/kontakt", "/kontakt"],
    ["kontakt", "/kontakt"],
    ["?rok=2026", "?rok=2026"],
    ["#mapa", "#mapa"],
  ])("%s działa na stronie", (stored, href) => {
    expect(linkHref(stored)).toBe(href);
  });

  it.each(["", "  ", undefined, { pl: "/kontakt" }, "javascript:alert(1)", "data:text/html,x"])(
    "%j nie daje linku",
    (stored) => {
      expect(linkHref(stored)).toBe("");
    },
  );
});

describe("realHref i externalHref", () => {
  it("samo „#” liczy się jak brak adresu", () => {
    expect(realHref("#")).toBe("");
    expect(realHref("#mapa")).toBe("#mapa");
  });

  it("niepełny adres profilu nie zamienia się w podstronę serwisu", () => {
    expect(externalHref("jankowalski")).toBe("");
    expect(externalHref("linkedin.com/in/jankowalski")).toBe("https://linkedin.com/in/jankowalski");
  });
});
