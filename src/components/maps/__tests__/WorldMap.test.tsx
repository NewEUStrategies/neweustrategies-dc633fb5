// Mapa świata z łukami połączeń - RENDER BEZPOŚREDNI komponentu.
//
// PO CO TEN PLIK ISTNIEJE. `WorldMap` był dotąd dotykany wyłącznie POŚREDNIO,
// przez `WorldMapWidgetView` (`src/components/builder/organisms/widget-view/
// __tests__/worldMapWidget.test.tsx`). Widget ma sztywny sufit: nigdy nie podaje
// `className` ani `labelClassName`, nigdy `loop={false}`, nigdy
// `showLabels={false}`, nigdy `fit="europe"`, nigdy niebezpiecznego `href`
// ani `avatar` i NIE emituje żadnego zdarzenia wskaźnika. Wszystko, co niżej,
// jest więc nieosiągalne przez tamten plik - nie dubluje go, domyka go.
//
// CO DOWODZI TEN PLIK.
//  1. CZYTNIK EKRANU DOSTAJE TE SAME DANE GEOGRAFICZNE, CO OKO. Rysunek jest
//     grafiką: bez tekstowego kanału mapa jest dla czytnika pustym prostokątem.
//     Test pilnuje, że lista `.sr-only` niesie KOMPLET połączeń - także te,
//     których etykiety wypadły z kadru albo których punkty nie mają nazwy
//     (wtedy jadą surowe współrzędne, nie „undefined").
//  2. SANITYZACJA ODSYŁACZY DZIAŁA W OBIE STRONY. `href` z `javascript:` nie
//     może zrobić z punktu linku, ale nie może też skasować znacznika -
//     KONSEKWENCJA defektu to albo XSS w publicznym widgecie, albo zniknięcie
//     punktu z mapy przy jednym złym wpisie w panelu.
//  3. KULLING ETYKIET POZA KADREM. Przy `fit="europe"` punkt w Ameryce albo na
//     Kamczatce ma pozycję procentową grubo poza płótnem; napis wyrenderowany
//     „gdzieś obok" wychodziłby na sąsiednie sekcje strony (warstwa etykiet jest
//     `absolute` nad SVG). Cztery porównania progu są tu trafione osobno.
//  4. `prefers-reduced-motion` WYGRYWA Z PROPSEM `animate`. Użytkownik, który
//     poprosił system o mniej ruchu, nie może dostać pętli animacji tylko
//     dlatego, że redakcja zaznaczyła w panelu „animuj".
//  5. `loop={false}` DAJE JEDNORAZOWE RYSOWANIE ZE SCHODKIEM. Cztery ternary
//     naraz (czas, opóźnienie, liczba powtórzeń, krzywa) - przestawienie
//     któregokolwiek zamienia „narysuj raz" w wieczną pętlę albo w skok.
//  5a. BRAMKA RUCHU (P3.5): nieskończone animacje z HTML-a serwera (pętla
//     łuków i iskier, puls znaczników) niosą znacznik pauzy bramki, a
//     jednorazowe rysowanie `loop={false}` - nie (rusza od razu, jak dotąd).
//     Klatka, w której pauza trzyma pętlę (ujemne opóźnienie od SSR), ma
//     wszystkie łuki narysowane i iskry wygaszone - mapa nie stoi bez tras.
//  6. WSKAZANIE PUNKTU PODŚWIETLA ZNACZNIK, JEGO NAZWĘ I JEGO POŁĄCZENIA, resztę
//     przygasza, a gaśnie po zjechaniu z mapy. WSKAZANIE PAŃSTWA pokazuje jego
//     nazwę i kontur.
//
// CZEGO ŚWIADOMIE NIE DUBLUJE (ma dowód w `worldMapWidget.test.tsx`):
// stanu pustego po polsku, kolorów z panelu (`lineColor`/`pointColor`/
// `dotColor`/`bgColor`), obecności/nieobecności `<style>` przy `animate`,
// nazwy `@keyframes` bez dwukropków, kadrów `world` i `auto`, bezpiecznego
// `href` prowadzącego do `/author/<slug>`, bezpiecznego `avatar` i `point.role`.
// Rachunku geometrii i klatek NIE dubluje wcale - to `src/lib/maps/__tests__/
// worldMapGeo.test.ts`; tutaj sprawdzamy WYŁĄCZNIE, co komponent z tym robi.
//
// RODO: nazwiska w etykietach są zmyślone, adresy zdjęć wskazują na example.com.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import type { MapArc } from "@/lib/maps/worldMapGeo";

