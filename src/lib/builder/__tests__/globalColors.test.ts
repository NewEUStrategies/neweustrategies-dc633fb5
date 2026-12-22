// Katalog kolorów globalnych + emiter CSS. To ten plik decyduje o wyglądzie
// KAŻDEJ strony budowanej builderem: `globalColorsToCss` idzie do <style> na
// :root montowanego w `__root.tsx`, a więc na każdej trasie publicznej.
// Przed tym testem miał 6,8% linii i 0 z 3 funkcji - czyli nic nie pilnowało ani
// spójności katalogu (65 slotów w 20 grupach), ani tego, co ląduje w CSS.
//
// Konkretne wartości neutralne pozostają decyzją redakcyjną, ale kolor marki
// jest kontraktem: akcenty i główne przyciski mają domyślnie używać #FA9346.
import { describe, it, expect } from "vitest";
import {
  GLOBAL_COLOR_CATEGORIES,
  GLOBAL_COLOR_GROUPS,
  EMPTY_GLOBAL_COLORS,
  isSlotHoverable,
  globalColorsToCss,
  type GlobalColorSlot,
  type GlobalColorGroup,
  type GlobalColorsValue,
} from "../globalColors";
import { contrastRatio } from "@/lib/a11y/contrast";

const ALL_SLOTS: ReadonlyArray<GlobalColorSlot> = GLOBAL_COLOR_GROUPS.flatMap((g) => g.slots);

/** Grupa syntetyczna - do testowania `isSlotHoverable` w izolacji od katalogu. */
function group(slots: Array<Partial<GlobalColorSlot> & { key: string }>): GlobalColorGroup {
  return {
    id: "g",
    label: "G",
    slots: slots.map((s) => ({ label: s.key, description: "", ...s })) as GlobalColorSlot[],
  };
}

