// MODEL MOTYWU - `themeDesign.ts`. Do 18.08.2026: 4 z 28 funkcji, 43,8% linii.
//
// DLACZEGO TO WAŻNE. Tokeny stąd wchodzą na ścieżkę bootowania i decydują o
// wyglądzie CAŁEGO serwisu: nagłówki bloków, miniatury, przycisk „czytaj
// więcej”, meta-informacje, ikony społecznościowe, tytuły i zajawki wpisów.
// Wartość, która tu przecieknie, ląduje w `<style>` na każdej stronie.
//
// CZEGO NIE MA W ISTNIEJĄCYM `themeDesign.test.ts`. Tamten plik pokrywa trzy
// asercje na `themeDesignToCss`. Ten dokłada resztę: normalizację kolorów
// odziedziczonych po starych wierszach, tryb ciemny i odczyt surowego wiersza.
// Formularz panelu (odczyt z bazy, zapis, podgląd na żywo) ma osobny plik:
// `themeSettingsAdmin.test.tsx`.
import { describe, expect, it } from "vitest";
import {
  THEME_DESIGN_COLOR_INHERITANCE,
  THEME_DESIGN_DEFAULTS,
  THEME_DESIGN_LANG_DEFAULTS,
  isThemeDesignReadable,
  themeDesignFromRaw,
  themeDesignLangModeFromRaw,
  themeDesignToCss,
  themeDesignToStyleVars,
  type ThemeDesign,
} from "@/lib/theme/themeDesign";

/** Kopia domyślnych ustawień z nadpisaną jedną sekcją. */
function withSection<K extends keyof ThemeDesign>(
  section: K,
  patch: Partial<ThemeDesign[K]>,
): ThemeDesign {
  return {
    ...THEME_DESIGN_DEFAULTS,
    [section]: { ...(THEME_DESIGN_DEFAULTS[section] as object), ...patch },
  } as ThemeDesign;
}

// ---------------------------------------------------------------------------
// Schemat i domyślne wartości
// ---------------------------------------------------------------------------

describe("THEME_DESIGN_DEFAULTS", () => {
  it("każda sekcja z mapy dziedziczenia ma odpowiednik w domyślnych", () => {
    // Rozjazd tych dwóch struktur daje pole koloru bez podpowiedzi „dziedzicz”
    // - albo, gorzej, kolor twardo wpisany zamiast referencji do tokenu.
    for (const section of Object.keys(THEME_DESIGN_COLOR_INHERITANCE)) {
      expect(THEME_DESIGN_DEFAULTS).toHaveProperty(section);
    }
  });

  it("domyślne kolory SĄ referencjami do tokenów globalnych, nie literałami", () => {
    // To jest cała idea: Theme Design nie może odcinać zakładek „Global kolory”
    // / „Przyciski” / „Pola tekstowe”. Domyślna wartość musi być `var(--gc-*)`.
    const inheritance: Record<
      string,
      Record<string, { token: string }>
    > = THEME_DESIGN_COLOR_INHERITANCE;
    for (const [section, fields] of Object.entries(inheritance)) {
      const record = THEME_DESIGN_DEFAULTS[section as keyof ThemeDesign] as Record<string, unknown>;
      for (const [field, spec] of Object.entries(fields)) {
        expect(record[field]).toBe(spec.token);
      }
    }
  });

  it("zaczyna bez nadpisań trybu ciemnego", () => {
    expect(THEME_DESIGN_DEFAULTS.darkOverrides).toEqual({});
  });

  it("liczby są liczbami, a wymiary napisami z jednostką", () => {
    expect(THEME_DESIGN_DEFAULTS.blockHeading.fontWeight).toBe(700);
    expect(THEME_DESIGN_DEFAULTS.blockHeading.fontSize).toBe("18px");
    expect(THEME_DESIGN_DEFAULTS.thumbnail.aspectRatio).toBe("16/9");
  });

  it("domyślny model językowy to WSPÓLNY dla PL i EN", () => {
    expect(THEME_DESIGN_LANG_DEFAULTS).toEqual({ mode: "shared" });
  });
});

// ---------------------------------------------------------------------------
// Serializacja do CSS
// ---------------------------------------------------------------------------

describe("themeDesignToCss - tokeny statyczne", () => {
  it("emituje cienie odpowiadające poziomom miniatury", () => {
    expect(themeDesignToCss(withSection("thumbnail", { shadow: "none" }))).toContain(
      "--td-thumb-shadow:none;",
    );
    for (const level of ["sm", "md", "lg"] as const) {
      const css = themeDesignToCss(withSection("thumbnail", { shadow: level }));
      expect(css).toContain("--td-thumb-shadow:0 ");
      expect(css).not.toContain("--td-thumb-shadow:none;");
    }
  });

  it("mapuje separator meta na właściwy znak treści", () => {
    const sep = (separator: ThemeDesign["metaInfo"]["separator"]) =>
      themeDesignToCss(withSection("metaInfo", { separator })).match(/--td-meta-sep:([^;]*);/)?.[1];

    expect(sep("dot")).toBe('"\\2022"');
    expect(sep("slash")).toBe('"/"');
    expect(sep("pipe")).toBe('"|"');
    // „brak” to pusty string treści, nie brak zmiennej - inaczej stary token
    // z poprzedniego renderu zostałby w kaskadzie.
    expect(sep("none")).toBe('""');
  });

  it("zamienia flagi wersalików na wartość CSS", () => {
    expect(themeDesignToCss(withSection("readMoreButton", { uppercase: true }))).toContain(
      "--td-rm-transform:uppercase;",
    );
    expect(themeDesignToCss(withSection("readMoreButton", { uppercase: false }))).toContain(
      "--td-rm-transform:none;",
    );
    expect(themeDesignToCss(withSection("metaInfo", { uppercase: true }))).toContain(
      "--td-meta-transform:uppercase;",
    );
  });
});