const h = vi.hoisted(() => ({
  /** Odpowiedź systemowej preferencji ruchu - przestawialna w teście. */
  reduced: false,
}));

// Hook czyta `matchMedia` w efekcie i ma własny dowód
// (`src/hooks/__tests__`); tutaj potrzebna jest wyłącznie jego ODPOWIEDŹ,
// bo happy-dom nie ma prawdziwego `MediaQueryList`.
vi.mock("@/hooks/usePrefersReducedMotion", () => ({
  usePrefersReducedMotion: () => h.reduced,
}));

// Vitest nie przepuszcza CSS przez potok Vite, więc `?url` arkusza mapy nie ma tu adresu.
// Atrapa to adres `data:`, który happy-dom wczytuje bez sieci: render klienta wstawia
// `<link precedence>` do `<head>`, a React odrzuca obietnicę arkusza (`_p`) przy błędzie
// wczytania bez obsługi - adres wskazujący na nieistniejący plik dawał „Unhandled Rejection"
// w przebiegu suity (CI na da9fde7). Samo `data:` nie wystarcza: potrzebne jest też wczytywanie
// arkuszy (`loadStylesheets` niżej).
const WORLD_MAP_CSS_URL = "data:text/css,.nes-world-map%7B%7D";
vi.mock("@/components/maps/world-map.css?url", () => ({
  default: "data:text/css,.nes-world-map%7B%7D",
}));
vi.mock("@/components/maps/map-labels.css?url", () => ({
  default: "data:text/css,.nes-map-label%7B%7D",
}));

/** Kształty państw bez sieci; `regions` mówi, o które pliki mapa poprosiła. */
const geo = vi.hoisted(() => ({ regions: [] as string[] }));
vi.mock("@/lib/charts/geoQuery", () => ({
  geoAssetQueryOptions: (region: string) => ({
    queryKey: ["geo", region],
    queryFn: async () => {
      geo.regions.push(region);
      return {
        countries: [
          { id: "PL", pl: "Polska", en: "Poland", d: "M0 0H9V9Z" },
          { id: "DE", pl: "Niemcy", en: "Germany", d: "M9 0H18V9Z" },
        ],
      };
    },
  }),
}));

import { WorldMap } from "@/components/maps/WorldMap";
import { axeViolations, summarize } from "@/test/axe";
import { renderWithQueryClient as render } from "@/test/renderWithQueryClient";
import { loadStylesheets } from "@/test/stylesheetLoading";

const BRUSSELS = { lat: 50.85, lng: 4.35 };
const WARSAW = { lat: 52.23, lng: 21.01 };
/** Punkt daleko na zachód od kadru Europy - progi `left < -5`. */
const WASHINGTON = { lat: 38.9, lng: -77.04 };
/** Punkt daleko na wschód - próg `left > 105`. */
const KAMCHATKA = { lat: 53.0, lng: 158.65 };
/** Punkt daleko na północ w tym samym pasie X - próg `top < -5`. */
const POLAR = { lat: 80.0, lng: 10.0 };
/** Punkt daleko na południe w tym samym pasie X - próg `top > 105`. */
const EQUATOR = { lat: 0.0, lng: 10.0 };

const oneArc: MapArc[] = [
  { start: { ...BRUSSELS, label: "Bruksela" }, end: { ...WARSAW, label: "Warszawa" } },
];

loadStylesheets();

afterEach(() => {
  cleanup();
  h.reduced = false;
  geo.regions = [];
});

function root(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>(".nes-world-map");
  if (!el) throw new Error("nie znaleziono płótna mapy");
  return el;
}

function srLines(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll("ul.sr-only li")).map((li) => li.textContent ?? "");
}

function chips(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(".nes-map-chip"));
}

function markers(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(".nes-world-map__marker"));
}