describe("katalog kolorów globalnych - spójność", () => {
  it("ma 20 grup, 5 kategorii i 65 slotów", () => {
    // Liczby są kotwicą regresji: dodanie slotu jest świadomą decyzją i ma
    // przechodzić przez ten test razem z resztą kontraktu.
    expect(GLOBAL_COLOR_GROUPS).toHaveLength(20);
    expect(GLOBAL_COLOR_CATEGORIES).toHaveLength(5);
    expect(ALL_SLOTS).toHaveLength(65);
  });

  it("nie ma DWÓCH slotów o tym samym kluczu", () => {
    // Duplikat klucza to cicha kolizja: drugi slot nadpisuje `--gc-<key>`
    // pierwszego i jeden z pickerów w panelu przestaje cokolwiek robić.
    const keys = ALL_SLOTS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("tekst drugorzędny ma 4,5:1 na każdym jasnym tle strony", () => {
    const muted = ALL_SLOTS.find((s) => s.key === "body-text-muted")?.defaultLight ?? "";
    const surfaces = ALL_SLOTS.filter(
      (s) =>
        s.defaultLight &&
        s.overrides?.some((n) => ["--background", "--card", "--secondary"].includes(n)),
    );
    expect(surfaces).toHaveLength(3);
    // Najciemniejsze tło zmierzone na stronie: dzień spoza miesiąca w kalendarzu klubu.
    for (const background of [...surfaces.map((s) => s.defaultLight ?? ""), "#ecece8"]) {
      expect(contrastRatio(muted, background), background).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("każdy slot ma niepusty klucz i etykietę", () => {
    for (const s of ALL_SLOTS) {
      expect(s.key.length).toBeGreaterThan(0);
      expect(String(s.label).length).toBeGreaterThan(0);
    }
  });

  it("każda kategoria grupy wskazuje na ZADEKLAROWANĄ kategorię", () => {
    // Literówka w `category` wyrzuca całą grupę z zakładki w panelu - slot
    // istnieje, ale redaktor nie ma jak do niego dojść.
    const declared = new Set(GLOBAL_COLOR_CATEGORIES.map((c) => c.id));
    for (const g of GLOBAL_COLOR_GROUPS) {
      if (g.category) expect(declared).toContain(g.category);
    }
  });

  it("identyfikatory grup i kategorii są unikalne", () => {
    const gids = GLOBAL_COLOR_GROUPS.map((g) => g.id);
    const cids = GLOBAL_COLOR_CATEGORIES.map((c) => c.id);
    expect(new Set(gids).size).toBe(gids.length);
    expect(new Set(cids).size).toBe(cids.length);
  });

  it("klucze slotów nadają się na nazwę zmiennej CSS", () => {
    // `--gc-${key}` jest wstawiane do CSS bez żadnego czyszczenia, więc klucz
    // MUSI być bezpieczny już w katalogu.
    for (const s of ALL_SLOTS) expect(s.key).toMatch(/^[a-z0-9-]+$/);
  });

  it("nadpisania semantycznych tokenów też są bezpiecznymi nazwami zmiennych", () => {
    for (const s of ALL_SLOTS) {
      for (const o of s.overrides ?? []) expect(o).toMatch(/^--[a-z0-9-]+$/);
    }
  });

  it("EMPTY_GLOBAL_COLORS jest pustą wartością", () => {
    expect(EMPTY_GLOBAL_COLORS).toEqual({});
  });

  it("domyślne akcenty i główne przyciski używają firmowego #FA9346", () => {
    const byKey = new Map(ALL_SLOTS.map((slot) => [slot.key, slot]));

    for (const key of ["highlight", "highlight-hover", "btn-bg", "btn-hover-bg"] as const) {
      expect(byKey.get(key)?.defaultLight).toBe("#FA9346");
      expect(byKey.get(key)?.defaultDark).toBe("#FA9346");
    }
  });
});

describe("isSlotHoverable", () => {
  it("domyślnie slot JEST hoverowalny", () => {
    const g = group([{ key: "plain" }]);
    expect(isSlotHoverable(g.slots[0], g)).toBe(true);
  });

  it("`hoverable: false` wyłącza jawnie", () => {
    const g = group([{ key: "plain", hoverable: false }]);
    expect(isSlotHoverable(g.slots[0], g)).toBe(false);
  });

  it("`hoverable: true` włącza jawnie, nawet gdy inne reguły by wykluczyły", () => {
    // Jawne `true` wygrywa nad regułą sufiksu `-hover` i nad listą wyjątków.
    const g = group([{ key: "x-hover", hoverable: true }]);
    expect(isSlotHoverable(g.slots[0], g)).toBe(true);
    const g2 = group([{ key: "btn-bg", hoverable: true }]);
    expect(isSlotHoverable(g2.slots[0], g2)).toBe(true);
  });

  it("slot, który SAM jest wariantem hover, nie dostaje własnego hoveru", () => {
    const g = group([{ key: "link-hover" }]);
    expect(isSlotHoverable(g.slots[0], g)).toBe(false);
  });

  it("slot z siostrzanym `<key>-hover` w tej samej grupie nie dostaje hoveru", () => {
    // Para pickerów już istnieje jako osobny slot - druga byłaby duplikatem.
    const g = group([{ key: "link" }, { key: "link-hover" }]);
    expect(isSlotHoverable(g.slots[0], g)).toBe(false);
  });

  it("siostrzany slot liczy się TYLKO w obrębie tej samej grupy", () => {
    const a = group([{ key: "link" }]);
    expect(isSlotHoverable(a.slots[0], a)).toBe(true);
  });

  it("sloty z dedykowanymi parami hover (przycisk/pole/sidebar) są wyłączone", () => {
    const exempt = [
      "btn-bg",
      "btn-text",
      "input-bg",
      "input-text",
      "input-placeholder",
      "input-border",
      "sidebar-btn-bg",
      "sidebar-btn-text",
    ];
    for (const key of exempt) {
      const g = group([{ key }]);
      expect(isSlotHoverable(g.slots[0], g)).toBe(false);
    }
  });

  it("w prawdziwym katalogu hoverowalnych jest 45 z 65 slotów", () => {
    const n = GLOBAL_COLOR_GROUPS.flatMap((g) => g.slots.filter((s) => isSlotHoverable(s, g)));
    expect(n).toHaveLength(45);
  });
});

describe("globalColorsToCss - struktura wyjścia", () => {
  it("emituje blok :root,.light i blok .dark", () => {
    const out = globalColorsToCss({});
    expect(out).toContain(":root,.light{");
    expect(out).toContain(".dark{");
  });

  it("dla PUSTEJ wartości nadal emituje domyślne tokeny katalogu", () => {
    // Kluczowy kontrakt: strona bez zapisanych kolorów globalnych i tak dostaje
    // spójny motyw z `defaultLight`/`defaultDark`, a nie goły CSS.
    const out = globalColorsToCss({});
    expect(out.length).toBeGreaterThan(10_000);
    expect(out).toContain("--gc-header-icon:");
  });

  it("10 slotów bez `defaultLight` nie emituje zmiennej, dopóki użytkownik jej nie ustawi", () => {
    // Te sloty MUSZĄ milczeć: emisja pustej wartości nadpisałaby działający
    // token shadcn (np. --primary) niczym.
    const silent = [
      "btn-hover-text",
      "switcher-light-icon",
      "switcher-light-bg",
      "switcher-dark-icon",
      "switcher-dark-bg",
      "bookmark-hover",
      "sponsor-label",
      "popular-counter",
      "live-blog",
      "toc-bg",
    ];
    const out = globalColorsToCss({});
    for (const key of silent) {
      expect(ALL_SLOTS.find((s) => s.key === key)?.defaultLight).toBeUndefined();
      expect(out).not.toContain(`--gc-${key}: `);
    }
  });

  it("dokłada mostek widgetowy z zerową specyficznością (`:where`)", () => {
    // `:where()` gwarantuje, że kolor ustawiony PER WIDGET zawsze wygrywa nad
    // globalnym - bez tego globalny motyw nadpisywałby ustawienia instancji.
    const out = globalColorsToCss({});
    expect(out).toContain(":where(");
    expect(out).toContain("@layer utilities");
  });

  it("nie niesie reguł paska bocznego panelu - stoją w admin-styles.css (P3.7a)", () => {
    // Pasek renderuje wyłącznie panel; reguły w moście jechały w każdym dokumencie
    // publicznym. Zmienne `--gc-sidebar-*` zostają - czyta je arkusz panelu.
    const out = globalColorsToCss({ "sidebar-text": { light: "#222222", dark: "#dddddd" } });
    expect(out).not.toContain("data-sidebar");
    expect(out).toContain("--gc-sidebar-text: #222222;");
    expect(out.slice(out.indexOf(".dark{"))).toContain("--gc-sidebar-text: #dddddd;");
  });

  it("most jest stały: ten sam ogon dla różnych wartości użytkownika", () => {
    // Most nie zależy od danych (stała modułu minifikowana w buildzie) - różnią się
    // wyłącznie bloki zmiennych `:root,.light` i `.dark`.
    const tail = (css: string) => css.slice(css.indexOf(":where("));
    expect(tail(globalColorsToCss({}))).toBe(
      tail(globalColorsToCss({ highlight: { light: "#ff0000", dark: "#00ff00" } })),
    );
  });
});

describe("globalColorsToCss - ikony w przyciskach", () => {
  // Reguły ikon mają zerową swoistość, więc rozstrzyga kolejność: ta dla
  // przycisków z ciemnym tłem pod kursorem musi stać po globalnych i po
  // nagłówkowych. Inaczej ikona „..." w nagłówku klubu znika w czarnym tle.
  it("ikona przycisku z tłem `accent` pod kursorem bierze kolor tekstu", () => {
    const out = globalColorsToCss(EMPTY_GLOBAL_COLORS);
    const rule = out.indexOf(':where([class~="hover:bg-accent"]:hover svg){color:inherit;}');
    expect(rule).toBeGreaterThan(out.indexOf("main button:hover svg"));
    expect(rule).toBeGreaterThan(out.indexOf("header button:hover svg"));
  });
});

describe("globalColorsToCss - wartości użytkownika", () => {
  const val = (v: GlobalColorsValue) => globalColorsToCss(v);

  it("wartość light nadpisuje domyślną i trafia do bloku :root", () => {
    const out = val({ highlight: { light: "#ff0000" } });
    expect(out).toContain("--gc-highlight: #ff0000;");
  });

  it("wartość dark trafia do bloku .dark, nie do :root", () => {
    const out = val({ highlight: { dark: "#00ff00" } });
    const dark = out.slice(out.indexOf(".dark{"));
    expect(dark).toContain("--gc-highlight: #00ff00;");
  });

  // UWAGA na dobór slotu: `highlight` NIE jest hoverowalny, bo w katalogu
  // istnieje osobny slot `highlight-hover` - to on emituje `--gc-highlight-hover`
  // z własnego domyślnego koloru. Sloty do testów hoveru wyznaczamy więc
  // regułą, nie z palca.
  const hoverable = GLOBAL_COLOR_GROUPS.flatMap((g) =>
    g.slots.filter((s) => isSlotHoverable(s, g)),
  );

  it("emituje `--gc-<key>-hover` dla slotu hoverowalnego", () => {
    const slot = hoverable.find((s) => s.defaultLight);
    expect(slot).toBeDefined();
    const out = val({ [slot!.key]: { light: "#111111", hoverLight: "#222222" } });
    expect(out).toContain(`--gc-${slot!.key}-hover: #222222;`);
  });

  it("hover spada na wartość podstawową, gdy slot nie ma własnego domyślnego hoveru", () => {
    // Łańcuch: hoverLight użytkownika -> defaultHoverLight slotu -> wartość
    // podstawowa. Bez ostatniego ogniwa element traciłby kolor pod kursorem.
    const slot = hoverable.find((s) => s.defaultLight && !s.defaultHoverLight);
    expect(slot).toBeDefined();
    const out = val({ [slot!.key]: { light: "#123456" } });
    expect(out).toContain(`--gc-${slot!.key}-hover: #123456;`);
  });

  it("ŻADEN slot katalogu nie ustawia dziś `defaultHoverLight`/`defaultHoverDark`", () => {
    // To nie jest asercja o wyglądzie, a KOTWICA na martwą powierzchnię
    // konfiguracji: `GlobalColorSlot` deklaruje oba pola i `globalColorsToCss`
    // je czyta (środkowe ogniwo łańcucha hoverLight -> defaultHoverLight ->
    // wartość podstawowa), ale katalog nie wypełnia ich ani raz. Dopóki tak
    // jest, efektywny łańcuch ma DWA ogniwa i tylko tyle da się przetestować.
    // Gdy ktoś doda pierwszą wartość, ten test upadnie i przypomni o dopisaniu
    // przypadku na środkowe ogniwo.
    expect(ALL_SLOTS.filter((s) => s.defaultHoverLight)).toHaveLength(0);
    expect(ALL_SLOTS.filter((s) => s.defaultHoverDark)).toHaveLength(0);
  });

  it("nadpisuje TAKŻE semantyczne tokeny wskazane w `overrides`", () => {
    const slot = ALL_SLOTS.find((s) => (s.overrides ?? []).length > 0);
    expect(slot).toBeDefined();
    const out = val({ [slot!.key]: { light: "#abcdef" } });
    for (const o of slot!.overrides ?? []) expect(out).toContain(`${o}: #abcdef;`);
  });

  // Podświetlona pozycja listy i najechany przycisk mają tło `--accent`, które
  // ten slot podmienia. Arkusz daje im w jasnym motywie prawie czarny tekst.
  it("dobiera czytelny tekst do tła `--accent` w obu motywach", () => {
    const inks = (css: string) => [...css.matchAll(/--accent-ink: ([^;]+);/g)].map((m) => m[1]);
    expect(inks(globalColorsToCss({}))).toEqual(["#ffffff", "#ffffff"]);
    expect(
      inks(globalColorsToCss({ "dark-accent": { light: "#fde8d3", dark: "#141414" } })),
    ).toEqual(["#000000", "#ffffff"]);
    // Jasności zmiennej nie da się policzyć - zostaje kolor z arkusza.
    expect(inks(globalColorsToCss({ "dark-accent": { light: "var(--brand)", dark: "" } }))[0]).toBe(
      "var(--accent-foreground)",
    );
  });

  it("ignoruje wartość dark dla slotu bez `hasDark`", () => {
    // Slot bez `hasDark` ma JEDEN kolor na oba tryby - zapis z gałęzią dark
    // (np. pozostałość po zmianie katalogu) nie może się przecisnąć do CSS.
    const noDark = ALL_SLOTS.find((s) => !s.hasDark);
    expect(noDark).toBeDefined();
    const out = val({ [noDark!.key]: { dark: "#deadbe" } });
    expect(out).not.toContain("#deadbe");
  });

  it("slot bez `hasDark` przyjmuje wartość light normalnie", () => {
    const noDark = ALL_SLOTS.find((s) => !s.hasDark);
    const out = val({ [noDark!.key]: { light: "#c0ffee" } });
    expect(out).toContain(`--gc-${noDark!.key}: #c0ffee;`);
  });

  it("nieznany klucz slotu jest po prostu pomijany", () => {
    // Zapis z bazy może zawierać slot usunięty z katalogu - to nie może
    // wysypać emisji ani wstrzyknąć nieistniejącej zmiennej.
    const out = val({ "slot-ktory-nie-istnieje": { light: "#ff00ff" } });
    expect(out).not.toContain("#ff00ff");
    expect(out).toContain(":root,.light{");
  });

  it("pusty łańcuch traktuje jak brak wartości (dziedzicz z domyślnej)", () => {
    const out = val({ highlight: { light: "" } });
    const dflt = ALL_SLOTS.find((s) => s.key === "highlight")?.defaultLight;
    if (dflt) expect(out).toContain(`--gc-highlight: ${dflt};`);
  });
});

describe("globalColorsToCss - typografia slotów", () => {
  const typoSlot = ALL_SLOTS.find((s) => s.typography);

  it("katalog ma 24 sloty z typografią", () => {
    expect(ALL_SLOTS.filter((s) => s.typography)).toHaveLength(24);
  });

  it("emituje zmienne typografii TYLKO dla jawnie ustawionych pól", () => {
    // Domyślne wartości slotu celowo NIE są emitowane: nadpisałyby klasy
    // Tailwinda użyte w widgetach (np. text-base na h2 karty).
    expect(typoSlot).toBeDefined();
    const empty = globalColorsToCss({});
    expect(empty).not.toContain(`--gc-${typoSlot!.key}-size:`);

    const out = globalColorsToCss({
      [typoSlot!.key]: {
        fontFamily: "Georgia",
        fontSize: "18px",
        fontWeight: "700",
        fontStyle: "italic",
        textDecoration: "underline",
      },
    });
    expect(out).toContain(`--gc-${typoSlot!.key}-font: Georgia;`);
    expect(out).toContain(`--gc-${typoSlot!.key}-size: 18px;`);
    expect(out).toContain(`--gc-${typoSlot!.key}-weight: 700;`);
    expect(out).toContain(`--gc-${typoSlot!.key}-style: italic;`);
    expect(out).toContain(`--gc-${typoSlot!.key}-decoration: underline;`);
  });

  it("nie emituje typografii dla slotu, który jej nie deklaruje", () => {
    const plain = ALL_SLOTS.find((s) => !s.typography);
    expect(plain).toBeDefined();
    const out = globalColorsToCss({ [plain!.key]: { fontSize: "18px" } });
    expect(out).not.toContain(`--gc-${plain!.key}-size:`);
  });
});

describe("globalColorsToCss - walidacja wartości zapisanych przez najemcę", () => {
  // Wartość z panelu (pole tekstowe pickera przyjmuje dowolny napis) trafia do
  // bloku deklaracji `:root,.light{...}`. `hardenStyleCss` pilnuje tylko
  // wyjścia z `<style>`, więc `;` albo `}` w wartości rozcinał deklarację:
  // psuł kolejne zmienne, a w skrajnym przypadku dopisywał własne deklaracje
  // i reguły do arkusza KAŻDEJ strony publicznej.
  const ALL_EMPTY = globalColorsToCss({});

  /** Treść bloku `:root,.light{...}` - do pierwszej klamry zamykającej. */
  function rootBlock(css: string): string {
    const start = css.indexOf(":root,.light{") + ":root,.light{".length;
    return css.slice(start, css.indexOf("}", start));
  }

  /** Treść bloku `.dark{...}`. */
  function darkBlock(css: string): string {
    const start = css.indexOf(".dark{") + ".dark{".length;
    return css.slice(start, css.indexOf("}", start));
  }

  /** Nazwy zmiennych zadeklarowanych w bloku, w kolejności. */
  function declaredNames(block: string): string[] {
    return block
      .split(";")
      .filter(Boolean)
      .map((decl) => decl.slice(0, decl.indexOf(":")));
  }

  it.each([
    ["średnik dopisujący deklarację", "#ff0000;--gc-body-bg: url(https://evil.example/x.png)"],
    ["klamra zamykająca regułę", "#ff0000}body{display:none"],
    ["url() zamiast koloru", "url(https://evil.example/x.png)"],
    ["wyjście z funkcji koloru", "rgb(1 2 3);color:red"],
    ["komentarz połykający resztę bloku", "#fff/*"],
  ])("%s nie trafia do CSS, a slot spada na wartość domyślną", (_, bad) => {
    const out = globalColorsToCss({ highlight: { light: bad } });
    expect(out).not.toContain("evil.example");
    expect(out).not.toContain("display:none");
    expect(out).not.toContain("color:red");
    // Odrzucona wartość = brak wartości: wynik identyczny z pustym zapisem.
    expect(out).toBe(ALL_EMPTY);
  });

  it("wartość z `}` nie rozcina bloku - kolejne zmienne zostają w :root", () => {
    const out = globalColorsToCss({
      "header-icon": { light: "#ff0000}body{display:none", dark: "#00ff00;x:y" },
    });
    // Pierwszy slot katalogu niósł złą wartość; deklaracje KAŻDEGO slotu po nim
    // nadal stoją w tym samym bloku i w tej samej liczbie.
    expect(declaredNames(rootBlock(out))).toEqual(declaredNames(rootBlock(ALL_EMPTY)));
    expect(declaredNames(darkBlock(out))).toEqual(declaredNames(darkBlock(ALL_EMPTY)));
    expect(rootBlock(out)).toContain("--gc-header-icon: #374151;");
  });

  it("zła wartość dark i hover spada na domyślną, a nie przecieka do .dark", () => {
    const slot = GLOBAL_COLOR_GROUPS.flatMap((g) =>
      g.slots.filter((s) => s.hasDark && s.defaultDark && isSlotHoverable(s, g)),
    )[0];
    expect(slot).toBeDefined();
    const out = globalColorsToCss({
      [slot!.key]: {
        dark: "red;--x:url(a)",
        hoverLight: "#fff}a{b:c",
        hoverDark: "expression(alert(1))",
      },
    });
    expect(out).toBe(ALL_EMPTY);
  });

  it.each([
    ["hex", "#abc"],
    ["hex z alfą (4 znaki)", "#abcd"],
    ["hex z alfą (8 znaków)", "#FA934680"],
    ["zmienna motywu", "var(--brand-accent)"],
    ["oklch", "oklch(0.72 0.16 52)"],
    ["rgb ze spacjami i alfą", "rgb(10 20 30 / 50%)"],
    ["hsla przecinkowe", "hsla(20, 90%, 60%, 0.5)"],
    ["transparent", "transparent"],
  ])("poprawny format (%s) przechodzi bez zmian", (_, color) => {
    const out = globalColorsToCss({ highlight: { light: color, dark: color } });
    expect(rootBlock(out)).toContain(`--gc-highlight: ${color};`);
    expect(darkBlock(out)).toContain(`--gc-highlight: ${color};`);
  });

  it("zła typografia nie trafia do CSS i nie rozcina bloku", () => {
    const typo = ALL_SLOTS.find((s) => s.typography)!;
    const out = globalColorsToCss({
      [typo.key]: {
        fontFamily: "Georgia;--gc-body-bg: url(https://evil.example/x.png)",
        fontSize: "18px}body{display:none",
        fontWeight: "700/*",
        fontStyle: "italic</style>",
        textDecoration: '"underline',
      },
    });
    expect(out).toBe(ALL_EMPTY);
  });

  it("poprawna typografia z cudzysłowami, przecinkami i clamp() przechodzi", () => {
    const typo = ALL_SLOTS.find((s) => s.typography)!;
    const family = '"Red Hat Display", "Font\'s Name", system-ui, sans-serif';
    const out = globalColorsToCss({
      [typo.key]: { fontFamily: family, fontSize: "clamp(1rem, 2vw, 1.5rem)" },
    });
    expect(rootBlock(out)).toContain(`--gc-${typo.key}-font: ${family};`);
    expect(rootBlock(out)).toContain(`--gc-${typo.key}-size: clamp(1rem, 2vw, 1.5rem);`);
  });

  // Niezamknięta funkcja albo `[` połyka według CSS Syntax każdy kolejny `;`
  // i `}` aż do końca arkusza - znikały wtedy wszystkie dalsze zmienne,
  // blok .dark i most widgetów. Literówka w polu Size to realny przypadek.
  it.each([
    ["niezamknięty calc() w rozmiarze", { fontSize: "calc(1px" }],
    ["niezamknięty clamp() w rozmiarze", { fontSize: "clamp(1rem, 2vw" }],
    ["niezamknięty nawias kwadratowy w rodzinie", { fontFamily: "Georgia[" }],
    ["nawias zamykający przed otwierającym", { fontSize: "1rem) calc(2px" }],
    ["nawias zamknięty innym rodzajem", { fontSize: "calc(1px]" }],
  ])("%s nie trafia do CSS i nie rozcina arkusza", (_, typography) => {
    const typo = ALL_SLOTS.find((s) => s.typography)!;
    const out = globalColorsToCss({ [typo.key]: typography });
    expect(out).toBe(ALL_EMPTY);
    expect(declaredNames(rootBlock(out))).toEqual(declaredNames(rootBlock(ALL_EMPTY)));
  });

  it("domknięte zagnieżdżone nawiasy i nawias w nazwie fontu w cudzysłowie przechodzą", () => {
    const typo = ALL_SLOTS.find((s) => s.typography)!;
    const family = '"Font (Pro", serif';
    const size = "clamp(1rem, calc(1vw + 2px), 2rem)";
    const out = globalColorsToCss({ [typo.key]: { fontFamily: family, fontSize: size } });
    expect(rootBlock(out)).toContain(`--gc-${typo.key}-font: ${family};`);
    expect(rootBlock(out)).toContain(`--gc-${typo.key}-size: ${size};`);
  });
});
