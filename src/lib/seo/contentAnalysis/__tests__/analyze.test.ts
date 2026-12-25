import { describe, expect, it } from "vitest";
import { analyzeContent, prioritize, scoreGroup } from "../analyze";
import { CHECKS, STAGE_WEIGHTS } from "../norms";
import type { AnalysisCheck, AnalysisInput, CheckId } from "../types";

const NOW = new Date("2026-12-25T12:00:00Z");

const base: AnalysisInput = {
  lang: "pl",
  kind: "post",
  title: "Bezpieczeństwo energetyczne Polski: trzy filary",
  serpTitle: "Bezpieczeństwo energetyczne Polski: trzy filary i koszty",
  serpDescription:
    "Bezpieczeństwo energetyczne Polski opiera się na trzech filarach: dywersyfikacji dostaw, sieci i magazynach. Sprawdź koszty i terminy.",
  slug: "bezpieczenstwo-energetyczne-polski",
  authorCount: 1,
  takeaways: ["Jeden", "Dwa", "Trzy"],
  siteHosts: ["example.org"],
  brand: "NES",
  targets: {
    keyphrase: "bezpieczeństwo energetyczne",
    synonyms: ["dostawy gazu"],
    keyphraseUsedBy: [],
  },
  now: NOW,
};

const LEAD =
  "Bezpieczeństwo energetyczne Polski to zdolność państwa do zapewnienia ciągłych dostaw prądu, gazu i paliw po cenie, którą gospodarka jest w stanie udźwignąć. Opiera się na trzech filarach: dywersyfikacji kierunków importu, sprawnych sieciach oraz magazynach. Każdy z nich wymaga innych nakładów i innego czasu realizacji.";

const article = `<p>${LEAD}</p>
<h2>Skąd Polska sprowadza gaz?</h2>
<p>Polska sprowadza gaz głównie z Norwegii i ze Stanów Zjednoczonych. Gazociąg Baltic Pipe ma przepustowość 10 mld m³ rocznie. Dlatego dostawy gazu nie zależą już od Gazpromu. <a href="https://www.gaz-system.pl/raport">Raport operatora Gaz-System</a> podaje szczegóły.</p>
<h2>Ile kosztuje bezpieczeństwo energetyczne?</h2>
<p>Koszt modernizacji sieci operator PSE szacuje na 64 mld zł do 2034 roku. Rząd pokryje część tej kwoty z Krajowego Planu Odbudowy. Jednak większość zapłacą odbiorcy w taryfach.</p>
<ul><li>Sieci przesyłowe: 64 mld zł</li><li>Magazyny energii: 4 mld zł</li></ul>
<h2>Magazyny i sieci</h2>
<p>Komisja Europejska wymaga zapełnienia magazynów w 90 proc. przed zimą. „Bez magazynów nie ma mowy o stabilnych cenach w sezonie grzewczym” – mówi Anna Kowalska z URE. <a href="/analizy/magazyny-gazu">Analiza magazynów gazu</a> pokazuje dane.</p>
<figure><img src="m.jpg" alt="Mapa gazociągu Baltic Pipe"></figure>
<h2>Wnioski</h2>
<p>Bezpieczeństwo energetyczne zależy dziś bardziej od sieci niż od importu. Rząd powinien więc przesunąć środki na sieci. Zapisz się na nasz newsletter i śledź kolejne analizy.</p>`;

const find = (input: AnalysisInput, id: CheckId): AnalysisCheck => {
  const check = analyzeContent(input).checks.find((c) => c.id === id);
  if (!check) throw new Error(`brak reguły ${id}`);
  return check;
};
const status = (input: AnalysisInput, id: CheckId) => find(input, id).status;

