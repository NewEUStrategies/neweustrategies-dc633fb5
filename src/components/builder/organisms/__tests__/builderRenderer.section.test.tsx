// PUBLICZNY RENDERER: POWŁOKA SEKCJI (znacznik, identyfikatory, warstwy tła,
// przerywniki, typografia zakresowa, wideo tła, rodzaj „people").
//
// ── CO TU MA DOWÓD ─────────────────────────────────────────────────────────
// * `layout.htmlTag` - sekcja renderuje wybrany znacznik semantyczny, a brak
//   wartości daje `<section>`,
// * OCZYSZCZANIE danych z kolumny jsonb: `sanitizeHtmlId` i `sanitizeCssClass`
//   przepuszczają poprawne wartości i MILCZĄCO odrzucają wstrzyknięcia,
// * warstwa nakładki, przerywniki kształtu (góra i dół) oraz wstrzykiwany
//   `<style>` typografii - z hartowaniem `hardenStyleCss`, czyli asercją, że
//   wartość z bazy nie potrafi zamknąć elementu `<style>`,
// * wideo tła: `IntersectionObserver` odtwarza je w kadrze i PAUZUJE poza nim
//   (to była realna oszczędność pasma i baterii na długich stronach), a brak
//   `IntersectionObserver` w przeglądarce nie wywraca renderu; HTML nie ma
//   atrybutu `autoplay`, a odtwarzanie zaczyna się dopiero po otwarciu bramki
//   ruchu (P3.5: pierwsza interakcja albo punkt ciszy - tu atrapa),
// * `data-section-kind="people"` - siatka osób rozpoznawana po zawartości
//   kolumn, także w sekcji zagnieżdżonej.
//
// ── NAPRAWIONE 2026-10-18 (był `it.fails`) ─────────────────────────────────
// `videoUrl` przechodził przez `safeImageUrl(...) || section.background.videoUrl`
// - druga część alternatywy PRZYWRACAŁA odrzuconą wartość. Dziś odrzucony adres
// daje brak odtwarzacza. Szczegóły przy samym przypadku.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import "@/test/i18nReal";
import { __resetBuilderDebugForTests } from "@/lib/builder/builderDebug";
import { __openMotionGateForTests, __resetMotionGateForTests } from "@/lib/performance/motionGate";
import { BuilderRenderer } from "../BuilderRenderer";
import {
  column,
  doc,
  innerSection,
  section,
  simpleSection,
  stubObservers,
  widget,
} from "./builderRendererFixtures";

vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);

// Punkt ciszy bramki ruchu tylko na żądanie testu.
vi.mock("@/lib/performance/whenQuiescent", () => ({ onQuiescent: () => () => {} }));

let observers: ReturnType<typeof stubObservers>;

beforeEach(() => {
  observers = stubObservers();
  __resetBuilderDebugForTests();
});

afterEach(() => {
  cleanup();
  observers.restore();
  __resetBuilderDebugForTests();
  __resetMotionGateForTests();
});

