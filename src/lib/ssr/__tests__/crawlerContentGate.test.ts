// Dokument bez treści głównej dla crawlera indeksującego -> znacznik 503
// (`crawlerUnavailableMiddleware` w `src/start.ts` przepisuje status).
//
// Druga część to ZAPADKA: trasa publiczna, która umie wyjść zdegradowana, musi
// rozstrzygnąć, co dostaje crawler. Do 2026-12 robiła to tylko strona główna,
// a reszta serwisu odpowiadała Googlebotowi 200 z komunikatem o braku danych -
// trasa treści także z `noindex`, czyli poleceniem usunięcia żywego adresu.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ crawler: false, marked: 0 }));

vi.mock("@/lib/seo/request", () => ({ isSearchCrawlerRequest: () => h.crawler }));
vi.mock("@/lib/http/responseHeaders", () => ({
  markCrawlerUnavailable: () => void h.marked++,
}));

import { holdCrawlerWithoutContent } from "@/lib/ssr/crawlerContentGate";

beforeEach(() => {
  h.crawler = false;
  h.marked = 0;
});

describe("holdCrawlerWithoutContent", () => {
  it.each([
    { crawler: true, missing: true, marked: 1 },
    { crawler: true, missing: false, marked: 0 },
    { crawler: false, missing: true, marked: 0 },
    { crawler: false, missing: false, marked: 0 },
  ])("crawler=$crawler, brak treści=$missing -> znaczników: $marked", (row) => {
    h.crawler = row.crawler;
    holdCrawlerWithoutContent(row.missing);
    expect(h.marked).toBe(row.marked);
  });
});

/**
 * Trasy z odpornym ładowaniem, którym 503 NIE przysługuje - z powodem. Nowy
 * wpis wymaga odpowiedzi na pytanie „czy bez bazy ta strona nadal ma treść?".
 */
const EXEMPT: Readonly<Record<string, string>> = {
  "__root.tsx": "loader chrome'u: menu i motyw, nie treść adresu",
  "index.tsx": "własna gałąź `markCrawlerUnavailable` (termin treści strony głównej)",
  "sitemap.tsx": "indeks linków dla ludzi: statyczne huby wychodzą zawsze",
  // Dokumenty prawne i informacyjne: treść w kodzie, z bazy tylko nadpisania SEO.
  "contribute.tsx": "treść statyczna",
  "cookies.tsx": "treść statyczna",
  "komunikacja-i-marketing.tsx": "treść statyczna",
  "moderacja-komentarzy.tsx": "treść statyczna",
  "polityka-korekt.tsx": "treść statyczna",
  "polityka-prywatnosci.tsx": "treść statyczna",
  "polityka-przetwarzania-danych.tsx": "treść statyczna",
  "przejrzystosc-ai.tsx": "treść statyczna",
  "regulamin-klubow-dyskusyjnych.tsx": "treść statyczna",
  "regulamin-subskrypcji-i-zakupow.tsx": "treść statyczna",
  "regulamin-wydarzen-i-biletow.tsx": "treść statyczna",
  "regulamin.tsx": "treść statyczna",
  "rodo.tsx": "treść statyczna",
  "statut.tsx": "treść statyczna",
  "zarzadzanie-polityka-prywatnosci.tsx": "treść statyczna",
  "zasady-wydawnicze.tsx": "treść statyczna",
  "zatrudniamy.tsx": "treść statyczna",
  "zwroty-i-reklamacje.tsx": "treść statyczna",
};

describe("zapadka: każda trasa z odpornym ładowaniem rozstrzyga odpowiedź dla crawlera", () => {
  const dir = join(process.cwd(), "src/routes");
  const resilient = readdirSync(dir)
    .filter((name) => name.endsWith(".tsx") && !name.startsWith("admin"))
    .map((name) => ({ name, source: readFileSync(join(dir, name), "utf8") }))
    .filter(({ source }) => /\b(resilientCacheControl|loadResilient)\(/.test(source));

  it("trasa woła `holdCrawlerWithoutContent` albo ma nazwany wyjątek", () => {
    const missing = resilient
      .filter(
        ({ name, source }) => !(name in EXEMPT) && !/\bholdCrawlerWithoutContent\(/.test(source),
      )
      .map(({ name }) => name);
    expect(missing).toEqual([]);
    // Kontrola, że skan cokolwiek zmierzył (w chwili wprowadzenia: 34 trasy).
    expect(resilient.length - Object.keys(EXEMPT).length).toBeGreaterThan(30);
  });

  it("wyjątek nie jest martwy ani sprzeczny z trasą", () => {
    const bySource = new Map(resilient.map(({ name, source }) => [name, source]));
    for (const name of Object.keys(EXEMPT)) {
      expect(bySource.has(name), `${name}: brak trasy z odpornym ładowaniem`).toBe(true);
      expect(bySource.get(name), name).not.toMatch(/\bholdCrawlerWithoutContent\(/);
    }
  });
});
