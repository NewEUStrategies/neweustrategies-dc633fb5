// Fajka „przeczytano" i wysokość skrzynki - dwie rzeczy, których nie widać
// w happy-dom (nie ładuje arkusza), a które popsuły się już raz po cichu:
//   * jasnoniebieska fajka miała na pomarańczowym dymku 1,5:1, czyli
//     potwierdzenie odczytu istniało, ale nikt go nie widział,
//   * skrzynka miała wysokość wpisaną na sztywno i pole wiadomości lądowało
//     pod dolnym paskiem telefonu.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/a11y/contrast";
import { parseCssRules, type CssRule } from "@/test/cssRules";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const CSS = read("src/styles.css");
const RULES = parseCssRules(CSS);

/** Pierwszy blok tokenów motywu, czyli ten, który niesie `--card`. */
function themeTokens(selector: ".light" | ".dark"): ReadonlyMap<string, string> {
  const rule = RULES.find((r) => r.selectors.includes(selector) && r.declarations.has("--card"));
  if (!rule) throw new Error(`test: brak bloku tokenów ${selector}`);
  return rule.declarations;
}

/** Token do postaci hex; biel zapisana jako `oklch(1 0 0)` jest jedynym wyjątkiem. */
function hex(tokens: ReadonlyMap<string, string>, name: string): string {
  const value = tokens.get(name) ?? themeTokens(".light").get(name);
  if (!value) throw new Error(`test: brak tokenu ${name}`);
  const alias = /^var\((--[\w-]+)\)$/.exec(value);
  if (alias) return hex(tokens, alias[1]);
  if (value === "oklch(1 0 0)") return "#ffffff";
  if (!/^#[\da-f]{6}$/i.test(value)) throw new Error(`test: ${name} to „${value}", nie hex`);
  return value;
}

function contrast(foreground: string, background: string): number {
  const ratio = contrastRatio(foreground, background);
  if (ratio === null) throw new Error("test: nieczytelny kolor");
  return ratio;
}

function shellRules(): CssRule[] {
  return RULES.filter((r) => r.selectors.includes(".chat-inbox-shell") && r.context.length === 0);
}

describe.each([".light", ".dark"] as const)("fajka odczytu w motywie %s", (theme) => {
  const tokens = themeTokens(theme);

  it("ma co najmniej 3:1 na obu końcach gradientu dymka marki", () => {
    const tick = hex(tokens, "--chat-user-tick-read");
    expect(contrast(tick, hex(tokens, "--chat-user-from"))).toBeGreaterThanOrEqual(3);
    expect(contrast(tick, hex(tokens, "--chat-user-to"))).toBeGreaterThanOrEqual(3);
  });

  it("ma co najmniej 3:1 na neutralnych powierzchniach listy i pod załącznikiem", () => {
    const tick = hex(tokens, "--chat-tick-read-surface");
    expect(contrast(tick, hex(tokens, "--card"))).toBeGreaterThanOrEqual(3);
    expect(contrast(tick, hex(tokens, "--background"))).toBeGreaterThanOrEqual(3);
  });
});

describe("wysokość skrzynki rozmów", () => {
  it("odejmuje zmierzoną rezerwę dolnego paska, także w podłodze", () => {
    const rule = shellRules().find((r) => r.declarations.has("height"));
    expect(rule?.declarations.get("height")).toContain("var(--mbb-reserve");
    expect(rule?.declarations.get("height")).toContain("var(--chat-shell-top");
    // Podłoga bez rezerwy wypchnęłaby pole wiadomości pod pasek na niskim ekranie.
    expect(rule?.declarations.get("min-height")).toContain("var(--mbb-reserve");
  });

  it("z otwartą klawiaturą mieści nagłówek rozmowy i pole z cytatem", () => {
    // 54 px nagłówka + 185 px pola pod palcem (cytat, tekst, narzędzia) + ramka.
    // Niższa powłoka przycinała rząd z przyciskiem wysyłania.
    const floor = shellRules()
      .find((r) => r.declarations.has("min-height"))
      ?.declarations.get("min-height");
    const rem = Number(/^max\(\s*([\d.]+)rem,/.exec(floor ?? "")?.[1]);
    expect(rem * 16).toBeGreaterThanOrEqual(54 + 185 + 2);
  });

  it("trasa nie wpisuje już wysokości na sztywno", () => {
    const route = read("src/routes/messages.tsx");
    expect(route).not.toContain("100dvh-172px");
    expect(route).not.toContain("min-h-[560px]");
  });
});