describe("WorldMap - alternatywa tekstowa dla danych geograficznych", () => {
  it("lista dla czytnika niesie KOMPLET połączeń, po jednej pozycji na łuk", () => {
    const { container } = render(
      <WorldMap
        dots={[
          ...oneArc,
          {
            start: { ...BRUSSELS, label: "Bruksela" },
            end: { ...KAMCHATKA, label: "Pietropawłowsk" },
          },
        ]}
      />,
    );
    // Pierwsza pozycja jest nagłówkiem listy, dalej po jednym połączeniu.
    // KONSEKWENCJA: brakująca pozycja = połączenie widoczne dla oka i niewidoczne
    // dla czytnika oraz dla wyszukiwarki, która czyta tę listę jako treść.
    expect(srLines(container)).toEqual([
      "Połączenia na mapie",
      "z Bruksela do Warszawa",
      "z Bruksela do Pietropawłowsk",
    ]);
  });

  it("punkt bez nazwy oddaje czytnikowi SUROWE współrzędne, a nie pustkę", () => {
    const { container } = render(<WorldMap dots={[{ start: BRUSSELS, end: WARSAW }]} />);
    // KONSEKWENCJA: bez tego zapasu czytnik dostaje „z  do " - łuk istnieje
    // na rysunku, a w kanale tekstowym nie ma żadnej informacji o tym, GDZIE.
    expect(srLines(container)[1]).toBe("z 50.85, 4.35 do 52.23, 21.01");
    // Ten sam wpis dowodzi drugiej rzeczy: znacznik bez nazwy i bez odsyłacza
    // nie udaje grafiki z podpowiedzią ani nie wchodzi w kolejność tabulacji.
    for (const m of markers(container)) {
      expect(m.getAttribute("role")).toBeNull();
      expect(m.getAttribute("aria-label")).toBeNull();
      expect(m.getAttribute("tabindex")).toBeNull();
    }
    // ... i nie renderuje etykiety, której nie ma czym wypełnić.
    expect(chips(container)).toHaveLength(0);
  });

  it("czytnik NIE traci połączeń, których etykiety wypadły z kadru", () => {
    const { container } = render(
      <WorldMap
        fit="europe"
        dots={[
          {
            start: { ...BRUSSELS, label: "Bruksela" },
            end: { ...WASHINGTON, label: "Waszyngton" },
          },
          {
            start: { ...BRUSSELS, label: "Bruksela" },
            end: { ...KAMCHATKA, label: "Pietropawłowsk" },
          },
          { start: { ...BRUSSELS, label: "Bruksela" }, end: { ...POLAR, label: "Longyearbyen" } },
          { start: { ...BRUSSELS, label: "Bruksela" }, end: { ...EQUATOR, label: "Libreville" } },
        ]}
      />,
    );
    // W kadrze Europy widać JEDEN napis (centralę) - pozostałe cztery leżą
    // poza płótnem i muszą zostać przycięte, inaczej `absolute` wyrzuca je
    // na sąsiednie sekcje strony.
    expect(chips(container)).toHaveLength(1);
    expect(chips(container)[0].textContent).toContain("Bruksela");
    // KONSEKWENCJA, gdyby kulling obcinał też kanał tekstowy: mapa w kadrze
    // regionalnym przestawałaby ogłaszać połączenia międzykontynentalne.
    const lines = srLines(container);
    expect(lines).toHaveLength(5);
    for (const city of ["Waszyngton", "Pietropawłowsk", "Longyearbyen", "Libreville"]) {
      expect(lines.join(" | ")).toContain(city);
    }
  });

  it("nie wnosi naruszeń dostępności - ani z linkami punktów, ani bez", async () => {
    const { container, unmount } = render(
      <WorldMap
        dots={[
          {
            start: {
              ...BRUSSELS,
              label: "Zofia Wiatrak",
              href: "/author/zofia-wiatrak",
              role: "Dyrektorka programowa",
              avatar: "https://cdn.example.com/z.webp",
            },
            end: { ...WARSAW, label: "Warszawa" },
          },
        ]}
      />,
    );
    const withLinks = await axeViolations(container);
    expect(withLinks, summarize(withLinks)).toEqual([]);
    unmount();

    const plain = render(<WorldMap dots={oneArc} showLabels={false} />);
    const noLabels = await axeViolations(plain.container);
    expect(noLabels, summarize(noLabels)).toEqual([]);
  });

  it("angielski stan pusty mówi po angielsku i przyjmuje `className`", () => {
    const { container } = render(<WorldMap dots={[]} lang="en" className="nes-empty-marker" />);
    // KONSEKWENCJA: pusty widget w wersji EN pokazywałby polskie zdanie -
    // widać to natychmiast na stronie publicznej.
    expect(screen.getByText("No connections to display on the map.")).toBeTruthy();
    // `className` musi dojechać także do stanu pustego, bo to on trzyma odstępy
    // sekcji - inaczej pusty widget wypada z siatki układu.
    expect(container.firstElementChild?.className).toContain("nes-empty-marker");
    expect(container.querySelector(".nes-world-map")).toBeNull();
  });
});

