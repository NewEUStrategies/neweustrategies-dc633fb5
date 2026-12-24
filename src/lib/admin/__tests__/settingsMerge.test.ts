import { describe, expect, it } from "vitest";
import { mergeEdits, sameJson } from "@/lib/admin/settingsMerge";

describe("mergeEdits - na świeży wiersz wchodzą tylko zmiany formularza", () => {
  const base = {
    title: "A",
    header: { layout: "layout-1", search: { enabled: true, mode: "standalone" } },
    same_as: ["https://a.example"],
  };

  it("pole nietknięte zostaje takie, jakie zapisał ktoś inny - także zagnieżdżone", () => {
    const fresh = {
      title: "Z drugiej karty",
      header: { layout: "layout-6", search: { enabled: true, mode: "standalone" } },
      same_as: ["https://a.example", "https://b.example"],
    };
    const next = { ...base, header: { ...base.header, search: { enabled: false, mode: "x" } } };
    expect(mergeEdits(fresh, base, next)).toEqual({
      ...fresh,
      header: { layout: "layout-6", search: { enabled: false, mode: "x" } },
    });
  });

  it("tablica jest jedną wartością: zmieniona wchodzi w całości", () => {
    const fresh = { ...base, same_as: ["https://obca.example"] };
    expect(mergeEdits(fresh, base, { ...base, same_as: [] })).toMatchObject({ same_as: [] });
  });

  it("wartości fałszywe są decyzją, nie brakiem", () => {
    expect(mergeEdits({ n: 5, s: "x" }, { n: 5, s: "x" }, { n: 0, s: "" })).toEqual({
      n: 0,
      s: "",
    });
  });

  it("klucz spoza wąskiego szkicu zostaje, a brakujący w bazie dopisuje się z formularza", () => {
    const fresh = { buttons: { radius: 8 } };
    expect(mergeEdits(fresh, { logo: { main: "" } }, { logo: { main: "" } })).toEqual({
      buttons: { radius: 8 },
      logo: { main: "" },
    });
  });

  it("szkic całego wiersza potrafi usunąć klucz i nie wskrzesza usuniętego przez kogoś", () => {
    const slots = { a: { light: "#111" }, b: { light: "#222" }, c: { light: "#333" } };
    const { a: _removed, ...withoutA } = slots;
    const fresh = { a: slots.a, c: slots.c };
    expect(mergeEdits(fresh, slots, withoutA, { dropMissing: true })).toEqual({ c: slots.c });
  });

  it("nie przenosi kluczy prototypu z zapisanego JSON-a", () => {
    const next = JSON.parse('{"__proto__": {"zle": 1}, "ok": 1}') as Record<string, unknown>;
    const merged = mergeEdits({}, {}, next) as Record<string, unknown>;
    expect(merged).toEqual({ ok: 1 });
    expect(merged.zle).toBeUndefined();
  });
});

describe("sameJson", () => {
  it("pomija kolejność kluczy i jawne undefined, rozróżnia tablice", () => {
    expect(sameJson({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1, d: undefined })).toBe(
      true,
    );
    expect(sameJson([1, 2], [2, 1])).toBe(false);
    expect(sameJson({}, [])).toBe(false);
    expect(sameJson(null, {})).toBe(false);
  });
});
