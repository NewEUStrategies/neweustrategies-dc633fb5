// Słownik silnika: kształt pilnują typy, a tu - że każde zdanie dostaje swoje
// liczby i że oba języki proszą o te same parametry.
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeContent } from "../analyze";
import { analysisCopyEn } from "../copy/en";
import { analysisCopyPl } from "../copy/pl";
import { CHECKS } from "../norms";
import type { AnalysisInput, CheckId } from "../types";
import { VISIBILITY_AREAS, VISIBILITY_SCREENS } from "../visibilityAreas";
import { checkMessageKey, checkParams } from "@/components/admin/seo/content-analysis/checkText";

const params = (text: string): string[] =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
const ids = Object.keys(CHECKS) as CheckId[];

describe("słownik reguł", () => {
  it.each(ids)("%s: PL i EN korzystają z tych samych, znanych parametrów", (id) => {
    const pl: Record<string, string> = analysisCopyPl.checks[id];
    const en: Record<string, string> = analysisCopyEn.checks[id];
    for (const leaf of Object.keys(pl)) {
      expect(new Set(params(en[leaf])), `${id}.${leaf}`).toEqual(new Set(params(pl[leaf])));
      for (const name of params(pl[leaf])) expect(["value", "total", "min", "max"]).toContain(name);
    }
  });

  it("diagnozy mają w obu językach tyle samo kroków", () => {
    for (const [id, copy] of Object.entries(analysisCopyPl.diagnoses)) {
      const en = analysisCopyEn.diagnoses[id as keyof typeof analysisCopyEn.diagnoses];
      expect(en.steps, id).toHaveLength(copy.steps.length);
    }
  });
});

describe("diagnoza widoczności w odpowiedziach AI", () => {
  it("panel linkuje tylko do istniejących ekranów", () => {
    for (const screen of Object.values(VISIBILITY_SCREENS)) {
      const file = `src/routes/${screen.slice(1).replaceAll("/", ".")}.tsx`;
      expect(existsSync(file), file).toBe(true);
    }
  });

  it("zaczyna od dostępności, a pozostałe sprawdzenia nie powtarzają się", () => {
    expect(Object.keys(VISIBILITY_AREAS)[0]).toBe("discoverability");
    const checks = Object.values(VISIBILITY_AREAS).flat();
    expect(new Set(checks).size).toBe(checks.length);
  });
});

const long = "Rada Europejska przyjęła w 2025 r. plan wart 800 mld euro. ".repeat(60);
const keyphrase = "plan obronny";
const base: AnalysisInput = {
  lang: "pl",
  kind: "post",
  now: new Date("2026-06-01T00:00:00Z"),
  siteHosts: ["example.com"],
};
/** Zestaw, który razem uruchamia spełnione i niespełnione warianty większości reguł. */
const FIXTURES: AnalysisInput[] = [
  {
    ...base,
    title: "Tytuł",
    serpTitle: "",
    slug: "Zły Adres!",
    html: `<p>Krótko.</p><h1>A</h1><h1>B</h1><h4>${"bardzo długi nagłówek ".repeat(8)}</h4><h4></h4><p>${long}</p>`,
    targets: { keyphrase },
    noindex: true,
  },
  {
    ...base,
    title: "Plan obronny UE 2019: kompletny przewodnik po planie obronnym",
    serpTitle: "Plan obronny UE 2019: kompletny przewodnik po planie obronnym i jego skutkach",
    serpDescription: "NIE UWIERZYSZ!!! Gwarantowany sukces, zarabiaj szybko, tylko dziś!",
    slug: "plan-obronny",
    html: `<p>W dzisiejszych czasach to jest ważne. Kliknij tutaj!!! Gwarantowany sukces. Tylko dziś, najlepszy na świecie.</p><h2>Czym jest plan obronny?</h2><p>To jest plan. ${"Plan obronny. ".repeat(40)}</p><img src="a.jpg" alt="IMG_001.jpg"><a href="https://example.com/x">tutaj</a><blockquote>Cytat bez podpisu, który ma kilka słów.</blockquote><p>${long}</p>`,
    takeaways: ["Jeden"],
    updatedAt: "2023-01-01T00:00:00Z",
    publishedAt: "2022-01-01T00:00:00Z",
    authorCount: 0,
    targets: { keyphrase, synonyms: ["program zbrojeń"], stage: "decision", intent: "commercial" },
  },
  {
    ...base,
    lang: "en",
    title: "Defence plan",
    serpTitle: "Defence plan explained",
    slug: "defence-plan",
    html: `<p>The defence plan sets spending targets for 2025 and names who pays for them in each member state.</p><h2>What is the defence plan?</h2><p>The defence plan is a spending programme. ${"The Council adopted the plan in 2025. ".repeat(50)}</p>`,
    targets: { keyphrase: "defence plan" },
  },
];

describe("komunikaty z prawdziwych pomiarów", () => {
  it.each(FIXTURES.map((input, index) => [index, input] as const))(
    "zestaw %i: każda reguła ma zdanie i komplet liczb do niego",
    (_index, input) => {
      const copy = input.lang === "en" ? analysisCopyEn : analysisCopyPl;
      const { checks } = analyzeContent(input);
      expect(checks.filter((c) => c.status !== "na").length).toBeGreaterThan(15);
      for (const check of checks) {
        if (check.status === "na") continue;
        const leaf = checkMessageKey(check).split(".").at(-1) ?? "";
        const messages: Record<string, string> = copy.checks[check.id];
        const values: Record<string, string> = checkParams(check, input.lang);
        expect(messages[leaf], `${check.id}.${leaf}`).toBeTruthy();
        const shown = check.status === "ok" ? [leaf, "why"] : [leaf, "why", "fix"];
        for (const part of shown) {
          for (const name of params(messages[part])) {
            expect(values[name], `${check.id}.${part} → {{${name}}} (${check.status})`).not.toBe(
              "",
            );
          }
        }
      }
    },
  );

  it("ułamek ma przecinek po polsku i kropkę po angielsku", () => {
    const check = analyzeContent(FIXTURES[0]).checks[0];
    expect(checkParams({ ...check, value: 0.3 }, "pl").value).toBe("0,3");
    expect(checkParams({ ...check, value: 0.3 }, "en").value).toBe("0.3");
  });
});