describe("WorldMap - klasy przekazane przez wołającego", () => {
  it("`className` siedzi na płótnie, a `labelClassName` na każdym napisie", () => {
    const { container } = render(
      <WorldMap dots={oneArc} className="nes-map-marker" labelClassName="nes-chip-marker" />,
    );
    expect(root(container).className).toContain("nes-map-marker");
    expect(root(container).className).toContain("nes-world-map");
    const all = chips(container);
    expect(all).toHaveLength(2);
    // KONSEKWENCJA: bez tego wołający nie ma jak zmienić typografii napisów,
    // a widget mapy w innym motywie sekcji wygląda jak wklejony z obcej strony.
    for (const chip of all) expect(chip.className).toContain("nes-chip-marker");
  });

  it("bez `className` ani stan pusty, ani płótno nie emitują wiszącej klasy", () => {
    const empty = render(<WorldMap dots={[]} />);
    const emptyCls = empty.container.firstElementChild?.getAttribute("class") ?? "";
    // KONSEKWENCJA: `[...].join(" ")` bez `filter(Boolean)` daje `class="a b "`,
    // a przy sklejaniu z klasą motywu - `"a b  c"`. To nie psuje wyglądu, ale
    // psuje każdą asercję CSS-ową i każdy selektor `[class="..."]` w e2e.
    expect(emptyCls.split(" ").includes("")).toBe(false);
    empty.unmount();

    const drawn = render(<WorldMap dots={oneArc} />);
    const drawnCls = root(drawn.container).getAttribute("class") ?? "";
    expect(drawnCls.split(" ").includes("")).toBe(false);
  });

  it("`showLabels={false}` zdejmuje CAŁĄ warstwę napisów, ale nie kanał tekstowy", () => {
    const { container } = render(<WorldMap dots={oneArc} showLabels={false} />);
    expect(chips(container)).toHaveLength(0);
    expect(container.querySelectorAll(".nes-map-label")).toHaveLength(0);
    // KONSEKWENCJA: gdyby wyłączenie napisów zabierało też listę `.sr-only`,
    // „mapa dekoracyjna" stawałaby się dla czytnika całkowicie pusta.
    expect(srLines(container)).toHaveLength(2);
    // Znaczniki zostają - to one są mapą, nie napisy.
    expect(markers(container)).toHaveLength(2);
  });
});

describe("WorldMap - sanityzacja odsyłaczy i zdjęć punktu", () => {
  it("`href` z `javascript:` NIE robi linku, ale znacznik i napis zostają", () => {
    const { container } = render(
      <WorldMap
        dots={[
          {
            start: { ...BRUSSELS, label: "Bruksela", href: "javascript:alert(1)" },
            end: { ...WARSAW, label: "Warszawa" },
          },
        ]}
      />,
    );
    // KONSEKWENCJA defektu w jedną stronę: wykonanie skryptu z pola panelu
    // na stronie publicznej. W drugą: punkt znika z mapy przy jednym złym wpisie.
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(markers(container)).toHaveLength(2);
    expect(chips(container)).toHaveLength(2);
    // Bez linku znacznik z nazwą jest grafiką z etykietą i wchodzi w tabulację.
    const labelled = markers(container).filter((m) => m.getAttribute("role") === "img");
    expect(labelled).toHaveLength(2);
    expect(labelled.map((m) => m.getAttribute("tabindex"))).toEqual(["0", "0"]);
    expect(
      Array.from(container.querySelectorAll(".nes-map-label")).map((el) => el.tagName),
    ).toEqual(["SPAN", "SPAN"]);
  });

  it("`avatar` z `javascript:` nie wchodzi do `<img>` i nie robi z napisu karty", () => {
    const { container } = render(
      <WorldMap
        dots={[
          {
            start: { ...BRUSSELS, label: "Zofia Wiatrak", avatar: "javascript:alert(1)" },
            end: { ...WARSAW, label: "Warszawa" },
          },
        ]}
      />,
    );
    // KONSEKWENCJA: `src` z `javascript:` to wektor wykonania, a wariant
    // „bogaty" bez zdjęcia rysuje puste okno w napisie.
    expect(container.querySelectorAll(".nes-map-chip img")).toHaveLength(0);
    expect(container.querySelectorAll(".nes-map-chip--rich")).toHaveLength(0);
  });
});