describe("themeDesignToCss - normalizacja kolorów", () => {
  it("rozwija stare opakowanie hsl(var(--x)) do samego var(--x)", () => {
    // Tokeny trzymają dziś gotowe wartości (hex, oklch, color-mix), więc
    // `hsl(#F8F6F4)` jest niepoprawnym CSS-em, który przeglądarka po cichu
    // odrzuca - efekt: nieczytelny tekst w trybie ciemnym.
    const css = themeDesignToCss(withSection("blockHeading", { color: "hsl(var(--foreground))" }));
    expect(css).toContain("--td-bh-color:var(--foreground);");
    expect(css).not.toContain("hsl(var(--foreground))");
  });

  it("rozwija wariant z kanałem alfa", () => {
    const css = themeDesignToCss(withSection("blockHeading", { color: "hsl(var(--brand) / .5)" }));
    expect(css).toContain("--td-bh-color:var(--brand);");
  });

  it("nie rusza wartości, które nie są opakowaniem hsl", () => {
    const css = themeDesignToCss(withSection("blockHeading", { color: "oklch(0.7 0.2 40)" }));
    expect(css).toContain("--td-bh-color:oklch(0.7 0.2 40);");
  });

  it("pomija pole koloru o pustej wartości zamiast emitować pusty token", () => {
    // `--td-bh-color:;` to niepoprawna deklaracja - cała reguła bywa odrzucana.
    const css = themeDesignToCss(withSection("blockHeading", { color: "" }));
    expect(css).not.toContain("--td-bh-color:;");
  });
});

describe("themeDesignToCss - tryb ciemny", () => {
  it("BEZ nadpisań nie emituje bloku .dark", () => {
    // Pusty blok `.dark{}` byłby szumem na każdej stronie serwisu.
    expect(themeDesignToCss(THEME_DESIGN_DEFAULTS)).not.toContain(".dark{");
  });

  it("emituje wyłącznie te tokeny, które mają nadpisanie", () => {
    const css = themeDesignToCss({
      ...THEME_DESIGN_DEFAULTS,
      darkOverrides: { blockHeading: { color: "#ffffff" } },
    });
    const dark = css.match(/\.dark\{([^}]*)\}/)?.[1] ?? "";
    expect(dark).toBe("--td-bh-color:#ffffff;");
  });

  it("puste nadpisanie oznacza DZIEDZICZ, nie pusty token", () => {
    const css = themeDesignToCss({
      ...THEME_DESIGN_DEFAULTS,
      darkOverrides: { blockHeading: { color: "" } },
    });
    expect(css).not.toContain(".dark{");
  });

  it("normalizuje także wartości nadpisań", () => {
    const css = themeDesignToCss({
      ...THEME_DESIGN_DEFAULTS,
      darkOverrides: { postTitle: { hoverColor: "hsl(var(--brand))" } },
    });
    expect(css).toContain("--td-pt-hover:var(--brand);");
  });

  it("nadpisanie sekcji spoza mapy kolorów jest ignorowane", () => {
    const css = themeDesignToCss({
      ...THEME_DESIGN_DEFAULTS,
      darkOverrides: { nieistniejaca: { color: "#f00" } },
    });
    expect(css).not.toContain("#f00");
  });
});

describe("themeDesignToStyleVars", () => {
  it("rozkłada blok jasny na obiekt zmiennych CSS", () => {
    const vars = themeDesignToStyleVars(THEME_DESIGN_DEFAULTS);
    expect(vars["--td-bh-size"]).toBe("18px");
    expect(vars["--td-thumb-ratio"]).toBe("16/9");
    // Każdy klucz jest zmienną CSS - nic innego nie ma prawa wyjść.
    expect(Object.keys(vars).every((k) => k.startsWith("--"))).toBe(true);
  });

  it("zachowuje wartości zawierające DWUKROPEK", () => {
    // `var(--fs-small, 13px)` i `color-mix(in oklab, …)` mają dwukropki w
    // środku; naiwny split po „:” obciąłby je do śmieci.
    const vars = themeDesignToStyleVars(THEME_DESIGN_DEFAULTS);
    expect(vars["--td-meta-size"]).toBe("var(--fs-small, 13px)");
  });

  it("tryb ciemny NAKŁADA nadpisania na wartości jasne", () => {
    const design: ThemeDesign = {
      ...THEME_DESIGN_DEFAULTS,
      darkOverrides: { blockHeading: { color: "#ffffff" } },
    };
    const light = themeDesignToStyleVars(design, "light");
    const dark = themeDesignToStyleVars(design, "dark");

    expect(dark["--td-bh-color"]).toBe("#ffffff");
    expect(light["--td-bh-color"]).not.toBe("#ffffff");
    // Tokeny bez nadpisania muszą przetrwać nałożenie.
    expect(dark["--td-bh-size"]).toBe(light["--td-bh-size"]);
  });

  it("tryb ciemny bez nadpisań daje ten sam zestaw co jasny", () => {
    expect(themeDesignToStyleVars(THEME_DESIGN_DEFAULTS, "dark")).toEqual(
      themeDesignToStyleVars(THEME_DESIGN_DEFAULTS, "light"),
    );
  });
});

