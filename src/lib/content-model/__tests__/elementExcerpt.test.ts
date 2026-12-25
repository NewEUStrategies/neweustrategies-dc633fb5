// Fragment treści odróżnia w drzewie i nagłówku opcji dziesięć widgetów „Tekst".
import { describe, expect, it } from "vitest";
import { elementExcerpt } from "../elementExcerpt";

describe("elementExcerpt", () => {
  it("bierze tekst w języku edytowanej wersji, a dopiero potem wspólny", () => {
    const content = { title_pl: "Raport", title_en: "Report", text: "Wspólny" };
    expect(elementExcerpt(content, "en")).toBe("Report");
    expect(elementExcerpt({ text: "Wspólny" }, "en")).toBe("Wspólny");
  });

  it("czyta tekst tak, jak widzi go czytelnik - bez znaczników i encji", () => {
    expect(elementExcerpt({ html_pl: "<p>Koszt&nbsp;<b>5 &lt; 6</b></p>" }, "pl")).toBe(
      "Koszt 5 < 6",
    );
  });

  it("pomija puste pola i wartości, które nie są tekstem", () => {
    expect(elementExcerpt({ title_pl: "<p></p>", heading: 7, caption: "Podpis" }, "pl")).toBe(
      "Podpis",
    );
    expect(elementExcerpt({ columns: 3 }, "pl")).toBe("");
    // Szablon pustego cytatu: sama kreska przed podpisem.
    expect(elementExcerpt({ html: "<p></p><cite>— </cite>" }, "pl")).toBe("");
    expect(elementExcerpt(null, "pl")).toBe("");
  });

  it("długi tekst kończy wielokropkiem w granicy, o którą prosi panel", () => {
    const excerpt = elementExcerpt({ text: "słowo ".repeat(40) }, "pl", 20);
    expect(excerpt).toHaveLength(20);
    expect(excerpt.endsWith("…")).toBe(true);
  });
});
