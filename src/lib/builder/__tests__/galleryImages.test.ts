// Zdjęcia galerii: dwie postacie zapisu, opis w języku strony i filtr adresów.
import { describe, expect, it } from "vitest";
import { galleryImages, galleryItems } from "../galleryImages";

describe("galleryImages", () => {
  it("czyta stary zapis (same adresy) i nowy (adres z opisem)", () => {
    const stored = ["/a.jpg", { src: "/b.jpg", alt_pl: "Most", alt_en: "Bridge" }];
    expect(galleryImages(stored, "pl")).toEqual([
      { src: "/a.jpg", alt: "" },
      { src: "/b.jpg", alt: "Most" },
    ]);
    expect(galleryImages(stored, "en")[1]?.alt).toBe("Bridge");
  });

  it("bez opisu w języku strony bierze polski", () => {
    expect(galleryImages([{ src: "/b.jpg", alt_pl: "Most" }], "en")[0]?.alt).toBe("Most");
  });

  it("nie przepuszcza adresów pustych ani niedozwolonych", () => {
    const stored = ["", "javascript:alert(1)", { src: "" }, { alt_pl: "Sam opis" }, "/a.jpg"];
    expect(galleryImages(stored, "pl")).toEqual([{ src: "/a.jpg", alt: "" }]);
  });

  it("zapis, który nie jest listą, to brak zdjęć", () => {
    for (const stored of [undefined, null, "/a.jpg", { src: "/a.jpg" }, 7]) {
      expect(galleryImages(stored, "pl")).toEqual([]);
    }
  });
});

describe("galleryItems - lista do edycji", () => {
  it("zachowuje pozycję bez zdjęcia, żeby dało się ją uzupełnić", () => {
    expect(galleryItems([{ src: "", alt_pl: "Opis" }])).toEqual([{ src: "", alt_pl: "Opis" }]);
  });

  it("pomija wpisy, które nie są ani adresem, ani pozycją", () => {
    expect(galleryItems([null, 3, ["/a.jpg"], "/a.jpg"])).toEqual([{ src: "/a.jpg" }]);
  });
});
