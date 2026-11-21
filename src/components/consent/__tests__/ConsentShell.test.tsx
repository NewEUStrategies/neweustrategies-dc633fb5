// Powłoka banera zgód z SSR (P1.3) - parytet z interaktywnym banerem i dostępność.
//
// CO TO DOWODZI:
//  1. PARYTET: powłoka i karta banera w chwili przejęcia to TEN SAM markup -
//     ten sam HTML co do bajtu po zdjęciu atrybutów wyłącznie powłoki
//     (`data-consent-shell`, `data-nosnippet`, cztery klasy ukrywania). Podmiana
//     powłoki na baner nie zmienia więc ani piksela, ani drzewa dostępności
//     (te same role, etykiety, kolejność kontrolek).
//  2. WIDOCZNOŚĆ: korzeń powłoki niesie warianty ukrywania (bez działającego
//     skryptu `data-consent-js`, przed domknięciem w parserze
//     `data-consent-parsed` - P1.3b, przy decyzji `data-consent-decided`, przy
//     GPC `data-consent-gpc` - atrybuty `<html>` ze skryptów inline, bez
//     `:has()`, każdy osobnym selektorem prostym) i `data-nosnippet`; powłoka
//     nie powstaje, gdy baner jest wyłączony.
//  3. POKAZANIE BEZ ANIMACJI (P0.5, F8): żadnego `animate-in` w karcie.
//  4. BEZ LUCIDE: ikony są inline SVG, `aria-hidden`, a moduł nie importuje
//     `lucide-react` (powłoka nie może ciągnąć `vendor-lucide`).
//  5. DOSTĘPNOŚĆ: axe bez naruszeń; `aria-controls` wskazuje istniejący panel.
//  6. BAJTY HTML-A (poprawka 9): klasy kolorów czytają krótkie aliasy
//     zdefiniowane na korzeniu karty (`consentCardStyle`), każdy użyty alias
//     jest zdefiniowany, a powłoka mieści się w budżecie surowych bajtów
//     (dowód P1.3, §3: `check-document-weight`).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { CSSProperties } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  logo: { mobile: "https://cdn.example.com/mark.svg", mobile_dark: "" },
}));

vi.mock("@/lib/useSiteSetting", () => ({
  useSiteSetting: <T,>(key: string, defaults: T): T => {
    if (key === "theme_options") {
      return {
        logo: {
          main: "",
          main_dark: "",
          mobile: h.logo.mobile,
          mobile_dark: h.logo.mobile_dark,
          transparent: "",
          transparent_dark: "",
          sidebar_expanded: "",
          sidebar_expanded_dark: "",
        },
      } as T;
    }
    if (key in h.settings) return { ...defaults, ...(h.settings[key] as object) } as T;
    return defaults;
  },
}));

vi.mock("@/lib/ads/consent", () => ({
  OPEN_PREFS_EVENT: "consent-open-preferences",
  consumeOpenPrefsRequest: () => false,
  consumeOpenPrefsView: () => null,
  useConsent: () => ({
    state: null,
    decided: false,
    mounted: false,
    save: vi.fn(),
    acceptAll: vi.fn(),
    rejectAll: vi.fn(),
    clear: vi.fn(),
  }),
  useGpcSignal: () => ({ active: false, source: "none" as const }),
}));
vi.mock("@/components/ThemeProvider", () => ({ useTheme: () => ({ theme: "light" }) }));
vi.mock("@/lib/overlayCoordinator", () => ({
  setConsentOverlayVisible: vi.fn(),
  setMarketingConsent: vi.fn(),
  reportConsentSurface: vi.fn(),
}));

import i18n from "@/lib/i18n";
import {
  CARD_COLOR_VAR_NAMES,
  ConsentShell,
  consentCardStyle,
} from "@/components/consent/ConsentShell";
import { ConsentBanner } from "@/components/ConsentBanner";
import { COOKIE_BANNER_DEFAULTS } from "@/lib/cookieBanner/config";
import { axeViolations, summarize } from "@/test/axe";

const PL = COOKIE_BANNER_DEFAULTS.copy.pl;
const EN = COOKIE_BANNER_DEFAULTS.copy.en;
const SHELL_ONLY = [
  / data-consent-shell=""/,
  / data-nosnippet=""/,
  / \[html:not\(\[data-consent-js\]\)_&amp;\]:hidden/,
  / \[html:not\(\[data-consent-parsed\]\)_&amp;\]:hidden/,
  / \[html\[data-consent-decided\]_&amp;\]:hidden/,
  / \[html\[data-consent-gpc\]_&amp;\]:hidden/,
];