describe("znacznik i atrybuty sekcji", () => {
  it("bez ustawienia renderuje <section>", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer doc={doc([simpleSection("a")])} lang="pl" />,
    );
    expect(container.querySelector('[data-sec-id="a"]')?.tagName).toBe("SECTION");
  });

  it.each(["div", "article", "aside", "header", "footer", "main", "nav"] as const)(
    "layout.htmlTag=%s renderuje ten właśnie znacznik",
    (tag) => {
      const { container } = renderWithQueryClient(
        <BuilderRenderer doc={doc([simpleSection("a", { layout: { htmlTag: tag } })])} lang="pl" />,
      );
      expect(container.querySelector('[data-sec-id="a"]')?.tagName).toBe(tag.toUpperCase());
    },
  );

  it("poprawny htmlId i cssClass trafiają do HTML", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([
          simpleSection("a", { advanced: { htmlId: "sekcja-hero", cssClass: "tlo-ciemne" } }),
        ])}
        lang="pl"
      />,
    );
    const el = container.querySelector('[data-sec-id="a"]');
    expect(el?.getAttribute("id")).toBe("sekcja-hero");
    expect(el?.className).toContain("tlo-ciemne");
    // Klasy funkcjonalne renderera zostają na miejscu.
    expect(el?.className).toContain("overflow-hidden");
  });

  it.each([
    ["id ze spacją i cudzysłowem", '" onmouseover="alert(1)'],
    ["id z nawiasami", "hero(1)"],
  ])("wstrzyknięcie w htmlId (%s) jest odrzucane w całości", (_opis, brudne) => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([simpleSection("a", { advanced: { htmlId: brudne } })])}
        lang="pl"
      />,
    );
    const el = container.querySelector('[data-sec-id="a"]');
    expect(el?.hasAttribute("id")).toBe(false);
    expect(container.innerHTML).not.toContain("onmouseover");
  });

  it("wstrzyknięcie w cssClass jest odrzucane, a klasy renderera zostają", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([simpleSection("a", { advanced: { cssClass: 'x" onload="alert(1)' } })])}
        lang="pl"
      />,
    );
    const el = container.querySelector('[data-sec-id="a"]');
    expect(el?.className).toBe("min-w-0 max-w-full overflow-hidden");
    expect(container.innerHTML).not.toContain("onload");
  });
});

describe("warstwy dekoracyjne sekcji", () => {
  it("bez nakładki warstwa jest wyłączona (display:none), nie usunięta", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer doc={doc([simpleSection("a")])} lang="pl" />,
    );
    const nakladka = container.querySelector<HTMLElement>('[data-sec-id="a"] > [aria-hidden]');
    expect(nakladka?.style.display).toBe("none");
  });

  it("nakładka kolorowa dostaje przezroczystość i tryb mieszania", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([
          simpleSection("a", {
            overlay: {
              type: "classic",
              color: "rgb(0, 0, 0)",
              opacity: 0.25,
              blendMode: "multiply",
            },
          }),
        ])}
        lang="pl"
      />,
    );
    const nakladka = container.querySelector<HTMLElement>('[data-sec-id="a"] > [aria-hidden]');
    expect(nakladka?.style.opacity).toBe("0.25");
    expect(nakladka?.style.mixBlendMode).toBe("multiply");
  });

  it("przerywniki kształtu renderują się u góry i u dołu", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([
          simpleSection("a", {
            shapeDividerTop: { type: "waves", height: 40 },
            shapeDividerBottom: { type: "tilt", height: 80, flipH: true },
          }),
        ])}
        lang="pl"
      />,
    );
    const svg = container.querySelectorAll('[data-sec-id="a"] svg');
    expect(svg.length).toBe(2);
    const kontenery = [
      ...container.querySelectorAll<HTMLElement>('[data-sec-id="a"] > div'),
    ].filter((el) => el.querySelector("svg"));
    expect(kontenery[0].style.top).toBe("0px");
    expect(kontenery[1].style.bottom).toBe("0px");
  });

  it('przerywnik typu "none" nie renderuje niczego', () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([simpleSection("a", { shapeDividerTop: { type: "none" } })])}
        lang="pl"
      />,
    );
    expect(container.querySelectorAll("svg").length).toBe(0);
  });
});