// ---------------------------------------------------------------------------
// Odczyt surowego wiersza
// ---------------------------------------------------------------------------

describe("themeDesignFromRaw - odczyt i scalanie", () => {
  it("brak wiersza daje pełne wartości domyślne", () => {
    expect(themeDesignFromRaw(undefined)).toEqual(THEME_DESIGN_DEFAULTS);
    expect(themeDesignFromRaw(null)).toEqual(THEME_DESIGN_DEFAULTS);
  });

  it("wiersz CZĘŚCIOWY jest scalany z domyślnymi, nie zastępuje ich", () => {
    // Zapisana jedna wartość nie może wyzerować pozostałych trzydziestu.
    const theme = themeDesignFromRaw({ blockHeading: { fontSize: "24px" } });
    expect(theme.blockHeading.fontSize).toBe("24px");
    expect(theme.blockHeading.fontWeight).toBe(THEME_DESIGN_DEFAULTS.blockHeading.fontWeight);
    expect(theme.thumbnail).toEqual(THEME_DESIGN_DEFAULTS.thumbnail);
  });

  it("wiersz USZKODZONY spada na wartości domyślne zamiast wywracać motyw", () => {
    // Zły typ w bazie nie może zostawić serwisu bez tokenów - to byłaby strona
    // bez stylu, nie „strona z jednym błędnym polem”.
    const broken = { blockHeading: { fontWeight: "gruby" } };
    expect(themeDesignFromRaw(broken)).toEqual(THEME_DESIGN_DEFAULTS);
    expect(isThemeDesignReadable(broken)).toBe(false);
    expect(isThemeDesignReadable({ blockHeading: { fontWeight: 600 } })).toBe(true);
  });

  it("liczba w polu wymiaru dostaje jednostkę px", () => {
    expect(themeDesignFromRaw({ blockHeading: { fontSize: 24 } }).blockHeading.fontSize).toBe(
      "24px",
    );
  });

  it("PODMIENIA stare kolory odziedziczone na referencję do tokenu", () => {
    // Wiersze sprzed wprowadzenia dziedziczenia trzymają literał (#FA9346),
    // który ODCINA zakładkę „Przyciski”: zmiana koloru marki nie ruszałaby
    // przycisku „czytaj więcej”.
    expect(themeDesignFromRaw({ readMoreButton: { color: "#FA9346" } }).readMoreButton.color).toBe(
      THEME_DESIGN_COLOR_INHERITANCE.readMoreButton.color.token,
    );
  });

  it("NIE rusza koloru wybranego świadomie przez redaktora", () => {
    expect(themeDesignFromRaw({ readMoreButton: { color: "#123456" } }).readMoreButton.color).toBe(
      "#123456",
    );
  });

  it("USUWA nadpisanie ciemne, które było starą wartością odziedziczoną", () => {
    // Po usunięciu jedynego pola cała sekcja nadpisań znika - inaczej zostałby
    // pusty obiekt emitujący pusty blok `.dark`.
    const theme = themeDesignFromRaw({
      darkOverrides: { readMoreButton: { color: "var(--brand)" } },
    });
    expect(theme.darkOverrides.readMoreButton).toBeUndefined();
  });

  it("porównanie starych wartości ignoruje wielkość liter i spacje", () => {
    const theme = themeDesignFromRaw({ readMoreButton: { color: "  VAR( --BRAND )  " } });
    expect(theme.readMoreButton.color).toBe(
      THEME_DESIGN_COLOR_INHERITANCE.readMoreButton.color.token,
    );
  });
});

describe("themeDesignLangModeFromRaw", () => {
  it("czyta tryb OSOBNY", () => {
    expect(themeDesignLangModeFromRaw({ mode: "split" })).toEqual({ mode: "split" });
  });

  it.each([
    ["brak ustawienia", undefined],
    // Fail-safe: nieznany tryb nie może rozdzielić motywu bez decyzji admina.
    ["nieznana wartość", { mode: "cokolwiek" }],
    ["wartość, która nie jest obiektem", "split"],
  ])("%s to tryb WSPÓLNY", (_name, raw) => {
    expect(themeDesignLangModeFromRaw(raw)).toEqual({ mode: "shared" });
  });
});