function shellHtml(): string {
  return renderToStaticMarkup(<ConsentShell />);
}

/**
 * Karta banera w chwili przejęcia powłoki (pierwszy render po podmianie). Ten
 * sam serializator co powłoka (`renderToStaticMarkup`), żeby porównanie nie
 * zależało od formatowania `style` przez DOM.
 */
function bannerCardHtml(): string {
  return renderToStaticMarkup(<ConsentBanner takeover={{ intent: null, focus: null }} />);
}

function stripShellOnly(html: string): string {
  return SHELL_ONLY.reduce((acc, pattern) => acc.replace(pattern, ""), html);
}

beforeEach(async () => {
  h.settings = {};
  h.logo = { mobile: "https://cdn.example.com/mark.svg", mobile_dark: "" };
  await i18n.changeLanguage("pl");
});

afterEach(() => {
  cleanup();
});

describe("parytet powłoki SSR z kartą banera", () => {
  it("ten sam HTML co do bajtu poza atrybutami wyłącznie powłoki (PL)", () => {
    const shell = shellHtml();
    expect(shell).toContain('data-consent-shell=""');
    expect(stripShellOnly(shell)).toBe(bannerCardHtml());
  });

  it("ten sam HTML po angielsku, z odnośnikami z panelu i stroną polityki", async () => {
    await i18n.changeLanguage("en");
    h.settings = {
      privacy: { privacy_page_slug: "/privacy-policy", cookie_banner: true },
      cookie_banner_config: {
        links: [
          { id: "a", url: "/cookies", label_pl: "Pliki cookie", label_en: "Cookie policy" },
          { id: "b", url: "javascript:alert(1)", label_pl: "Zły", label_en: "Bad" },
        ],
      },
    };
    const shell = shellHtml();
    expect(shell).toContain(EN.title);
    expect(shell).toContain('href="/en/cookies"');
    expect(shell).not.toContain("javascript:");
    expect(stripShellOnly(shell)).toBe(bannerCardHtml());
  });

  it("żadna karta nie pokazuje logo marki - nawet gdy `theme_options` je ma", () => {
    const shell = shellHtml();
    expect(shell).not.toContain("<img");
    expect(bannerCardHtml()).not.toContain("<img");
    expect(stripShellOnly(shell)).toBe(bannerCardHtml());
  });

  it("kontrola negatywna: zmiana klasy w powłoce wywraca porównanie", () => {
    const shell = shellHtml().replace("sm:w-[380px]", "sm:w-[381px]");
    expect(stripShellOnly(shell)).not.toBe(bannerCardHtml());
  });
});