describe("typografia zakresowa", () => {
  it("kolory typografii jadą jako <style> ograniczony do tej sekcji", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([
          simpleSection("a", {
            typography: {
              headingColor: "rgb(1, 2, 3)",
              textColor: "rgb(4, 5, 6)",
              linkColor: "rgb(7, 8, 9)",
              linkHoverColor: "rgb(10, 11, 12)",
            },
          }),
        ])}
        lang="pl"
      />,
    );
    const css = [...container.querySelectorAll("style")].map((s) => s.textContent).join("\n");
    expect(css).toMatch(
      /\[data-sec-id="a"\] :is\(h1,h2,h3,h4,h5,h6\):where\([^{]*\)\{color:rgb\(1, 2, 3\);\}/,
    );
    expect(css).toMatch(/\[data-sec-id="a"\] a:not\([^{]*\):hover\{color:rgb\(10, 11, 12\);\}/);
  });

  it("<style> sekcji stoi PRZED jej kolumnami, nie po nich", () => {
    // F29c. Przy strumieniowanym HTML parser maluje to, co już wczytał: styl
    // dojeżdżający PO kolumnach znaczy jedną klatkę treści bez typografii
    // sekcji i bez mobilnej kolejności kolumn - czyli przesunięcie układu
    // dokładnie w momencie, w którym sekcja się pojawia. Asercja idzie na
    // KOLEJNOŚĆ W DRZEWIE, bo tylko ona odpowiada kolejności w strumieniu.
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([
          section("a", [column("a-c", [widget("a-w")], { order: { mobile: 2 } })], {
            typography: { textColor: "rgb(4, 5, 6)" },
          }),
        ])}
        lang="pl"
      />,
    );
    const sekcja = container.querySelector('[data-sec-id="a"]')!;
    // Jedyny świadomy wyjątek: `release` bramki kolejności MA stać na końcu slotu
    // kolumny domykającej (osobny przypadek niżej) - poza nim każdy blok stylu
    // sekcji jest przed kolumnami.
    const wezly = [
      ...sekcja.querySelectorAll('style:not([data-order-gate-css="release"]), [data-col-id]'),
    ];
    const pierwszaKolumna = wezly.findIndex((el) => el.hasAttribute("data-col-id"));
    const style = wezly.filter((el) => el.tagName === "STYLE");
    // Oba bloki sekcji (typografia + kolejność kolumn na telefonie) są
    // wyemitowane i oba są PRZED pierwszą kolumną.
    expect(style.length).toBeGreaterThanOrEqual(2);
    expect(pierwszaKolumna).toBeGreaterThan(0);
    for (const el of style) {
      expect(wezly.indexOf(el)).toBeLessThan(pierwszaKolumna);
    }
    const css = style.map((el) => el.textContent).join("\n");
    expect(css).toContain('[data-sec-id="a"] [data-col-id="a-c"]{order:2 !important;}');
  });

  it("odwrócona kolejność mobilna: A wstrzymana od `hold` przed kolumnami do `release` na końcu slotu B", () => {
    // CLS PSI mobile 0,16 (2026-11-18). Parser maluje kolumnę A (order 2), zanim
    // dotrze B (order 1); reguła `order` przestawia je dopiero po wczytaniu B, więc
    // A zjeżdża. Bramka chowa A do pełnego wczytania B; B (slider, kandydat LCP)
    // i C nie czekają. Asercje idą na KOLEJNOŚĆ W DRZEWIE, bo tylko ona odpowiada
    // kolejności w strumieniu.
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([
          section("hero", [
            column("a", [widget("wa")], { order: { mobile: 2 } }),
            column("b", [widget("wb")], { order: { mobile: 1 } }),
            column("c", [widget("wc")], { order: { mobile: 3 } }),
          ]),
        ])}
        lang="pl"
      />,
    );
    const sekcja = container.querySelector('[data-sec-id="hero"]')!;
    const slot = (id: string) => sekcja.querySelector(`[data-column-slot][data-col-id="${id}"]`)!;
    const wezly = [...sekcja.querySelectorAll("style, [data-column-slot]")];
    const hold = sekcja.querySelector('style[data-order-gate-css="hold"]')!;
    const releases = [...sekcja.querySelectorAll('style[data-order-gate-css="release"]')];
    expect(wezly.indexOf(hold)).toBeLessThan(wezly.indexOf(slot("a")));
    expect(hold.textContent).toBe(
      '@media (max-width: 767px){[data-sec-id="hero"] [data-column-slot][data-col-id="a"]{visibility:hidden}}',
    );
    // Jedno zwolnienie, jako OSTATNIE dziecko slotu B - nie między slotami, więc
    // selektory `slot + slot` z styles.css widzą sąsiadów jak dotąd.
    expect(releases).toHaveLength(1);
    expect(releases[0].parentElement).toBe(slot("b"));
    expect(slot("b").lastElementChild).toBe(releases[0]);
    expect(releases[0].textContent).toBe(
      '@media (max-width: 767px){[data-sec-id="hero"] [data-column-slot][data-col-id="a"]{visibility:inherit}}',
    );
    const rzad = sekcja.querySelector("[data-columns-row]")!;
    expect([...rzad.children].every((el) => el.hasAttribute("data-column-slot"))).toBe(true);
  });

  it.each(["desktop", "tablet", "mobile"] as const)(
    "każde wstrzymanie ma zwolnienie w renderowanym slocie PO wstrzymanej kolumnie (%s)",
    (device) => {
      // Zwolnienie w kolumnie, której nie ma w DOM-ie, chowałoby kolumnę na zawsze.
      const { container } = renderWithQueryClient(
        <BuilderRenderer
          doc={doc([
            section("m", [
              column("m1", [widget("m1w")], { order: { mobile: 3, desktop: 2 } }),
              column("m2", [widget("m2w")], { order: { mobile: 1, desktop: 1 } }),
              column("m3", [widget("m3w")], { order: { mobile: 2 } }),
              column("m4", [widget("m4w")], {
                order: { mobile: 0 },
                advanced: { hideOn: { desktop: true } },
              }),
              innerSection("m5", [column("m5c", [widget("m5w")])]),
            ]),
          ])}
          lang="pl"
          device={device}
        />,
      );
      const sekcja = container.querySelector('[data-sec-id="m"]')!;
      const hold = sekcja.querySelector('style[data-order-gate-css="hold"]')?.textContent ?? "";
      const wstrzymane = [...hold.matchAll(/\[data-col-id="([^"]+)"\]\{visibility:hidden\}/g)];
      expect(wstrzymane.length).toBeGreaterThan(0);
      const drzewo = [...sekcja.querySelectorAll("[data-column-slot], style")];
      for (const [regula, id] of wstrzymane) {
        const selektor = regula.replace("{visibility:hidden}", "{visibility:inherit}");
        const slotX = sekcja.querySelector(`[data-column-slot][data-col-id="${id}"]`)!;
        const zwolnienie = [
          ...sekcja.querySelectorAll('style[data-order-gate-css="release"]'),
        ].find((el) => el.textContent?.includes(selektor));
        expect(zwolnienie, `zwolnienie ${id} (${device})`).toBeDefined();
        expect(zwolnienie!.parentElement!.hasAttribute("data-column-slot")).toBe(true);
        expect(drzewo.indexOf(zwolnienie!)).toBeGreaterThan(drzewo.indexOf(slotX));
      }
      // Sloty kolumn sekcji zagnieżdżonej nie noszą `data-col-id`, więc żadna
      // reguła bramki ich nie dotyka.
      expect(sekcja.querySelector('[data-column-slot][data-col-id="m5c"]')).toBeNull();
    },
  );

  it("kolejność zgodna z dokumentem albo jej brak - żadnej bramki", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([
          section("zgodna", [
            column("a", [widget("wa")], { order: { mobile: 1 } }),
            column("b", [widget("wb")], { order: { mobile: 2 } }),
          ]),
          section("bez", [column("c", [widget("wc")]), column("d", [widget("wd")])]),
        ])}
        lang="pl"
      />,
    );
    expect(container.querySelectorAll("style[data-order-gate-css]")).toHaveLength(0);
  });

  it("wartość z bazy NIE potrafi zamknąć elementu <style>", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([
          simpleSection("a", {
            typography: { textColor: "red}</style><script>alert(1)</script>" },
          }),
        ])}
        lang="pl"
      />,
    );
    const css = container.querySelector("style")?.textContent ?? "";
    // Hartowanie zdejmuje `<` z KOŃCOWEGO znacznika, a to jedyna droga wyjścia
    // z elementu `<style>`: jego treść jest w HTML tekstem surowym (stan
    // RAWTEXT tokenizera), więc bez `</style>` żaden dalszy znacznik nie
    // powstaje. Asercja celuje w NAPIS, nie w drzewo DOM, bo happy-dom parsuje
    // wnętrze `<style>` jak zwykły HTML - inaczej niż każda przeglądarka - i
    // asercja na drzewie mierzyłaby atrapę środowiska, nie produkcję.
    expect(css).not.toContain("</style>");
    expect(css).toContain("/style>");
    expect(css).toContain("red}");
  });

  it("wyrównanie typografii jest responsywne", () => {
    const dokument = doc([
      simpleSection("a", { typography: { align: { desktop: "left", mobile: "center" } } }),
    ]);
    const desktop = renderWithQueryClient(
      <BuilderRenderer doc={dokument} lang="pl" device="desktop" />,
    );
    expect(desktop.container.querySelector<HTMLElement>('[data-sec-id="a"]')?.style.textAlign).toBe(
      "left",
    );
    cleanup();
    const mobile = renderWithQueryClient(
      <BuilderRenderer doc={dokument} lang="pl" device="mobile" />,
    );
    expect(mobile.container.querySelector<HTMLElement>('[data-sec-id="a"]')?.style.textAlign).toBe(
      "center",
    );
  });
});