describe("WorldMap - harmonogram animacji", () => {
  it("`prefers-reduced-motion` wygrywa z `animate` włączonym w panelu", () => {
    h.reduced = true;
    const { container } = render(<WorldMap dots={oneArc} animate />);
    // KONSEKWENCJA: prośba systemowa o mniej ruchu jest ustawieniem
    // dostępności, nie sugestią - pętla animacji wywołuje u części osób
    // zawroty głowy, a widget nie ma innego wyłącznika po stronie widza.
    expect(container.querySelector("style")).toBeNull();
    expect(container.querySelectorAll(".nes-world-map__spark")).toHaveLength(0);
    expect(container.querySelectorAll(".nes-world-map__pulse")).toHaveLength(0);
    // Łuki są narysowane - stan KOŃCOWY, nie brak mapy.
    expect(container.querySelectorAll(".nes-world-map__arc")).toHaveLength(2);
  });

  it("`loop={false}` rysuje RAZ, ze schodkiem opóźnień i krzywą dobicia", () => {
    const { container } = render(
      <WorldMap
        dots={[
          ...oneArc,
          {
            start: { ...BRUSSELS, label: "Bruksela" },
            end: { ...KAMCHATKA, label: "Pietropawłowsk" },
          },
        ]}
        loop={false}
        animationDuration={3}
      />,
    );
    const arcs = Array.from(
      container.querySelectorAll<SVGPathElement>(
        ".nes-world-map__arc:not(.nes-world-map__arc--glow)",
      ),
    );
    expect(arcs).toHaveLength(2);
    // KONSEKWENCJA każdego z czterech ternary osobno: czas cyklu zamiast czasu
    // rysowania rozciąga animację o pauzę; brak schodka startuje oba łuki
    // razem; `infinite` zamiast `1` daje wieczną pętlę mimo `loop={false}`;
    // `linear` zamiast krzywej odbiera dobicie do celu.
    expect(arcs.map((p) => p.style.animationDuration)).toEqual(["3s", "3s"]);
    expect(arcs.map((p) => p.style.animationDelay)).toEqual(["0s", "0.3s"]);
    expect(arcs.map((p) => p.style.animationIterationCount)).toEqual(["1", "1"]);
    expect(arcs[0].style.animationTimingFunction).toBe("cubic-bezier(0.22, 0.61, 0.36, 1)");
    // Iskra biegnie w tym samym oknie, ale ZAWSZE liniowo (to harmonogram).
    const sparks = Array.from(container.querySelectorAll<SVGPathElement>(".nes-world-map__spark"));
    expect(sparks.map((p) => p.style.animationDelay)).toEqual(["0s", "0.3s"]);
    expect(sparks.map((p) => p.style.animationIterationCount)).toEqual(["1", "1"]);
    expect(sparks.map((p) => p.style.animationTimingFunction)).toEqual(["linear", "linear"]);
    // Klatki obu łuków są RÓŻNE (osobna reguła na łuk), a nie jedna wspólna.
    const css = container.querySelector("style")?.textContent ?? "";
    expect(css.match(/@keyframes nes-wm-[^-]*-0\{/)).not.toBeNull();
    expect(css.match(/@keyframes nes-wm-[^-]*-1\{/)).not.toBeNull();
  });

  it("bramka ruchu: każda nieskończona animacja stoi do otwarcia, jednorazowe rysowanie - nie", () => {
    const looping = render(<WorldMap dots={oneArc} />);
    const infinite = Array.from(
      looping.container.querySelectorAll<SVGElement>(
        ".nes-world-map__arc, .nes-world-map__spark, .nes-world-map__pulse",
      ),
    );
    // Pętla łuków (poświata + rdzeń), iskra i puls dwóch znaczników.
    expect(infinite).toHaveLength(5);
    for (const el of infinite) expect(el.hasAttribute("data-motion-loop")).toBe(true);
    looping.unmount();

    const once = render(<WorldMap dots={oneArc} loop={false} />);
    const drawn = Array.from(
      once.container.querySelectorAll<SVGElement>(".nes-world-map__arc, .nes-world-map__spark"),
    );
    expect(drawn).toHaveLength(3);
    for (const el of drawn) expect(el.hasAttribute("data-motion-loop")).toBe(false);
    // Puls znacznika jest nieskończony w obu trybach.
    for (const el of once.container.querySelectorAll(".nes-world-map__pulse")) {
      expect(el.hasAttribute("data-motion-loop")).toBe(true);
    }
  });

  it("bramka ruchu: klatka pauzy pętli (od HTML-a serwera) ma WSZYSTKIE łuki narysowane, iskry wygaszone", () => {
    const threeArcs: MapArc[] = [
      ...oneArc,
      { start: { ...BRUSSELS, label: "Bruksela" }, end: { ...KAMCHATKA, label: "Kamczatka" } },
      { start: { ...BRUSSELS, label: "Bruksela" }, end: { ...WASHINGTON, label: "Waszyngton" } },
    ];
    // KONSEKWENCJA: pauza bramki trzyma PIERWSZĄ klatkę animacji aż do
    // interakcji albo ciszy (5-20 s). Przy opóźnieniu 0 s ta klatka to łuk
    // przed rysowaniem (`stroke-dashoffset: 1`) - mapa bez tras.
    const html = renderToString(<WorldMap dots={threeArcs} />);
    const ssrDelays = [...html.matchAll(/animation-delay:(-?[\d.]+)s/g)].map((m) => m[1]);
    expect(ssrDelays).toHaveLength(9);
    expect(new Set(ssrDelays).size).toBe(1);
    expect(Number(ssrDelays[0])).toBeLessThan(0);

    const { container } = render(<WorldMap dots={threeArcs} />);
    const css = container.querySelector("style")?.textContent ?? "";
    const paths = Array.from(
      container.querySelectorAll<SVGPathElement>(".nes-world-map__arc, .nes-world-map__spark"),
    );
    expect(paths).toHaveLength(9);
    for (const path of paths) {
      // Klient liczy to samo opóźnienie co serwer (parytet hydratacji).
      expect(path.style.animationDelay).toBe(`${ssrDelays[0]}s`);
      const phasePct =
        (-parseFloat(path.style.animationDelay) / parseFloat(path.style.animationDuration)) * 100;
      const at = keyframeStateAt(css, path.style.animationName, phasePct);
      if (path.classList.contains("nes-world-map__spark")) {
        expect(at.map((frame) => frame.opacity)).toEqual(["0", "0"]);
      } else {
        expect(at.map((frame) => frame["stroke-dashoffset"])).toEqual(["0", "0"]);
        expect(at.map((frame) => frame.opacity)).toEqual(["1", "1"]);
      }
    }
  });
});

/**
 * Dwie klatki kluczowe, między którymi leży `pct` (bez interpolacji: gdy obie
 * mają tę samą wartość właściwości, cała faza ma właśnie ją).
 */
function keyframeStateAt(
  css: string,
  name: string,
  pct: number,
): Array<Record<string, string | undefined>> {
  const block = css.match(new RegExp(`@keyframes ${name}\\{(.*?)\\}\\}`))?.[1] ?? "";
  const frames = [...`${block}}`.matchAll(/([\d.]+)%\{([^}]*)\}/g)].map((m) => ({
    at: Number(m[1]),
    props: Object.fromEntries(
      m[2]
        .split(";")
        .filter(Boolean)
        .map((decl) => decl.split(":") as [string, string]),
    ) as Record<string, string | undefined>,
  }));
  const next = frames.findIndex((frame) => frame.at >= pct);
  expect(next).toBeGreaterThan(0);
  return [frames[next - 1].props, frames[next].props];
}

describe("WorldMap - podświetlenie po najechaniu i ognisku", () => {
  /** Etykieta-link: jedyny wariant, w którym napis reaguje na wskaźnik. */
  const linked: MapArc[] = [
    {
      start: { ...BRUSSELS, label: "Bruksela", href: "/o-nas" },
      end: { ...WARSAW, label: "Warszawa" },
    },
  ];

  it("najechanie na znacznik podświetla znacznik i JEGO napis, zjechanie z mapy gasi", () => {
    const { container } = render(<WorldMap dots={oneArc} />);
    const [first, second] = markers(container);
    fireEvent.mouseOver(first);
    // KONSEKWENCJA: bez sparowania znacznika z napisem po tym samym kluczu
    // podświetla się cudzy napis - na mapie z centralą i pięcioma celami
    // wygląda to jak losowe miganie.
    expect(first.getAttribute("data-active")).toBe("true");
    expect(second.getAttribute("data-active")).toBeNull();
    const active = container.querySelectorAll('.nes-map-label[data-active="true"]');
    expect(active).toHaveLength(1);
    expect(active[0].textContent).toContain("Bruksela");

    fireEvent.mouseOut(root(container));
    // KONSEKWENCJA: bez zerowania na wyjściu z płótna podświetlenie zostaje
    // zapalone po zjechaniu kursorem - mapa wygląda na zablokowaną.
    expect(container.querySelectorAll('[data-active="true"]')).toHaveLength(0);
  });

  it("ognisko z klawiatury podświetla tak samo jak wskaźnik, a jego zdjęcie gasi", () => {
    const { container } = render(<WorldMap dots={oneArc} />);
    const first = markers(container)[0];
    // Znacznik bez odsyłacza, z nazwą, ma `tabIndex=0` - jest realnym
    // przystankiem tabulacji, więc MUSI reagować na ognisko, nie tylko na mysz.
    expect(first.getAttribute("tabindex")).toBe("0");
    fireEvent.focusIn(first);
    expect(first.getAttribute("data-active")).toBe("true");
    fireEvent.focusOut(first);
    expect(first.getAttribute("data-active")).toBeNull();
  });

  it("napis-link reaguje na wskaźnik tak samo jak jego znacznik", () => {
    const { container } = render(<WorldMap dots={linked} />);
    const link = container.querySelector<HTMLElement>("a.nes-map-label");
    if (!link) throw new Error("brak napisu-linku");
    // Napis jest `aria-hidden` i poza tabulacją: klawiatura i czytnik mają link w kropce.
    expect(link.getAttribute("tabindex")).toBe("-1");
    fireEvent.mouseOver(link);
    expect(link.getAttribute("data-active")).toBe("true");
    expect(markers(container)[0].getAttribute("data-active")).toBe("true");
  });

  it("wskazany punkt wyróżnia swoje połączenia, a nazwy spoza nich przygasza", () => {
    const { container } = render(
      <WorldMap
        dots={[
          ...oneArc,
          {
            start: { ...BRUSSELS, label: "Bruksela" },
            end: { ...WASHINGTON, label: "Waszyngton" },
          },
        ]}
      />,
    );
    const warsaw = markers(container).find((m) => m.getAttribute("aria-label") === "Warszawa");
    fireEvent.mouseOver(warsaw as HTMLElement);
    // Bez tego mapa „centrala -> pięć stolic" nie mówi, KTÓRA linia prowadzi do punktu.
    const routes = [...container.querySelectorAll(".nes-world-map__route")];
    expect(routes.map((r) => r.getAttribute("data-active"))).toEqual(["true", null]);
    const dimmed = [...container.querySelectorAll(".nes-map-label[data-dim]")];
    expect(dimmed.map((el) => el.textContent)).toEqual(["Waszyngton"]);
  });

  it("dotknięta nazwa zostaje wskazana, choć fokus schodzi z poprzedniej kropki po niej", () => {
    const { container } = render(<WorldMap dots={oneArc} />);
    const [brussels] = markers(container);
    const warsaw = container.querySelectorAll<HTMLElement>(".nes-map-label")[1];
    fireEvent.focusIn(brussels);
    fireEvent.mouseOver(warsaw);
    fireEvent.focusOut(brussels);
    expect(warsaw.getAttribute("data-active")).toBe("true");
  });
});

describe("WorldMap - link w kropce na dotyku", () => {
  const tap = (el: HTMLElement) => {
    fireEvent.pointerDown(el, { pointerType: "touch" });
    // `false`, gdy strona wstrzymała przejście pod adres linku.
    return fireEvent.click(el);
  };

  it("pierwsze stuknięcie odsłania schowaną nazwę, dopiero drugie otwiera stronę", () => {
    const { container } = render(
      <WorldMap
        dots={[
          {
            start: { ...BRUSSELS, label: "Bruksela" },
            end: { ...WARSAW, label: "Anna Kowalczyk", href: "/author/anna" },
          },
        ]}
      />,
    );
    const link = screen.getByRole("link", { name: "Anna Kowalczyk" });
    const name = container.querySelectorAll<HTMLElement>(".nes-map-label")[1];
    name.style.visibility = "hidden";
    expect(tap(link)).toBe(false);
    name.style.visibility = "visible";
    expect(tap(link)).toBe(true);
    // Mysz pokazuje nazwę już po najechaniu, więc jej kliknięcie działa od razu.
    name.style.visibility = "hidden";
    fireEvent.pointerDown(link, { pointerType: "mouse" });
    expect(fireEvent.click(link)).toBe(true);
  });
});

describe("WorldMap - państwa", () => {
  const country = (container: HTMLElement, id: string) =>
    waitFor(() => {
      const path = container.querySelector<SVGPathElement>(`[data-country="${id}"]`);
      if (!path) throw new Error(`brak państwa ${id}`);
      return path;
    });
  const outline = (container: HTMLElement) =>
    container.querySelector(".nes-country-hi:not([data-out])")?.getAttribute("d");

  it("wskazane państwo ma podświetlenie z konturem i nazwę w języku strony", async () => {
    const { container } = render(<WorldMap dots={oneArc} lang="en" />);
    const poland = await country(container, "PL");
    expect(outline(container)).toBeUndefined();
    fireEvent.pointerMove(poland, { pointerType: "mouse" });
    expect(outline(container)).toBe(poland.getAttribute("d"));
    expect(screen.getByText("Poland")).toBeTruthy();
    fireEvent.pointerMove(await country(container, "DE"), { pointerType: "mouse" });
    expect(screen.getByText("Germany")).toBeTruthy();
    fireEvent.pointerOut(container.querySelector(".nes-map-countries") as Element, {
      pointerType: "mouse",
    });
    await waitFor(() => expect(outline(container)).toBeUndefined());
  });

  it("palec wskazuje państwo dotknięciem i zdejmuje je dotknięciem obok mapy", async () => {
    const { container } = render(<WorldMap dots={oneArc} />);
    const poland = await country(container, "PL");
    // Sam ruch palca to przewijanie strony.
    fireEvent.pointerMove(poland, { pointerType: "touch" });
    expect(outline(container)).toBeUndefined();
    fireEvent.click(poland);
    expect(outline(container)).toBe(poland.getAttribute("d"));
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(outline(container)).toBeUndefined());
  });

  it("bez warstwy państw zostaje obraz lądu z trasami i nazwami", async () => {
    // Wdrożenie nowej wersji usuwa pliki, o które prosi strona otwarta wcześniej.
    vi.resetModules();
    vi.doMock("../WorldMapCountries", () => Promise.reject(new Error("brak pliku")));
    const { WorldMap: Reloaded } = await import("@/components/maps/WorldMap");
    const { container } = render(<Reloaded dots={oneArc} />);
    await new Promise((done) => setTimeout(done, 20));
    expect(container.querySelectorAll(".nes-map-label")).toHaveLength(2);
    expect(container.querySelector("image")).not.toBeNull();
    vi.doUnmock("../WorldMapCountries");
  });

  it("mapa z kropek nie pobiera kształtów państw", async () => {
    const { container } = render(<WorldMap dots={oneArc} dotted />);
    await new Promise((done) => setTimeout(done, 20));
    expect(geo.regions).toEqual([]);
    expect(container.querySelector("image")?.getAttribute("href")).toContain("world-dots");
  });
});