describe("analyzeContent", () => {
  const good = { ...base, html: article };

  it("zwraca wynik każdej zarejestrowanej reguły dokładnie raz", () => {
    const ids = analyzeContent(good).checks.map((c) => c.id);
    expect([...ids].sort()).toEqual(Object.keys(CHECKS).sort());
  });

  it("dobry artykuł dostaje wysoki wynik i nie ma błędów krytycznych", () => {
    const a = analyzeContent(good);
    expect(a.checks.filter((c) => c.status === "todo").map((c) => c.id)).toEqual([]);
    expect(a.score).toBeGreaterThanOrEqual(80);
    expect(a.checks.some((c) => c.critical)).toBe(false);
  });

  it("bez treści nie ma wyniku", () => {
    expect(analyzeContent({ ...base, html: "" }).score).toBeNull();
  });

  it("bez frazy reguły frazy są nieoceniane, a jedyną uwagą jest brak frazy", () => {
    const a = analyzeContent({ ...good, targets: {} });
    const phrase = a.checks.filter((c) => c.id.startsWith("keyphrase") && c.group === "seo");
    expect(phrase.filter((c) => c.status !== "na").map((c) => c.id)).toEqual(["keyphraseSet"]);
  });

  it("naruszenie zasad Google ogranicza wynik do poziomu słabego", () => {
    const spam = analyzeContent({
      ...good,
      html: `${article}<p style="display:none">gaz prąd energia tanio kredyt</p>`,
    });
    expect(spam.score).toBeLessThanOrEqual(49);
    expect(prioritize(spam)[0].id).toBe("hiddenText");
  });

  it("wykrywa upychanie frazy", () => {
    const stuffed = "Bezpieczeństwo energetyczne to bezpieczeństwo energetyczne kraju. ".repeat(40);
    expect(find({ ...base, html: `<p>${stuffed}</p>` }, "keywordStuffing")).toMatchObject({
      status: "todo",
      critical: true,
    });
  });
});

describe("zależność od etapu i typu treści", () => {
  const landing = `<h1>Doradztwo energetyczne</h1><p>Doradzamy firmom przy zakupie energii i redukcji kosztów w całej Polsce od lat.</p>
  <p>${"Zespół przygotuje analizę zużycia i ofertę dostawcy dla firmy. ".repeat(14)}</p>`;
  const page: AnalysisInput = {
    ...base,
    kind: "page",
    takeaways: undefined,
    authorCount: undefined,
    html: landing,
  };
  const at = (stage: "awareness" | "decision") => ({
    ...page,
    targets: { ...page.targets, stage },
  });

  it("strona decyzyjna nie jest karana za brak źródeł i cytatów, a za brak wezwania - tak", () => {
    expect(status(at("decision"), "sources")).toBe("na");
    expect(status(at("decision"), "callToAction")).toBe("todo");
    expect(status(at("awareness"), "sources")).toBe("todo");
    expect(status(at("awareness"), "callToAction")).toBe("warn");
  });

  it("wykrywa sprzeczność etapu z zamiarem", () => {
    const conflict = {
      ...page,
      targets: { ...page.targets, stage: "decision", intent: "informational" },
    } as const;
    expect(find(conflict, "intentMatch")).toMatchObject({ status: "warn", reason: "stage" });
  });

  it("wagi każdego etapu sumują się do 100", () => {
    for (const weights of Object.values(STAGE_WEIGHTS)) {
      expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBe(100);
    }
  });
});

describe("pola techniczne", () => {
  it("adres: polskie znaki, brak znaczenia, brak frazy w szkicu i po publikacji", () => {
    expect(find({ ...base, slug: "żółty-adres" }, "slugQuality").reason).toBe("chars");
    expect(find({ ...base, slug: "wpis-123" }, "slugQuality").reason).toBe("meaningless");
    expect(find({ ...base, slug: "inny-temat" }, "keyphraseInSlug").reason).toBe("missing");
    expect(
      find({ ...base, slug: "inny-temat", publishedAt: "2026-01-01T00:00:00Z" }, "keyphraseInSlug")
        .reason,
    ).toBe("missingPublished");
  });

  it("rok w tytule: tylko treści odświeżane co rok", () => {
    expect(
      status(
        { ...base, serpTitle: "Przewodnik po dotacjach 2024", title: "Przewodnik" },
        "titleYear",
      ),
    ).toBe("warn");
    expect(
      status(
        { ...base, serpTitle: "Wybory prezydenckie w USA 2024", title: "Wybory" },
        "titleYear",
      ),
    ).toBe("na");
  });

  it("noindex jest krytyczny", () => {
    expect(find({ ...base, html: article, noindex: true }, "indexable")).toMatchObject({
      status: "todo",
      critical: true,
    });
  });
});

describe("scoreGroup", () => {
  it("nieoceniane reguły nie wpływają na wynik", () => {
    const check = (status: AnalysisCheck["status"], weight: number): AnalysisCheck => ({
      id: "lead",
      group: "aeo",
      evidence: "practice",
      status,
      weight,
    });
    expect(scoreGroup("aeo", [check("ok", 3), check("warn", 1), check("na", 100)]).score).toBe(88);
    expect(scoreGroup("aeo", [check("na", 1)]).score).toBeNull();
  });
});