describe("wideo w tle sekcji", () => {
  const zWideo = (videoUrl: string) =>
    doc([simpleSection("a", { background: { type: "video", videoUrl } })]);

  beforeEach(() => __openMotionGateForTests());

  it("renderuje odtwarzacz BEZ autoplay w HTML, z wyciszeniem, pętlą i preload=metadata", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer doc={zWideo("https://example.org/tlo.mp4")} lang="pl" />,
    );
    const video = container.querySelector("video");
    // Fragment `#t=` wymusza pierwszą klatkę na iOS, zanim bramka puści wideo
    // (sekcja nie ma plakatu - bez niego tło stałoby puste).
    expect(video?.getAttribute("src")).toBe("https://example.org/tlo.mp4#t=0.001");
    expect(video?.getAttribute("preload")).toBe("metadata");
    // Przeglądarka nie rusza wideo przy pierwszym malowaniu - robi to bramka ruchu.
    expect(video?.hasAttribute("autoplay")).toBe(false);
    expect(video?.muted || video?.hasAttribute("muted")).toBeTruthy();
    expect(video?.hasAttribute("loop")).toBe(true);
  });

  it("przed otwarciem bramki ruchu wideo w kadrze nie rusza; po otwarciu - rusza", () => {
    __resetMotionGateForTests();
    const { container } = renderWithQueryClient(
      <BuilderRenderer doc={zWideo("https://example.org/tlo.mp4")} lang="pl" />,
    );
    const video = container.querySelector("video") as HTMLVideoElement;
    const play = vi.fn(() => Promise.resolve());
    Object.defineProperty(video, "play", { configurable: true, value: play });
    act(() => {
      observers.triggerIntersection(true);
    });
    expect(play).not.toHaveBeenCalled();

    act(() => __openMotionGateForTests());
    act(() => {
      observers.triggerIntersection(true);
    });
    expect(play).toHaveBeenCalledTimes(1);
    expect(video.muted).toBe(true);
  });

  it("tło typu video BEZ adresu nie renderuje odtwarzacza", () => {
    const { container } = renderWithQueryClient(<BuilderRenderer doc={zWideo("")} lang="pl" />);
    expect(container.querySelector("video")).toBeNull();
  });

  it("wideo poza kadrem jest PAUZOWANE, a w kadrze odtwarzane", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer doc={zWideo("https://example.org/tlo.mp4")} lang="pl" />,
    );
    const video = container.querySelector("video") as HTMLVideoElement;
    // happy-dom nie ma silnika mediów - podstawiamy same czasowniki.
    const play = vi.fn(() => Promise.resolve());
    const pause = vi.fn();
    Object.defineProperty(video, "play", { configurable: true, value: play });
    Object.defineProperty(video, "pause", { configurable: true, value: pause });

    act(() => {
      observers.triggerIntersection(true);
    });
    expect(play).toHaveBeenCalledTimes(1);

    act(() => {
      observers.triggerIntersection(false);
    });
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it("odrzucona obietnica play() nie wywraca renderu", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer doc={zWideo("https://example.org/tlo.mp4")} lang="pl" />,
    );
    const video = container.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "play", {
      configurable: true,
      value: () => Promise.reject(new Error("autoplay zablokowany przez przeglądarkę")),
    });
    expect(() =>
      act(() => {
        observers.triggerIntersection(true);
      }),
    ).not.toThrow();
  });

  it("brak IntersectionObserver zostawia wideo w DOM i nie wywraca renderu", () => {
    observers.restore();
    Reflect.deleteProperty(globalThis, "IntersectionObserver");
    const { container } = renderWithQueryClient(
      <BuilderRenderer doc={zWideo("https://example.org/tlo.mp4")} lang="pl" />,
    );
    expect(container.querySelector("video")).not.toBeNull();
  });

  it("adres wideo odrzucony przez sanityzator nie wraca do DOM", () => {
    // NAPRAWIONE 2026-10-18 (był `it.fails`): adres liczył się jako
    //   safeImageUrl(background.videoUrl) || background.videoUrl
    // i druga część alternatywy przywracała DOKŁADNIE tę wartość, którą pierwsza
    // odrzuciła - sanityzacja pola była martwym kodem, a do `<video src>` szła
    // wartość surowa. To nie był XSS (`<video src>` nie wykonuje skryptu,
    // `javascript:` podmienia React), ale bramka NICZEGO nie odrzucała i była
    // wzorem do skopiowania dla kolejnych pól adresowych.
    // KONTRAKT: odrzucony adres (`safeImageUrl` przepuszcza wyłącznie `http(s):`,
    // `data:image/` i ścieżkę bezwzględną) = brak odtwarzacza, jak przy pustym
    // `videoUrl`.
    const { container } = renderWithQueryClient(
      <BuilderRenderer doc={zWideo("data:text/html;base64,PHNjcmlwdD4=")} lang="pl" />,
    );
    expect(container.querySelector("video")).toBeNull();
  });

  it("KONTROLA DODATNIA: ścieżka bezwzględna z magazynu mediów zostaje odtwarzaczem", () => {
    // Bez tej kontroli bramka mogła odrzucać wszystko, a przypadek wyżej
    // przechodziłby z fałszywego powodu.
    const { container } = renderWithQueryClient(
      <BuilderRenderer doc={zWideo("/media/tlo.mp4")} lang="pl" />,
    );
    expect(container.querySelector("video")?.getAttribute("src")).toMatch(/^\/media\/tlo\.mp4/);
  });
});

