// Dolna granica pisma w klubach.
//
// Moduł klubów sprowadza `text-[10px]`, `text-[11px]` i `text-xs` do jednego
// tokenu, więc o czytelności rozstrzyga JEDNA reguła w `src/styles.css`, a nie
// klasy w komponentach. Skasowana albo przeniesiona przed regułę wspólną
// (ta sama specyficzność) po cichu przywraca 11 px - w kodzie komponentów nie
// widać wtedy żadnej różnicy, dlatego pilnuje tego test.
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

/** Reguły najwyższego poziomu, których selektor zawiera podany fragment. */
function rulesWith(fragment: string): RegExpMatchArray[] {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) =>
    selector.includes(fragment),
  );
}

const CLUB_RULE = /^\[data-club-typography\]\[data-club-typography\] \{([^}]*)\}/m;

describe("Pismo w klubach ma dolną granicę", () => {
  it("podpisy nie schodzą poniżej 12 px, treść poniżej 14 px", () => {
    const body = CLUB_RULE.exec(css)?.[1] ?? "";
    expect(body).toMatch(/--tt-fs-xs:\s*max\(12px,/);
    expect(body).toMatch(/--tt-fs-sm:\s*max\(14px,/);
    // Panel motywu nadal może pismo POWIĘKSZYĆ.
    expect(body.match(/var\(--fs-small,/g)).toHaveLength(2);
  });

  it("reguła klubowa stoi PO wspólnej, bo mają tę samą specyficzność", () => {
    const clubAt = css.search(CLUB_RULE);
    const sharedAt = css.lastIndexOf("--tt-fs-xs:", clubAt);
    expect(clubAt).toBeGreaterThan(-1);
    expect(sharedAt).toBeGreaterThan(-1);
    // Po regule klubowej nikt już tych tokenów nie ustawia na nowo.
    const afterRule = css.slice(clubAt).replace(CLUB_RULE, "");
    expect(afterRule).not.toMatch(/--tt-fs-(xs|sm):/);
  });
});

/** Komponenty klubów, w których występuje podany wzorzec. */
function componentsWith(pattern: RegExp): string[] {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "__tests__" ? [] : files(path);
      return path.endsWith(".tsx") ? [path] : [];
    });
  return files(resolve(process.cwd(), "src/components/clubs")).filter((path) =>
    pattern.test(readFileSync(path, "utf8")),
  );
}

describe("Rozmiary poza skalą", () => {
  it("REGRESJA: w klubach nie ma pisma poniżej 10 px, którego skala nie podnosi", () => {
    expect(componentsWith(/text-\[\d(\.\d+)?px\]/)).toEqual([]);
  });
});

describe("Wybrany przycisk", () => {
  it("REGRESJA: wypełniony przycisk nie ma ciemnej obwódki", () => {
    // Wypełnienie `bg-primary` motyw maluje kolorem przycisku, a `border-primary`
    // zostaje granatowy - wychodziła z tego ciemna ramka na pomarańczowym tle.
    expect(componentsWith(/border-primary bg-primary text-primary-foreground/)).toEqual([]);
  });
});

describe("Pola w klubach", () => {
  afterEach(() => {
    document.documentElement.className = "";
    document.body.innerHTML = "";
  });

  it("REGRESJA: pole odpowiedzi z podpowiedzią @wzmianek nie jest listą rozwijaną", () => {
    // Lista ma 12 px z `!important`; pole pisania z takim pismem powiększa cały
    // ekran iPhone'a przy każdym dotknięciu.
    document.body.innerHTML =
      '<textarea role="combobox"></textarea><button role="combobox"></button>';
    const matching = (selector: string) =>
      rulesWith('[role="combobox"]').filter(([, rule]) =>
        document.querySelector(selector)?.matches(rule.trim()),
      );
    expect(matching("textarea")).toEqual([]);
    expect(matching("button").length).toBeGreaterThan(1);
  });

  it("REGRESJA: pisanie w klubie na telefonie ma 16 px - pola jednowierszowe też", () => {
    // Rozmiar pól niosą dwie reguły z `!important`; obie czytają jedną zmienną.
    const field = rulesWith("input").filter(([, , body]) =>
      body.includes("--fs-input) !important"),
    );
    expect(field.map(([, selector]) => selector.trim().slice(0, 14))).toEqual([
      "input:not([typ",
      ".input-group >",
    ]);
    expect(field[0][1]).toMatch(/,\s*textarea,/);
    const phone = css.slice(
      css.indexOf("@media (max-width: 767px), (pointer: coarse) {\n  :is(.builder"),
    );
    expect(phone).toMatch(
      /^[^{]+\{[^@]*\[data-club-typography\],\s*\[data-club-fields\] :is\(input, textarea\) \{\s*--fs-input: 16px;/,
    );
  });

  it("REGRESJA: okna klubu z polami stoją poza powłoką, więc niosą własny znacznik", () => {
    const root = resolve(process.cwd(), "src/components/clubs");
    const dialogs = ["atoms", "molecules", "organisms"]
      .flatMap((dir) => readdirSync(join(root, dir)).map((file) => join(root, dir, file)))
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => readFileSync(file, "utf8"))
      .filter(
        (source) => /<DialogContent\s/.test(source) && /<(Input|Textarea|input)\s/.test(source),
      );
    expect(dialogs.length).toBeGreaterThan(4);
    expect(dialogs.filter((source) => !source.includes('data-club-fields=""'))).toEqual([]);
  });

  it("REGRESJA: w granatowym motywie data i wyszukiwarka okna mają tło pól klubu", () => {
    document.documentElement.className = "dark club-navy";
    document.body.innerHTML = `
      <input type="date" class="platform-field border border-input" />
      <div role="dialog"><input id="szukaj" class="border border-input bg-muted/40" /></div>
      <select class="platform-field platform-select"></select>
      <input id="obce" class="border border-input" />`;
    const [rule] = rulesWith(".dark.club-navy .input-group > .input").filter(([, , body]) =>
      body.includes("linear-gradient"),
    );
    const navy = (selector: string) => document.querySelector(selector)?.matches(rule[1].trim());
    expect(navy("input[type=date]")).toBe(true);
    expect(navy("#szukaj")).toBe(true);
    // Strzałka listy jest tłem - gradient by ją zamalował.
    expect(navy("select")).toBe(false);
    expect(navy("#obce")).toBe(false);
  });
});