describe("WorldMap - punkt z odsyłaczem, ale BEZ nazwy", () => {
  /**
   * Kombinacja osiągalna z panelu: połączenie wpisane ręcznie ma `href`
   * (wspólny dla łuku), a pole etykiety zostało puste.
   */
  const nameless: MapArc[] = [
    { start: { ...BRUSSELS, href: "/o-nas" }, end: { ...WARSAW, label: "Warszawa" } },
  ];

  it("link nazywa się współrzędnymi, tak jak na liście dla czytnika", async () => {
    const { container } = render(<WorldMap dots={nameless} />);
    // Link bez nazwy czytnik ogłasza jako samo „link" (WCAG 2.4.4 i 4.1.2).
    expect(screen.getByRole("link", { name: "50.85, 4.35" })).toBeTruthy();
    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });

  it("ten sam punkt z nazwą daje linkowi tę nazwę", () => {
    render(
      <WorldMap dots={[{ start: { ...nameless[0].start, label: "Bruksela" }, end: WARSAW }]} />,
    );
    expect(screen.getByRole("link", { name: "Bruksela" })).toBeTruthy();
  });
});

describe("WorldMap - arkusz mapy razem z HTML-em serwera", () => {
  // Arkusz z bocznego `import "./world-map.css"` znał tylko pomocnik `import()` klienta,
  // więc mapa z HTML-a serwera stała bez stylów aż do bootu (etykiety bez pozycji, skok
  // układu). Render musi sam nieść link zasobu, który React hoistuje do `<head>` albo
  // którym wstrzymuje odsłonięcie granicy strumienia.
  it("render serwera emituje `<link rel=stylesheet>` arkusza mapy z precedencją", () => {
    const html = renderToString(<WorldMap dots={oneArc} />);

    const link = /<link rel="stylesheet" href="([^"]+)" data-precedence="default"\/>/.exec(html);
    expect(link?.[1]).toBe(WORLD_MAP_CSS_URL);
  });

  it("stan pusty nie ciągnie arkusza - nic go nie używa", () => {
    const html = renderToString(<WorldMap dots={[]} />);

    expect(html).not.toContain(WORLD_MAP_CSS_URL);
  });
});