describe('rodzaj sekcji "people"', () => {
  it("kolumny z kartami osób oznaczają sekcję jako siatkę osób", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([
          section("zarzad", [
            column("k1", [widget("o1", "team-member", { content: {} })]),
            column("k2", [widget("o2", "author-profile-card", { content: {} })]),
          ]),
        ])}
        lang="pl"
      />,
    );
    expect(
      container.querySelector('[data-sec-id="zarzad"]')?.getAttribute("data-section-kind"),
    ).toBe("people");
  });

  it("jedna kolumna bez karty osoby zdejmuje ten rodzaj z całej sekcji", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([
          section("mieszana", [
            column("k1", [widget("o1", "team-member", { content: {} })]),
            column("k2", [widget("t1", "heading")]),
          ]),
        ])}
        lang="pl"
      />,
    );
    expect(
      container.querySelector('[data-sec-id="mieszana"]')?.hasAttribute("data-section-kind"),
    ).toBe(false);
  });

  it("sekcja ZAGNIEŻDŻONA z kartami osób też dostaje ten rodzaj", () => {
    const { container } = renderWithQueryClient(
      <BuilderRenderer
        doc={doc([
          section("s", [
            innerSection("inner", [column("i1", [widget("o1", "team-member", { content: {} })])]),
          ]),
        ])}
        lang="pl"
      />,
    );
    const kinds = [...container.querySelectorAll("[data-section-kind]")].map((el) =>
      el.getAttribute("data-section-kind"),
    );
    expect(kinds).toEqual(["people", "people"]);
  });
});
