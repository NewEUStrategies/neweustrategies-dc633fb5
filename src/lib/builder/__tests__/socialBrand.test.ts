// Testy jedynego źródła prawdy dla kolorystyki widgetu „Ikony social”.
//
// Dowodem są tu KONKRETNE łańcuchy CSS i domknięcie katalogu platform: dołożenie
// platformy do jednej mapy, a zapomnienie o drugiej, musi tu spaść.
import { describe, expect, it } from "vitest";
import {
  SOCIAL_HOVER_GRADIENT,
  SOCIAL_HOVER_ICON_COLOR,
  SOCIAL_HOVER_TEXT_COLOR,
  SOCIAL_OFFICIAL_COLOR,
  socialBrandGradient,
  type SocialPlatformKey,
} from "@/lib/builder/socialBrand";

/** Katalog z typu - jeśli dojdzie platforma, ta lista rośnie razem z nim. */
const PLATFORMS: readonly SocialPlatformKey[] = [
  "facebook",
  "x",
  "youtube",
  "instagram",
  "linkedin",
  "spotify",
  "newsletter",
];

describe("socialBrandGradient", () => {
  it("platforma zwykła składa dwustopniowy gradient z własnych stopni", () => {
    expect(socialBrandGradient("facebook")).toBe(
      "linear-gradient(135deg, #1877F2 0%, #0C5FD1 100%)",
    );
    expect(socialBrandGradient("linkedin")).toBe(
      "linear-gradient(135deg, #0A66C2 0%, #004182 100%)",
    );
  });

  it("instagram dostaje TRZYSTOPNIOWY gradient marki, nie parę from/to", () => {
    // Marka Instagrama jest rozpoznawalna po środkowym różu - dwa stopnie
    // dawałyby pomarańcz przechodzący wprost w purpurę.
    const css = socialBrandGradient("instagram");
    expect(css).toBe("linear-gradient(135deg, #F58529 0%, #DD2A7B 55%, #8134AF 100%)");
    expect(css).toContain("#DD2A7B 55%");
    expect(css).not.toBe(
      `linear-gradient(135deg, ${SOCIAL_HOVER_GRADIENT.instagram.from} 0%, ${SOCIAL_HOVER_GRADIENT.instagram.to} 100%)`,
    );
  });

  it("newsletter to NASZA marka - gradient jedzie na tokenie --brand", () => {
    const css = socialBrandGradient("newsletter");
    expect(css).toBe(
      "linear-gradient(135deg, color-mix(in oklab, var(--brand) 64%, #17110C) 0%, color-mix(in oklab, var(--brand) 40%, #0F0C0A) 52%, color-mix(in oklab, var(--brand) 16%, #0B0B10) 100%)",
    );
    // Trzy odwołania do tokenu: gdyby któryś stopień utwardzono na hex,
    // zmiana koloru marki przestałaby się propagować na hover newslettera.
    expect(css?.match(/var\(--brand\)/g)).toHaveLength(3);
  });

  it("platforma spoza katalogu daje undefined - brak gradientu, nie pusty CSS", () => {
    // `undefined` pozwala wołającemu POMINĄĆ deklarację. Pusty łańcuch
    // nadpisałby gradient odziedziczony z motywu.
    expect(socialBrandGradient("tiktok")).toBeUndefined();
    expect(socialBrandGradient("")).toBeUndefined();
    expect(socialBrandGradient("FACEBOOK")).toBeUndefined();
  });

  it("nazwa własna spoza katalogu (nie z prototypu) daje undefined", () => {
    expect(socialBrandGradient("mastodon")).toBeUndefined();
    expect(socialBrandGradient("threads")).toBeUndefined();
  });

  it("każda platforma z katalogu ma poprawny, niepusty gradient", () => {
    for (const key of PLATFORMS) {
      const css = socialBrandGradient(key);
      expect(css, `brak gradientu dla ${key}`).toBeTruthy();
      expect(css).toMatch(/^linear-gradient\(135deg, .+ 0%, .+ 100%\)$/);
    }
  });
});

describe("katalog kolorów marek - domknięcie", () => {
  it("każda platforma ma parę stopni hoveru", () => {
    for (const key of PLATFORMS) {
      const stops = SOCIAL_HOVER_GRADIENT[key];
      expect(stops, `brak stopni dla ${key}`).toBeDefined();
      expect(stops.from).toBeTruthy();
      expect(stops.to).toBeTruthy();
    }
  });

  it("newsletter NIE MA koloru oficjalnego - to marka własna, nie zewnętrzna", () => {
    expect(SOCIAL_OFFICIAL_COLOR.newsletter).toBeUndefined();
    expect(Object.keys(SOCIAL_OFFICIAL_COLOR).sort()).toEqual([
      "facebook",
      "instagram",
      "linkedin",
      "spotify",
      "x",
      "youtube",
    ]);
  });

  it("każdy kolor oficjalny to pełny hex - zasila style inline renderera", () => {
    for (const [key, color] of Object.entries(SOCIAL_OFFICIAL_COLOR)) {
      expect(color, `zły format koloru dla ${key}`).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it("ikona i tekst na hoverze są BIAŁE w obu trybach", () => {
    // Gradienty hoveru są ciemne w każdym wariancie, więc biel jest jedynym
    // kolorem, który spełnia kontrast bez rozgałęziania na tryb.
    expect(SOCIAL_HOVER_ICON_COLOR).toBe("#FFFFFF");
    expect(SOCIAL_HOVER_TEXT_COLOR).toBe("#FFFFFF");
  });
});

describe("katalog kolorów marek - klucze spoza katalogu", () => {
  // NAPRAWIONE 2026-10-18 (był `it.fails`): KLUCZ Z PROTOTYPU OBJECT NIE
  // PRZECHODZI JUŻ PRZEZ STRAŻNIKA KATALOGU.
  //
  // WEJSCIE: platforma o nazwie pokrywającej się z właściwością
  //   `Object.prototype` - „constructor", „toString", „valueOf",
  //   „hasOwnProperty", „__proto__". Klucz platformy jedzie z `content` widgetu
  //   (repeater ikon), więc pochodzi z danych: importu obcej treści, migracji z
  //   WordPressa albo ręcznej edycji JSON-a dokumentu.
  // BYŁO: indeksowanie zwykłych obiektów szło po łańcuchu prototypów, więc
  //   `SOCIAL_HOVER_GRADIENT["constructor"]` zwracał funkcję `Object` i
  //   strażnik odmowy nie działał - gradient „undefined 0%, undefined 100%"
  //   (CSS odrzucał go w całości).
  // KONTRAKT: katalog jest czytany przez `Object.hasOwn`, więc każda nazwa
  //   spoza niego - także z prototypu - kończy się „brak gradientu".
  it("gradient dla klucza z prototypu jest undefined", () => {
    expect(socialBrandGradient("constructor")).toBeUndefined();
    expect(socialBrandGradient("toString")).toBeUndefined();
    expect(socialBrandGradient("__proto__")).toBeUndefined();
  });
});