describe("powłoka: widoczność, SEO i pokazanie bez animacji", () => {
  it("korzeń ma rolę i etykietę banera, `data-nosnippet` i wariant ukrywania przed malowaniem", () => {
    const { container } = render(<ConsentShell />);
    const root = container.querySelector<HTMLElement>("[data-consent-shell]");
    expect(root).not.toBeNull();
    expect(root?.getAttribute("role")).toBe("dialog");
    expect(root?.getAttribute("aria-modal")).toBe("false");
    expect(root?.getAttribute("aria-label")).toBe(PL.title);
    expect(root?.hasAttribute("data-nosnippet")).toBe(true);
    // Widoczna WYŁĄCZNIE przy działającym skrypcie, po domknięciu w parserze
    // (P1.3b), bez decyzji i bez GPC.
    expect(root?.className).toContain("[html:not([data-consent-js])_&]:hidden");
    expect(root?.className).toContain("[html:not([data-consent-parsed])_&]:hidden");
    expect(root?.className).toContain("[html[data-consent-decided]_&]:hidden");
    expect(root?.className).toContain("[html[data-consent-gpc]_&]:hidden");
    expect(root?.className).not.toMatch(/:has\(/);
    // Każdy warunek osobnym selektorem prostym: złożone `:not([a][b])`
    // wywróciłoby w starszym silniku całą wspólną regułę `display:none`.
    expect(root?.className).not.toMatch(/:not\(\[[^\]]+\]\[/);
  });

  it("każda kontrolka niesie akcję dla delegowanego `click` i przeniesienia fokusu (taśma języka: akcją jest CEL)", () => {
    const { container } = render(<ConsentShell />);
    const actions = [...container.querySelectorAll("[data-consent-action]")].map((el) =>
      el.getAttribute("data-consent-action"),
    );
    // Taśma pokazuje PL, więc klik przekazuje intencję przełączenia na EN.
    // Porządek w DOM = porządek na karcie: taśma w nagłówku (przed tytułem),
    // potem „X", potem rząd decyzji: „Dostosuj", odrzucenie, akceptacja.
    expect(actions).toEqual(["lang-en", "close", "customize", "reject", "accept"]);
    for (const button of container.querySelectorAll("button")) {
      expect(button.getAttribute("type")).toBe("button");
    }
  });

  it("taśma języka stoi w nagłówku po lewej stronie tytułu, a „Dostosuj” w jednym rzędzie z decyzjami", () => {
    const { container } = render(<ConsentShell />);
    const title = container.querySelector("#consent-title");
    const header = title?.parentElement;
    const switcher = header?.querySelector<HTMLElement>("[data-consent-action^='lang-']");
    // Nagłówek karty: [taśma] [tytuł] [„X”] - taśma jest pierwszym elementem
    // rzędu, więc stoi po lewej stronie nazwy serwisu.
    expect(switcher).not.toBeNull();
    expect(header?.firstElementChild).toBe(switcher);
    expect(switcher?.nextElementSibling).toBe(title);

    // Rząd decyzji: „Dostosuj”, odrzucenie i akceptacja w jednym rodzicu,
    // „Dostosuj” pierwszy (po lewej).
    const customize = container.querySelector("[data-consent-action='customize']");
    const reject = container.querySelector("[data-consent-action='reject']");
    const accept = container.querySelector("[data-consent-action='accept']");
    expect(customize?.parentElement).not.toBeNull();
    expect(customize?.parentElement).toBe(reject?.parentElement);
    expect(customize?.parentElement).toBe(accept?.parentElement);
    expect(customize?.parentElement?.firstElementChild).toBe(customize);
    // Taśma nie wraca do rzędu decyzji.
    expect(customize?.parentElement?.querySelector("[data-consent-action^='lang-']")).toBeNull();
  });

  it("karta pokazuje się BEZ `animate-in` (F8) - ani w powłoce, ani w banerze", () => {
    expect(shellHtml()).not.toMatch(/animate-in|fade-in|slide-in-from/);
    expect(bannerCardHtml()).not.toMatch(/animate-in|fade-in|slide-in-from/);
  });

  it.each([
    ["wyłączony baner w ustawieniach prywatności", { privacy: { cookie_banner: false } }],
    ["wyłączony baner w konfiguracji", { cookie_banner_config: { enabled: false } }],
  ])("%s - powłoki nie ma w HTML", (_name, settings) => {
    h.settings = settings;
    expect(shellHtml()).toBe("");
  });

  it("logo z `theme_options` nie wraca do karty - powłoka nie ma kafla znaku", () => {
    h.logo = {
      mobile: "https://cdn.example.com/light.svg",
      mobile_dark: "https://cdn.example.com/dark.svg",
    };
    const { container } = render(<ConsentShell />);
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(shellHtml()).not.toContain("cdn.example.com");
    expect(bannerCardHtml()).not.toContain("cdn.example.com");
  });

  it("ikony są inline SVG ukryte przed czytnikiem, a moduł nie importuje lucide", () => {
    const { container } = render(<ConsentShell />);
    const svgs = [...container.querySelectorAll("svg")];
    expect(svgs.length).toBeGreaterThanOrEqual(3);
    for (const svg of svgs) expect(svg.getAttribute("aria-hidden")).toBe("true");
    const source = readFileSync(resolve(__dirname, "../ConsentShell.tsx"), "utf8");
    expect(source).not.toMatch(/from\s+["'](?:lucide-react|@\/lib\/lucide-shim)["']/);
    const banner = readFileSync(resolve(__dirname, "../../ConsentBanner.tsx"), "utf8");
    expect(banner).not.toMatch(/from\s+["'](?:lucide-react|@\/lib\/lucide-shim)["']/);
  });
});

describe("dostępność powłoki", () => {
  it("axe: brak naruszeń (PL i EN)", async () => {
    const pl = render(<ConsentShell />);
    const plViolations = await axeViolations(pl.container);
    expect(plViolations, summarize(plViolations)).toEqual([]);
    cleanup();
    await i18n.changeLanguage("en");
    const en = render(<ConsentShell />);
    const enViolations = await axeViolations(en.container);
    expect(enViolations, summarize(enViolations)).toEqual([]);
  });

  it("„X” ma etykietę odmowy różną od przycisku odrzucenia, a panel z `aria-controls` istnieje", () => {
    const { container, getByRole } = render(<ConsentShell />);
    expect(getByRole("button", { name: `Zamknij (${PL.rejectAll})` })).toBeTruthy();
    expect(getByRole("button", { name: PL.rejectAll })).toBeTruthy();
    const customize = getByRole("button", { name: PL.customize });
    expect(customize.getAttribute("aria-expanded")).toBe("false");
    const panelId = customize.getAttribute("aria-controls");
    expect(panelId).toBe("cookie-preferences-inline");
    expect(container.querySelector(`#${panelId}`)).not.toBeNull();
  });
});

describe("bajty HTML-a powłoki: aliasy kolorów karty (poprawka 9)", () => {
  /** Nazwy zmiennych czytanych skrótem Tailwinda `-(--nazwa)` w napisie. */
  function aliasReads(text: string): string[] {
    return [...new Set([...text.matchAll(/-\((--[\w-]+)\)/g)].map((m) => m[1]))].sort();
  }

  it("aliasy to dokładnie dawne pary „nadpisanie z panelu + token motywu”, przed zmiennymi `--cb-*`", () => {
    expect(consentCardStyle({ "--cb-fg": "#111" } as CSSProperties)).toEqual({
      "--cba": "var(--cb-accent,var(--primary))",
      "--cbo": "var(--cb-accent-fg,var(--primary-foreground))",
      "--cbf": "var(--cb-fg,var(--card-foreground))",
      "--cbm": "var(--cb-fg,var(--muted-foreground))",
      "--cbt": "var(--cb-fg,var(--foreground))",
      "--cbb": "var(--cb-border,var(--border))",
      "--cbl": "var(--cb-border,var(--consent-line))",
      "--cb-fg": "#111",
    });
  });

  it("korzeń powłoki definiuje każdy alias czytany przez klasy karty", () => {
    const { container } = render(<ConsentShell />);
    const root = container.querySelector<HTMLElement>("[data-consent-shell]");
    const classes = [...container.querySelectorAll("[class]")]
      .map((el) => el.getAttribute("class") ?? "")
      .join(" ");
    const reads = aliasReads(classes);
    expect(reads.length).toBeGreaterThan(0);
    for (const name of reads) {
      expect(CARD_COLOR_VAR_NAMES).toContain(name);
      expect(root?.style.getPropertyValue(name), name).not.toBe("");
    }
  });

  it("baner i modal czytają wyłącznie zdefiniowane aliasy (źródła obu modułów)", () => {
    const shell = readFileSync(resolve(__dirname, "../ConsentShell.tsx"), "utf8");
    const banner = readFileSync(resolve(__dirname, "../../ConsentBanner.tsx"), "utf8");
    for (const name of aliasReads(`${shell}\n${banner}`)) {
      expect(CARD_COLOR_VAR_NAMES).toContain(name);
    }
    // Modal ma własny korzeń - też musi nieść aliasy.
    expect(banner).toMatch(/style=\{consentCardStyle\(styleVars\)\}/);
  });

  it("powłoka mieści się w budżecie surowych bajtów, bez długich par kolorów, `xmlns` i separatorów", () => {
    const html = shellHtml();
    // 6 206 B przed poprawką 9, 5 164 B po niej (domyślne treści PL, logo),
    // +47 B po P1.3b (czwarta klasa ukrywania, `data-consent-parsed`),
    // 5 075 B po usunięciu logo z karty (2026-11-20) - kafeł znaku marki więcej
    // się nie renderuje. Zapas na drobne zmiany treści; większy przyrost = nowy
    // pomiar `check-document-weight` i decyzja o progach (plik P1.4).
    expect(Buffer.byteLength(html)).toBeLessThanOrEqual(5_200);
    expect(html).not.toMatch(/\[color:var\(--cb-(?:fg|accent|accent-fg|border),/);
    expect(html).not.toContain("xmlns=");
    expect(html).not.toContain("<!-- -->");
  });
});
