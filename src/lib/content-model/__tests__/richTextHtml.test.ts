import { describe, expect, it } from "vitest";
import { richTextHtml } from "../richTextHtml";

describe("richTextHtml", () => {
  it("pusty wiersz rozdziela akapity, pojedynczy zostaje podziałem wiersza", () => {
    expect(richTextHtml("Pierwszy\r\nwiersz\n\nDrugi akapit")).toBe(
      "<p>Pierwszy<br>wiersz</p><p>Drugi akapit</p>",
    );
    expect(richTextHtml("Jeden\nDwa\n")).toBe("Jeden<br>Dwa");
  });

  it("nierówność w tekście nie jest znacznikiem", () => {
    expect(richTextHtml("Wzrost < 5%\nSpadek > 3%")).toBe("Wzrost < 5%<br>Spadek > 3%");
  });

  it("tekst w jednym wierszu i gotowy HTML zostają bez zmian", () => {
    for (const stored of ["", "Zdanie.", "<p>Akapit</p>\n<ul><li>Punkt</li></ul>"]) {
      expect(richTextHtml(stored)).toBe(stored);
    }
  });
});
