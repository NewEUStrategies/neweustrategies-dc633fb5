// Adresy w treści wiadomości: co staje się linkiem, gdzie się kończy i czego
// linkiem zrobić nie wolno. Każdy przypadek sprawdza też, że segmenty sklejają
// się z powrotem w dokładnie tę samą treść - parser nie może zgubić znaku.
import { describe, expect, it } from "vitest";
import { splitMessageLinks, type MessageSegment } from "../messageLinks";

function join(segments: readonly MessageSegment[]): string {
  return segments.map((s) => (s.kind === "text" ? s.text : s.raw)).join("");
}

function linksOf(body: string): Array<{ href: string; raw: string }> {
  const segments = splitMessageLinks(body);
  expect(join(segments)).toBe(body);
  return segments.flatMap((s) => (s.kind === "link" ? [{ href: s.href, raw: s.raw }] : []));
}

describe("splitMessageLinks - co jest linkiem", () => {
  it.each([
    ["https", "https://example.org/a", "https://example.org/a"],
    ["http", "http://example.org", "http://example.org"],
    ["wielkie litery schematu", "Http://Example.org/A", "Http://Example.org/A"],
    ["www dostaje https w href", "www.example.org/a", "https://www.example.org/a"],
    ["port, query i kotwica", "https://a.pl:8443/x?y=1&z=%C5%82#t", undefined],
    ["polska domena", "https://żółw.pl/ścieżka", undefined],
    ["kropka w środku ścieżki", "https://a.pl/raport-2026.pdf", undefined],
    ["para nawiasów w adresie", "https://pl.wikipedia.org/wiki/Unia_(UE)", undefined],
    ["bieżący host bez kropki", `http://${window.location.host}/club`, undefined],
  ])("%s", (_name, raw, href) => {
    expect(linksOf(raw)).toEqual([{ raw, href: href ?? raw }]);
  });

  it("dwa linki i łamania wierszy zostają na swoich miejscach", () => {
    const body = "Źródła:\nhttps://a.pl/1\n\noraz www.b.pl i koniec";
    expect(splitMessageLinks(body)).toEqual([
      { kind: "text", text: "Źródła:\n" },
      { kind: "link", href: "https://a.pl/1", raw: "https://a.pl/1" },
      { kind: "text", text: "\n\noraz " },
      { kind: "link", href: "https://www.b.pl", raw: "www.b.pl" },
      { kind: "text", text: " i koniec" },
    ]);
  });
});

describe("splitMessageLinks - gdzie adres się kończy", () => {
  it.each([".", ",", ";", ":", "!", "?", "…", "...", "?!", "”", "’", "»", '"', "'", '".', "”)."])(
    "znak %s po adresie zostaje w tekście",
    (tail) => {
      expect(linksOf(`Zobacz https://a.pl/x${tail}`)).toEqual([
        { href: "https://a.pl/x", raw: "https://a.pl/x" },
      ]);
    },
  );

  it.each([
    ["polski cudzysłów", "„https://a.pl”"],
    ["cudzysłów ostrokątny", "«https://a.pl»"],
    ["nawias zdania", "(zob. https://a.pl)"],
    ["nawias kwadratowy", "[https://a.pl]"],
    ["zapis markdown", "[tekst](https://a.pl)"],
    ["ostrokątne", "<https://a.pl>"],
    ["emotka doklejona do adresu", "https://a.pl👍"],
    ["znak odwracający kierunek pisma", "https://a.pl\u202E/fdp.exe"],
    ["ukośnik wsteczny", "https://a.pl\\@example.org"],
  ])("%s", (_name, body) => {
    expect(linksOf(body)).toEqual([{ href: "https://a.pl", raw: "https://a.pl" }]);
  });

  it("nadmiarowy nawias odpada, para w adresie zostaje", () => {
    expect(linksOf("(https://pl.wikipedia.org/wiki/Unia_(UE)).")).toEqual([
      {
        href: "https://pl.wikipedia.org/wiki/Unia_(UE)",
        raw: "https://pl.wikipedia.org/wiki/Unia_(UE)",
      },
    ]);
  });
});

describe("splitMessageLinks - co zostaje tekstem", () => {
  it.each([
    "zwykłe zdanie bez adresu",
    "awww.a.pl",
    "xhttps://a.pl",
    "żhttps://a.pl",
    "jan@www.a.pl",
    "www.",
    "http://",
    "https://...",
    "http://intranet/x",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "mailto:jan@a.pl",
    "ftp://www.a.pl/plik",
    "https://bank.pl@example.org/logowanie",
    "https://a.pl,https://b.pl",
    "a.pl bez www",
  ])("%s", (body) => {
    expect(linksOf(body)).toEqual([]);
    expect(splitMessageLinks(body)).toEqual([{ kind: "text", text: body }]);
  });

  it("pusta treść nie daje segmentów", () => {
    expect(splitMessageLinks("")).toEqual([]);
  });
});

describe("splitMessageLinks - koszt", () => {
  it.each([
    ["same zamknięcia nawiasów", `https://a.pl/${")".repeat(100_000)}`],
    ["same kandydatury bez domeny", "www. ".repeat(20_000)],
    ["jeden długi wyraz", "w".repeat(100_000)],
  ])("%s: długa treść nie blokuje wątku", (_name, body) => {
    const start = performance.now();
    expect(join(splitMessageLinks(body))).toBe(body);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
